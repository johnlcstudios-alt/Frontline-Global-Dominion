<div align="center">

[FRONTLINE: GLOBAL DOMINION — Voxel RTS](docs/images/banner.webp)

# FRONTLINE: GLOBAL DOMINION

### A Voxel 3D Real-Time Strategy Game — Modern Military Warfare, Built Block by Block

**Build the base. Command the army. Blow it apart, voxel by voxel.**

[[Status](https://img.shields.io/badge/status-in--development-orange?style=for-the-badge)](#roadmap)
[[Genre](https://img.shields.io/badge/genre-Voxel%203D%20RTS-blue?style=for-the-badge)](#features)
[[Art](https://img.shields.io/badge/art-chunky%20voxel-green?style=for-the-badge)](#voxel-art-direction)
[[Factions](https://img.shields.io/badge/factions-3-red?style=for-the-badge)](#factions)
[[Commanders](https://img.shields.io/badge/commanders-9-purple?style=for-the-badge)](#commanders)

[Features](#features) • [Voxel Art](#voxel-art-direction) • [Factions](#factions) • [Commanders](#commanders) • [Modes](#game-modes) • [Getting Started](#getting-started) • [Roadmap](#roadmap)

</div>

> An original **voxel** RTS inspired by the depth of classic modern-warfare RTS design: base construction, asymmetric factions, commander doctrines, resource economies, combined-arms combat, and intelligent enemy commanders — every tank, building, tree, and explosion built from voxels. All factions, units, artwork, music, and narrative are original.

[Voxel gameplay — desert base and HUD](docs/images/gameplay-base.webp)

## About
Begin with a small voxel outpost. Establish your economy, expand, research, build an army of voxel infantry, vehicles, and aircraft, then defeat commanders who build, scout, adapt, and counter-attack.

| | |
|---|---|
| **Genre** | Voxel 3D RTS / Modern Military Warfare |
| **Perspective** | Elevated isometric tactical camera (pan/zoom/rotate/tilt) |
| **Visual Style** | Chunky voxel, flat-shaded, limited palette, voxel destruction |
| **Players** | Campaign & skirmish vs AI, multiplayer-ready architecture |

[Voxel urban battle](docs/images/battle-urban.webp)

## Features
- **Voxel everything** — destructible voxel terrain/buildings, voxel particles, voxel rubble
- **Base construction** — placement, construction animation (built up block-by-block), power, repair, destruction
- **3 asymmetric factions, 9 commander doctrines**
- **Combined arms** — infantry, vehicles, aircraft, drones, artillery, superweapons
- **Living battlefield** — animated voxel turrets/rotors, recoil, tracers, dynamic weather, day/night
- **Economy, tech trees, fog of war, radar, veterancy, formations**
- **Strategic AI**, campaign/skirmish/gauntlet, save/load, replays, multiplayer-ready


## Voxel Art Direction
- **Everything is voxel:** terrain, units, buildings, props, trees, projectiles, explosions, smoke, debris, clouds, water — built from cubes on a consistent voxel grid.
- **Chunky, readable silhouettes:** exaggerated proportions, strong faction colors, clear team-color voxels. Readable at max zoom-out.
- **Voxel scale:** define one master voxel unit (e.g. 0.25m infantry detail / 1m terrain block); document it and never mix scales arbitrarily.
- **Palette:** limited, curated per faction/biome; flat-shaded faces, baked AO / per-face shading, no photoreal textures. Detail comes from voxel placement, not texture maps.
- **Destruction is voxel-native:** buildings/units shed individual voxel chunks, collapse block-by-block, leave voxel rubble and craters. Damage = missing/scorched voxels.
- **Animation:** voxel models are rigged in parts (turret, barrel, rotor, limbs as voxel sub-models) — rotate/translate parts, squash-and-stretch lightly, never deform voxels.
- **VFX:** voxel particles for explosions, smoke, fire, dust, splashes, muzzle flash; tracers/missile trails as glowing voxel trails.
- **Tools/formats:** MagicaVoxel (.vox) as source, exported/converted to engine meshes with greedy meshing; keep .vox sources in repo. Alternatives: Goxel, Qubicle.
- **Performance:** greedy meshing, chunked terrain, instancing for repeated voxel props, merged static voxel meshes, LOD by voxel decimation. Never render one draw call per voxel.


## Factions
### 🔵 Helios Defense Alliance
[Helios](docs/images/faction-helios.webp)
*High-tech, air power, precision, intelligence.* Blue/white sleek voxel designs, glowing cyan accents. Units: Rifleman, Engineer, Anti-Armor, Recon, Spec Ops, MBT, IFV, Missile/EW vehicles, fighters, attack helicopter, bomber, drones. **Superweapon:** high-altitude precision strike.

### 🔴 Iron Pact Directorate
[Iron Pact](docs/images/faction-iron-pact.webp)
*Industry, heavy armor, artillery, fortifications.* Red/gunmetal bulky voxel designs. Units: Heavy infantry, Shock Troopers, Heavy MBT, Siege Tank, artillery, MLRS, APC, mobile AA, bomber, gunship. **Superweapon:** strategic artillery installation.

### 🟢 Meridian Liberation Front
[Meridian](docs/images/faction-meridian.webp)
*Asymmetry, mobility, guerrilla warfare.* Olive/tan improvised voxel designs, camo netting, jungle bases. Units: Militia, Saboteur, Demolition, Infiltrators, technicals, mobile artillery, light helicopter, drones. **Superweapon:** electromagnetic disruption system.

## Commanders
| Faction | Commander | Doctrine |
|---|---|---|
| Helios | Air Superiority / Tactical Systems / Expeditionary | Aviation / drones+EW / rapid combined arms |
| Iron Pact | Armored / Industrial / Strategic Artillery | Tanks / mass production / siege |
| Meridian | Guerrilla / Logistics / Special Ops | Stealth+ambush / cheap sustainment / sabotage |

Each: personality, exclusive voxel unit variants, upgrades, ability tree (recon, reinforcements, repair, air support, EW, bombardment), distinct AI.

## Game Modes
**Campaign** (3 storylines, 5+ missions each) · **Skirmish** (fully configurable, multi-AI/teams) · **Commander Gauntlet** (defeat all 9) · **Multiplayer-ready** (PvP/co-op/lobbies) · Survival, Sandbox, Training, Replay, Spectator, **Voxel Map Editor**

## Core Systems
<details><summary><b>🏗️ Base & Economy</b></summary>
HQ, Construction Yard, Barracks, Vehicle Factory, Hangar, Supply Depot, Refinery, Power Plant, Tech Center, Radar, Repair, Turrets, AA, Bunker, Superweapon. Supplies/fuel/materials/power; automated voxel supply trucks between fields and refineries.
</details>
<details><summary><b>⚔️ Combat & Weapons</b></summary>
Attack-move, guard, stances, patrol, focus fire, LOS, armor/damage types, counters. MGs, autocannons, tank cannons, guided/SAM missiles, artillery, rockets, bombs, EMP, incendiary — distinct voxel projectiles/VFX/audio per weapon.
</details>
<details><summary><b>🧠 AI / ✈️ Aircraft / 🌦️ Environment</b></summary>
Easy–Brutal AI (better decisions, not cheats). Voxel aircraft: takeoff, banking, strafing, rearming. Voxel biomes: desert, urban, jungle, snow, coastal, mountain; rain/snow/sandstorm/fog, day/night.
</details>


## Start-Up & Main Menu Screens
![Start-Up Screen](docs/images/startup-screen.webp)
*Start-up / title screen — studio splash, animated voxel backdrop, real loading bar, press any key.*

![Main Menu](docs/images/main-menu.webp)
*Main menu — Campaign, Skirmish, Commander Gauntlet, Multiplayer, Training, Settings, Exit over a live voxel base.*

Full specification (boot sequence, first-launch flow, attract mode, every menu path, accessibility) is in [`PROMPT.md` §14A](PROMPT.md).

## Controls
| Input | Action |
|---|---|
| LMB / Drag / Shift+LMB | Select / drag-select / add |
| RMB | Move / attack |
| A+LMB | Attack-move |
| Ctrl+1–9 / 1–9 | Control groups |
| WASD / wheel / MMB | Pan / zoom / rotate-tilt |

## Getting Started
> ⚠️ In development. Engine finalized after repo inspection (Unity/Godot/Unreal). Voxel pipeline: MagicaVoxel `.vox` → greedy-meshed engine meshes.
```bash
git clone https://github.com/<your-username>/frontline-global-dominion.git
cd frontline-global-dominion
# TODO: engine-specific run instructions
```

## Project Structure
```text
frontline-global-dominion/
├── docs/images/        # README voxel key art
├── docs/design/        # GDD, faction/unit specs, voxel style guide
├── src/                # gameplay, AI, simulation, UI, voxel meshing
├── assets/vox/         # .vox source models (units/buildings/props)
├── assets/meshes/      # exported greedy-meshed models
├── assets/audio/  assets/ui/
├── maps/  tests/  PROMPT.md  README.md
```

## Architecture
Modular: Game State, Voxel World/Chunks, Camera, Input, Selection, Commands, Pathfinding, Formations, Building, Production, Resources, Combat, Voxel Destruction, Animation, VFX, Factions/Commanders, Tech, Fog/Radar, AI, Missions, Audio, Multiplayer, Save/Load, UI. Performance: greedy meshing, chunking, instancing, pooling, LOD by voxel decimation, spatial partitioning.

Orchestration: `/reverse-engineer-anything` · `/agent-reach` (research) · `/create-game-assets` (voxel asset production)

## Roadmap
- [x] Phase 1 — Research, design, voxel style guide
- [ ] Phase 2 — Foundation: voxel terrain, camera, selection, movement
- [ ] Phase 3 — Base construction & economy
- [ ] Phase 4 — Combat foundation
- [ ] Phase 5 — All 3 factions
- [ ] Phase 6 — Abilities, tech, fog, AI, aircraft, superweapons, weather
- [ ] Phase 7 — Modes: skirmish/campaign/gauntlet/multiplayer
- [ ] Phase 8 — Voxel art/audio production pass
- [ ] Phase 9 — Testing & optimization
- [ ] Phase 10 — Polish

## Minimum Playable Release
1 playable + 1 AI faction, 1 voxel map, camera/selection/groups, infantry+vehicle production, economy, 6+ units (3+ vehicles), combat, voxel building destruction, basic abilities, AI, victory/defeat, pause/speed, save/load.

## Contributing
Fork → branch → modular code → no placeholder cubes as final assets (irony noted: finished assets *are* cubes, but designed voxel models, not grey boxes) → test before expanding → PR with what works/doesn't.

## Originality & IP
Genre reference only. No existing game's names, logos, units, art, music, maps, code, or assets are reproduced. Everything here is original.

## License
TBD — add `LICENSE` before public release.

---
<div align="center"><b>Establish the base. Command massive voxel armies. Watch it all come apart block by block.</b></div>
