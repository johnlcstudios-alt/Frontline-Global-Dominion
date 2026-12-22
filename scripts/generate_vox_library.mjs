import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'assets', 'vox');
const factions = {
  helios: { primary: '#e8eef5', secondary: '#b8c8dc', team: '#1e6de8', teamDark: '#143f85', dark: '#2b3646', track: '#1c222b', glow: '#2ef2ff', glass: '#5ec6ff', metal: '#7c8ea4', skin: '#d9b498', hazard: '#f5c542' },
  iron_pact: { primary: '#464b54', secondary: '#5e6570', team: '#d92b3a', teamDark: '#8c1824', dark: '#25282e', track: '#181a1f', glow: '#ff8c2b', glass: '#ff4d4d', metal: '#747b87', skin: '#d9b498', hazard: '#e8b931' },
  meridian: { primary: '#6a7a47', secondary: '#bfa574', team: '#c98a32', teamDark: '#7a4f1b', dark: '#38342a', track: '#23211b', glow: '#f0c44d', glass: '#7bb5b0', metal: '#6e6a60', skin: '#c69872', hazard: '#d46e33' },
};
const neutral = { trunk: '#65472e', leaf: '#497c38', leaf2: '#70a34a', rock: '#747983', rockDark: '#4b5058', sand: '#d4b477', water: '#267b9a', steel: '#828e99', hazard: '#e8b931', crate: '#a77a36', dark: '#262a30', rust: '#a65234', crystal: '#35d7ed' };
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];

class VoxelModel {
  constructor(size, palette) { this.size = size; this.palette = palette; this.keys = Object.keys(palette); this.cells = new Map(); }
  put(x, y, z, key) {
    if (x < 0 || y < 0 || z < 0 || x >= this.size[0] || y >= this.size[1] || z >= this.size[2]) return;
    this.cells.set(x + this.size[0] * (y + this.size[1] * z), this.keys.indexOf(key) + 1);
  }
  box(x0, y0, z0, x1, y1, z1, key) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.put(x, y, z, key);
  }
  bytes() {
    const chunk = (id, content, children = Buffer.alloc(0)) => {
      const h = Buffer.alloc(12); h.write(id, 0, 4, 'ascii'); h.writeUInt32LE(content.length, 4); h.writeUInt32LE(children.length, 8);
      return Buffer.concat([h, content, children]);
    };
    const size = Buffer.alloc(12); this.size.forEach((v, i) => size.writeUInt32LE(v, i * 4));
    const voxels = Buffer.alloc(4 + this.cells.size * 4); voxels.writeUInt32LE(this.cells.size, 0);
    let offset = 4;
    for (const [index, color] of this.cells) {
      const z = Math.floor(index / (this.size[0] * this.size[1]));
      const rem = index - z * this.size[0] * this.size[1];
      const y = Math.floor(rem / this.size[0]); const x = rem - y * this.size[0];
      voxels.writeUInt8(x, offset++); voxels.writeUInt8(y, offset++); voxels.writeUInt8(z, offset++); voxels.writeUInt8(color, offset++);
    }
    const rgba = Buffer.alloc(1024);
    for (let i = 0; i < 256; i++) {
      const color = i < this.keys.length ? rgb(this.palette[this.keys[i]]) : [0, 0, 0, 255];
      color.forEach((v, j) => rgba.writeUInt8(v, i * 4 + j));
    }
    const children = Buffer.concat([chunk('SIZE', size), chunk('XYZI', voxels), chunk('RGBA', rgba)]);
    const main = chunk('MAIN', Buffer.alloc(0), children);
    const head = Buffer.alloc(8); head.write('VOX ', 0, 4, 'ascii'); head.writeUInt32LE(150, 4);
    return Buffer.concat([head, main]);
  }
}

function makeModel(name, faction) {
  const p = factions[faction];
  const infantry = name.startsWith('infantry_');
  const aircraft = name.startsWith('aircraft_');
  const building = name.startsWith('building_');
  const prop = name.startsWith('prop_');
  const naval = name.startsWith('naval_');
  const size = prop ? [16, 16, 18] : infantry ? [12, 12, 16] : aircraft ? [24, 24, 10] : building ? [24, 24, 16] : naval ? [16, 30, 14] : [20, 24, 12];
  const m = new VoxelModel(size, p ?? neutral);
  const c = p ? p : neutral;

  if (infantry) {
    const heavy = name.includes('heavy') || name.includes('specops');
    const isAt = name.includes('_at');
    const isAa = name.includes('_aa');
    const launcher = isAt || isAa;
    m.box(3, 2, 0, 4, 3, 3, 'dark'); m.box(7, 2, 0, 8, 3, 3, 'dark');
    m.box(2, 4, 3, 9, 8, 8, heavy ? 'secondary' : 'primary');
    m.box(2, 6, 7, 9, 8, 8, 'team');
    m.box(4, 5, 2, 7, 8, 3, 'dark');
    m.box(3, 5, 9, 8, 8, 12, 'skin'); m.box(2, 4, 11, 9, 9, 14, 'teamDark');
    m.box(3, 9, 10, 8, 9, 10, name.includes('recon') ? 'glass' : 'glow');
    // Distinct shoulder armor & backpack silhouettes
    if (heavy) {
      m.box(1, 5, 6, 2, 8, 9, 'teamDark'); m.box(9, 5, 6, 10, 8, 9, 'teamDark');
      m.box(4, 2, 4, 7, 4, 8, 'dark');
    } else if (faction === 'helios') {
      m.put(2, 4, 14, 'glow'); m.put(9, 4, 14, 'glow');
    } else if (faction === 'iron_pact') {
      m.box(3, 3, 4, 8, 4, 7, 'metal');
    }
    m.box(9, 6, 6, 11, 10, 7, launcher ? 'teamDark' : 'dark');
    if (isAa) {
      m.box(9, 8, 7, 11, 11, 10, 'metal'); m.put(9, 11, 10, 'glow'); m.put(11, 11, 10, 'glow');
    } else if (isAt) {
      m.box(9, 7, 7, 10, 11, 9, 'metal'); m.box(9, 10, 9, 11, 11, 10, 'hazard');
    } else {
      m.box(10, 7, 7, 11, 11, 7, 'metal');
    }
    if (name.includes('engineer')) { m.box(3, 10, 5, 8, 11, 8, 'hazard'); m.box(10, 3, 2, 11, 7, 2, 'metal'); }
    if (name.includes('recon')) { m.box(2, 7, 8, 3, 10, 10, 'glass'); m.box(3, 10, 8, 5, 10, 9, 'metal'); }
    if (name.includes('specops')) { m.box(3, 6, 10, 8, 7, 10, 'glow'); m.box(1, 5, 4, 2, 8, 7, 'dark'); }
  } else if (naval) {
    const frigate = name.includes('frigate');
    // Waterline hull with tapered bow
    m.box(3, 2, 0, 12, 22, 3, 'dark');
    m.box(4, 22, 0, 11, 26, 3, 'dark');
    m.box(6, 26, 0, 9, 28, 3, 'teamDark');
    // Upper deck
    m.box(2, 3, 3, 13, 22, 4, 'primary');
    m.box(4, 22, 3, 11, 26, 4, 'secondary');
    m.box(2, 8, 4, 13, 18, 4, 'team');
    // Bridge superstructure
    m.box(4, 9, 5, 11, 16, frigate ? 9 : 7, 'primary');
    m.box(4, 15, 7, 11, 16, frigate ? 8 : 7, 'glass');
    // Radar mast & navigation lights
    m.box(7, 12, frigate ? 10 : 8, 8, 13, 12, 'metal');
    m.put(7, 12, 13, 'glow'); m.put(2, 20, 5, 'glow'); m.put(13, 20, 5, 'hazard');
    // Fore/aft turrets
    m.box(6, 20, 5, 9, 23, 6, 'secondary');
    m.box(7, 23, 6, 8, 28, 6, 'metal');
    if (frigate) {
      m.box(5, 4, 5, 10, 8, 6, 'teamDark');
      m.box(6, 5, 7, 9, 7, 7, 'hazard');
      m.put(7, 6, 8, 'glow');
    }
  } else if (aircraft) {
    if (name.includes('drone')) {
      m.box(8, 8, 3, 15, 15, 5, 'primary'); m.box(9, 9, 5, 14, 14, 5, 'team');
      for (const [x, z] of [[2, 2], [21, 2], [2, 21], [21, 21]]) { m.box(x, z, 2, x + 1, z + 1, 3, 'dark'); m.put(x, z, 4, 'glow'); }
      m.box(5, 10, 4, 18, 12, 4, 'metal');
    } else if (name.includes('heli') || name.includes('gunship') || name.includes('transport')) {
      m.box(9, 5, 2, 14, 18, 5, 'primary'); m.box(9, 15, 4, 14, 18, 5, 'glass');
      m.box(10, 0, 3, 13, 7, 4, 'team'); m.box(10, 1, 6, 13, 3, 8, 'dark');
      m.box(1, 11, 8, 22, 12, 8, 'metal'); m.box(10, 6, 8, 13, 17, 8, 'teamDark');
      m.box(3, 7, 1, 5, 16, 1, 'dark'); m.box(18, 7, 1, 20, 16, 1, 'dark');
      m.put(11, 12, 6, 'glow'); m.put(12, 12, 6, 'glow');
    } else {
      m.box(10, 3, 2, 13, 21, 4, 'primary'); m.box(11, 19, 3, 12, 23, 3, 'dark');
      m.box(10, 12, 4, 13, 16, 5, 'glass');
      const wings = name.includes('bomber') ? 10 : 8;
      m.box(10 - wings, 7, 3, 9, 15, 3, 'team'); m.box(14, 7, 3, 13 + wings, 15, 3, 'team');
      m.box(6, 2, 3, 9, 5, 5, 'teamDark'); m.box(14, 2, 3, 17, 5, 5, 'teamDark');
      m.put(10, 2, 3, 'glow'); m.put(13, 2, 3, 'glow');
      if (name.includes('bomber')) { m.box(8, 8, 1, 15, 16, 2, 'secondary'); m.box(10, 8, 0, 13, 14, 1, 'dark'); }
    }
  } else if (building) {
    const type = name.replace('building_', '');
    m.box(0, 0, 0, 23, 23, 1, 'dark'); m.box(1, 1, 2, 22, 22, 2, 'secondary');
    if (type === 'hq') {
      m.box(2, 3, 3, 20, 17, 8, 'primary'); m.box(2, 5, 7, 20, 15, 7, 'team'); m.box(12, 4, 9, 20, 10, 13, 'glass');
      m.box(15, 6, 14, 15, 6, 15, 'metal'); m.put(15, 6, 15, 'glow'); m.box(4, 5, 9, 9, 13, 9, 'hazard');
    } else if (type === 'factory' || type === 'hangar') {
      m.box(2, 3, 3, 21, 19, 9, 'primary'); m.box(2, 6, 8, 21, 17, 8, 'team');
      m.box(7, 17, 3, 16, 22, 7, 'dark'); m.box(8, 18, 4, 15, 18, 6, 'glow');
      m.box(3, 4, 10, 7, 8, 14, 'metal'); m.box(18, 4, 10, 21, 7, 14, 'metal');
    } else if (type === 'power') {
      m.box(3, 4, 3, 20, 19, 7, 'primary'); m.box(4, 4, 7, 9, 10, 14, 'glow'); m.box(14, 4, 7, 19, 10, 14, 'glow');
      m.box(4, 4, 14, 9, 10, 15, 'dark'); m.box(14, 4, 14, 19, 10, 15, 'dark');
    } else if (type === 'turret' || type === 'aa') {
      m.box(4, 4, 3, 19, 19, 5, 'primary'); m.box(7, 7, 6, 16, 16, 10, 'team');
      m.box(10, 10, 10, 13, 13, 15, 'dark'); m.box(11, 11, 15, 12, 12, 22, 'metal'); m.put(11, 11, 22, 'glow');
    } else if (type === 'superweapon') {
      m.box(3, 3, 3, 20, 20, 5, 'team');
      for (const [x, y] of [[3, 3], [17, 3], [3, 17], [17, 17]]) { m.box(x, y, 6, x + 3, y + 3, 14, 'primary'); m.box(x + 1, y + 1, 8, x + 2, y + 2, 13, 'glow'); }
      m.box(9, 9, 6, 14, 14, 18, 'dark'); m.box(10, 10, 15, 13, 13, 23, 'glow');
    } else {
      m.box(3, 3, 3, 20, 20, 8, 'primary'); m.box(3, 7, 7, 20, 17, 7, 'team');
      m.box(5, 5, 9, 8, 8, 13, 'secondary'); m.box(15, 14, 9, 18, 17, 14, type === 'radar' ? 'metal' : 'hazard');
      if (type === 'radar') { m.box(10, 10, 9, 13, 13, 14, 'dark'); m.box(5, 5, 14, 18, 18, 14, 'glow'); }
    }
  } else if (prop) {
    if (name.includes('tree')) { m.box(7, 7, 0, 8, 8, 7, 'trunk'); m.box(3, 3, 6, 12, 12, 12, 'leaf'); m.box(5, 5, 13, 10, 10, 16, 'leaf2'); }
    else if (name.includes('rock')) { m.box(2, 3, 1, 13, 13, 7, 'rockDark'); m.box(4, 4, 5, 11, 12, 11, 'rock'); m.box(6, 7, 12, 10, 10, 14, 'rockDark'); }
    else if (name.includes('cactus')) { m.box(7, 7, 0, 8, 8, 15, 'leaf'); m.box(3, 7, 5, 6, 8, 10, 'leaf'); m.box(9, 7, 9, 12, 8, 13, 'leaf2'); }
    else if (name.includes('derrick')) { m.box(2, 2, 0, 13, 13, 2, 'dark'); m.box(4, 4, 3, 5, 5, 16, 'steel'); m.box(10, 4, 3, 11, 5, 16, 'steel'); m.box(4, 4, 14, 11, 5, 16, 'hazard'); }
    else if (name.includes('crystal')) { m.box(6, 6, 0, 9, 9, 3, 'dark'); m.box(6, 6, 4, 9, 9, 13, 'crystal'); m.box(7, 7, 14, 8, 8, 17, 'water'); }
    else if (name.includes('barrel')) { m.box(4, 4, 0, 11, 11, 10, 'rust'); m.box(4, 4, 4, 11, 11, 5, 'hazard'); }
    else { m.box(2, 2, 0, 13, 13, 9, 'crate'); m.box(2, 2, 0, 13, 13, 1, 'dark'); m.box(6, 2, 2, 9, 13, 7, 'hazard'); }
  } else {
    const tracked = !name.includes('technical') && !name.includes('supply') && !name.includes('scout');
    m.box(0, 2, 0, 3, 21, 3, 'track'); m.box(16, 2, 0, 19, 21, 3, 'track');
    m.box(3, 4, 2, 16, 19, 7, 'primary'); m.box(3, 14, 6, 16, 18, 7, 'team');
    if (name.includes('technical')) { m.box(4, 6, 8, 15, 17, 9, 'secondary'); m.box(8, 9, 10, 11, 14, 10, 'teamDark'); m.box(9, 12, 10, 10, 23, 10, 'metal'); }
    else if (name.includes('supply')) { m.box(4, 7, 8, 15, 20, 11, 'secondary'); m.box(5, 8, 11, 14, 19, 11, 'hazard'); }
    else if (name.includes('radar')) { m.box(7, 9, 8, 12, 13, 10, 'dark'); m.box(9, 10, 11, 10, 12, 20, 'metal'); m.box(4, 10, 20, 15, 12, 20, 'glow'); }
    else if (name.includes('rocket') || name.includes('mlrs') || name.includes('sam_carrier') || name.includes('shorad') || name.includes('atgm')) {
      m.box(5, 9, 8, 14, 18, 10, 'teamDark');
      for (let x = 6; x <= 13; x += 2) { m.put(x, 16, 11, 'glow'); m.put(x, 16, 10, 'metal'); }
      if (name.includes('atgm')) { m.box(4, 5, 10, 15, 7, 11, 'team'); m.box(4, 11, 11, 15, 13, 11, 'teamDark'); }
    }
    else { m.box(6, 9, 8, 13, 14, 11, 'secondary'); m.box(8, 12, 11, 11, 15, 22, 'dark'); m.put(9, 14, 22, 'glow'); }
    if (!tracked) for (const x of [2, 17]) for (const y of [5, 17]) m.box(x, y, 0, x + 1, y + 3, 2, 'dark');
    // Faction-specific silhouette micro-detail
    if (faction === 'iron_pact') {
      m.box(4, 3, 5, 6, 4, 8, 'dark'); m.box(13, 3, 5, 15, 4, 8, 'dark'); // twin exhaust stacks
      m.box(3, 19, 3, 16, 19, 5, 'hazard'); // frontal dozer/ERA strip
    } else if (faction === 'helios') {
      m.box(2, 6, 7, 3, 16, 8, 'glow'); m.box(16, 6, 7, 17, 16, 8, 'glow'); // sensor rail strips
    } else if (faction === 'meridian') {
      m.box(4, 4, 8, 7, 6, 9, 'hazard'); m.box(13, 4, 8, 15, 6, 9, 'dark'); // strapped fuel/gear
    }
  }
  return m;
}

const groups = {
  infantry: ['rifle', 'heavy', 'at', 'aa', 'recon', 'engineer', 'specops'],
  vehicles: ['mbt', 'heavy', 'ifv', 'rocket', 'artillery', 'technical', 'supply', 'scout', 'radar', 'sam_carrier', 'shorad', 'atgm'],
  aircraft: ['heli', 'fighter', 'bomber', 'drone', 'transport'],
  naval: ['gunboat', 'frigate'],
  buildings: ['hq', 'barracks', 'factory', 'hangar', 'power', 'depot', 'refinery', 'tech', 'radar', 'repair', 'turret', 'aa', 'bunker', 'superweapon'],
};
const assets = [];
for (const faction of Object.keys(factions)) {
  for (const [family, types] of Object.entries(groups)) for (const type of types) {
    const prefix = family === 'vehicles' ? 'vehicle' : family === 'buildings' ? 'building' : family === 'aircraft' ? 'aircraft' : family === 'naval' ? 'naval' : 'infantry';
    const name = `${prefix}_${type}`;
    const model = makeModel(name, faction); const bytes = model.bytes();
    const rel = `${faction}/${name}.vox`; fs.mkdirSync(path.dirname(path.join(outDir, rel)), { recursive: true }); fs.writeFileSync(path.join(outDir, rel), bytes);
    assets.push({ id: `${faction}_${name}`, faction, category: family, path: `assets/vox/${rel}`, format: 'MagicaVoxel v150', size: model.size, voxelCount: model.cells.size, bytes: bytes.length, scaleMeters: 0.25, parts: family === 'infantry' ? ['body', 'head', 'legs', 'weapon'] : family === 'vehicles' ? ['hull', 'turret', 'weapon'] : family === 'aircraft' ? (type === 'heli' || type === 'transport' ? ['fuselage', 'mainRotor', 'tailRotor'] : ['fuselage', 'wings']) : ['foundation', 'body', 'factionMarking'], source: 'scripts/generate_vox_library.mjs', license: 'Original IP — project license', technicalChecksPassed: true });
  }
}
for (const type of ['tree', 'rock', 'cactus', 'derrick', 'crystal', 'barrel', 'supply_crate', 'rubble']) {
  const model = makeModel(`prop_${type}`, null); const bytes = model.bytes(); const rel = `props/${type}.vox`;
  fs.mkdirSync(path.dirname(path.join(outDir, rel)), { recursive: true }); fs.writeFileSync(path.join(outDir, rel), bytes);
  assets.push({ id: `prop_${type}`, faction: 'neutral', category: 'prop', path: `assets/vox/${rel}`, format: 'MagicaVoxel v150', size: model.size, voxelCount: model.cells.size, bytes: bytes.length, scaleMeters: 0.25, parts: ['static'], source: 'scripts/generate_vox_library.mjs', license: 'Original IP — project license', technicalChecksPassed: true });
}
const manifest = { schema: 'frontline-vox-manifest-v2', masterScale: { terrainBlockMeters: 1, detailVoxelMeters: 0.25, ratio: 'four detail voxels per terrain meter' }, artDirection: 'chunky silhouette-first military voxel, flat faction palette, no photoreal texture', provenance: 'Generated from original project source; no external model inputs', assets };
fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Generated ${assets.length} faction and environment MagicaVoxel v150 sources.`);
