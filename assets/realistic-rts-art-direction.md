# FRONTLINE battlefield art direction

## Visual target

Modern combined-arms strategy viewed from an elevated three-quarter camera. The game should
read as painted military hardware and a lived-in theater of operations, with realistic scale,
weight, ground contact, and restrained color. Meshes are smooth and hard-surface; avoid cubes,
voxel clusters, toy proportions, neon edge lighting, and checkerboard ground.

## Shape and silhouette

- Vehicles sit low, carry distinct track or wheel assemblies, and have recognizable turrets,
  optics, launchers, antennas, or cargo equipment for their battlefield role.
- Aircraft use separate fuselage, swept or broad wings, cockpit glazing, engines, and visible
  rotor assemblies where appropriate. Naval craft use a tapered hull, deck, bridge, mast, and
  weapon positions.
- Infantry use a human proportion, helmet, layered armor, pack, weapon, and role equipment.
- Buildings use a foundation, functional roofline, entrances, service equipment, and faction
  markings. Their type reads from silhouette before color.
- Trees, rock, debris, resource sites, and terrain use varied, natural silhouettes with contact
  shadows and no repeated block clusters.

## Materials, color, and light

Use rough painted metal and concrete, darker rubber and track materials, translucent dark glass,
matte cloth, foliage and rock with subtle surface variation. Faction colors identify ownership
through small markings and panels; base material remains military neutral. The key light is a
warm natural sun with sky fill, soft grounded shadows, atmospheric distance haze, and a filmic
display transform. Reserve luminous color for weapon impacts and selected tactical indicators.

## Runtime asset source and provenance

The current production set is authored procedurally in Three.js source: unit and structure rigs,
terrain and biome detail textures, props, resources, rubble, clouds, effects, and SVG command
portraits. Geometry and textures are generated from project code at runtime; no external art
packs or image-generation assets are used. The historical `assets/vox` library remains in the
repository as source history and is not used by the active renderer.

## Acceptance checks

- Units and buildings remain distinguishable at the normal RTS camera distance and each faction
  retains its team-color read.
- Ground surfaces have continuous elevation, biome-appropriate color, fine material variation,
  and visible road, concrete, bridge, and water regions.
- Particles, clouds, props, icons, menu, and HUD share the same restrained military palette.
- TypeScript production build succeeds and no active render path uses voxel geometry.
