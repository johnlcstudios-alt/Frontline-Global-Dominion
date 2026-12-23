import * as THREE from 'three';
import { FACTION_PALETTES, FactionPalette } from '../data/palettes';
import { BuildingType, FactionId, UnitSpec } from '../types/game';
import { buildGreedyVoxelMesh, VoxelGrid } from './greedyMesher';
import { parseVoxBuffer } from './voxParser';

const sharedMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

export function getVoxelMaterial(key = 'default', emissive = 0x000000): THREE.MeshStandardMaterial {
  const k = `${key}_${emissive}`;
  let m = sharedMaterialCache.get(k);
  if (!m) {
    // Preserve the deliberately block-built palette while giving painted armor and
    // infrastructure a consistent, restrained PBR response to the battlefield sun.
    m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      metalness: key.includes('terrain') ? 0 : 0.12,
      roughness: key.includes('terrain') ? 0.94 : 0.78,
      emissive: new THREE.Color(emissive),
      emissiveIntensity: emissive ? 0.35 : 0,
    });
    sharedMaterialCache.set(k, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function cachedMesh(key: string, builder: () => VoxelGrid, voxelSize = 0.2, centerXZ = true, originY = 0): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = buildGreedyVoxelMesh(builder(), voxelSize, centerXZ, originY).geometry;
    geoCache.set(key, g);
  }
  return g;
}

/** Converts a parsed MagicaVoxel .vox model directly into a greedy-meshed BufferGeometry. */
export function voxToGeometry(buffer: ArrayBuffer, voxelSize = 0.25): THREE.BufferGeometry {
  const parsed = parseVoxBuffer(buffer);
  // Swap MagicaVoxel Z-up into Three.js Y-up
  const grid = new VoxelGrid(parsed.sizeX, parsed.sizeZ, parsed.sizeY);
  for (const v of parsed.voxels) {
    const rgba = parsed.palette[v.colorIndex];
    if (!rgba) continue;
    const hex = (rgba[0] << 16) | (rgba[1] << 8) | rgba[2];
    grid.set(v.x, v.z, v.y, hex);
  }
  return buildGreedyVoxelMesh(grid, voxelSize, true, 0).geometry;
}

export interface RiggedUnitMesh {
  root: THREE.Group;
  hull: THREE.Group;
  turret?: THREE.Group;
  barrel?: THREE.Group;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  leftLeg?: THREE.Mesh;
  rightLeg?: THREE.Mesh;
  weaponArm?: THREE.Mesh;
  selectionRing: THREE.Mesh;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
  vetGroup: THREE.Group;
}

export interface RiggedBuildingMesh {
  root: THREE.Group;
  body: THREE.Group;
  turret?: THREE.Group;
  radar?: THREE.Group;
  emitter?: THREE.Group;
  glowStrip: THREE.Mesh;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
  progressFill: THREE.Mesh;
  selectionRing: THREE.Mesh;
  baseHeight: number;
}

function makeBar(width: number, height: number, color: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(width, height);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 999;
  return mesh;
}

function makeRing(radius: number, color: number): THREE.Mesh {
  const g = new THREE.RingGeometry(radius * 0.84, radius, 24);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = 0.08;
  mesh.visible = false;
  return mesh;
}

function buildInfantryParted(spec: UnitSpec, pal: FactionPalette, mat: THREE.MeshStandardMaterial): RiggedUnitMesh {
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  const isHeavy = spec.modelType === 'heavy_inf' || spec.modelType === 'specops';
  const v = 0.16;

  // Body + head + pack
  const torsoGeo = cachedMesh(`inf_torso_${spec.faction}_${spec.modelType}`, () => {
    const g = new VoxelGrid(6, 6, 5);
    g.box(1, 0, 1, isHeavy ? 4 : 3, 2, 3, pal.primary);
    g.box(1, 2, 1, isHeavy ? 4 : 3, 2, 3, pal.team);
    g.box(1, 0, 0, isHeavy ? 4 : 3, 2, 0, pal.dark); // pack
    // Head + helmet + visor
    g.box(1, 3, 1, 3, 4, 3, pal.skin);
    g.box(1, 4, 1, 3, 5, 3, pal.teamDark);
    g.box(1, 3, 3, 3, 3, 3, pal.glow);
    if (spec.modelType === 'engineer') {
      g.box(1, 4, 1, 3, 5, 3, pal.hazard);
    }
    return g;
  }, v);
  const torso = new THREE.Mesh(torsoGeo, mat);
  torso.position.y = 0.42;
  torso.castShadow = true;
  hull.add(torso);

  const legGeo = cachedMesh(`inf_leg_${spec.faction}`, () => {
    const g = new VoxelGrid(2, 3, 2);
    g.box(0, 0, 0, 1, 2, 1, pal.dark);
    g.box(0, 0, 0, 1, 0, 1, pal.track);
    return g;
  }, v);
  const leftLeg = new THREE.Mesh(legGeo, mat);
  leftLeg.position.set(-0.14, 0, 0);
  const rightLeg = new THREE.Mesh(legGeo, mat);
  rightLeg.position.set(0.14, 0, 0);
  hull.add(leftLeg, rightLeg);

  const weaponGeo = cachedMesh(`inf_wpn_${spec.faction}_${spec.modelType}`, () => {
    const isLauncher = spec.modelType === 'at_inf' || spec.modelType === 'aa_inf';
    const g = new VoxelGrid(2, 2, isLauncher ? 7 : 5);
    g.box(0, 0, 0, 0, 1, isLauncher ? 6 : 4, pal.dark);
    g.set(0, 1, isLauncher ? 6 : 4, spec.modelType === 'specops' ? pal.glow : pal.metal);
    if (isLauncher) g.box(0, 0, 2, 1, 1, 4, pal.teamDark);
    return g;
  }, v);
  const weaponArm = new THREE.Mesh(weaponGeo, mat);
  weaponArm.position.set(0.32, 0.56, 0.25);
  weaponArm.castShadow = true;
  hull.add(weaponArm);

  const selectionRing = makeRing(0.65, pal.teamRing);
  const hpBg = makeBar(0.85, 0.12, 0x11161c);
  const hpFill = makeBar(0.79, 0.08, 0x45e67a);
  hpBg.position.y = 1.6;
  hpFill.position.y = 1.6;
  hpBg.visible = false;
  hpFill.visible = false;

  const vetGroup = new THREE.Group();
  vetGroup.position.y = 1.82;
  root.add(selectionRing, hpBg, hpFill, vetGroup);
  return { root, hull, leftLeg, rightLeg, weaponArm, selectionRing, hpBg, hpFill, vetGroup };
}

function buildVehicleParted(spec: UnitSpec, pal: FactionPalette, mat: THREE.MeshStandardMaterial): RiggedUnitMesh {
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  const v = 0.2;
  const s = spec.scale ?? 1;

  const hullGeo = cachedMesh(`veh_hull_${spec.faction}_${spec.modelType}`, () => {
    if (spec.modelType === 'supply_truck') {
      const g = new VoxelGrid(7, 5, 11);
      g.box(0, 0, 1, 1, 1, 2, pal.track);
      g.box(5, 0, 1, 6, 1, 2, pal.track);
      g.box(0, 0, 7, 1, 1, 9, pal.track);
      g.box(5, 0, 7, 6, 1, 9, pal.track);
      g.box(1, 1, 1, 5, 2, 9, pal.secondary);
      g.box(1, 2, 6, 5, 4, 9, pal.primary);
      g.box(2, 3, 9, 4, 3, 9, pal.glass);
      g.box(1, 2, 1, 5, 3, 5, pal.hazard); // cargo bed
      g.box(2, 3, 2, 4, 4, 4, pal.team);
      return g;
    }
    if (spec.modelType === 'technical' || spec.modelType === 'scout') {
      const g = new VoxelGrid(7, 4, 9);
      g.box(0, 0, 1, 1, 1, 2, pal.track);
      g.box(5, 0, 1, 6, 1, 2, pal.track);
      g.box(0, 0, 6, 1, 1, 7, pal.track);
      g.box(5, 0, 6, 6, 1, 7, pal.track);
      g.box(1, 1, 1, 5, 2, 8, pal.primary);
      g.box(1, 2, 4, 5, 3, 7, pal.secondary);
      g.box(2, 2, 7, 4, 3, 7, pal.glass);
      g.box(1, 2, 1, 5, 2, 8, pal.team);
      return g;
    }
    const heavy = spec.modelType === 'heavy_mbt';
    const sx = heavy ? 11 : 9;
    const sz = heavy ? 14 : 12;
    const g = new VoxelGrid(sx, 5, sz);
    g.box(0, 0, 1, 1, 2, sz - 2, pal.track);
    g.box(sx - 2, 0, 1, sx - 1, 2, sz - 2, pal.track);
    for (let z = 2; z < sz - 2; z += 2) {
      g.set(0, 1, z, pal.metal);
      g.set(sx - 1, 1, z, pal.metal);
    }
    g.box(2, 1, 1, sx - 3, 3, sz - 2, pal.primary);
    g.box(2, 2, sz - 3, sx - 3, 3, sz - 1, pal.secondary); // glacis
    g.box(1, 2, 2, sx - 2, 2, sz - 3, pal.team); // side skirt accent
    g.box(2, 2, 0, sx - 3, 3, 1, pal.dark); // engine vent
    g.set(2, 3, 1, pal.glow);
    g.set(sx - 3, 3, 1, pal.glow);
    g.set(2, 2, sz - 1, pal.glow); // headlights
    g.set(sx - 3, 2, sz - 1, pal.glow);
    return g;
  }, v);

  const hullMesh = new THREE.Mesh(hullGeo, mat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hull.add(hullMesh);

  let turret: THREE.Group | undefined;
  let barrel: THREE.Group | undefined;

  if (spec.modelType !== 'supply_truck') {
    turret = new THREE.Group();
    turret.position.set(0, 0.65, spec.modelType === 'artillery' || spec.modelType === 'mlrs' ? -0.25 : 0);
    hull.add(turret);

    const turretGeo = cachedMesh(`veh_tur_${spec.faction}_${spec.modelType}`, () => {
      if (spec.modelType === 'radar_ew') {
        const g = new VoxelGrid(5, 5, 5);
        g.box(1, 0, 1, 3, 2, 3, pal.primary);
        g.box(0, 2, 2, 4, 4, 2, pal.metal);
        g.set(2, 3, 3, pal.glow);
        return g;
      }
      if (spec.modelType === 'mobile_aa') {
        const g = new VoxelGrid(6, 5, 6);
        g.box(0, 0, 0, 5, 2, 4, pal.primary);
        g.box(0, 2, 1, 5, 3, 4, pal.teamDark);
        g.box(1, 3, 3, 1, 4, 5, pal.metal);
        g.box(4, 3, 3, 4, 4, 5, pal.metal);
        g.set(1, 4, 5, pal.glow); g.set(4, 4, 5, pal.glow);
        return g;
      }
      if (spec.modelType === 'missile_car' || spec.modelType === 'mlrs') {
        const g = new VoxelGrid(5, 4, 6);
        g.box(0, 0, 0, 4, 2, 4, pal.primary);
        g.box(0, 1, 0, 4, 3, 5, pal.teamDark);
        g.box(1, 2, 5, 3, 3, 5, pal.glow);
        return g;
      }
      const heavy = spec.modelType === 'heavy_mbt';
      const g = new VoxelGrid(heavy ? 7 : 5, 3, heavy ? 7 : 6);
      g.box(0, 0, 0, heavy ? 6 : 4, 1, heavy ? 6 : 5, pal.primary);
      g.box(0, 1, 1, heavy ? 6 : 4, 1, heavy ? 5 : 4, pal.team);
      g.box(1, 2, 1, heavy ? 5 : 3, 2, heavy ? 5 : 4, pal.secondary);
      g.set(0, 2, 1, pal.glow);
      return g;
    }, v);
    const tMesh = new THREE.Mesh(turretGeo, mat);
    tMesh.castShadow = true;
    turret.add(tMesh);

    if (spec.modelType !== 'radar_ew' && spec.modelType !== 'mobile_aa') {
      barrel = new THREE.Group();
      barrel.position.set(0, 0.28, 0.45);
      turret.add(barrel);

      const barrelGeo = cachedMesh(`veh_bar_${spec.faction}_${spec.modelType}`, () => {
        if (spec.modelType === 'heavy_mbt') {
          const g = new VoxelGrid(4, 2, 8);
          g.box(0, 0, 0, 0, 0, 7, pal.dark);
          g.box(3, 0, 0, 3, 0, 7, pal.dark);
          g.set(0, 0, 7, pal.glow);
          g.set(3, 0, 7, pal.glow);
          return g;
        }
        if (spec.modelType === 'artillery') {
          const g = new VoxelGrid(2, 5, 9);
          for (let i = 0; i < 6; i++) g.box(0, i * 0.7 | 0, i + 1, 1, (i * 0.7 | 0) + 1, i + 2, pal.dark);
          g.set(0, 4, 8, pal.glow);
          return g;
        }
        if (spec.modelType === 'mlrs' || spec.modelType === 'missile_car') {
          return new VoxelGrid(1, 1, 1);
        }
        const g = new VoxelGrid(2, 2, 7);
        g.box(0, 0, 0, 0, 0, 6, pal.dark);
        g.set(0, 0, 6, pal.metal);
        return g;
      }, v, true, 0);
      const bMesh = new THREE.Mesh(barrelGeo, mat);
      bMesh.castShadow = true;
      barrel.add(bMesh);
    }
  }

  hull.scale.setScalar(s);
  const ringR = spec.modelType === 'heavy_mbt' ? 1.85 : 1.4;
  const selectionRing = makeRing(ringR, pal.teamRing);
  const hpBg = makeBar(1.5, 0.16, 0x11161c);
  const hpFill = makeBar(1.42, 0.11, 0x45e67a);
  hpBg.position.y = 2.1 * s;
  hpFill.position.y = 2.1 * s;
  hpBg.visible = false;
  hpFill.visible = false;

  const vetGroup = new THREE.Group();
  vetGroup.position.y = 2.38 * s;
  root.add(selectionRing, hpBg, hpFill, vetGroup);
  return { root, hull, turret, barrel, selectionRing, hpBg, hpFill, vetGroup };
}

function buildAircraftParted(spec: UnitSpec, pal: FactionPalette, mat: THREE.MeshStandardMaterial): RiggedUnitMesh {
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  const v = 0.22;
  const s = spec.scale ?? 1;

  let mainRotor: THREE.Group | undefined;
  let tailRotor: THREE.Group | undefined;

  if (spec.modelType === 'drone') {
    const bodyGeo = cachedMesh(`air_drone_${spec.faction}`, () => {
      const g = new VoxelGrid(7, 3, 7);
      g.box(2, 0, 2, 4, 1, 4, pal.primary);
      g.box(2, 1, 2, 4, 1, 4, pal.team);
      g.box(0, 1, 0, 6, 1, 0, pal.dark);
      g.box(0, 1, 6, 6, 1, 6, pal.dark);
      g.set(3, 1, 4, pal.glow);
      return g;
    }, v);
    const mesh = new THREE.Mesh(bodyGeo, mat);
    mesh.castShadow = true;
    hull.add(mesh);
    mainRotor = new THREE.Group();
    mainRotor.position.y = 0.5;
    const rGeo = cachedMesh(`air_drotor_${spec.faction}`, () => {
      const g = new VoxelGrid(7, 1, 1);
      g.box(0, 0, 0, 6, 0, 0, pal.metal);
      return g;
    }, v);
    mainRotor.add(new THREE.Mesh(rGeo, mat));
    hull.add(mainRotor);
  } else if (spec.isRotor) {
    const bodyGeo = cachedMesh(`air_heli_${spec.faction}_${spec.modelType}`, () => {
      const g = new VoxelGrid(7, 5, 14);
      g.box(2, 1, 5, 4, 3, 11, pal.primary);
      g.box(2, 2, 11, 4, 3, 12, pal.glass);
      g.box(0, 1, 7, 6, 1, 9, pal.team); // weapon wings
      g.box(3, 2, 0, 3, 2, 5, pal.primary); // tail boom
      g.box(3, 2, 0, 3, 4, 1, pal.teamDark); // fin
      g.set(3, 1, 13, pal.glow);
      return g;
    }, v);
    const mesh = new THREE.Mesh(bodyGeo, mat);
    mesh.castShadow = true;
    hull.add(mesh);

    mainRotor = new THREE.Group();
    mainRotor.position.set(0, 1.0, 0.2);
    const rGeo = cachedMesh(`air_mrotor_${spec.faction}`, () => {
      const g = new VoxelGrid(13, 1, 13);
      g.box(0, 0, 6, 12, 0, 6, pal.dark);
      g.box(6, 0, 0, 6, 0, 12, pal.dark);
      g.set(6, 0, 6, pal.glow);
      return g;
    }, v);
    mainRotor.add(new THREE.Mesh(rGeo, mat));
    hull.add(mainRotor);

    tailRotor = new THREE.Group();
    tailRotor.position.set(0.25, 0.72, -1.45);
    const trGeo = cachedMesh(`air_trotor_${spec.faction}`, () => {
      const g = new VoxelGrid(1, 5, 1);
      g.box(0, 0, 0, 0, 4, 0, pal.metal);
      return g;
    }, v);
    tailRotor.add(new THREE.Mesh(trGeo, mat));
    hull.add(tailRotor);
  } else {
    // Fixed-wing fighter / bomber
    const bodyGeo = cachedMesh(`air_jet_${spec.faction}_${spec.modelType}`, () => {
      const wide = spec.modelType === 'bomber' ? 17 : 13;
      const len = spec.modelType === 'bomber' ? 16 : 15;
      const cx = Math.floor(wide / 2);
      const g = new VoxelGrid(wide, 4, len);
      g.box(cx - 1, 1, 1, cx + 1, 2, len - 2, pal.primary);
      g.box(cx, 1, len - 2, cx, 1, len - 1, pal.dark);
      g.box(cx, 2, len - 6, cx, 3, len - 3, pal.glass);
      // Wings
      for (let i = 0; i < cx; i++) {
        const z0 = Math.max(2, 4 + Math.floor(i * 0.45));
        const z1 = Math.min(len - 3, 9 - Math.floor(i * 0.35));
        if (z1 >= z0) {
          g.box(cx - i, 1, z0, cx - i, 1, z1, i % 3 === 0 ? pal.team : pal.primary);
          g.box(cx + i, 1, z0, cx + i, 1, z1, i % 3 === 0 ? pal.team : pal.primary);
        }
      }
      // Tail fins
      g.box(cx - 2, 2, 1, cx - 2, 3, 4, pal.teamDark);
      g.box(cx + 2, 2, 1, cx + 2, 3, 4, pal.teamDark);
      // Afterburner
      g.set(cx - 1, 1, 0, pal.glow);
      g.set(cx + 1, 1, 0, pal.glow);
      return g;
    }, v);
    const mesh = new THREE.Mesh(bodyGeo, mat);
    mesh.castShadow = true;
    hull.add(mesh);
  }

  hull.scale.setScalar(s);
  const selectionRing = makeRing(1.55 * s, pal.teamRing);
  const hpBg = makeBar(1.5, 0.16, 0x11161c);
  const hpFill = makeBar(1.42, 0.11, 0x45e67a);
  hpBg.position.y = 1.6 * s;
  hpFill.position.y = 1.6 * s;
  hpBg.visible = false;
  hpFill.visible = false;

  const vetGroup = new THREE.Group();
  vetGroup.position.y = 1.85 * s;
  root.add(selectionRing, hpBg, hpFill, vetGroup);
  return { root, hull, mainRotor, tailRotor, selectionRing, hpBg, hpFill, vetGroup };
}

function buildNavalParted(spec: UnitSpec, pal: FactionPalette, mat: THREE.MeshStandardMaterial): RiggedUnitMesh {
  const s = spec.scale ?? 1.15;
  const frigate = spec.modelType === 'naval_frigate';
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);

  const hullGeo = cachedMesh(`nav_hull_${spec.faction}_${spec.modelType}`, () => {
    const g = new VoxelGrid(12, 9, frigate ? 26 : 20);
    const maxZ = frigate ? 25 : 19;
    // Dark armored waterline hull with tapered bow
    g.box(2, 0, 1, 9, 2, maxZ - 4, pal.dark);
    g.box(3, 0, maxZ - 3, 8, 2, maxZ - 1, pal.dark);
    g.box(4, 0, maxZ, 7, 2, maxZ, pal.teamDark);
    // Main deck
    g.box(1, 3, 2, 10, 3, maxZ - 4, pal.primary);
    g.box(3, 3, maxZ - 3, 8, 3, maxZ - 1, pal.secondary);
    g.box(1, 3, 6, 10, 3, maxZ - 8, pal.team);
    // Bridge superstructure
    g.box(3, 4, 6, 8, frigate ? 7 : 5, frigate ? 13 : 11, pal.primary);
    g.box(3, frigate ? 6 : 5, 11, 8, frigate ? 6 : 5, frigate ? 13 : 11, pal.glass);
    // Mast & aft missile pod
    g.box(5, frigate ? 8 : 6, 9, 6, frigate ? 8 : 7, 10, pal.metal);
    if (frigate) {
      g.box(3, 4, 2, 8, 5, 5, pal.teamDark);
      g.box(4, 6, 3, 7, 6, 4, pal.hazard);
    }
    return g;
  }, 0.16 * s, true, 0);

  const hullMesh = new THREE.Mesh(hullGeo, mat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hull.add(hullMesh);

  // Unlit emissive navigation & bridge beacon lights (glow cleanly at night)
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow) });
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.18 * s, 0.18 * s), glowMat);
  beacon.position.set(0, (frigate ? 1.52 : 1.32) * s, -0.08 * s);
  const portLight = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.12 * s, 0.14 * s), new THREE.MeshBasicMaterial({ color: 0xff3c3c }));
  portLight.position.set(-0.78 * s, 0.65 * s, 0.35 * s);
  const stbdLight = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.12 * s, 0.14 * s), new THREE.MeshBasicMaterial({ color: 0x3cff8a }));
  stbdLight.position.set(0.78 * s, 0.65 * s, 0.35 * s);
  hull.add(beacon, portLight, stbdLight);

  // Rotating fore deck turret
  const turret = new THREE.Group();
  turret.position.set(0, 0.65 * s, (frigate ? 1.0 : 0.72) * s);
  const tGeo = cachedMesh(`nav_tur_${spec.faction}`, () => {
    const g = new VoxelGrid(5, 3, 6);
    g.box(0, 0, 0, 4, 2, 4, pal.secondary);
    g.box(1, 2, 1, 3, 2, 3, pal.team);
    return g;
  }, 0.14 * s, true, 0);
  const bGeo = cachedMesh(`nav_bar_${spec.faction}`, () => {
    const g = new VoxelGrid(2, 2, 8);
    g.box(0, 0, 0, 1, 1, 7, pal.metal);
    return g;
  }, 0.1 * s, true, 0);
  const tMesh = new THREE.Mesh(tGeo, mat);
  tMesh.castShadow = true;
  const barrel = new THREE.Group();
  const bMesh = new THREE.Mesh(bGeo, mat);
  bMesh.position.set(0, 0.16 * s, 0.55 * s);
  barrel.add(bMesh);
  turret.add(tMesh, barrel);
  hull.add(turret);

  const selectionRing = makeRing(1.55 * s, 0x2ef2ff);
  const hpBg = makeBar(1.8 * s, 0.16, 0x11161d);
  const hpFill = makeBar(1.76 * s, 0.12, 0x45e67a);
  hpBg.position.y = 2.0 * s;
  hpFill.position.y = 2.0 * s;
  hpBg.visible = false;
  hpFill.visible = false;

  const vetGroup = new THREE.Group();
  vetGroup.position.y = 2.25 * s;
  root.add(selectionRing, hpBg, hpFill, vetGroup);
  return { root, hull, turret, barrel, selectionRing, hpBg, hpFill, vetGroup };
}

export function createUnitMesh(spec: UnitSpec): RiggedUnitMesh {
  const pal = FACTION_PALETTES[spec.faction];
  const mat = getVoxelMaterial(`u_${spec.faction}`);
  if (spec.category === 'infantry') return buildInfantryParted(spec, pal, mat);
  if (spec.category === 'aircraft') return buildAircraftParted(spec, pal, mat);
  if (spec.category === 'naval') return buildNavalParted(spec, pal, mat);
  return buildVehicleParted(spec, pal, mat);
}

export function createBuildingMesh(
  type: BuildingType,
  faction: FactionId,
  footprintW: number,
  footprintH: number
): RiggedBuildingMesh {
  const pal = FACTION_PALETTES[faction];
  const mat = getVoxelMaterial(`b_${faction}`);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const v = 0.25;
  const gx = Math.max(4, Math.round((footprintW * 1.0) / v));
  const gz = Math.max(4, Math.round((footprintH * 1.0) / v));

  let radar: THREE.Group | undefined;
  let turret: THREE.Group | undefined;
  let emitter: THREE.Group | undefined;
  let baseHeight = 2.6;

  const geo = cachedMesh(`bld_${faction}_${type}_${gx}x${gz}`, () => {
    const height =
      type === 'hq' ? 12 :
      type === 'superweapon' ? 14 :
      type === 'factory' || type === 'hangar' ? 9 :
      type === 'tech_center' ? 10 :
      type === 'power' ? 9 :
      type === 'turret' || type === 'aa_battery' ? 6 : 8;
    baseHeight = height * v;
    const g = new VoxelGrid(gx, height, gz);
    // Pad
    g.box(0, 0, 0, gx - 1, 1, gz - 1, pal.dark);
    g.box(0, 1, 0, gx - 1, 1, gz - 1, pal.secondary);

    if (type === 'hq') {
      g.box(1, 2, 1, gx - 2, 6, gz - 2, pal.primary);
      g.box(1, 5, 1, gx - 2, 5, gz - 2, pal.team);
      g.box(3, 2, gz - 2, gx - 4, 4, gz - 2, pal.glow); // bay
      g.box(Math.floor(gx * 0.52), 7, 1, gx - 2, 10, 5, pal.primary);
      g.box(Math.floor(gx * 0.52) - 1, 9, 1, gx - 2, 10, 5, pal.glass);
      g.box(2, 7, 2, 6, 7, 6, pal.dark); // helipad
      g.box(3, 7, 3, 5, 7, 5, pal.hazard);
      // Glowing corners
      g.set(0, 2, 0, pal.glow); g.set(gx - 1, 2, 0, pal.glow);
      g.set(0, 2, gz - 1, pal.glow); g.set(gx - 1, 2, gz - 1, pal.glow);
    } else if (type === 'power') {
      g.box(1, 2, 1, gx - 2, 3, gz - 2, pal.primary);
      g.box(1, 3, 1, gx - 2, 3, gz - 2, pal.team);
      g.box(1, 4, 1, 3, 7, 3, pal.secondary);
      g.box(1, 5, 1, 3, 6, 3, pal.glow);
      g.box(gx - 4, 4, gz - 4, gx - 2, 8, gz - 2, pal.secondary);
      g.box(gx - 4, 5, gz - 4, gx - 2, 7, gz - 2, pal.glow);
    } else if (type === 'factory') {
      g.box(1, 2, 1, gx - 2, 6, gz - 2, pal.primary);
      g.box(1, 5, 1, gx - 2, 5, gz - 2, pal.team);
      g.box(3, 2, gz - 2, gx - 4, 4, gz - 2, pal.glow);
      g.box(2, 7, 2, 3, 8, 3, pal.dark);
      g.box(5, 7, 2, 6, 8, 3, pal.dark);
    } else if (type === 'hangar') {
      g.box(1, 2, 1, gx - 2, 2, gz - 2, pal.dark);
      g.box(2, 2, 2, gx - 3, 2, gz - 3, pal.secondary);
      g.box(1, 3, 1, gx - 2, 6, 4, pal.primary);
      g.box(1, 5, 1, gx - 2, 5, 4, pal.team);
      g.box(Math.floor(gx / 2) - 1, 2, 5, Math.floor(gx / 2) + 1, 2, gz - 2, pal.hazard);
    } else if (type === 'barracks') {
      g.box(1, 2, 1, gx - 2, 5, gz - 2, pal.primary);
      g.box(1, 4, 1, gx - 2, 4, gz - 2, pal.team);
      g.box(2, 2, gz - 2, gx - 3, 3, gz - 2, pal.glow);
      g.box(2, 6, 2, gx - 3, 6, gz - 3, pal.secondary);
    } else if (type === 'turret' || type === 'aa_battery') {
      g.box(1, 2, 1, gx - 2, 3, gz - 2, pal.secondary);
      g.box(1, 3, 1, gx - 2, 3, gz - 2, pal.team);
    } else if (type === 'bunker') {
      g.box(0, 2, 0, gx - 1, 4, gz - 1, pal.primary);
      g.box(0, 3, 0, gx - 1, 3, gz - 1, pal.team);
      g.box(1, 3, gz - 1, gx - 2, 3, gz - 1, pal.dark);
    } else if (type === 'superweapon') {
      g.box(1, 2, 1, gx - 2, 4, gz - 2, pal.secondary);
      g.box(1, 4, 1, gx - 2, 4, gz - 2, pal.team);
      // 4 glowing pylons
      g.box(1, 5, 1, 2, 11, 2, pal.primary);
      g.box(gx - 3, 5, 1, gx - 2, 11, 2, pal.primary);
      g.box(1, 5, gz - 3, 2, 11, gz - 2, pal.primary);
      g.box(gx - 3, 5, gz - 3, gx - 2, 11, gz - 2, pal.primary);
      g.box(4, 5, 4, gx - 5, 9, gz - 5, pal.dark);
      g.box(5, 6, 5, gx - 6, 12, gz - 6, pal.glow);
    } else {
      // supply_depot / refinery / radar / tech_center / repair_bay
      g.box(1, 2, 1, gx - 2, 5, gz - 2, pal.primary);
      g.box(1, 4, 1, gx - 2, 4, gz - 2, pal.team);
      g.box(2, 6, 2, gx - 3, 7, gz - 3, type === 'supply_depot' ? pal.hazard : pal.secondary);
      g.set(1, 6, 1, pal.glow);
      g.set(gx - 2, 6, gz - 2, pal.glow);
    }
    return g;
  }, v);

  const baseMesh = new THREE.Mesh(geo, mat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  body.add(baseMesh);

  if (type === 'radar' || type === 'hq') {
    radar = new THREE.Group();
    radar.position.set(type === 'hq' ? 0.55 : 0, type === 'hq' ? 2.75 : 2.0, type === 'hq' ? -0.4 : 0);
    const rGeo = cachedMesh(`bld_radar_${faction}`, () => {
      const g = new VoxelGrid(5, 3, 2);
      g.box(0, 0, 0, 4, 2, 0, pal.metal);
      g.set(2, 1, 1, pal.glow);
      return g;
    }, 0.22);
    radar.add(new THREE.Mesh(rGeo, mat));
    body.add(radar);
  }

  if (type === 'turret' || type === 'aa_battery') {
    turret = new THREE.Group();
    turret.position.y = 1.05;
    const tGeo = cachedMesh(`bld_tur_${faction}_${type}`, () => {
      const g = new VoxelGrid(4, 3, 6);
      g.box(1, 0, 1, 2, 1, 3, pal.primary);
      g.box(1, 1, 3, 2, 1, 5, pal.dark);
      g.set(1, 1, 5, pal.glow);
      if (type === 'aa_battery') g.box(0, 1, 1, 3, 2, 3, pal.team);
      return g;
    }, 0.22);
    turret.add(new THREE.Mesh(tGeo, mat));
    body.add(turret);
  }

  if (type === 'superweapon') {
    emitter = new THREE.Group();
    emitter.position.y = 2.8;
    const eGeo = new VoxelGrid(4, 3, 4);
    eGeo.box(0, 0, 0, 3, 2, 3, pal.glow);
    emitter.add(new THREE.Mesh(buildGreedyVoxelMesh(eGeo, 0.22).geometry, new THREE.MeshBasicMaterial({ vertexColors: true })));
    body.add(emitter);
  }

  const glowStrip = new THREE.Mesh(
    new THREE.BoxGeometry(footprintW * 0.9, 0.08, footprintH * 0.9),
    new THREE.MeshBasicMaterial({ color: pal.teamRing, transparent: true, opacity: 0.22 })
  );
  glowStrip.position.y = 0.05;

  const ring = makeRing(Math.max(footprintW, footprintH) * 0.68, pal.teamRing);
  const hpBg = makeBar(Math.max(1.4, footprintW * 0.95), 0.18, 0x11161c);
  const hpFill = makeBar(Math.max(1.32, footprintW * 0.9), 0.12, 0x45e67a);
  const progressFill = makeBar(Math.max(1.32, footprintW * 0.9), 0.1, 0x3ad1ff);
  hpBg.position.y = baseHeight + 0.7;
  hpFill.position.y = baseHeight + 0.7;
  progressFill.position.y = baseHeight + 0.48;
  hpBg.visible = false;
  hpFill.visible = false;
  progressFill.visible = false;

  root.add(glowStrip, ring, hpBg, hpFill, progressFill);
  return {
    root,
    body,
    turret,
    radar,
    emitter,
    glowStrip,
    hpBg,
    hpFill,
    progressFill,
    selectionRing: ring,
    baseHeight,
  };
}

export function createPropMesh(kind: 'tree' | 'rock' | 'cactus' | 'ruin' | 'container' | 'lamp', foliageA: string, foliageB: string, rockColor: string): THREE.Mesh {
  const geo = cachedMesh(`prop_${kind}_${foliageA}`, () => {
    if (kind === 'tree') {
      const g = new VoxelGrid(5, 8, 5);
      g.box(2, 0, 2, 2, 3, 2, '#5e4028');
      g.box(0, 3, 0, 4, 5, 4, foliageA);
      g.box(1, 6, 1, 3, 7, 3, foliageB);
      return g;
    }
    if (kind === 'cactus') {
      const g = new VoxelGrid(5, 6, 3);
      g.box(2, 0, 1, 2, 5, 1, foliageA);
      g.box(0, 2, 1, 1, 3, 1, foliageB);
      g.box(3, 3, 1, 4, 4, 1, foliageB);
      return g;
    }
    if (kind === 'ruin') {
      const g = new VoxelGrid(5, 8, 5);
      g.box(0, 0, 0, 4, 4, 4, '#596068');
      g.box(0, 5, 0, 2, 7, 2, '#474c54');
      g.set(1, 3, 4, '#383d45');
      g.set(3, 2, 4, '#ff8c2b');
      return g;
    }
    if (kind === 'container') {
      const g = new VoxelGrid(6, 3, 3);
      g.box(0, 0, 0, 5, 2, 2, '#b86b35');
      g.box(1, 1, 0, 4, 1, 2, '#d48c4a');
      return g;
    }
    if (kind === 'lamp') {
      const g = new VoxelGrid(2, 7, 2);
      g.box(0, 0, 0, 0, 6, 0, '#444b54');
      g.set(1, 6, 0, '#ffdf7e');
      return g;
    }
    const g = new VoxelGrid(4, 3, 4);
    g.box(0, 0, 0, 3, 1, 3, rockColor);
    g.box(1, 2, 1, 2, 2, 2, '#7d828a');
    return g;
  }, 0.25);
  const mesh = new THREE.Mesh(geo, getVoxelMaterial(`prop_${kind}`));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Chunky greedy-meshed voxel resource deposits (supply crate stacks, crystal ore outcrops, oil derricks). */
export function createResourceNodeMesh(kind: 'supplies' | 'materials' | 'oil'): THREE.Mesh {
  const geo = cachedMesh(`resnode_${kind}`, () => {
    if (kind === 'supplies') {
      const g = new VoxelGrid(8, 6, 8);
      g.box(1, 0, 1, 6, 1, 6, '#6b4a2e'); // pallet
      g.box(1, 2, 1, 3, 3, 3, '#d9a441'); // crate 1
      g.box(1, 4, 1, 2, 4, 2, '#f0c15a');
      g.box(4, 2, 1, 6, 4, 3, '#c78d34'); // tall crate
      g.box(2, 2, 4, 5, 3, 6, '#e0b04a'); // crate 3
      g.box(5, 2, 4, 6, 4, 5, '#9a6b25');
      g.box(1, 3, 2, 3, 3, 2, '#3b2a1a'); // strap
      g.box(4, 3, 1, 4, 4, 3, '#5a3f1f'); // strap
      g.set(6, 5, 2, '#2ef2ff'); // beacon
      return g;
    }
    if (kind === 'materials') {
      const g = new VoxelGrid(8, 7, 8);
      g.box(1, 0, 1, 6, 1, 6, '#3a4652'); // rocky base
      g.box(0, 0, 3, 0, 1, 5, '#2c3540');
      g.box(2, 2, 2, 3, 4, 3, '#3ec8ff'); // crystal cluster
      g.box(4, 2, 1, 5, 5, 2, '#67dcff');
      g.box(4, 2, 4, 6, 3, 6, '#2aa5d8');
      g.box(1, 2, 5, 2, 3, 6, '#58cfff');
      g.set(3, 5, 2, '#d8f6ff');
      g.set(5, 6, 1, '#d8f6ff');
      g.set(6, 4, 5, '#9fe8ff');
      g.set(2, 6, 6, '#8fe4ff');
      return g;
    }
    // Oil derrick: steel legs, platform, pump arm, hazard beacon
    const g = new VoxelGrid(8, 11, 8);
    g.box(1, 0, 1, 6, 1, 6, '#2a3038');
    g.box(1, 2, 1, 1, 7, 1, '#4a5560');
    g.box(6, 2, 1, 6, 7, 1, '#4a5560');
    g.box(1, 2, 6, 1, 7, 6, '#4a5560');
    g.box(6, 2, 6, 6, 7, 6, '#4a5560');
    g.box(1, 7, 1, 6, 7, 6, '#5b6773');
    g.box(2, 8, 2, 5, 8, 5, '#3d4650');
    g.box(3, 3, 3, 4, 5, 4, '#1d2228'); // well pipe
    g.box(2, 5, 0, 5, 5, 0, '#b8862e'); // pump arm
    g.set(2, 9, 3, '#f0b848'); // hazard beacon
    g.set(5, 9, 3, '#f0b848');
    return g;
  }, 0.2);
  const mesh = new THREE.Mesh(geo, getVoxelMaterial('resource'));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const rubbleMatCache = new Map<string, THREE.MeshLambertMaterial>();

/** Persistent voxel debris chunk left behind by destroyed units and collapsed buildings. */
export function createRubbleMesh(scale: number, color: string): THREE.Mesh {
  const geo = cachedMesh('rubble_chunk', () => {
    const g = new VoxelGrid(5, 4, 5);
    g.box(0, 0, 0, 4, 1, 4, '#c8c8c8');
    g.box(1, 2, 0, 3, 2, 3, '#a8a8a8');
    g.set(0, 2, 4, '#8a8a8a');
    g.set(4, 2, 0, '#e0e0e0');
    g.set(0, 2, 0, '#969696');
    g.set(2, 3, 1, '#b4b4b4');
    g.set(4, 2, 4, '#787878');
    return g;
  }, 0.2);
  let mat = rubbleMatCache.get(color);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: new THREE.Color(color) });
    rubbleMatCache.set(color, mat);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.setScalar(Math.max(0.5, scale * 1.25));
  mesh.castShadow = true;
  return mesh;
}
