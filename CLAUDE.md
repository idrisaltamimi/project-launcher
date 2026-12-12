# Project rules

## Releases

Follow "Making a release" in CONTRIBUTING.md. Every GitHub release must also include a copy of the installer named `Launchpad-setup.exe`. The README's Download button links to `releases/latest/download/Launchpad-setup.exe`, so without that copy the button returns a 404.

```sh
cp Launchpad_X.Y.Z_x64-setup.exe Launchpad-setup.exe
gh release upload vX.Y.Z Launchpad-setup.exe
```
