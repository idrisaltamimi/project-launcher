# User guide

## The window

- **Rail (left).** At the top is a search button (`Ctrl K`), then the group filter, then your projects listed under their groups, then **+ Add project**.
- **Stage (right).** A status bar shows how many terminals exist, how many are running and how many failed. It also has **Stop all**. Below it is the **wall** of terminal tiles.

Each project row has a status lamp:

| Lamp | Meaning |
|---|---|
| Grey | Nothing running |
| Amber, pulsing | Started less than 5 seconds ago |
| Green | Running |
| Red | A command exited with an error |

Hover or select a row to see its buttons: **Code** (open in VS Code), **Start**, and **Stop** while something is running.

## Projects

### Add a project

Click **+ Add project** or press `Ctrl N`.

| Field | Notes |
|---|---|
| Folder | The working directory for every command. **Browse…** opens a folder picker and fills in the name if it's empty. |
| Name | Shown in the list, the palette and on the tiles. |
| Group | Any name. Pick one of your existing groups from the suggestions, or type a new one. |
| Start commands | One per line. Each line runs in its own terminal. |

### Edit or remove a project

Click the project's name in the list. **Remove** deletes it from Launchpad after asking you to confirm, and closes its terminals. The project folder on disk is never touched.

### Switch branch

If a project's folder is in a git repo, its current branch shows next to its name. Click it to pick another:

- **Folders** are the repo's worktrees, each with a branch checked out. Picking one points the project at the same subfolder in that copy, and restarts its running terminals there. If the subfolder doesn't exist on that branch (because it was renamed, say), you're asked to pick the folder.
- **Branches without a folder** creates a new worktree next to the repo, named `<repo>-<branch>`, and points the project at it. Install its dependencies before starting.

Launchpad never runs `git switch` or `git checkout` in your folder, so uncommitted work is never touched.

### Groups

Groups are just names. A group exists while at least one project uses it, and disappears when none do. The filter at the top of the rail lists **All** plus each group, and it's hidden while you have only one group. Group names are case-sensitive, so "Work" and "work" are two different groups.

To rename a group, edit each project in it and change the group.

## Starting and stopping

### Start

- **One command:** Start runs it right away.
- **Several commands:** Start opens a checklist. Tick what you want to run, then press `Enter` or click **Start**. The first time, only the first command is ticked. After that, Launchpad remembers your last choice.
- **While the project is running:** Start stays available if some commands aren't running yet. Running commands show as ticked and greyed out with a "running" label, so you can add another one, such as a one-off migration. A choice made this way isn't remembered, so your usual set stays the same.
- **Everything already running:** Start focuses the project's first tile.

If a command already has a tile that exited, Start reruns it in that same tile instead of opening a new one.

### Stop, restart, close

Each tile's header has four buttons:

| Button | What it does |
|---|---|
| ⟲ Restart | Stops the command if it's running, waits for it to exit (so ports are free), clears the screen and runs it again |
| ■ Stop | Kills the command and every process it started |
| ⤢ Focus | Shows this tile full size. Click again or press `Esc` to go back to the wall. |
| ✕ Close | Stops the command and removes the tile |

**Stop** on a project row stops all of that project's tiles. **Stop all** in the status bar stops every tile. Stopped tiles stay on the wall, with their output, until you close them.

A tile's header shows its uptime while it runs. After that it shows `STOPPED` if you stopped it, or `EXIT n` if it exited on its own. A non-zero exit you didn't cause turns the tile and the lamp red.

### Typing into a terminal

Tiles are real terminals: click one and type. That works for interactive prompts, `Ctrl C`, `q` to quit a watcher, and so on.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl K` | Open the palette to find a project |
| `Enter` (palette) | Start the selected project, or focus it if it's fully running |
| `Ctrl Enter` (palette) | Open the selected project in VS Code |
| `↑` / `↓` (palette) | Move the selection |
| `Ctrl N` | Add a project |
| `Alt 1`–`9` | Focus tile 1–9 (the number shows in each tile's header) |
| `Esc` | In focus view, go back to the wall. Otherwise it closes the open dialog. |
| Double-click a tile header | Focus that tile |

Launchpad keeps these shortcuts for itself, so `Ctrl K`, `Ctrl N` and `Alt 1`–`9` never reach the program in a terminal. In focus view, `Esc` doesn't reach it either. On the wall, `Esc` goes to the terminal as usual.

The palette searches project names, folders and groups.

## How commands run

Each command runs through your shell in a pseudo-terminal, so `npm`, `pnpm`, scripts, colours and your `PATH` all work as they do in a normal terminal.

- **Windows:** the shell is `cmd.exe` (from `%COMSPEC%`), so use cmd syntax. PowerShell-only aliases don't exist there. For PowerShell, write `powershell -c "..."`.
- **macOS and Linux:** the shell is `$SHELL -lic`, a login, interactive shell, so your profile and aliases load.

The terminal reports itself as `xterm-256color`. **Stop** kills the whole process tree: `taskkill /T /F` on Windows, and `SIGTERM` to the process group on macOS and Linux. Child servers don't keep their ports after you stop them.

## Open in VS Code

**Code** runs `code <folder>`, so the `code` command has to be on your `PATH`. The VS Code installer sets that up on Windows. On macOS, open VS Code and run **Shell Command: Install 'code' command in PATH** from the command palette.

## Restoring sessions

When you close Launchpad, every running terminal is stopped. The app remembers which project and command each one belonged to, and starts those commands again the next time it opens. Terminals you had stopped or that had exited aren't restored.

## Where your data lives

Projects are stored in a single `projects.json` file:

| OS | Path |
|---|---|
| Windows | `%APPDATA%\dev.launchpad.app\projects.json` |
| macOS | `~/Library/Application Support/dev.launchpad.app/projects.json` |
| Linux | `~/.config/dev.launchpad.app/projects.json` |

The file is written to a temporary file and then renamed, so a crash can't leave it half-written. You can back it up, copy it to another machine, or edit it by hand while the app is closed. The [architecture doc](architecture.md#config-file) describes its format.

## Troubleshooting

| Problem | Fix |
|---|---|
| `'pnpm' is not recognized…` | The tool isn't on the `PATH` that Launchpad inherits. Install it globally, or restart Launchpad after changing your `PATH`. |
| A PowerShell command fails on Windows | Commands run in `cmd.exe`. Wrap it as `powershell -c "your command"`. |
| **Code** shows "Could not run `code`" | Put VS Code's `code` command on your `PATH` (see [Open in VS Code](#open-in-vs-code)). |
| A port is still in use after Stop | Wait a moment and use Restart, which waits for the old process to exit. If something outside Launchpad holds the port, stop it there. |
| "Could not read projects.json" | The file contains invalid JSON. Fix it or delete it; Launchpad starts empty without it. |
| Windows SmartScreen blocks the installer | The installer isn't signed yet. Click **More info → Run anyway**. |
