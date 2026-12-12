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
            open_in_code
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
}
