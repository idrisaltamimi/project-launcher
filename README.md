<p align="center"><img src="assets/icon.png" width="96" height="96" alt="Launchpad logo"></p>

<h1 align="center">Launchpad</h1>

<p align="center">Start, watch and open all your dev projects from one desktop app.</p>

<p align="center"><a href="https://github.com/idrisaltamimi/project-launcher/releases/latest/download/Launchpad-setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a></p>

---

Launchpad is a desktop launcher for developers who juggle many projects. You register each project once: its folder, the commands that start it, and a group you name yourself. After that, one click (or `Ctrl K`) runs the commands you pick in real terminals, laid out side by side on a wall like security-camera feeds. Another click opens the project in VS Code.

It's built with [Tauri 2](https://tauri.app): a small Rust backend that runs real pseudo-terminals through [`portable-pty`](https://crates.io/crates/portable-pty), and a plain TypeScript UI that renders them with [xterm.js](https://xtermjs.org).

## Features

- **A wall of live terminals.** Every running command gets its own tile. The grid resizes as tiles come and go, and you can focus any tile full size.
- **You choose what runs.** Projects can have several start commands (`pnpm dev`, `pnpm db:migrate`, a worker…). Start asks which ones to run and remembers your choice.
- **Your own groups.** Put projects in any groups you like (Work, Personal, a client name…) and filter the list by group.
- **Keyboard-first.** `Ctrl K` finds and starts a project, `Ctrl N` adds one, `Alt 1`–`9` focus a tile, and `Esc` returns to the wall.
- **Status at a glance.** Lamps show which projects are booting, running or failed, with each tile's uptime or exit code.
- **Clean stops.** Stop kills the whole process tree, so dev servers release their ports.
- **Picks up where you left off.** Terminals that were running when you closed the app start again the next time you open it.
- **Open in VS Code** with one click.

## Install

### Windows

Download `Launchpad_x.y.z_x64-setup.exe` from the [latest release](https://github.com/idrisaltamimi/project-launcher/releases/latest) and run it. It installs for your user only, so it doesn't need admin rights.

The installer isn't code-signed yet, so Windows SmartScreen may warn you. Click **More info → Run anyway**.

### macOS and Linux

There are no prebuilt packages yet. [Build it from source](#build-from-source): the code is cross-platform, but so far it has only been tested on Windows.

## Quick start

1. Click **+ Add project** (or press `Ctrl N`).
2. Click **Browse…** and pick the project folder. The name fills in from the folder.
3. Type a **group**, or pick one you already use.
4. Enter the **start commands**, one per line, for example:
   ```
   pnpm dev
   pnpm db:migrate
   ```
5. Click **Save**, then **Start** on the project row. Tick the commands to run and press `Enter`.

The [user guide](docs/user-guide.md) covers everything else.

## Documentation

| Document | What's in it |
|---|---|
| [User guide](docs/user-guide.md) | Every feature, the keyboard shortcuts, how commands run, where data is stored, and troubleshooting |
| [Architecture](docs/architecture.md) | How the app works inside: frontend, backend, IPC commands, terminal lifecycle and the config format |
| [Contributing](CONTRIBUTING.md) | Dev setup, project layout, tests, and how to make a release |
| [Changelog](CHANGELOG.md) | What changed in each version |
| [Design system](DESIGN.md) / [Product brief](PRODUCT.md) | Visual language and product scope |

## Build from source

You need [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) (stable), and your OS's [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Windows these are the MSVC build tools and WebView2, which Windows 10 and 11 already include.

```sh
git clone https://github.com/idrisaltamimi/project-launcher.git
cd project-launcher
npm install
npm run tauri dev      # run the app with hot reload
npm run tauri build    # build installers into src-tauri/target/release/bundle
```

## License

[MIT](LICENSE) © Idris Al Tamimi
