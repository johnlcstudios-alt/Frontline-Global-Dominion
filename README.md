<div align="center">

![FRONTLINE: GLOBAL DOMINION — voxel battlefield](docs/images/banner.webp)

# FRONTLINE: GLOBAL DOMINION

### A modern military voxel real-time strategy game by **JohnLC OSS**

Build a base, command combined-arms forces, and fight across block-built battlefields.

[![Version](https://img.shields.io/badge/version-1.3.0-159ee8?style=for-the-badge)](#download-and-run)
[![Factions](https://img.shields.io/badge/factions-3-bc343f?style=for-the-badge)](#factions)
[![Commanders](https://img.shields.io/badge/commanders-9-7049ae?style=for-the-badge)](#commanders)
[![Voxel sources](https://img.shields.io/badge/voxel%20sources-128-459c65?style=for-the-badge)](#voxel-pipeline)

[Screenshots](#screenshots) · [Features](#features) · [Controls](#controls) · [Build from source](#build-from-source) · [Known limits](#known-limitations)

</div>

FRONTLINE: GLOBAL DOMINION is an original 3D RTS made with TypeScript, Three.js, and WebGL2. It combines faction-specific armies, base construction, resource and power management, research, tactical combat, AI skirmishes, and a live voxel battlefield. **JohnLC OSS** is the studio brand; factions, commanders, models, maps, music, and story content are original to this project.

## Screenshots

These screenshots were captured from the running game in Microsoft Edge at 1600×900.

### Main menu

![Main menu running in the game](docs/images/screenshots/main-menu.png)

### Skirmish setup

![Skirmish setup with difficulty, map size, and unlimited-economy controls](docs/images/screenshots/skirmish-setup.png)

### Battle HUD

![Live battle HUD showing unlimited resources, build categories, and production status](docs/images/screenshots/battle-hud.png)

## Features

- **Three asymmetric factions** with nine commander doctrines and distinct unit, building, weapon, and technology rosters.
- **Twelve voxel maps**, including four XXXL naval maps from 192×192 to 256×256, with terrain elevation, strategic points, resource nodes, roads, rivers, bridges, biome props, weather, and day/night lighting.
- **Seven battlefield scales** in Skirmish: Classic 96×96, Large 128×128, Huge 144×144, Frontier 160×160, XXXL 192×192, XXXL+ 224×224, and XXXL MAX 256×256. Resource fields and the outer strategic objectives scale with the selected map.
- **Naval warfare:** every faction has a fast gunboat and a heavy warship, built at the factory, with anti-ship missiles, deck cannons, and shore bombardment.
- **Build anywhere:** place structures on any free land tile, not only near your existing base.
- **Base construction and economy:** place, build, repair, sell, and defend structures; manage supplies, fuel, materials, power, and population.
- **Combined-arms combat:** infantry, tanks, IFVs, artillery, mobile air defence, helicopters, fighters, bombers, drones, missiles, ballistic shells, EMP, and superweapons.
- **Skirmish difficulty options:** Easy and Normal AI react and attack more slowly. The player also deals 1.6× damage to Easy enemies and 1.3× to Normal enemies in skirmishes.
- **Unlimited economy option:** free player construction, training, research, repairs, upgrades, and abilities; no player population limit and no player power brownouts. The AI economy stays standard.
- **Defense upgrades:** Reinforced Bastion increases a defensive structure’s health by 40%; Fire Control Array increases damage and range by 20% and reduces reload time by 10%.
- **Production overview:** a persistent HUD list tracks every friendly structure under construction and every unit in a production queue. Select a row to focus its production building.
- **Building categories:** filter Command, Production, Economy, Defense, Support, or Strategic structures in the build panel.
- **Tactical controls:** box selection, formations, attack-move, patrol, guard, hold, focus fire, minimap movement, and control groups 1–9.
- **Fullscreen setting:** play windowed or fullscreen; the desktop launcher follows the in-game setting and Esc leaves fullscreen.
- **Voxel map editor:** sculpt elevation, paint water, roads, bridges, and grass, set biome, map size, faction, and difficulty, undo edits, and save, load, or export custom maps as JSON.
- **Other modes and tools:** 15 campaign missions, Commander Gauntlet, Combat School, replay playback, and local save/load.
- **Live voxel presentation:** chunked terrain, greedy-meshed voxel geometry, part-based unit animation, projectiles, particles, destruction, fog of war, and synthesized audio.

## Screenshots and key art

The screenshots above show the current running build. Additional faction and battlefield artwork is available below.

| Helios Defense Alliance | Iron Pact Directorate | Meridian Liberation Front |
|---|---|---|
| ![Helios voxel faction art](docs/images/faction-helios.webp) | ![Iron Pact voxel faction art](docs/images/faction-iron-pact.webp) | ![Meridian voxel faction art](docs/images/faction-meridian.webp) |

![Voxel urban battlefield artwork](docs/images/battle-urban.webp)

## Factions

| Faction | Doctrine | Example units |
|---|---|---|
| **Helios Defense Alliance** | Precision, air power, intelligence, and electronic warfare | Rifle squads, Skyguard mobile interceptor, IFV, MBT, drone, strike aircraft |
| **Iron Pact Directorate** | Heavy armor, industry, artillery, and fortifications | Shock infantry, Palisade SHORAD, siege tank, MLRS, artillery, gunship |
| **Meridian Liberation Front** | Mobility, stealth, salvage, and improvised weapons | Militia, technical, Dustcat tank-hunter, mobile artillery, light helicopter |

## Commanders

Each faction has three doctrine commanders. Helios fields Air Superiority, Tactical Systems, and Expeditionary; Iron Pact fields Armored, Industrial, and Strategic Artillery; Meridian fields Guerrilla, Logistics, and Special Ops. Commanders have individual AI weights, bonuses, and unlockable abilities.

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

Download `Frontline-Global-Dominion.exe` from the [latest GitHub release](https://github.com/johnlcstudios-alt/Frontline-Global-Dominion/releases/latest). The launcher needs the .NET 8 Desktop Runtime and Microsoft Edge WebView2 Runtime. Windows 11 usually includes WebView2.

### Browser development build

Requirements: Node.js 20+, npm 10+, and a browser with WebGL2.

```bash
npm install
npm run dev
```

For a production website build:

```bash
npm run build
npm run preview
```

### Build the Windows executable

On Windows with the .NET 8 SDK installed:

```bash
npm run build:exe
```

The standalone launcher is written to `release/Frontline-Global-Dominion.exe`.

### Tests and voxel sources

```bash
npm test
npm run typecheck
npm run vox
```

The `.vox` generator writes 128 MagicaVoxel v150 source models and refreshes `assets/vox/manifest.json`. The screenshot capture helper uses Microsoft Edge and the local Vite server:

```bash
npm run dev
npm run screenshots
```

## Project layout

```text
assets/vox/       Original faction and environment MagicaVoxel sources
desktop/          WebView2 Windows launcher source
docs/design/      Game design, architecture, installation, and test notes
docs/images/      Screenshots and faction/battlefield artwork
scripts/          Voxel asset and screenshot generation tools
src/data/         Factions, units, maps, commanders, and technology
src/sim/          Deterministic simulation, combat, economy, and AI
src/ui/           Boot, menus, HUD, map editor, and battle session
src/voxel/        Parsing, greedy meshing, terrain, and runtime models
tests/            Gameplay, simulation, and voxel asset checks
```

## Technical notes

Matches use a deterministic 20 Hz simulation. Static voxel geometry is greedily meshed and terrain is split into chunks. Unit rigs animate grouped voxel meshes such as turrets, barrels, legs, and rotors; rendering does not create a draw call for every source voxel. The simulation command log supports deterministic battle replay and a future multiplayer transport layer.

## Known limitations

- Online multiplayer is offline; there is no lobby service or network transport.
- Unit transport capacity and boarding are not simulated.
- The current interface language is English.
- The MagicaVoxel files are original procedural source assets; detailed external artist passes and recorded voice performances are not included.

## License and originality

This project is published under the MIT License in [`LICENSE`](LICENSE). Game content is original and does not reproduce another game’s art, code, map, music, names, or dialogue.

---

<div align="center"><b>FRONTLINE: GLOBAL DOMINION · A JohnLC OSS project</b></div>
