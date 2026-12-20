use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, RunEvent, State};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Project {
    id: String,
    name: String,
    path: String,
    tag: String,
    commands: Vec<String>,
    /// Commands ticked the last time Start was used, pre-ticked next time.
    selected: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Config {
    projects: Vec<Project>,
    /// "project id	command" for each terminal running when the app last saved, restored on launch.
    running: Vec<String>,
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    pid: Option<u32>,
}

#[derive(Default)]
struct Sessions {
    next: AtomicU32,
    map: Mutex<HashMap<u32, Session>>,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("projects.json"))
}

fn read_config(path: &Path) -> Result<Config, String> {
    match std::fs::read_to_string(path) {
        // Tolerate the BOM some Windows editors add when the file is edited by hand.
        Ok(text) => serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| format!("{}: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(e) => Err(e.to_string()),
    }
}

/// Writes to a temp file then renames, so a crash mid-write never wipes the project list.
fn write_config(path: &Path, config: &Config) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_config(app: AppHandle) -> Result<Config, String> {
    read_config(&config_path(&app)?)
}

#[tauri::command]
fn save_config(app: AppHandle, config: Config) -> Result<(), String> {
    write_config(&config_path(&app)?, &config)
}

/// Runs `command` through the user's shell, so PATH, aliases and `.cmd` shims like npm resolve.
fn shell_command(command: &str) -> CommandBuilder {
    if cfg!(windows) {
        // As a plain argument the command would get MSVC-style \" escaping, which cmd.exe does not
        // understand. cmd expands the variable itself, so the user's quotes arrive intact.
        let mut cmd = CommandBuilder::new(std::env::var("COMSPEC").unwrap_or("cmd.exe".into()));
        cmd.args(["/C", "%LAUNCHPAD_CMD%"]);
        cmd.env("LAUNCHPAD_CMD", command);
        cmd
    } else {
        let mut cmd = CommandBuilder::new(std::env::var("SHELL").unwrap_or("/bin/sh".into()));
        cmd.args(["-lic", command]);
        cmd
    }
}

fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flash
    }
    cmd
}

/// Kills the whole process tree; dropping the PTY alone leaves dev servers holding their ports.
fn kill_tree(session: &mut Session) {
    if let Some(pid) = session.pid {
        let pid = pid.to_string();
        let _ = if cfg!(windows) {
            hidden(Command::new("taskkill").args(["/PID", &pid, "/T", "/F"])).output()
        } else {
            // portable-pty starts the child in its own session, so its pid is the process group id.
            Command::new("kill").args(["-TERM", &format!("-{pid}")]).output()
        };
    }
    let _ = session.killer.kill();
}

#[tauri::command]
fn spawn_session(
    app: AppHandle,
    sessions: State<Sessions>,
    cwd: String,
    command: String,
    cols: u16,
    rows: u16,
    on_data: Channel<InvokeResponseBody>,
    on_exit: Channel<i64>,
) -> Result<u32, String> {
    let size = PtySize { rows, cols, pixel_width: 0, pixel_height: 0 };
    let pair = native_pty_system().openpty(size).map_err(|e| e.to_string())?;
    let mut cmd = shell_command(&command);
    cmd.cwd(&cwd);
    cmd.env("TERM", "xterm-256color");
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| format!("{cwd}: {e}"))?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let id = sessions.next.fetch_add(1, Ordering::Relaxed);
    sessions.map.lock().unwrap().insert(
        id,
        Session { master: pair.master, writer, killer: child.clone_killer(), pid: child.process_id() },
    );

    // Raw bytes: the terminal decodes UTF-8 itself, so characters split across reads stay intact.
    let (drained_tx, drained) = std::sync::mpsc::channel::<()>();
    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 || on_data.send(InvokeResponseBody::Raw(buf[..n].to_vec())).is_err() {
                break;
            }
        }
        let _ = drained_tx.send(());
    });
    std::thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code() as i64).unwrap_or(-1);
        // Dropping the master closes the PTY, which ends the reader thread on every OS.
        let session = app.state::<Sessions>().map.lock().unwrap().remove(&id);
        drop(session);
        // Report the exit only after the last output, so the exit note lands below it.
        let _ = drained.recv_timeout(std::time::Duration::from_millis(500));
        let _ = on_exit.send(code);
    });
    Ok(id)
}

#[tauri::command]
fn write_session(sessions: State<Sessions>, id: u32, data: String) -> Result<(), String> {
    let mut map = sessions.map.lock().unwrap();
    let s = map.get_mut(&id).ok_or("session ended")?;
    s.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
fn resize_session(sessions: State<Sessions>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let map = sessions.map.lock().unwrap();
    let Some(s) = map.get(&id) else { return Ok(()) };
    s.master
        .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn kill_session(sessions: State<Sessions>, id: u32) {
    if let Some(s) = sessions.map.lock().unwrap().get_mut(&id) {
        kill_tree(s);
    }
}

/// Kills every session. The UI calls it on load, so a webview reload never leaves orphans behind.
#[tauri::command]
fn kill_all(sessions: State<Sessions>) {
    for s in sessions.map.lock().unwrap().values_mut() {
        kill_tree(s);
    }
}

#[tauri::command]
fn open_in_code(path: String) -> Result<(), String> {
    // `code` is a .cmd shim on Windows, which Command cannot start directly.
    let mut cmd = if cfg!(windows) {
        let mut c = Command::new("cmd");
        c.args(["/C", "code", &path]);
        c
    } else {
        let mut c = Command::new("code");
        c.arg(&path);
        c
    };
    hidden(&mut cmd)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not run `code`. Is VS Code's shell command installed? ({e})"))
}

/// A checked-out copy of the repo. `target` is the project's folder inside it, if that folder exists there.
#[derive(Serialize, Debug, PartialEq)]
pub struct Worktree {
    path: String,
    branch: String,
    target: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct GitInfo {
    root: String,
    worktrees: Vec<Worktree>,
    /// Local and remote branches with no worktree yet.
    branches: Vec<String>,
}

fn git(dir: &str, args: &[&str]) -> Result<String, String> {
    let out = hidden(Command::new("git").current_dir(dir).args(args))
        .output()
        .map_err(|e| format!("Could not run git: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).replace("\r\n", "\n").trim_end().to_string())
}

/// git prints forward slashes; show paths the way the OS writes them.
fn native(path: &str) -> String {
    if cfg!(windows) { path.replace('/', "\\") } else { path.to_string() }
}

/// Parses `git worktree list --porcelain`. `prefix` is the project's folder relative to the repo root.
fn parse_worktrees(text: &str, prefix: &str) -> Vec<Worktree> {
    text.split("\n\n")
        .filter_map(|block| {
            let path = block.lines().find_map(|l| l.strip_prefix("worktree "))?;
            let branch = block
                .lines()
                .find_map(|l| l.strip_prefix("branch refs/heads/"))
                .unwrap_or("detached");
            if !Path::new(path).is_dir() {
                return None; // deleted folder git hasn't pruned yet
            }
            let target = if prefix.is_empty() { path.to_string() } else { format!("{path}/{prefix}") };
            Some(Worktree {
                path: native(path),
                branch: branch.into(),
                target: Path::new(&target).is_dir().then(|| native(&target)),
            })
        })
        .collect()
}

/// Branch names from `git for-each-ref --format=%(refname)`, deduplicated, minus those already checked out.
fn parse_branches(refs: &str, worktrees: &[Worktree]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for r in refs.lines() {
        let name = match (r.strip_prefix("refs/heads/"), r.strip_prefix("refs/remotes/")) {
            (Some(b), _) => b,
            (_, Some(b)) => match b.split_once('/') {
                Some((_, n)) if n != "HEAD" => n,
                _ => continue,
            },
            _ => continue,
        };
        if !out.iter().any(|x| x == name) && !worktrees.iter().any(|w| w.branch == name) {
            out.push(name.into());
        }
    }
    out
}

#[tauri::command(async)] // git can take seconds; keep it off the UI thread
fn git_branch(path: String) -> Result<String, String> {
    git(&path, &["rev-parse", "--abbrev-ref", "HEAD"])
}

#[tauri::command(async)]
fn git_info(path: String) -> Result<GitInfo, String> {
    let prefix = git(&path, &["rev-parse", "--show-prefix"])?;
    let list = git(&path, &["worktree", "list", "--porcelain"])?;
    // The main worktree is listed first. New worktrees go next to it, even when `path` is in a linked one.
    let root = list.lines().find_map(|l| l.strip_prefix("worktree ")).ok_or("no worktree")?;
    let worktrees = parse_worktrees(&list, prefix.trim_end_matches('/'));
    let refs = git(&path, &["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"])?;
    let branches = parse_branches(&refs, &worktrees);
    Ok(GitInfo { root: native(root), worktrees, branches })
}

/// Checks `branch` out into a new folder next to the repo, named `<repo>-<branch>`. Never touches existing folders.
#[tauri::command(async)]
fn git_add_worktree(root: String, branch: String) -> Result<String, String> {
    let root_path = Path::new(&root);
    let repo = root_path.file_name().ok_or("bad repo path")?.to_string_lossy();
    let dest = root_path.parent().ok_or("bad repo path")?.join(format!("{repo}-{}", branch.replace(['/', '\\'], "-")));
    if dest.exists() {
        return Err(format!("{} already exists", dest.display()));
    }
    let dest = dest.to_string_lossy().to_string();
    git(&root, &["worktree", "add", &dest, &branch])?;
    Ok(dest)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![
            load_config,
            save_config,
            spawn_session,
            write_session,
            resize_session,
            kill_session,
            kill_all,
            open_in_code,
            git_branch,
            git_info,
            git_add_worktree
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                kill_all(app.state());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_round_trips_and_missing_file_is_empty() {
        let dir = std::env::temp_dir().join(format!("launchpad-test-{}", std::process::id()));
        let path = dir.join("projects.json");
        assert_eq!(read_config(&path).unwrap(), Config::default());

        let config = Config {
            projects: vec![Project {
                id: "a".into(),
                name: "billing-api".into(),
                path: "C:/work/billing".into(),
                tag: "work".into(),
                commands: vec!["cargo run".into(), "npm run dev".into()],
                selected: vec!["npm run dev".into()],
            }],
            running: vec!["a".into()],
        };
        write_config(&path, &config).unwrap();
        assert_eq!(read_config(&path).unwrap(), config);
        assert!(!path.with_extension("json.tmp").exists());

        std::fs::write(&path, "\u{feff}{\"running\":[\"a\"]}").unwrap();
        assert_eq!(read_config(&path).unwrap().running, vec!["a".to_string()]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn parses_worktrees_and_branches() {
        let dir = std::env::temp_dir().join(format!("launchpad-wt-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("main/apps/hr")).unwrap();
        std::fs::create_dir_all(dir.join("wt/apps")).unwrap();
        let d = dir.to_string_lossy().replace('\\', "/");
        let text = format!(
            "worktree {d}/main\nHEAD 1\nbranch refs/heads/master\n\nworktree {d}/wt\nHEAD 1\nbranch refs/heads/feat/wi\n\nworktree {d}/gone\nHEAD 1\ndetached"
        );
        let wts = parse_worktrees(&text, "apps/hr");
        assert_eq!(wts.len(), 2, "missing folder is skipped");
        assert_eq!(wts[0].branch, "master");
        assert_eq!(wts[0].target, Some(native(&format!("{d}/main/apps/hr"))));
        assert_eq!(wts[1].branch, "feat/wi");
        assert_eq!(wts[1].target, None, "subfolder missing on that branch");

        let refs = "refs/heads/master\nrefs/heads/feat/wi\nrefs/heads/other\nrefs/remotes/origin/HEAD\nrefs/remotes/origin/other\nrefs/remotes/origin/new/x";
        assert_eq!(parse_branches(refs, &wts), vec!["other".to_string(), "new/x".to_string()]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn git_info_and_add_worktree_on_a_real_repo() {
        let dir = std::env::temp_dir().join(format!("launchpad-repo-{}", std::process::id()));
        let main = dir.join("repo");
        std::fs::create_dir_all(main.join("apps/hr")).unwrap();
        let m = main.to_string_lossy().to_string();
        git(&m, &["init", "-q", "-b", "master"]).unwrap();
        git(&m, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"]).unwrap();
        git(&m, &["branch", "feat/a"]).unwrap();
        git(&m, &["branch", "feat/b"]).unwrap();

        let linked = git_add_worktree(m.clone(), "feat/a".into()).unwrap();
        assert!(dir.join("repo-feat-a").is_dir());
        // Asked from inside the linked worktree, the root is still the main one.
        let info = git_info(linked.clone()).unwrap();
        assert_eq!(info.root.to_lowercase(), native(&m).to_lowercase());
        assert_eq!(info.worktrees.iter().map(|w| w.branch.as_str()).collect::<Vec<_>>(), ["master", "feat/a"]);
        assert_eq!(info.branches, vec!["feat/b".to_string()]);
        assert_eq!(git_branch(linked).unwrap(), "feat/a");
        assert!(git_add_worktree(m, "feat/a".into()).is_err(), "existing folder is refused");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
