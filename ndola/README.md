# Ndola Drive

A 3D open-world driving game on the real streets of central Ndola, Zambia. Choose a job (taxi driver,
bus driver or motorbike rider), earn kwacha, change the radio station and lose the police, through day
and night.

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
| 1, 2 | | Answer your passenger |
| 1, 2, 3 | Choose a job on the start screen | same, from the menu |
| Y | City map: click a place for directions; mouse wheel or + and − to zoom, drag to move | same |
| T or Esc | Menu: main menu, exit, sound, picture | same |
| K | All keys | same |
| N | Skip two hours | same |
| F11 | Full screen | same |

Directions show the next turn, a line on the map and arrows on the road. They follow one-way streets
and find a new way when you leave the route. A job gives directions by itself; a place you pick on the
map comes first until you reach it or clear it.

## On the road

Traffic keeps left, stops at robots and stop lines, gives way at side roads and roundabouts, slows for
humps, and indicates before it turns or overtakes. People walk on the footpath and cross when it is
clear. Your own indicators come on by themselves: for the next turn on your route, or when you steer.

OpenStreetMap shows Ndola's roundabouts, but not its robots or humps. `web/junctions.js` puts robots
where the busiest roads cross, and humps near schools and in side streets, so their places are a guess.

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
node --test tools/*_test.mjs               # directions, stops, junctions, traffic and the key guide
node tools/traffic_probe.mjs              # measures the traffic at every landmark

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
