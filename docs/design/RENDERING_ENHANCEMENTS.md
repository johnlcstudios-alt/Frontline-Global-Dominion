# Rendering Enhancement Notes — Global Dominion

Global Dominion keeps its block-built modern military identity. Its WebGL2 renderer uses Three.js, greedy-meshed voxel terrain, baked vertex AO, an instanced particle pool, biome lighting, weather fog, and a day/night cycle.

## Implemented

- Voxel units, buildings, props, and terrain now use a shared `MeshStandardMaterial` path with vertex colors, flat shading, restrained nonmetallic response, and rough surface defaults. Terrain stays fully rough; painted units and structures get modest metallic response.
- Water uses a roughness-controlled standard material, retaining its existing biome color and transparency while responding to the sun consistently with the rest of the scene.
- Existing biome/time/weather fog and sun colors remain the atmospheric perspective system. PCF soft shadows, quality-scaled shadow maps, and pooled instanced explosions, smoke, weather, debris, and muzzle effects remain the scalable lighting/VFX foundation.
- Terrain damage already lowers terrain and rebuilds only the affected 16×16 greedy chunk. Battle events already produce explosion/debris/smoke feedback.

## Technique evaluation and limits

| Technique | Treatment |
|---|---|
| Procedural textures / tile variation | Voxel palettes and baked AO remain the material language. No per-tile random colors were added because they prevent greedy faces from merging and inflate geometry. |
| Peeling paint / interior mapping | Not suitable for the deliberately low-detail voxel asset pipeline; adding window interiors or surface microdetail would conflict with authored silhouettes. |
| Displacement / splatting | Existing height/crater data changes terrain geometry and biome/tile palette. GPU displacement and layered splat maps would add cost and break the current chunk rebuild path. |
| Alpha masks / decals | No general projection/decal renderer exists. Combat craters are real terrain changes; transient marks remain particle effects. |
| PBR / shadows / atmosphere / emissive | Shared standard voxel material, soft directional shadows, time/weather fog and existing emissive markers are used. |
| Caustics / planar reflections | Not added: water is a stylized translucent voxel surface and the renderer has no reflection pass. Environment probes or planar targets would be costly for large maps. |
| Bioluminescence | Not added; no established world use case in this grounded setting. |
| LOD / culling / scalable settings | Greedy chunk meshing, shared geometry/material caches, instancing, frustum-aware scene rendering, and Low–Ultra settings remain in place. No Custom profile exists. |

## Compatibility and performance

The material change preserves vertex colors and existing geometry interfaces. It adds standard-material lighting work to voxel draws but does not add textures, passes, or draw calls. Browser GPU timing and large-army profiling require runtime capture on target hardware; automated build and project tests are the available verification in this workspace.
