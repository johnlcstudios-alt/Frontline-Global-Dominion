import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FACTION_PALETTES, FactionPalette } from '../data/palettes';
import { BuildingType, FactionId, UnitSpec } from '../types/game';

/** Smooth, hand-built battlefield silhouettes with painted faction accents. */
export interface RiggedUnitMesh {
  root: THREE.Group; hull: THREE.Group; turret?: THREE.Group; barrel?: THREE.Group;
  mainRotor?: THREE.Group; tailRotor?: THREE.Group; leftLeg?: THREE.Mesh; rightLeg?: THREE.Mesh;
  weaponArm?: THREE.Mesh; selectionRing: THREE.Mesh; hpBg: THREE.Mesh; hpFill: THREE.Mesh; vetGroup: THREE.Group;
}
export interface RiggedBuildingMesh {
  root: THREE.Group; body: THREE.Group; turret?: THREE.Group; radar?: THREE.Group; emitter?: THREE.Group;
  glowStrip: THREE.Mesh; hpBg: THREE.Mesh; hpFill: THREE.Mesh; progressFill: THREE.Mesh;
  selectionRing: THREE.Mesh; baseHeight: number;
}

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
const paintCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: THREE.ColorRepresentation, metalness = 0.06, roughness = 0.78): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color), key = `${c.getHexString()}_${metalness}_${roughness}`;
  let material = materialCache.get(key);
  if (!material) { material = new THREE.MeshStandardMaterial({ color: c, metalness, roughness }); materialCache.set(key, material); }
  return material;
}
function paintMaterial(pal: FactionPalette): THREE.MeshStandardMaterial {
  const key = `${pal.primary}_${pal.secondary}_${pal.team}`;
  const existing = paintCache.get(key); if (existing) return existing;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return mat(pal.primary, .18, .82);
  const base = new THREE.Color(pal.primary).lerp(new THREE.Color('#596153'), .52);
  const secondary = new THREE.Color(pal.secondary).lerp(new THREE.Color('#55594e'), .35);
  ctx.fillStyle = `#${base.getHexString()}`; ctx.fillRect(0, 0, 256, 256);
  let seed = (parseInt(base.getHexString().slice(0, 6), 16) ^ 0x4a4952) >>> 0;
  const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 40; i++) {
    const x = next() * 256, y = next() * 256, w = 18 + next() * 54, h = 7 + next() * 22;
    ctx.fillStyle = i % 3 ? `#${secondary.getHexString()}` : '#343a34';
    ctx.beginPath(); ctx.ellipse(x, y, w, h, next() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 1100; i++) {
    const v = next() > .5 ? 'rgba(255,255,255,.07)' : 'rgba(18,22,19,.08)';
    ctx.fillStyle = v; const x = next() * 256, y = next() * 256; ctx.fillRect(x, y, 1 + next() * 2, 1 + next() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(1.2, 1.4); texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: texture, color: 0xffffff, metalness: .16, roughness: .84 });
  paintCache.set(key, material); return material;
}
function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, pos: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material); m.position.set(...pos); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function box(parent: THREE.Object3D, size: [number, number, number], color: THREE.ColorRepresentation, pos: [number, number, number], bevel = 1): THREE.Mesh {
  const radius = Math.max(.012, Math.min(...size) * .14) * Math.min(1, bevel);
  const g = new RoundedBoxGeometry(...size, radius, 3); return mesh(g, mat(color), parent, pos);
}
function detailedBox(parent: THREE.Object3D, size: [number, number, number], material: THREE.Material, pos: [number, number, number]): THREE.Mesh {
  const radius = Math.max(.012, Math.min(...size) * .12);
  return mesh(new RoundedBoxGeometry(...size, radius, 3), material, parent, pos);
}
function sphere(parent: THREE.Object3D, size: [number, number, number], color: THREE.ColorRepresentation, pos: [number, number, number], seg = 16): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, seg, Math.max(8, Math.floor(seg * .65))); g.scale(...size); return mesh(g, mat(color), parent, pos);
}
function cylinder(parent: THREE.Object3D, r0: number, r1: number, h: number, color: THREE.ColorRepresentation, pos: [number, number, number], radial = 12): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(r1, r0, h, radial), mat(color, .62, .4), parent, pos);
}
function hullMesh(parent: THREE.Object3D, width: number, length: number, height: number, material: THREE.Material): THREE.Mesh {
  const w = width / 2, l = length / 2;
  const v = [
    [-w * .82, .12, l], [w * .82, .12, l], [w, .12, -l], [-w, .12, -l],
    [-w * .48, height * .68, l * .72], [w * .48, height * .68, l * .72], [w * .82, height, -l * .64], [-w * .82, height, -l * .64],
  ];
  const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [0, 3, 2, 1]];
  const positions: number[] = [];
  for (const face of faces) for (const i of [0, 1, 2, 0, 2, 3]) positions.push(...v[face[i]]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.computeVertexNormals();
  return mesh(geo, material, parent);
}
function planform(parent: THREE.Object3D, points: Array<[number, number]>, thickness: number, material: THREE.Material, pos: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const shape = new THREE.Shape(); shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .018, bevelThickness: .018 });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, material, parent, pos);
}
function makeBar(width: number, height: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: false })); m.renderOrder = 999; return m;
}
function makeRing(radius: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.RingGeometry(radius * .9, radius, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.y = .08; m.visible = false; return m;
}
function addRankStar(parent: THREE.Group, x: number): THREE.Mesh {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? .095 : .042;
    const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath();
  const star = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: '#f2c35b', side: THREE.DoubleSide, depthTest: false }));
  star.position.set(x, 0, 0); star.renderOrder = 1000; parent.add(star);
  return star;
}

function buildUnit(spec: UnitSpec, pal: FactionPalette): RiggedUnitMesh {
  const root = new THREE.Group(), hull = new THREE.Group(); root.add(hull);
  const scale = spec.scale ?? 1;
  let turret: THREE.Group | undefined, barrel: THREE.Group | undefined, mainRotor: THREE.Group | undefined, tailRotor: THREE.Group | undefined;
  let leftLeg: THREE.Mesh | undefined, rightLeg: THREE.Mesh | undefined, weaponArm: THREE.Mesh | undefined;
  if (spec.category === 'infantry') {
    const heavy = spec.modelType === 'heavy_inf' || spec.modelType === 'specops';
    const armor = heavy ? pal.teamDark : pal.primary;
    const gear = paintMaterial(pal);
    leftLeg = mesh(new THREE.CapsuleGeometry(.075, .25, 3, 8), mat(pal.dark), hull, [-.115, .25, 0]);
    rightLeg = mesh(new THREE.CapsuleGeometry(.075, .25, 3, 8), mat(pal.dark), hull, [.115, .25, 0]);
    box(hull, [.17, .07, .26], pal.track, [-.115, .075, .06]); box(hull, [.17, .07, .26], pal.track, [.115, .075, .06]);
    mesh(new THREE.CapsuleGeometry(heavy ? .17 : .14, .22, 4, 12), gear, hull, [0, .69, 0]);
    box(hull, [.35, .11, .24], pal.team, [0, .7, .035]);
    sphere(hull, [.14, .16, .135], pal.skin, [0, 1.01, .015], 20);
    cylinder(hull, .15, .16, .085, armor, [0, 1.105, .01], 18);
    sphere(hull, [.15, .1, .15], armor, [0, 1.145, -.01], 18);
    sphere(hull, [.13, .21, .13], pal.dark, [0, .7, -.19], 14);
    const armL = mesh(new THREE.CapsuleGeometry(.058, .23, 3, 8), mat(armor), hull, [-.21, .68, .12]); armL.rotation.z = -.65;
    const armR = mesh(new THREE.CapsuleGeometry(.058, .23, 3, 8), mat(armor), hull, [.21, .68, .13]); armR.rotation.z = .65;
    sphere(hull, [.065, .07, .07], pal.skin, [-.17, .54, .2], 12); sphere(hull, [.065, .07, .07], pal.skin, [.17, .54, .21], 12);
    const launcher = spec.modelType === 'at_inf' || spec.modelType === 'aa_inf';
    weaponArm = cylinder(hull, launcher ? .055 : .034, launcher ? .045 : .022, launcher ? .74 : .52, launcher ? pal.teamDark : pal.dark, [.12, .77, .34], 12);
    weaponArm.rotation.x = Math.PI / 2;
    cylinder(hull, launcher ? .06 : .035, launcher ? .05 : .025, .08, pal.metal, [.12, .77, .61], 12).rotation.x = Math.PI / 2;
    for (const x of [-.1, 0, .1]) box(hull, [.075, .09, .05], pal.hazard, [x - .27, .66, -.17]);
    if (spec.modelType === 'engineer') { box(hull, [.22, .23, .16], pal.hazard, [-.27, .69, -.13]); cylinder(hull, .045, .045, .24, pal.metal, [-.28, .85, -.18]); }
    if (spec.modelType === 'recon' || spec.modelType === 'specops') { box(hull, [.18, .045, .05], pal.glass, [0, 1.035, .135]); sphere(hull, [.2, .08, .14], pal.dark, [0, .85, -.2]); }
  } else {
    const air = spec.category === 'aircraft';
    const naval = spec.category === 'naval';
    const paint = paintMaterial(pal);
    const length = (naval ? 2.6 : air ? 1.85 : spec.modelType === 'heavy_mbt' ? 2.0 : 1.6) * scale;
    if (naval) {
      const frigate = spec.modelType === 'naval_frigate';
      hullMesh(hull, frigate ? 1.12 : .92, length, .62, paint);
      box(hull, [.88, .1, length * .68], pal.secondary, [0, .67, -.08]);
      box(hull, [.88, .045, .12], pal.team, [0, .72, -.04]);
      box(hull, [.42, frigate ? .45 : .3, .72], pal.secondary, [0, .88, -.34]);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(.36, .3, .42), mat(pal.glass, .2, .28)); bridge.position.set(0, .99, -.04); bridge.castShadow = true; hull.add(bridge);
      for (const z of frigate ? [-.52, .52] : [.4]) {
        const gun = new THREE.Group(); gun.position.set(0, .52, z); hull.add(gun);
        cylinder(gun, .16, .14, .13, pal.dark, [0, .06, 0], 16);
        cylinder(gun, .035, .028, .48, pal.metal, [0, .13, .25], 10).rotation.x = Math.PI / 2;
      }
      if (frigate) {
        cylinder(hull, .025, .025, .72, pal.metal, [0, 1.44, -.34], 8);
        box(hull, [.05, .05, .72], pal.metal, [0, 1.58, -.34]);
        for (const x of [-.15, .15]) cylinder(hull, .08, .08, .34, pal.dark, [x, .77, -.84], 12);
      }
    } else if (air) {
      const model = spec.modelType;
      if (model === 'helicopter' || model === 'gunship') {
        hullMesh(hull, .48, 1.36, .44, paint);
        const windscreen = mesh(new THREE.SphereGeometry(1, 16, 10), mat(pal.glass, .36, .2), hull, [0, .48, .46]); windscreen.scale.set(.2, .13, .25);
        cylinder(hull, .09, .035, .88, pal.secondary, [0, .43, -.96], 12).rotation.x = Math.PI / 2;
        planform(hull, [[-.5, .18], [-.38, -.12], [-.16, -.14], [-.13, -.5], [-.26, -.66], [.26, -.66], [.13, -.5], [.16, -.14], [.38, -.12], [.5, .18]], .06, mat(pal.primary, .12, .76), [0, .31, 0]);
        mainRotor = new THREE.Group(); mainRotor.position.y = .78; hull.add(mainRotor);
        box(mainRotor, [1.75, .035, .075], pal.dark, [0, 0, 0]);
        box(mainRotor, [.075, .035, 1.75], pal.dark, [0, 0, 0]);
        tailRotor = new THREE.Group(); tailRotor.position.set(.06, .52, -1.35); hull.add(tailRotor);
        box(tailRotor, [.035, .42, .045], pal.metal, [0, 0, 0]); box(tailRotor, [.32, .035, .045], pal.metal, [0, 0, 0]);
        cylinder(hull, .11, .08, .19, pal.dark, [0, .8, -.2], 14);
      } else {
        const bomber = model === 'bomber';
        const planePaint = paintMaterial(pal);
        const fuselage = new THREE.LatheGeometry([new THREE.Vector2(0, -1.0), new THREE.Vector2(.06, -.82), new THREE.Vector2(.1, -.45), new THREE.Vector2(.13, .12), new THREE.Vector2(.1, .5), new THREE.Vector2(.16, .68), new THREE.Vector2(.13, .76), new THREE.Vector2(0, .82)], 16);
        fuselage.rotateX(Math.PI / 2); mesh(fuselage, planePaint, hull, [0, .42, 0]);
        planform(hull, bomber
          ? [[-.13, .55], [-.36, .44], [-1.05, -.12], [-1.18, -.3], [-.45, -.18], [-.26, -.48], [-.4, -.77], [-.28, -.83], [0, -.65], [.28, -.83], [.4, -.77], [.26, -.48], [.45, -.18], [1.18, -.3], [1.05, -.12], [.36, .44], [.13, .55]]
          : [[-.12, .55], [-.2, .33], [-.82, -.2], [-.9, -.38], [-.3, -.28], [-.2, -.58], [-.38, -.78], [-.28, -.83], [0, -.66], [.28, -.83], [.38, -.78], [.2, -.58], [.3, -.28], [.9, -.38], [.82, -.2], [.2, .33], [.12, .55]],
        .07, planePaint, [0, .34, 0]);
        const cockpit = mesh(new THREE.SphereGeometry(1, 18, 12), mat(pal.glass, .4, .18), hull, [0, .49, .37]); cockpit.scale.set(.105, .08, .24);
        planform(hull, [[-.16, -.48], [-.11, -.57], [-.08, -.82], [-.24, -.9], [-.23, -1], [0, -.92], [.23, -1], [.24, -.9], [.08, -.82], [.11, -.57], [.16, -.48]], .05, mat(pal.team, .12, .74), [0, .37, 0]);
        if (bomber) for (const side of [-1, 1]) {
          const engine = mesh(new THREE.CylinderGeometry(.11, .14, .55, 16), mat(pal.dark, .22, .68), hull, [side * .43, .27, -.05]); engine.rotation.x = Math.PI / 2;
          cylinder(hull, .095, .095, .025, pal.metal, [side * .43, .27, .23], 16).rotation.x = Math.PI / 2;
        }
      }
    } else {
      const wheeled = spec.modelType === 'supply_truck' || spec.modelType === 'technical' || spec.modelType === 'scout';
      const heavy = spec.modelType === 'heavy_mbt';
      const bodyLength = length * (spec.modelType === 'artillery' ? 1.12 : 1);
      hullMesh(hull, heavy ? .98 : .86, bodyLength, .58, paint);
      const accent = new THREE.Color(pal.team).lerp(new THREE.Color(pal.primary), .52);
      if (wheeled) {
        const axles = spec.modelType === 'supply_truck' ? [-.58, -.16, .43] : [-.46, .42];
        for (const side of [-1, 1]) for (const z of axles) {
          const wheel = mesh(new THREE.CylinderGeometry(.15, .15, .13, 16), mat(pal.track, .05, .94), hull, [side * .43, .18, z]); wheel.rotation.z = Math.PI / 2;
          const hub = mesh(new THREE.CylinderGeometry(.065, .065, .14, 12), mat(pal.metal, .55, .5), hull, [side * .43, .18, z]); hub.rotation.z = Math.PI / 2;
        }
        if (spec.modelType === 'supply_truck') {
          box(hull, [.68, .36, .74], accent, [0, .55, -.32]);
          detailedBox(hull, [.64, .38, .42], paint, [0, .58, .37]);
          for (const side of [-1, 1]) { const glass = box(hull, [.035, .15, .22], pal.glass, [side * .331, .66, .5]); glass.material = mat(pal.glass, .35, .22); }
          box(hull, [.14, .05, .055], pal.hazard, [0, .77, .47]);
        } else {
          detailedBox(hull, [.7, .3, .62], paint, [0, .51, -.08]);
          for (const side of [-1, 1]) { const window = box(hull, [.035, .12, .2], pal.glass, [side * .35, .59, .17]); window.material = mat(pal.glass, .38, .2); }
          if (spec.modelType === 'technical') {
            cylinder(hull, .07, .05, .5, pal.dark, [0, .72, -.33], 12);
            const gun = cylinder(hull, .035, .025, .46, pal.metal, [0, .98, -.33], 10); gun.rotation.x = Math.PI / 2;
            box(hull, [.13, .08, .12], pal.team, [0, .74, -.33]);
          }
        }
      } else {
        for (const side of [-1, 1]) {
          box(hull, [.19, .35, bodyLength * .88], pal.track, [side * .43, .24, 0]);
          box(hull, [.07, .22, bodyLength * .75], accent, [side * .52, .34, -.015]);
          const count = heavy ? 7 : 6;
          for (let i = 0; i < count; i++) {
            const z = -bodyLength * .35 + i * bodyLength * .7 / (count - 1);
            const wheel = mesh(new THREE.CylinderGeometry(.095, .095, .07, 16), mat(pal.dark, .04, .92), hull, [side * .54, .22, z]); wheel.rotation.z = Math.PI / 2;
            const hub = mesh(new THREE.CylinderGeometry(.046, .046, .075, 12), mat(pal.metal, .62, .45), hull, [side * .54, .22, z]); hub.rotation.z = Math.PI / 2;
          }
        }
      }
      // Role-specific hull equipment gives APCs and IFVs different read-at-a-glance
      // construction even before faction paint or the weapon turret is considered.
      if (spec.modelType === 'apc') {
        detailedBox(hull, [.62, .32, .72], paint, [0, .55, -.23]);
        for (const side of [-1, 1]) {
          const port = box(hull, [.035, .07, .12], pal.dark, [side * .326, .53, -.18]);
          port.rotation.y = side * .08;
        }
        box(hull, [.5, .045, .08], pal.metal, [0, .39, -.68]);
        for (const x of [-.2, .2]) box(hull, [.035, .11, .035], pal.hazard, [x, .48, -.7]);
      } else if (spec.modelType === 'ifv') {
        detailedBox(hull, [.58, .2, .56], paint, [0, .59, -.18]);
        box(hull, [.68, .1, .1], pal.team, [0, .68, -.2]);
        for (const side of [-1, 1]) {
          cylinder(hull, .055, .045, .13, pal.metal, [side * .42, .53, -.15], 10).rotation.x = Math.PI / 2;
          sphere(hull, [.055, .045, .04], pal.glass, [side * .42, .53, -.15], 10);
        }
      } else if (spec.modelType === 'artillery') {
        box(hull, [.46, .12, .12], pal.dark, [0, .2, -.75]);
        for (const side of [-1, 1]) {
          const stabilizer = box(hull, [.07, .08, .5], pal.metal, [side * .48, .16, -.63]);
          stabilizer.rotation.y = side * .18;
          cylinder(hull, .035, .035, .11, pal.dark, [side * .48, .12, -.84], 10);
        }
      }
      // Faction kits add structural identity: Helios sensor pods, Iron Pact
      // applique armor, and Meridian field packs/antenna. These are real meshes.
      if (spec.faction === 'helios') {
        for (const side of [-1, 1]) {
          detailedBox(hull, [.13, .13, .23], mat(pal.secondary), [side * .49, .55, -.28]);
          sphere(hull, [.045, .045, .045], pal.glass, [side * .49, .61, -.27], 10);
        }
      } else if (spec.faction === 'iron_pact') {
        for (const side of [-1, 1]) {
          detailedBox(hull, [.08, .32, .62], mat(pal.teamDark), [side * .5, .39, -.05]);
          for (const z of [-.25, .12]) cylinder(hull, .025, .025, .025, pal.metal, [side * .55, .39, z], 8);
        }
      } else {
        box(hull, [.25, .2, .2], pal.hazard, [.31, .51, -.45]);
        box(hull, [.19, .16, .18], pal.dark, [-.32, .48, -.47]);
        cylinder(hull, .018, .018, .32, pal.metal, [-.3, .77, -.42], 8);
      }
      const truck = spec.modelType === 'supply_truck';
      if (!truck && spec.modelType !== 'technical') {
        turret = new THREE.Group(); turret.position.set(0, .54, -.08); hull.add(turret);
        cylinder(turret, heavy ? .37 : .29, heavy ? .35 : .27, .12, pal.dark, [0, .03, 0], 20);
        detailedBox(turret, [heavy ? .7 : .56, .24, heavy ? .78 : .62], paint, [0, .16, -.02]);
        box(turret, [heavy ? .72 : .58, .055, .13], accent, [0, .2, -.25]);
        cylinder(turret, .11, .09, .12, pal.dark, [0, .29, -.2], 14);
        sphere(turret, [.09, .05, .09], pal.glass, [0, .36, -.2], 12);
        barrel = new THREE.Group(); barrel.position.set(0, .2, .16); turret.add(barrel);
        const gunLength = spec.modelType === 'artillery' ? 1.15 : spec.modelType === 'heavy_mbt' ? .96 : .74;
        const gun = cylinder(barrel, .052, .038, gunLength, pal.metal, [0, 0, gunLength * .45], 14); gun.rotation.x = Math.PI / 2;
        cylinder(barrel, .066, .052, .14, pal.dark, [0, 0, gunLength * .9], 14).rotation.x = Math.PI / 2;
        cylinder(barrel, .07, .07, .026, pal.metal, [0, 0, gunLength * .97], 16).rotation.x = Math.PI / 2;
        // Small capped armor studs make the military hardware read as carefully assembled
        // brick-built kits while the low hull, tracks, optics, and weapon silhouettes stay grounded.
        const turretTop = .54 + .16 + .12;
        for (const x of [-.2, .2]) for (const z of [-.22, .22]) {
          cylinder(turret, .045, .045, .035, accent, [x, turretTop, z], 10);
        }
      }
      if (spec.modelType === 'missile_car' || spec.modelType === 'mlrs' || spec.modelType === 'mobile_aa') {
        const launcher = new THREE.Group(); launcher.position.set(0, .62, -.12); hull.add(launcher);
        const count = spec.modelType === 'mobile_aa' ? 2 : 4;
        for (let side = -1; side <= 1; side += 2) {
          box(launcher, [.32, .3, .66], pal.dark, [side * .2, .12, -.02]);
          for (let n = 0; n < count; n++) cylinder(launcher, .055, .055, .53, pal.metal, [side * .2 + (n % 2 ? .075 : -.075), .11 + Math.floor(n / 2) * .12, .29], 12).rotation.x = Math.PI / 2;
        }
        launcher.rotation.x = -.22;
      }
      if (spec.modelType === 'radar_ew') {
        cylinder(hull, .035, .035, .48, pal.metal, [0, .82, -.1], 10);
        const dish = new THREE.Mesh(new THREE.SphereGeometry(.34, 20, 12, 0, Math.PI * 2, 0, Math.PI * .48), mat(pal.glass, .34, .25)); dish.position.set(0, 1.06, -.1); dish.rotation.x = -.4; dish.castShadow = true; hull.add(dish);
      }
    }
  }
  const radius = spec.category === 'infantry' ? .55 : spec.category === 'aircraft' ? .9 : 1.05 * scale;
  const selectionRing = makeRing(radius, pal.teamRing);
  const hpBg = makeBar(radius * 1.5, .12, 0x141b22), hpFill = makeBar(radius * 1.42, .08, 0x67dc78);
  hpBg.position.y = spec.category === 'infantry' ? 1.48 : 1.42; hpFill.position.y = hpBg.position.y; hpBg.visible = hpFill.visible = false;
  const vetGroup = new THREE.Group();
  vetGroup.position.y = spec.category === 'infantry' ? 1.55 : 1.7;
  addRankStar(vetGroup, -.11);
  addRankStar(vetGroup, .11);
  vetGroup.children[1].visible = false;
  vetGroup.visible = false;
  root.add(selectionRing, hpBg, hpFill, vetGroup);
  return { root, hull, turret, barrel, mainRotor, tailRotor, leftLeg, rightLeg, weaponArm, selectionRing, hpBg, hpFill, vetGroup };
}

export function createUnitMesh(spec: UnitSpec): RiggedUnitMesh { return buildUnit(spec, FACTION_PALETTES[spec.faction]); }

export function createBuildingMesh(type: BuildingType, faction: FactionId, footprintW: number, footprintH: number): RiggedBuildingMesh {
  const pal = FACTION_PALETTES[faction], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const w = Math.max(1.8, footprintW * .78), d = Math.max(1.8, footprintH * .78);
  const height = type === 'hq' ? 2.25 : type === 'factory' || type === 'hangar' ? 1.65 : type === 'power' ? 2.35 : type === 'bunker' ? .92 : 1.42;
  const buildingPaint = paintMaterial(pal);
  const concrete = mat('#77796f', .02, .94), darkConcrete = mat('#454b48', .03, .92);
  box(body, [w + .38, .22, d + .38], pal.dark, [0, .11, 0]);
  detailedBox(body, [w, .16, d], concrete, [0, .3, 0]);
  const main = type === 'hq' || type === 'factory' || type === 'hangar' || type === 'tech_center' ? buildingPaint : mat(pal.secondary, .04, .86);
  if (type === 'turret' || type === 'aa_battery') {
    cylinder(body, w * .46, w * .38, .35, pal.dark, [0, .55, 0], 16);
    cylinder(body, w * .34, w * .28, height, pal.secondary, [0, .55 + height / 2, 0], 20);
    cylinder(body, w * .37, w * .37, .13, pal.dark, [0, .59 + height, 0], 20);
  } else {
    const shell = detailedBox(body, [w * .82, height, d * .78], main, [0, .3 + height / 2, 0]);
    // Concrete parapet and restrained faction identification keep the roof and walls functional.
    detailedBox(body, [w * .88, .1, d * .82], darkConcrete, [0, .32 + height, 0]);
    // Modular roof caps echo scale model construction without turning the bases into toys.
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      cylinder(body, .055, .055, .04, pal.metal, [x * w * .31, .39 + height, z * d * .27], 10);
    }
    const badge = detailedBox(body, [w * .24, .24, .045], mat(pal.team, .08, .78), [0, .6 + height * .28, d * .397]);
    badge.castShadow = false;
    box(body, [w * .88, .1, .09], pal.dark, [0, .37, d * .42]);
    if (type === 'power') for (const x of [-.27, .27]) {
      cylinder(body, .16, .12, height * 1.12, pal.metal, [x * w, .35 + height * .56, 0], 16);
      cylinder(body, .19, .19, .08, pal.dark, [x * w, .39 + height * 1.12, 0], 16);
    }
    if (type === 'factory' || type === 'hangar') {
      box(body, [w * .58, height * .48, .09], pal.dark, [0, .32 + height * .24, d * .4]);
      box(body, [w * .64, .12, .12], pal.metal, [0, .4 + height * .53, d * .4]);
      for (const x of [-.37, .37]) box(body, [.08, height * .76, .08], pal.dark, [x * w, .33 + height * .39, d * .41]);
    }
    if (type === 'hq') {
      const upper = detailedBox(body, [w * .48, height * .48, d * .48], buildingPaint, [-w * .12, .38 + height * .74, -.12]);
      upper.castShadow = true;
      cylinder(body, .42, .42, .1, pal.hazard, [-w * .12, .44 + height * .98, -.12], 24);
      const helipad = detailedBox(body, [.64, .055, .64], darkConcrete, [-w * .12, .51 + height * .98, -.12]);
      cylinder(body, .24, .24, .025, pal.hazard, [-w * .12, .55 + height * .98, -.12], 24);
      for (const x of [-1, 1]) for (const z of [-1, 1]) box(body, [.11, .08, .11], pal.team, [x * w * .34, .47 + height * .98, z * d * .3]);
      helipad.castShadow = false;
    }
    if (type === 'barracks') {
      for (const x of [-.25, 0, .25]) box(body, [w * .13, height * .24, .055], pal.glass, [x * w, .35 + height * .55, d * .4]);
      box(body, [w * .58, .13, d * .12], pal.dark, [0, .35 + height, 0]);
    }
    if (type === 'refinery') {
      for (const x of [-.29, .29]) {
        cylinder(body, w * .12, w * .12, height * .72, pal.primary, [x * w, .32 + height * .36, -.12], 18);
        cylinder(body, w * .13, w * .13, .12, pal.team, [x * w, .36 + height * .72, -.12], 18);
      }
      cylinder(body, .09, .065, height * .55, pal.metal, [w * .35, .32 + height * .28, d * .28], 10);
    }
    if (type === 'supply_depot') {
      for (const x of [-.3, 0, .3]) box(body, [w * .22, height * .22, d * .18], pal.hazard, [x * w, .43, -d * .18]);
      box(body, [w * .72, .12, .12], pal.dark, [0, .54, d * .36]);
    }
    if (type === 'repair_bay') {
      box(body, [w * .58, height * .36, .12], pal.dark, [0, .35 + height * .18, d * .4]);
      for (const x of [-.34, .34]) cylinder(body, .045, .045, height * .9, pal.hazard, [x * w, .38 + height * .45, d * .3], 10);
    }
    if (type === 'tech_center') {
      cylinder(body, w * .17, w * .17, .16, pal.dark, [0, .38 + height, 0], 16);
      sphere(body, [w * .17, height * .14, d * .17], pal.glass, [0, .5 + height, 0], 18);
    }
    if (type === 'bunker') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * .58, .52, 4), darkConcrete); roof.position.set(0, .4 + height * .75, 0); roof.rotation.y = Math.PI / 4; roof.castShadow = true; body.add(roof);
      box(body, [w * .5, .1, .045], pal.glass, [0, .55, d * .38]);
    }
    if (type === 'hangar') {
      const roof = detailedBox(body, [w * .9, .12, d * .84], mat(pal.secondary, .08, .74), [0, .38 + height, 0]); roof.castShadow = true;
    }
    shell.castShadow = true;
  }
  let turret: THREE.Group | undefined, radar: THREE.Group | undefined, emitter: THREE.Group | undefined;
  if (type === 'turret' || type === 'aa_battery') {
    turret = new THREE.Group(); turret.position.set(0, .68 + height, 0); body.add(turret);
    cylinder(turret, .35, .28, .4, pal.team, [0, .18, 0], 14);
    box(turret, [.14, .13, type === 'aa_battery' ? .85 : .67], pal.metal, [0, .26, .43]);
  }
  if (type === 'radar' || type === 'hq') {
    radar = new THREE.Group(); radar.position.set(0, .3 + height, 0); body.add(radar);
    cylinder(radar, .045, .045, .68, pal.metal, [0, .34, 0], 8);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(.34, 18, 10, 0, Math.PI * 2, 0, Math.PI * .52), mat(pal.glow)); dish.position.set(0, .64, 0); dish.rotation.x = -.4; radar.add(dish);
  }
  if (type === 'superweapon') { emitter = new THREE.Group(); emitter.position.y = .3 + height; body.add(emitter); cylinder(emitter, .3, .12, .8, pal.glow, [0, .4, 0], 16); }
  const glowStrip = mesh(new THREE.PlaneGeometry(w * .9, d * .9), new THREE.MeshBasicMaterial({ color: pal.team, transparent: true, opacity: .08, side: THREE.DoubleSide }), root, [0, .04, 0]); glowStrip.rotation.x = -Math.PI / 2;
  const selectionRing = makeRing(Math.max(w, d) * .68, pal.teamRing);
  const hpBg = makeBar(w * .85, .14, 0x141b22), hpFill = makeBar(w * .82, .1, 0x67dc78), progressFill = makeBar(w * .82, .08, 0x52c8ff);
  hpBg.position.y = height + 1.25; hpFill.position.y = hpBg.position.y; progressFill.position.y = height + 1.04;
  hpBg.visible = hpFill.visible = progressFill.visible = false; root.add(selectionRing, hpBg, hpFill, progressFill);
  return { root, body, turret, radar, emitter, glowStrip, hpBg, hpFill, progressFill, selectionRing, baseHeight: height + .3 };
}

export function createPropMesh(kind: 'tree' | 'rock' | 'cactus' | 'ruin' | 'container' | 'lamp', foliageA: string, foliageB: string, rockColor: string): THREE.Mesh {
  const root = new THREE.Group();
  if (kind === 'tree') {
    cylinder(root, .13, .2, 1.25, '#59402d', [0, .62, 0], 10);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(.78, 1.55, 10, 3), mat(foliageA)); crown.position.set(0, 1.72, 0); crown.castShadow = true; crown.receiveShadow = true; root.add(crown);
    const crownTop = new THREE.Mesh(new THREE.ConeGeometry(.52, 1.05, 10, 2), mat(foliageB)); crownTop.position.set(.05, 2.2, -.03); crownTop.castShadow = true; root.add(crownTop);
  } else if (kind === 'cactus') {
    cylinder(root, .2, .16, 1.55, foliageA, [0, .78, 0], 12);
    cylinder(root, .085, .075, .55, foliageB, [.3, .72, 0], 10).rotation.z = Math.PI / 2;
    cylinder(root, .075, .075, .43, foliageB, [.52, .93, 0], 10);
    cylinder(root, .075, .065, .48, foliageB, [-.27, 1.0, 0], 10).rotation.z = Math.PI / 2;
    cylinder(root, .065, .065, .37, foliageB, [-.46, 1.18, 0], 10);
  } else if (kind === 'rock' || kind === 'ruin') {
    const rock = new THREE.DodecahedronGeometry(kind === 'ruin' ? .62 : .5, 1);
    const positions = rock.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) { const n = 1 + .13 * Math.sin(i * 11.7); positions.setXYZ(i, positions.getX(i) * n * 1.15, positions.getY(i) * n * (kind === 'ruin' ? 1.35 : .72), positions.getZ(i) * n); }
    rock.computeVertexNormals();
    const boulder = mesh(rock, mat(rockColor), root, [0, kind === 'ruin' ? .43 : .28, 0]); boulder.material = mat(rockColor, 0, .96);
    if (kind === 'ruin') box(root, [.38, .8, .26], '#62676a', [.23, .75, -.08]);
  } else if (kind === 'container') {
    box(root, [1.1, .55, .65], '#a96738', [0, .28, 0]);
    for (let x = -.42; x <= .42; x += .28) box(root, [.045, .48, .67], '#d28b4d', [x, .29, 0]);
  } else {
    cylinder(root, .045, .045, 1.4, '#525e66', [0, .7, 0], 8); sphere(root, [.13, .13, .13], '#ffe59a', [0, 1.43, 0]);
  }
  const holder = new THREE.Mesh(new THREE.BufferGeometry(), mat('#ffffff')); holder.add(root); return holder;
}

export function createResourceNodeMesh(kind: 'supplies' | 'materials' | 'oil'): THREE.Mesh {
  const g = new THREE.Group();
  if (kind === 'supplies') for (const [x, z] of [[-.3, -.25], [.28, -.2], [0, .28]] as [number, number][]) box(g, [.52, .48, .48], '#b88743', [x, .34, z]);
  else if (kind === 'materials') for (const [x, y, z, s] of [[-.25, .35, 0, .3], [.12, .5, -.18, .4], [.3, .3, .2, .25]] as number[][]) { const crystal = mesh(new THREE.OctahedronGeometry(s), mat('#52bdd0', .18, .34), g, [x, y, z]); crystal.scale.y = 1.45; }
  else {
    const derrick = new THREE.Mesh(new THREE.CylinderGeometry(.3, .42, 1.4, 8), mat('#4e5d61', .38, .54));
    derrick.position.y = .72; derrick.castShadow = true; derrick.receiveShadow = true;
    for (const x of [-.3, .3]) cylinder(g, .035, .035, 1.15, '#343e43', [x, .68, 0], 8);
    box(g, [.9, .12, .18], '#cc993f', [0, 1.35, .05]); derrick.add(g); return derrick;
  }
  const out = new THREE.Mesh(new THREE.BufferGeometry(), mat('#ffffff')); out.add(g); return out;
}

export function createRubbleMesh(scale: number, color: string): THREE.Mesh {
  const m = mesh(new THREE.DodecahedronGeometry(.5, 0), mat(color), new THREE.Group()); m.scale.set(scale * 1.2, scale * .45, scale); return m;
}
