# Rendering Enhancement Notes — Iron Horizon

Iron Horizon retains its grounded brick-built military presentation: smooth painted silhouettes, layered armor, construction studs, and a more continuous battlefield than Global Dominion. Its Three.js/WebGL2 renderer already uses standard materials, a PMREM environment fill, generated ground grain, soft directional shadows, weather/daylight fog, continuous chunked terrain, and pooled combat VFX.

## Implemented

- Continuous terrain tiles now receive a deterministic, low-amplitude brightness variation from world tile coordinates. The variation is stable across rebuilds and applies to ground, roads, concrete, bridge, crater, and water colors without introducing a repeating checker pattern.
- Existing generated terrain grain and PBR standard material remain in use. Vehicle/building painted materials retain their separate roughness/metalness treatment and environment-map response.
- Existing crater geometry, chunk rebuilds, progressive destruction feedback, and pooled explosion, smoke, debris, weather, EMP, muzzle, and beam effects remain connected to gameplay events.

## Technique evaluation and limits

| Technique | Treatment |
|---|---|
| Procedural textures / tile variation | Generated biome ground grain plus deterministic tile brightness variation. Faction paint uses a separate generated weathered texture. |
| Peeling paint / interior mapping | Paint wear is represented by generated fine marks and worn patches. Full interior mapping is not used because current buildings are miniature gameplay silhouettes without window facades. |
| Displacement / splatting | Continuous elevation and crater geometry provide real surface form; biome, road, concrete, bridge, water, and crater colors are blended/baked into terrain vertices. No shader displacement pass is used. |
| Alpha masks / decals | Existing foliage is opaque stylized geometry and battle damage is terrain geometry/particles. There is no general decal projector or alpha-tested foliage atlas. |
| PBR / shadows / atmosphere / emissive | Standard vehicle and building materials, PMREM fill, soft directional shadows, biome/weather/day-night fog, and faction equipment glow are present. |
| Caustics / planar reflections | Not implemented: no water-specific reflection pass exists and a map-wide planar target is costly. The existing translucent water remains lightweight. |
| Bioluminescence | Not added; no appropriate established setting use case. |
| LOD / culling / scalable settings | Terrain chunking, cached geometry/materials, instanced VFX, and Low–Ultra quality controls are present. No Custom profile exists. |

## Compatibility and performance

Tile variation is CPU-baked while each terrain chunk is built, so it adds no runtime shader or draw-call cost. It creates no extra vertices beyond the existing four vertices per terrain tile. Runtime GPU/CPU profiling still depends on target hardware; automated builds and project tests are the available verification in this workspace.
