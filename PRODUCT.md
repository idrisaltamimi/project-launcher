# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Desktop app: Tauri 2 window rendering a web UI. Design language is the app's own, not native per-OS.)

## Stack

Tauri 2: Rust backend (PTY sessions via `portable-pty`, project config), plain HTML/CSS/TypeScript frontend with Vite, terminals rendered by xterm.js. Chosen by the user.

## Users

One developer who keeps many personal and work projects in scattered folders on their machine. They switch between projects often to run them, test them and see new features, and each project needs different commands to start.

## Product Purpose

A desktop launcher that removes the friction of switching between projects. The user registers each project once (folder, start commands, group). From then on, one action starts the project in real terminals inside the app, and one action opens it in VS Code. Success means the user stops hunting for folders and remembering start commands.

## Positioning

Every running project is visible at once as a grid of live terminals, like a wall of security-camera feeds. Any tile can be focused full size and then returned to the wall.

## Operating Context

- Used all day next to the code editor and browser, often while several projects run at once.
- Projects belong to groups the user names freely (for example Work, Personal, a client).
- Start lets the user tick which of a project's commands to run; the last choice is remembered.
- A project has one or more start commands, and each command runs in its own terminal tile.
- VS Code is opened with the `code` CLI.

## Capabilities and Constraints

- v1: project list with search and a group filter; add, edit and remove projects; start a project (one tile per command); camera grid of live terminals; focus a tile full size and press Esc to return; stop and restart a tile; open the project folder in VS Code.
- Keyboard-first: a command palette to find and start projects, plus shortcuts to focus tiles.
- Remembers which projects were running and restores them on the next launch.
- Keep it minimal: no git status, auto-discovery, themes or plugins in v1.
- Must run on Windows, macOS and Linux. Only Windows is verified so far.

## Product Principles

1. Two actions from intent to running: find the project, then start it.
2. Live output stays visible. Nothing important hides behind tabs.
3. The keyboard reaches everything, and the mouse is never required.
4. Minimal by default: every feature must earn its place in daily switching.
