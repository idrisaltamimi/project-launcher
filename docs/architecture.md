# Architecture

Launchpad is a [Tauri 2](https://tauri.app) app. A Rust process owns the pseudo-terminals and the config file. A webview renders the UI, written in plain TypeScript without a framework. They talk through Tauri's IPC: `invoke` for commands and `Channel`s for streams.

```
┌──────────────── webview (src/) ────────────────┐      ┌────────── Rust (src-tauri/src/lib.rs) ──────────┐
│ main.ts                                        │      │                                                  │
│  project list · palette · editor · start picker│      │  load_config / save_config ──► projects.json     │
│  wall of tiles, one xterm.js Terminal each     │ IPC  │                                                  │
│                                                │◄────►│  spawn_session ──► portable-pty ──► shell ──► cmd│
│  keystrokes ── invoke("write_session") ───────►│      │      reader thread ── Channel<bytes> ──► tile    │
│  tile output ◄── Channel<bytes> ───────────────│      │      waiter thread ── Channel<exit code> ──► tile│
└────────────────────────────────────────────────┘      └──────────────────────────────────────────────────┘
```

## Source layout

| Path | Contents |
|---|---|
| `index.html` | The static page: rail, stage, and the palette, editor and start-picker dialogs |
| `src/main.ts` | All UI logic |
| `src/styles.css` | All styles. Colour tokens are on `:root`. |
| `src-tauri/src/lib.rs` | Backend: config I/O, PTY sessions, process-tree kill, VS Code launch, and the unit test |
| `src-tauri/src/main.rs` | Entry point that calls `launchpad_lib::run()` |
| `src-tauri/tauri.conf.json` | Window, bundle and version settings |
| `src-tauri/capabilities/` | Tauri permissions (`core:default`, `dialog:default`) |
| `src-tauri/icons/` | App icons, generated from `assets/icon.svg` |
| `assets/` | The logo source (`icon.svg`) and a 512 px PNG |

## Backend commands

Every command is registered in `run()` in `lib.rs`.

| Command | Arguments | Returns | Purpose |
|---|---|---|---|
| `load_config` | – | `Config` | Read `projects.json`. A missing file gives an empty config, and a leading BOM is ignored. |
| `save_config` | `config` | – | Write `projects.json` atomically (temp file, then rename) |
| `spawn_session` | `cwd, command, cols, rows, onData, onExit` | session id | Start `command` in a new PTY |
| `write_session` | `id, data` | – | Send keystrokes to a session |
| `resize_session` | `id, cols, rows` | – | Resize a session's PTY |
| `kill_session` | `id` | – | Kill a session's whole process tree |
| `kill_all` | – | – | Kill every session. The UI calls it on load, so a webview reload never leaves orphans. |
| `open_in_code` | `path` | – | Run `code <path>` |
| `git_branch` | `path` | branch name | Current branch of the folder (`HEAD` when detached). Fails outside a git repo. |
| `git_info` | `path` | `GitInfo` | Repo root, its worktrees (with the project's subfolder inside each, if present) and the branches with no worktree |
| `git_add_worktree` | `root, branch` | folder | `git worktree add` into a new `<repo>-<branch>` folder next to the repo |

All sessions are also killed when the app exits (`RunEvent::Exit`).

## Terminal lifecycle

1. **Spawn.** `spawn_session` opens a PTY sized to the tile and starts the shell: `cmd.exe /C %LAUNCHPAD_CMD%` on Windows, or `$SHELL -lic <command>` elsewhere. On Windows the command goes in through an environment variable because Rust's argument quoting (`\"`) isn't understood by cmd.exe. Passed this way, the user's quotes arrive intact.
2. **Output.** A reader thread sends raw bytes over the `onData` channel. The terminal decodes UTF-8 itself, so a character split across two reads isn't corrupted.
3. **Input.** xterm's `onData` calls `write_session`. On Windows, ConPTY asks for the cursor position before printing anything, and xterm replies at once, before `spawn_session` has returned an id. The frontend buffers such input in `tile.pending` and flushes it as soon as the id arrives.
4. **Exit.** A waiter thread waits for the child, drops the PTY master (which ends the reader on every OS), waits up to 500 ms for the reader to drain, then sends the exit code on `onExit`. That order keeps the "process exited" note below the last line of output.
5. **Kill.** `kill_tree` runs `taskkill /PID <pid> /T /F` on Windows (with `CREATE_NO_WINDOW`, so no console flashes) or `kill -TERM -<pid>` on Unix, where the child leads its own process group. It then calls the PTY's own killer. Killing only the PTY would leave dev servers holding their ports.

Exit codes `130` (Unix) and `0xC000013A` (Windows) mean Ctrl C, so they count as "stopped", not "failed".

## Frontend state

`main.ts` keeps three pieces of state:

- `config`: the projects and running list, mirrored to disk by `save()` after every change.
- `tiles`: one entry per terminal tile: project, command, xterm instance, session id (`null` once exited), start time, exit code, and whether the user stopped it.
- UI state: the group `filter`, `selectedId`, the `focused` tile, and which project the start picker is showing.

Rendering is plain string templates. `renderList()` redraws the rail, including the group filter and the editor's group suggestions. `renderWall()` updates the grid columns (`ceil(√n)`), the status bar and each tile's state. A 1-second interval updates the uptime clocks and moves lamps from "boot" to "run" after 5 seconds.

`startProject()` decides what Start does: nothing to run, focus, run the only command, or open the start picker. `runCommands()` reuses a project's existing tile for a command when there is one and creates a tile otherwise.

## Config file

`projects.json` sits in Tauri's app config directory (`dev.launchpad.app`):

```json
{
  "projects": [
    {
      "id": "3f1c…",
      "name": "billing-api",
      "path": "C:\\work\\billing-api",
      "tag": "Work",
      "commands": ["pnpm dev", "pnpm db:migrate"],
      "selected": ["pnpm dev"]
    }
  ],
  "running": ["3f1c…\tpnpm dev"]
}
```

| Field | Meaning |
|---|---|
| `tag` | The group name. It's called `tag` in the file for backward compatibility. |
| `commands` | Start commands, one terminal each |
| `selected` | Commands ticked the last time the start picker was used from a cold start |
| `running` | `"<project id>\t<command>"` for each terminal running at the last save. They restart on launch. |

Every field has a default (`#[serde(default)]`), so older or hand-edited files still load. Older versions handled two legacy formats, which still load:

- A `running` entry that is a bare project id restarts all of that project's commands.
- The groups `work` and `personal` are renamed to `Work` and `Personal` when the file loads.

## Security notes

- The webview can only call the commands above, plus the dialog plugin's defaults.
- Commands run with your user's permissions, exactly as if you typed them into a terminal. Only add commands you trust.
- Launchpad makes no network requests. The CSP is off (`"csp": null`) because the UI loads only bundled local files.
