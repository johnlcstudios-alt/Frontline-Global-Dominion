# Archived voxel style guide (pre-2.0)

This document describes the retired art pipeline and is preserved for historical reference. It is not the current art direction for FRONTLINE: IRON HORIZON.

## 1. Master Voxel Scale (Immutable Rule)
- **Terrain Voxel Unit (`T`):** `1.0 meter` (1 terrain cell = `1 × 1` world unit on X/Z, height quantized in `0.5m` elevation steps).
- **Detail / Model Voxel Unit (`V`):** `0.25 meter` (`4` detail voxels = `1` terrain cell).
- **Prop / Rubble Voxel Unit:** Derived directly from `V` (`0.25m`–`0.5m`).
- **Rule:** Never arbitrarily scale individual cubes outside the `0.25m` / `0.5m` / `1.0m` harmonic grid.

## 2. Silhouette & Readability
- Exaggerate turret barrels, antenna masts, radar dishes, rotor blades, and shoulder silhouettes so every unit class reads clearly at maximum isometric zoom-out.
- Maintain a **3-value rule** on every model: primary faction hull color, dark structural frame/treads, and bright team-color/emissive accent strip.
- Every unit carries a ground selection ring, team-tinted health bar (shown on damage or selection), and veterancy chevron pips (Regular / Veteran / Elite).

## 3. Curated Palettes
### Faction A — Helios Defense Alliance
- Hull White: `#e8eef5` · Armor Light: `#c8d6e5` · Faction Blue: `#1e6de8` · Deep Navy: `#162d50` · Cyan Glow: `#2ef2ff` · Dark Metal: `#3a4756`

### Faction B — Iron Pact Directorate
- Gunmetal: `#3b3f46` · Dark Steel: `#25282e` · Armor Slate: `#555c66` · Crimson Red: `#d92b3a` · Dark Red: `#8c1824` · Furnace Amber: `#ff8c2b`

### Faction C — Meridian Liberation Front
- Olive Drab: `#5e6e3f` · Camo Green: `#43502b` · Desert Tan: `#bfa574` · Rust Accent: `#b86b35` · Dark Canvas: `#363329` · Brass Glow: `#f0c44d`

### Biome Terrain Palettes (8 Biomes)
1. **Desert** (sand, sandstone cliff, dune, dry scrub, oasis water)
2. **Urban** (asphalt, concrete slab, sidewalk, plaza stone, fountain water)
3. **Industrial** (dark concrete, hazard yellow stripe, rust soil, slag pool)
4. **Mountain** (alpine grass, slate rock, basalt cliff, glacial snow cap)
5. **Jungle / Forest** (lush moss, dark loam, muddy trail, river turquoise)
6. **Coastal** (wet sand, beach gold, grass terrace, deep/shallow ocean)
7. **Snow** (fresh snow, ice blue, frozen slate, frost pine)
8. **Island** (coral sand, volcanic rock, tropical green, lagoon cyan)

## 4. Shading & Baked Vertex Ambient Occlusion
- **No photoreal textures.** Pure flat-shaded voxel faces with vertex color shading.
- **Per-vertex AO (`0–3`):** Each corner of an exposed voxel face checks its 3 neighboring coplanar voxels (side1, side2, diagonal corner). Occlusion levels map to multipliers `[1.00, 0.82, 0.65, 0.48]`, giving crisp readable creases inside greedy-meshed geometry at zero runtime SSAO cost.
- **Greedy Meshing Constraint:** Coplanar adjacent faces merge into larger quads **only** when their color AND packed vertex AO tuple match, preserving exact AO creases while cutting triangle count by 60–85%.

## 5. Part-Rigged Voxel Animation
Models are split into rigid voxel sub-meshes pivoted cleanly at mechanical joints — **never deform voxels**:
- **Infantry:** `body`, `head`, `leftLeg`, `rightLeg`, `weaponArm` (walk swing, recoil kick, crouch, death tumble).
- **Vehicles:** `hull`, `turret`, `barrel` (independent turret yaw, recoil kickback, subtle pitch/bob).
- **Helicopters:** `hull`, `mainRotor`, `tailRotor` (continuous rotor spin, velocity banking, hover bob, crash spin).
- **Fixed-Wing Aircraft:** `fuselage` (takeoff climb, banking turns, afterburner voxel trail, crash).
- **Buildings:** `base` (block-by-block height clip during construction, rotating `turret`/`radarDish`, voxel loss + scorching at <70% and <35% HP, collapse into bouncing voxel debris + persistent rubble).

## 6. `.vox` Pipeline
- 122 source models cover seven infantry roles, twelve ground-vehicle roles, five aircraft roles, fourteen building roles, and eight environment props for the three faction palettes.
- Source models live in `assets/vox/<faction>/<model>.vox` in real **MagicaVoxel v150 binary format** (`VOX `, `MAIN`, `SIZE`, `XYZI`, `RGBA`).
- Generated reproducibly by `scripts/generate_vox_library.mjs` and documented in `assets/vox/manifest.json`.
- Every manifest entry records faction, gameplay category, scale, dimensions, voxel count, source, original-IP provenance, and technical validation status. Build tests parse every shipped `.vox` and check its manifest data.
- Unit silhouettes use role-specific weapons, sensors, armor massing, vehicle profiles, and aircraft wings/rotors; building silhouettes use faction colors and functional shapes rather than unstyled grey primitives.
- Parsed directly at runtime by `src/voxel/voxParser.ts` and greedy-meshed by `src/voxel/greedyMesher.ts`.
