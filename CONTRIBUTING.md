# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome. Please open an issue before starting a large change, so we can agree on the approach first.

## Setup

You need [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) (stable), and your OS's [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev
```

`tauri dev` starts Vite on port 1420 and opens the app. Frontend edits reload instantly, and Rust edits rebuild and restart the app.

## Checks

Run both before opening a pull request:

```sh
npx tsc --noEmit          # type-check the frontend
cd src-tauri && cargo test
```

If you change how the UI behaves, test it by hand in `npm run tauri dev` too.

## Where things are

[docs/architecture.md](docs/architecture.md) explains the code layout, the IPC commands and the terminal lifecycle. In short: the UI is all in `src/main.ts` and `src/styles.css`, and the backend is all in `src-tauri/src/lib.rs`.

Guidelines:

- **Keep it small.** No UI framework and no new dependencies unless they clearly pay for themselves.
- **Config changes must stay backward compatible.** Give new fields a default, and keep old `projects.json` files loading.
- **Follow the design system.** [DESIGN.md](DESIGN.md) has the colour tokens, type scale and component rules. Use the CSS variables on `:root` rather than new hex values.
- **Test on more platforms.** The code targets Windows, macOS and Linux, but only Windows is tested regularly. Reports and fixes for other platforms are especially welcome.

## Changing the logo

Edit `assets/icon.svg`, then regenerate every icon size:

```sh
npx tauri icon assets/icon.svg
rm -rf src-tauri/icons/android src-tauri/icons/ios   # mobile icons aren't used
cp src-tauri/icons/icon.png assets/icon.png
```

## Making a release

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then run `npm install --package-lock-only`.
2. Add an entry to [CHANGELOG.md](CHANGELOG.md).
3. Build the installer with `npm run tauri build -- --bundles nsis`. It's written to `src-tauri/target/release/bundle/nsis/`.
4. Commit, tag `vX.Y.Z`, push, and create a GitHub release with the installer attached twice: once with its versioned name, and once as `Launchpad-setup.exe`, which the README's Download button links to:
   ```sh
   cd src-tauri/target/release/bundle/nsis
   cp Launchpad_X.Y.Z_x64-setup.exe Launchpad-setup.exe
   gh release create vX.Y.Z Launchpad_X.Y.Z_x64-setup.exe Launchpad-setup.exe --notes-file <notes>
   ```

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
