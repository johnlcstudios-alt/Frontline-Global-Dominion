# Advanced Systems Assessment — Iron Horizon

Iron Horizon keeps its grounded brick-built miniature identity and continuous battlefield. Its fixed-step simulation and command-log replay remain authoritative; camera and unit motion additions below affect presentation only.

## Changes in this pass

- `src/engine/CameraController.ts`: wheel zoom and event focus ease exponentially toward the requested distance. `setDistance(..., true)` restores saved camera distance exactly. Cost is one scalar interpolation per frame.
- `src/ui/GameSession.ts`: moving non-flying vehicles get restrained suspension motion from existing `animPhase` and velocity, with slight visual lean at critical damage. Simulation state and replay command behavior are unchanged.

## Capability matrix

| Area | Existing implementation / integration | Limitation or performance note |
|---|---|---|
| SSAO/GTAO, color grading, volumetric clouds/god rays | ACES tone mapping, PMREM environment fill, biome/time/weather fog, cloud layer, PCF soft shadows | No post-processing composer or AO depth pass. Volumetric cloud, cloud-shadow, and god-ray passes are deferred to avoid multiple full-screen passes. |
| Water, shoreline, vegetation, night vision | Biome water and continuous terrain, day/night lighting, weather particles, low-poly biome vegetation | No shoreline foam, wind animation, thermal/night-vision mode, or dynamic water shader/reflection pass. Current water remains deliberately lightweight. |
| Fine geometry / normal mapping / AA / shadow stability | Rounded layered unit/building meshes, generated ground and faction paint textures, PBR materials, anti-aliasing outside Low, PCF shadows | No temporal AA, normal-map set, or stabilized cascaded shadow maps. Geometry remains low-poly to preserve the miniature silhouette. |
| Infantry and vehicles | Infantry limb swing; heading, turn/bank, turret tracking, recoil, rotor spin, damage feedback; new vehicle suspension response | No skeletal rig, articulated wheel/track meshes, landing gear, or naval buoyancy. Existing model groups remain inexpensive and readable. |
| Combat and damage | Event-driven muzzle/impact/explosion/smoke/debris, progressive building damage/collapse, persistent crater geometry and chunk rebuilds | No persistent tracks/footprints, deformable mud/snow, fire propagation, or generic surface decal system. |
| Audio | Synthesized Web Audio, faction-specific radio pitch acknowledgements, adaptive menu/base/combat/victory/defeat music, independent volume controls | No positional panning/attenuation, occlusion, Doppler, recorded voice lines, or location ambience. Spatial voice/audio needs an authored mix and source budget. |
| Tactical intelligence | Fixed-step simulation/replays, line-of-sight fog, infantry cover, formations, A* pathfinding, adaptive faction AI, supply hauling, veterancy and tactical UI | No morale/suppression, detailed obstacle avoidance, reconnaissance intelligence network, or convoy threat replanning. These need simulation, balancing, and replay-state changes. |
| Camera and presentation | Isometric pan/orbit/zoom, focus, shake, minimap and overlays, replay theater, match statistics; zoom is now eased | No replay director, spectator free camera, or photo mode. Camera focus can be called by events without forcing cinematic movement. |
| Quality fallbacks | Low–Ultra pixel ratio/shadow/particle profiles, instanced effects and cached geometry/materials | No custom effect toggles or reflection/AO profiles because those systems are not present. |

## Verification

The production build and project-local gameplay tests are the checks for this pass. Full visual verification needs a WebGL-capable browser and target GPU. No performance numbers are claimed without runtime profiling.
