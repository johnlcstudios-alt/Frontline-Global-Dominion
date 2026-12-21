# FRONTLINE: GLOBAL DOMINION — Redesign Research

Research date: 2026-12-21

## Design decisions

- **Keep strategic zoom continuous.** Supreme Commander’s manual describes issuing commands from both close and satellite views, and queued waypoints. Frontline keeps one camera space and its command queues, with the minimap and strategic zoom serving planning instead of hiding a second mode.
- **Make silhouettes and team identity carry the read.** Blizzard’s StarCraft II map guidance puts unit readability first and recommends limiting the palette. Frontline uses three faction value structures, bright team accents, limited biome palettes, readable selection rings, and high contrast state indicators.
- **Keep lockstep as an architecture target, not a shipping claim.** Deterministic lockstep can reduce network traffic by sharing player input, but every peer must process the same commands in the same order and state checksums are needed to catch divergence. Frontline’s fixed-step command log is a foundation only; multiplayer still needs transport, authority, synchronization, checksums, reconnection, and abuse handling.
- **Use chunked greedy meshing with baked AO for static voxel surfaces.** This is a good fit for the game’s block art and allows local rebuilds after terrain edits. Repeated visual effects remain instanced and transient rather than entering terrain meshes.
- **Keep asymmetric counters legible.** Unit strengths and weaknesses are described by weapon class and visible role. The game should let positioning, cover, target priority, and timing alter a counter outcome so counters remain actionable rather than absolute.

## Source notes

- Max Slater, [Exile: Voxel Rendering Pipeline](https://engineered.at/articles/exile-voxel-rendering-pipeline) — chunked greedy mesh, face merging, and baked voxel AO tradeoffs.
- [Supreme Commander PC Manual](https://manuals.thqnordic.com/SupremeCommander/SupremeCommander_PC_Manual_EN.pdf) — strategic zoom, shift-queued commands, and command affordances.
- Blizzard, [StarCraft II Mapmaking: Best Practices in Art and Performance](https://news.blizzard.com/en-gb/article/20097658/mapmaking-best-practices-in-art-and-performance) — palette restraint, lighting, and unit readability.
- David Salz, [Deterministic Simulation](https://media.gdcvault.com/gdceurope2016/presentations/Salz_David_Deterministic_Simulation.pdf) — lockstep simulation and synchronized input constraints.
- Tundra Games, [Deterministic lockstep and desynchronization](https://www.tundragames.com/page/2/) — checksums and the practical cost of desync debugging.

These are design references only. Frontline’s faction names, models, maps, mechanics, missions, sounds, and UI remain original.

## Rebuild order

1. Keep a complete playable skirmish loop as the integration gate.
2. Rebuild the voxel source library and runtime models from one manifest and one palette/scale definition.
3. Extend campaign missions, tutorial, and faction/commander presentation on top of shared simulation rules.
4. Add combat depth only when units can communicate its result visually and in the HUD.
5. Package and validate the Windows launcher only after the browser build passes the same simulation checks.

## Current production boundary

The project uses a 1m terrain cell and 0.25m detail voxel. Runtime models are greedy-meshed rigid parts; the MagicaVoxel source library is separate from the runtime builders and is being brought into a shared manifest. This rebuild does not claim network multiplayer, recorded voice acting, hand-authored external `.vox` editing, or dedicated server infrastructure.
