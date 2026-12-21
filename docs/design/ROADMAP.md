# FRONTLINE: GLOBAL DOMINION — Roadmap & Honest Status

Status legend: `[x]` Implemented & verified in this build · `[~]` Implemented foundation / partial depth · `[ ]` Planned future work

## Version 1.0.0 release milestone
- [x] Configurable Skirmish battlefield scales from 96×96 to 160×160.
- [x] Scale outer resource fields and strategic relays with the selected battlefield.
- [x] Version metadata and player-facing build labels aligned to 1.0.0.

- [x] **Phase 1 — Research, Design & Voxel Style Guide**
  - GDD, Voxel Style Guide, Technical Architecture, Install Guide
  - Comparative analysis of C&C Generals: Zero Hour, StarCraft II, Supreme Commander, CoH, Wargame
- [x] **Phase 2 — Foundation: Voxel Terrain, Camera, Selection, Movement**
  - Real MagicaVoxel `.vox` binary parser/writer + generated `.vox` library in `assets/vox/`
  - Greedy mesher with baked per-vertex Ambient Occlusion (0–3)
  - Chunked voxel terrain across 8 biomes (elevation, roads, bridges, water, props, craters)
  - Smooth isometric camera (pan/zoom/rotate/tilt/edge scroll/minimap jump)
  - Drag/shift/double-click selection, control groups 1–9, A* pathfinding, 6 formations
- [x] **Phase 3 — Base Construction & Economy**
  - Placement preview & validation, block-by-block voxel construction animation
  - Full base structure set (HQ, Barracks, Vehicle Factory, Hangar, Power Plant, Supply Depot, Refinery, Tech Center, Radar, Repair Bay, Turret, AA Battery, Bunker, Superweapon)
  - 4-resource economy (Supplies, Fuel, Materials, Power) + automated supply trucks + resource depletion + salvage
  - Production queues, rally points, repair, power penalties
- [x] **Phase 4 — Combat Foundation**
  - Weapon/armor matrix (bullet, autocannon, cannon, AT rocket, missile, artillery, bomb, energy, EMP, incendiary)
  - Ballistic artillery arcs, guided missiles, glowing voxel tracers, muzzle flashes, voxel destruction & rubble
  - Attack-move, hold, stop, patrol, guard, focus-fire, veterancy (Regular/Veteran/Elite)
- [x] **Phase 5 — All 3 Factions & 9 Commanders**
  - Helios Defense Alliance, Iron Pact Directorate, Meridian Liberation Front
  - 9 commanders with unique doctrines, AI personalities, passive perks, and active ability trees
  - Distinct per-faction tech trees with visual voxel upgrades
- [x] **Phase 6 — Advanced Systems**
  - Fog of war (unexplored/explored/visible), radar contacts, stealth & detection
  - Aircraft (fighters, strike aircraft, helicopters, bombers, recon drones) with rotors/banking/strafing
  - Per-faction Superweapons (Aegis Orbital Lens, Krakatoa Siege Battery, Blackout Pulse Array) with charge, alerts, firing animation, countermeasures
  - Dynamic weather (clear, rain, snow, sandstorm, fog) & day/night cycle
  - Staggered strategic AI (Easy/Normal/Hard/Brutal)
- [x] **Phase 7 — Start-Up, Main Menu & Game Modes**
  - Full Boot/Splash/Title sequence with live 3D voxel battlefield, real async voxel loading bar, first-launch settings, idle attract mode
  - Full Main Menu (Continue, Campaign 15 missions, Skirmish, 9-Commander Gauntlet, Multiplayer lobby architecture, Training, Battle Replay, Voxel Map Editor, Save/Load, Settings, Credits, Exit)
  - Campaign rescue missions require securing all evacuation points; escort missions require convoy survival; Combat School tracks actual player actions
  - Match debrief reports score, kills, losses, survivors, structures, strategic points, and battle time
- [x] **Phase 7.5 — Tactical Readability & Mission Completion**
  - Infantry receive 28% damage reduction beside voxel cover and friendly structures
  - Fixed Domination hold timing to 20 simulated seconds; regression coverage verifies the boundary
- [~] **Phase 8 — Voxel Art & Audio Production Pass**
  - 122 reproducible MagicaVoxel v150 source models across faction-specific infantry/vehicle/aircraft/building families and environment props
  - Manifest-driven binary validation; part-rigged runtime meshes, baked voxel UI portraits, and procedural Web Audio SFX/music/radio synth
  - Remaining: Hand-authored MagicaVoxel artist detailing pass & recorded human voice acting
- [x] **Phase 9 — Testing & Optimization**
  - Vitest automated test suite verifying `.vox` format, greedy meshing + AO, determinism, combat math, terrain cover, economy, AI, save/load, campaign objectives, full match end-to-end
  - TypeScript strict compilation & Vite production build
- [ ] **Phase 10 — Networked Multiplayer Backend**
  - Simulation is deterministic command-log based and ready for lockstep sync; live dedicated signaling/relay server is not yet hosted (honestly labeled offline in Multiplayer lobby).
