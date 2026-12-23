# Advanced Systems Assessment — Global Dominion

This project is a stylized voxel RTS on Three.js/WebGL2 with a fixed-step deterministic simulation. Visual animation stays in `GameSession`; authoritative orders and combat stay in `Simulation`, preserving saved replay command behavior.

## Changes in this pass

- `src/engine/CameraController.ts`: wheel zoom and event focus now ease exponentially toward the requested distance. `setDistance(..., true)` restores saved camera distance exactly. Cost is one scalar interpolation per frame.
- `src/ui/GameSession.ts`: moving non-flying vehicles get low-amplitude suspension motion driven by the simulation's existing deterministic `animPhase` and velocity. Critically damaged vehicles get a slight visual lean. No simulation fields, physics, or replay commands change.

## Capability matrix

| Area | Existing implementation / integration | Limitation or performance note |
|---|---|---|
| SSAO/GTAO, color grading, volumetric clouds/god rays | ACES tone mapping, biome/time/weather fog, directional/hemisphere lighting, voxel clouds, PCF soft shadows | No post-processing composer or depth-texture AO pass. Extra full-screen passes are deferred; clouds have no cloud-shadow or volumetric pass. |
| Water, shoreline, vegetation, night vision | Biome-colored translucent water, weather particles, biome props and day/night lighting | No shore foam, wind-bent vegetation, thermal/night-vision view, or high-frequency water shader. Planar/volumetric passes would be expensive and depart from voxel art. |
| Fine geometry / normal mapping / AA / shadow stability | Greedy voxel geometry, baked vertex AO, anti-aliased WebGL renderer outside Low, PCF soft shadow maps scaled by preset | Normal maps and microgeometry are intentionally limited by voxel silhouettes; no temporal AA or stabilized cascaded shadows. |
| Infantry and vehicles | Rendered limb swing, heading, turret tracking, recoil, aircraft bank/rotors, damage bars; new ground-vehicle suspension response | No bone skeleton, wheel rigs, track belts, landing gear, or naval buoyancy simulation. Model parts remain lightweight grouped meshes. |
| Combat and damage | Context combat events drive muzzle flashes, impacts, explosions, EMP rings, smoke, rubble, building collapse, and terrain craters | No persistent tire/footprint decals, fire spread, deformable mud/snow, or general decal projector. Crater terrain is persistent geometry and chunk-local. |
| Audio | Synthesized Web Audio SFX, faction-pitched radio acknowledgements, adaptive menu/base/combat music, independent master/music/SFX/voice sliders | Sounds are synthesized and not 3D-positioned; no occlusion, Doppler, recorded lines, or biome ambience bus. Adding many spatial sources risks CPU and mix clutter. |
| Tactical intelligence | Deterministic simulation/replays, visibility/fog of war, infantry cover damage reduction, formations, A* pathfinding, AI doctrine/difficulty, supply hauling, veterancy, command/range feedback | Morale/suppression, physically simulated obstacle avoidance, dynamic scouting intelligence, and advanced convoy planning are not present. These need balance and replay-state design before gameplay integration. |
| Camera and presentation | Isometric pan/orbit/zoom, focus helpers, shake, minimap, tactical overlays, replay theater, battle-end statistics; zoom is now eased | No autonomous replay director, free spectator camera, or photo mode. Event camera focus is available through the controller but is not forced during combat. |
| Quality fallbacks | Low–Ultra presets govern pixel ratio, shadows and particles; instanced VFX and shared geometry reduce draw overhead | No custom per-effect toggles or SSAO/reflection quality because those passes are not implemented. |

## Verification

The production build and project-local deterministic simulation/gameplay/voxel tests are the checks for this pass. Full visual assessment needs a WebGL-capable browser and target GPU. No claims about frame-rate gains or parity across hardware are made without runtime profiling.
