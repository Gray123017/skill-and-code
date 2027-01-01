# Ndola Drive

A 3D open-world driving game on the real streets of central Ndola, Zambia. Walk, take a car, carry
passengers for kwacha, change the radio station and lose the police, through day and night.

![Ndola Drive](screenshot.png)

## Install

Download the file for your system from [Releases](https://github.com/Gray123017/skill-and-code/releases).

| System (64-bit) | File | Install |
|---|---|---|
| Fedora | `ndola-drive-1.0.0-x86_64.rpm` | `sudo dnf install ./ndola-drive-1.0.0-x86_64.rpm` |
| Kali, Debian, Ubuntu | `ndola-drive-1.0.0-amd64.deb` | `sudo apt install ./ndola-drive-1.0.0-amd64.deb` |
| Windows 10, 11 | `ndola-drive-1.0.0-windows-x64-setup.exe` | Open it. It is not signed, so SmartScreen warns: choose More info, then Run anyway. |

On Linux, start it from the menu or with `ndola-drive`. It runs offline.

## Controls

| Key | On foot | In a car |
|---|---|---|
| W A S D or arrows | Walk | Drive, brake, steer |
| Mouse | Look | Look |
| F or Enter | Get in the nearest car | Get out |
| Shift | Run | |
| Space | | Handbrake |
| H, R | | Horn, radio station |
| M | City map | City map |
| T | Skip two hours | Skip two hours |
| Esc | Pause, sound, picture quality | same |
| F11 | Full screen | Full screen |

Touch screens and gamepads work too.

## How it is made

- `*.blood`: the simulation (car handling, traffic, people, police, jobs), in Blood, compiled to a WebAssembly module with no imports. `main_tests.blood` holds its tests.
- `web/`: picture (Three.js), sound and controls. All surfaces, sounds and music are generated in code.
- `web/map.json`: roads, 3,491 building outlines and railway from OpenStreetMap, made by `tools/build_map.py`. OpenStreetMap has almost no building heights here, so heights, wall and roof colours, shop names and trees are invented.
- `desktop/`: the Electron window and installers.

## Build

Needs Blood 0.0.29 (see the [main README](../README.md)), `wasm-ld` and Node 22.

```sh
cd ndola
blood test
blood build ndola.root --emit cdylib --target wasm32-unknown-unknown -o web/sim.wasm
node tools/soak.mjs                       # plays the simulation on the real map

python3 -m http.server -d web 8000        # play at http://localhost:8000

cd desktop && npm ci
npm run linux                             # .deb and .rpm in /opt/ndola-drive; needs rpmbuild
npm run windows                           # .exe; run it on Windows
```

GitHub Actions does all of this on each push, then installs and plays the packages on Windows, Fedora
and Kali. A tag named `ndola-v*` publishes a release.

## Credits

Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright); `web/map.json` is under
the same licence. [Three.js](https://threejs.org) is MIT and the Archivo typeface is OFL: see `web/vendor/`.
