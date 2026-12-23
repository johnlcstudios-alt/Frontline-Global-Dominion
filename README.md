<div align="center">

![FRONTLINE: IRON HORIZON battlefield](assets/iron-horizon-banner.svg)

# FRONTLINE: IRON HORIZON

### The next FRONTLINE: GLOBAL DOMINION battlefield by **JohnLC OSS**

Build a forward base, coordinate armor, infantry, aircraft, and naval forces, and fight across eight battlefield theaters.

[![Version](https://img.shields.io/badge/version-2.0.0-798b6b?style=for-the-badge)](#download-and-run)
[![Factions](https://img.shields.io/badge/factions-3-bc343f?style=for-the-badge)](#factions)
[![Commanders](https://img.shields.io/badge/commanders-9-7049ae?style=for-the-badge)](#commanders)

[Screenshots](#screenshots) · [Features](#features) · [Controls](#controls) · [Build from source](#build-from-source)

</div>

**FRONTLINE: IRON HORIZON** is the next frontline in the **FRONTLINE: GLOBAL DOMINION** universe, built with TypeScript, Three.js, and WebGL2. It carries forward Global Dominion's three asymmetric armies, nine commander doctrines, combined-arms warfare, campaign theaters, resource convoys, and superweapon duels. The battlefield uses realistic military silhouettes with a brick-built miniature finish: grounded materials and lighting, layered armor plates, clipped edges, and small construction studs.

The game expands the classic general-command RTS loop with commander-specific support powers, rank-gated abilities, supply hauling, vehicle veterancy, researchable faction upgrades, strategic-point control, timed superweapons, and a nine-commander challenge ladder. These systems build on the genre's recognizable mechanics with original factions, commanders, units, maps, missions, and visual design.

## Screenshots

Captured from the running game in Microsoft Edge at 1600×900.

### Main menu

![Main menu](docs/images/screenshots/main-menu.png)

### Skirmish setup

![Skirmish setup](docs/images/screenshots/skirmish-setup.png)

### Battle HUD

![Live battle HUD](docs/images/screenshots/battle-hud.png)

## Features

- Three asymmetric factions and nine commander doctrines.
- Eight battlefield biomes with continuous elevation, roads, bridges, water, resources, weather, and a day/night cycle.
- Combined-arms forces: infantry, tracked and wheeled vehicles, artillery, air defense, helicopters, fighters, bombers, drones, and naval craft.
- Build, repair, sell, and defend structures while managing supplies, fuel, materials, power, and population.
- AI skirmishes, 15 campaign missions, Commander Gauntlet, Combat School, replay playback, and local save/load.
- Tactical controls for box selection, formations, attack-move, patrol, guard, focus fire, minimap movement, and control groups.
- Integrated Windows launcher using WebView2.

## Factions

| Faction | Doctrine | Example forces |
|---|---|---|
| **Helios Defense Alliance** | Precision, air power, intelligence, and electronic warfare | Rifle squads, mobile interceptors, IFVs, MBTs, drones, strike aircraft |
| **Iron Pact Directorate** | Heavy armor, industry, artillery, and fortifications | Shock infantry, SHORAD, siege tanks, MLRS, artillery, gunships |
| **Meridian Liberation Front** | Mobility, stealth, salvage, and improvised weapons | Militia, technicals, tank hunters, mobile artillery, light helicopters |

## Controls

| Input | Action |
|---|---|
| Left click / drag | Select / box select |
| Shift + left click | Add to selection |
| Double-click a unit | Select visible units of the same type |
| Right click | Move, attack, gather, repair, or capture |
| A, then click | Attack-move |
| H / S / P / G | Hold / stop / patrol / guard |
| Ctrl + 1–9 / 1–9 | Assign / recall a control group |
| WASD / arrow keys / edge scroll | Pan camera |
| Mouse wheel | Zoom |
| Q / E or middle-mouse drag | Rotate / tilt camera |
| Space | Pause / resume |
| Escape | Cancel the current action / open the game menu |

## Download and run

### Windows executable

Download `Frontline-Iron-Horizon.exe` from the [latest GitHub release](https://github.com/johnlcstudios-alt/Frontline-Global-Dominion/releases/latest). The launcher requires the .NET 8 Desktop Runtime and Microsoft Edge WebView2 Runtime.

### Browser development build

Requirements: Node.js 20+, npm 10+, and a browser with WebGL2.

```bash
npm install
npm run dev
```

Build the production page with `npm run build`. Build the Windows executable on Windows with the .NET 8 SDK using `npm run build:exe`; it writes `release/Frontline-Iron-Horizon.exe`.

## Project layout

```text
assets/           Art direction and procedural asset manifest
desktop/          WebView2 Windows launcher source
docs/design/      Game design, architecture, installation, and test notes
docs/images/      Gameplay screenshots and original project artwork
scripts/          Build and browser capture tools
src/battlefield/  Runtime terrain, models, props, resources, and icons
src/engine/       Three.js renderer, combat effects, audio, and saves
src/data/         Factions, units, maps, commanders, and technology
src/sim/          Deterministic simulation, combat, economy, and AI
src/ui/           Boot, menus, HUD, map editor, and battle session
src/legacy_voxel/ Preserved legacy parser and mesher; not used at runtime
tests/            Gameplay and simulation checks
```

The game uses a deterministic 20 Hz simulation and supports local battle replays. Online multiplayer and unit transport are not implemented. The 3D art is authored procedurally in Three.js and has a grounded, stylized military look.

## License

This project is published under the MIT License in [`LICENSE`](LICENSE). Game content is original to this project.

<div align="center"><b>FRONTLINE: IRON HORIZON · A JohnLC OSS project</b></div>
