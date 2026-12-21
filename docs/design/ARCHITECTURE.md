# FRONTLINE: GLOBAL DOMINION — Technical Architecture

## 1. Engine Evaluation (Inspect First)
| Engine | Host Availability | Voxel RTS Fit | Decision |
|---|---|---|---|
| **Unity** | CLI shim only, no Editor installed under `C:\Program Files\Unity\Hub\Editor` | Strong, but unusable headless without Editor install | Rejected |
| **Godot 4** | Not installed in PATH | Strong, requires manual install | Rejected |
| **Unreal Engine 5** | Not installed | Heavy for stylized voxel RTS in this repo | Rejected |
| **Three.js + TypeScript + Vite (WebGL2)** | Node.js `v24.11.0`, npm `11.6.1`, Python `3.14.0`, XAMPP web host ready | Zero-install browser execution, direct control over greedy meshing, instancing, deterministic headless simulation, easy XAMPP/Apache deploy | **Selected** |

## 2. Core Principles
- **Headless Deterministic Simulation (`src/sim/Simulation.ts`):** All gameplay ticks run on a fixed timestep (`dt = 1/20s` sim tick, interpolated rendering at display refresh rate) using seeded Mulberry32 PRNG (`src/sim/rng.ts`). No DOM or Three.js dependencies live inside `src/sim/`.
- **Command-Log Architecture (Multiplayer & Replay Ready):** Player and AI actions serialize as discrete `SimCommand` objects stamped with tick numbers. Battle Replays simply record and replay those commands deterministically — laying the exact foundation for future WebSocket/WebRTC lockstep multiplayer.
- **Greedy Meshing + Baked AO (`src/voxel/greedyMesher.ts`):** Never creates one draw call per voxel. Terrain chunks (`16 × 16`) and every unit/building/prop sub-part compile into single greedy-meshed `BufferGeometry` meshes with vertex colors and per-vertex baked AO (`0–3`).
- **Instanced VFX & Props (`src/engine/ParticleSystem.ts`):** Pooled `InstancedMesh` cubes render explosions, smoke, fire, sparks, tracers, missile trails, weather particles (rain/snow/sand), and flying voxel debris in single draw calls.
- **Staggered Strategic AI (`src/sim/AIController.ts`):** Evaluates base building, economy, expansion, scouting, defense, counter-production, artillery/ability usage, and attack waves on staggered tick intervals. Difficulty scales decision quality (reaction cadence, counter-weighting, retreat/micro, target focus), not hidden resource cheating (except clearly documented Brutal economy mode toggle if requested).

## 3. Module Breakdown
- `src/types/` — Shared type contracts (`Unit`, `Building`, `Projectile`, `SimCommand`, `GameConfig`, `SaveData`, `ReplayData`).
- `src/data/` — Pure data definitions (palettes, 3 factions, 9 commanders, tech trees, 15 campaign missions, 8 biomes/maps).
- `src/voxel/` — MagicaVoxel `.vox` binary parser/writer, greedy mesher with baked vertex AO, part-rigged model compiler, chunked voxel terrain builder, 3D-to-2D voxel icon renderer.
- `src/engine/` — Three.js WebGL2 renderer & day/night/weather lighting, isometric camera controller, instanced voxel particle system, procedural Web Audio engine, persistent Save/Settings/Replay storage.
- `src/sim/` — Mulberry32 PRNG, A* grid pathfinding with elevation/water/bridge/building costs, fixed-timestep simulation core, commander AI.
- `src/ui/` — Boot sequence (splash → title → loading → attract mode → first-launch setup), full Main Menu, Tactical HUD, Voxel Map Editor, GameSession orchestrator.

## 4. Performance Strategy
1. **Greedy meshing** on all voxel terrain chunks and `.vox` models (cuts face count 60–85%).
2. **Chunked dirty updates** for terrain cratering and building destruction (only touched `16 × 16` chunks rebuild).
3. **InstancedMesh pooling** for voxel particles, tracers, debris, and weather (`2,500+` simultaneous cubes in 1–2 draw calls).
4. **Shared geometry cache** across identical faction unit/building variants and sub-parts.
5. **Spatial grid partitioning** inside `Simulation` for fast nearest-target / splash queries at large army counts.
6. **Staggered AI ticks** to prevent frame spikes.
