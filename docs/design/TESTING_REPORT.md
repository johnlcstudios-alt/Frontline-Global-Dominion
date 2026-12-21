# Testing & Verification Report

## Date
2026-12-22

## Version 1.0.0 Update
- Skirmish offers 96, 128, 144, and 160 tile battlefield scales.
- Custom sizes are clamped to the supported 96–160 tile range; map objectives scale with the map.
- Reproducible `.vox` generation, gameplay tests, typecheck, production bundle, and Windows publish are run for this milestone.

## Automated Verification Summary
| Check | Command | Result |
|---|---|---|
| TypeScript Strict Typecheck | `npm run typecheck` | **PASS** (0 errors) |
| Production Bundle | `npm run build` | **PASS** (TypeScript check and Vite production build completed) |
| Automated Test Suite | `npm test` | **PASS** (3 test files, 26/26 tests passed) |
| `.vox` Library Generation | `npm run vox` | **PASS** (122 original MagicaVoxel v150 `.vox` files + `manifest.json`) |
| Windows Launcher | `dotnet publish desktop/FrontlineLauncher.csproj -c Release -o release` | **PASS** (single-file Windows launcher published; existing WindowsBase reference conflict warning) |

### Bundle Output (`dist/`)
- `dist/index.html`: `1.02 kB` (gzip `0.54 kB`)
- `dist/assets/index-RT2hYKHW.css`: `19.43 kB` (gzip `4.79 kB`)
- `dist/assets/index-Cz19mWIj.js`: `258.86 kB` (gzip `75.64 kB`)
- `dist/assets/three-B_fiiGNb.js`: `471.41 kB` (gzip `117.69 kB`)

### Test Coverage (`tests/`)
1. **MagicaVoxel `.vox` binary pipeline:** Verifies the v2 manifest includes 100+ role-specific assets, parses every `.vox` source from disk, and asserts voxel counts and bounds match.
2. **`.vox` binary roundtrip:** `writeVoxBuffer()` → `parseVoxBuffer()` preserves exact voxel coordinates and palette indices.
3. **Greedy meshing + baked AO:** Confirms uniform `8×4×8` solid voxel grid merges into exactly `6` quads (dramatically below naive face count).
4. **Faction / Commander / Campaign data integrity:** Asserts 3 factions (`helios`, `iron_pact`, `meridian`), 9 commanders, 15 campaign missions, and proper weapon/armor counter math (`at_rocket > bullet` vs heavy, `missile > cannon` vs air).
5. **Deterministic simulation:** Runs two parallel `Simulation` instances for 60 ticks with identical seed and asserts identical economy & unit state.
6. **Core gameplay loop & save/load:** Validates building placement check, construction command, `serialize()`/`deserialize()` roundtrip, and `winnerTeam` victory detection when enemy HQ is destroyed.
7. **Map scaling & challenge tuning:** Confirms all authored maps are at least 96×96, map-specific simulation terrain reaches 112×112, and Easy/Normal AI reacts more slowly and coordinates smaller waves than higher difficulties.
8. **Expanded vehicle roster:** Checks Helios mobile SAM, Iron Pact short-range air defence, and Meridian stealth ATGM unit specifications and weapon roles.
9. **Skirmish accessibility and upgrades:** Checks difficulty damage multipliers, unlimited economy purchases/population/power, defense upgrade installation, and upgrade persistence in save/load.
10. **Browser screenshot flow:** Microsoft Edge headless ran the boot-to-menu flow, opened skirmish setup, launched an unlimited-economy match, queued a unit, and captured 1600×900 screenshots in `docs/images/screenshots/`.
11. **Version 1.0 battlefield scale:** Checks custom map sizing, supported-size clamping, and proportional strategic objective placement.

## Honest Limitations & Known Gaps
- **Hardware visual performance:** Core screens were rendered and visually checked in headless Edge at 1600×900. Frame rate on end-user GPUs and camera feel still need testing on target hardware.
- **Networked Multiplayer Relay:** Core simulation is deterministic (`20Hz` fixed timestep, Mulberry32 PRNG, `SimCommand` log) and replay-verified, but no live signaling/relay server is deployed yet — the Multiplayer lobby honestly displays `OFFLINE` instead of faking PvP with local AI.
- **Asset & Audio Craft Depth:** The 122 `.vox` sources and part-rigged runtime meshes are authored from original voxel forms, and audio uses synthesized Web Audio SFX, radio chirps, and dynamic music. Hand-detailing in an external voxel editor and recorded human voice lines remain future polish items.
- **Unit Voxel Model Loader:** Runtime `modelBuilder.ts` currently builds part-rigged voxel meshes procedurally with `buildGreedyVoxelMesh` while `assets/vox/*.vox` are loaded/validated via `voxParser.ts` and `voxToGeometry()` is ready for direct `.vox` part imports.
