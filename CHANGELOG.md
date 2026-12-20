# Changelog

## 0.3.0 — 2026-12-20

### Added
- **Branch picker.** Git projects show their branch in the list. Click it to point the project at another worktree of the repo, or to create a worktree for a branch that has none. Your working folder is never switched.

## 0.2.0 — 2026-12-12

First public release.

### Added
- **Start picker.** For projects with several commands, Start asks which ones to run and remembers your choice. You can also add a command, like a one-off migration, while others are running.
- **Custom groups.** Name groups whatever you like. The rail's filter and the editor's suggestions follow the groups you actually use.
- New logo and app icon.
- Documentation: user guide, architecture and contributing guide.
- MIT license.

### Changed
- Restoring on launch brings back only the terminals that were running, not every command of each project.
- The existing `work` and `personal` groups become `Work` and `Personal`.

## 0.1.0

Initial version: a project list with search and a work/personal filter, a wall of live terminals, focus view, stop and restart, open in VS Code, the command palette, and session restore.
