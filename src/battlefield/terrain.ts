import * as THREE from 'three';
import { BIOME_PALETTES, TILE_TYPE_INDEX } from '../data/palettes';
import { SeededRNG } from '../sim/rng';
import { BiomeId, TerrainData } from '../types/game';

/** Generates deterministic continuous terrain across all 8 biomes with roads, rivers, bridges, resources, and props. */
export function generateTerrain(biome: BiomeId, size: number, seed: number): TerrainData {
  const rng = new SeededRNG(seed);
  const elevation = new Float32Array(size * size);
  const tileType = new Uint8Array(size * size);
  const craters = new Float32Array(size * size);
  const props: TerrainData['props'] = [];
  const resources: TerrainData['resources'] = [];
  const strategicPoints: TerrainData['strategicPoints'] = [];

  const idx = (x: number, z: number) => x + z * size;
  const spawns = [
    { team: 0, x: 10, z: size - 11 },
    { team: 1, x: size - 11, z: 10 },
  ];

  // Layered smooth noise using deterministic hashes
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const nz = z / size;
      const hill =
        Math.sin(nx * Math.PI * 3 + seed * 0.1) * Math.cos(nz * Math.PI * 3 - seed * 0.05) * 0.8 +
        Math.sin((nx + nz) * Math.PI * 4) * 0.45 +
        (rng.next() - 0.5) * 0.25;
      let elev = 2 + hill * 0.72;
      if (biome === 'mountain') elev = 2 + Math.max(0, hill * 1.35);
      if (biome === 'desert' || biome === 'urban' || biome === 'industrial') elev = 2 + Math.max(0, Math.abs(hill) - 0.42) * 0.42;

      // Keep spawn corners flat and clear
      const d0 = Math.hypot(x - spawns[0].x, z - spawns[0].z);
      const d1 = Math.hypot(x - spawns[1].x, z - spawns[1].z);
      if (d0 < 12 || d1 < 12) elev = 2;

      elevation[idx(x, z)] = Math.max(1, Math.min(4, elev));
      tileType[idx(x, z)] = TILE_TYPE_INDEX.ground;
    }
  }

  // Water feature for coastal / island / jungle / urban / desert oasis
  const hasRiver = biome === 'jungle' || biome === 'coastal' || biome === 'island' || biome === 'urban' || biome === 'snow';
  if (hasRiver) {
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const diag = Math.abs(x + z - size);
        const width = biome === 'coastal' || biome === 'island' ? 4.5 : 2.8;
        if (diag < width + Math.sin(x * 0.2 + seed) * 0.8) {
          elevation[idx(x, z)] = 0.5;
          tileType[idx(x, z)] = diag < width - 0.8 ? TILE_TYPE_INDEX.water : TILE_TYPE_INDEX.shallow;
        }
      }
    }
  }

  // Concrete base pads under spawns
  for (const sp of spawns) {
    for (let dz = -5; dz <= 5; dz++) {
      for (let dx = -5; dx <= 5; dx++) {
        const tx = sp.x + dx;
        const tz = sp.z + dz;
        if (tx >= 0 && tz >= 0 && tx < size && tz < size) {
          elevation[idx(tx, tz)] = 2;
          tileType[idx(tx, tz)] = TILE_TYPE_INDEX.concrete;
        }
      }
    }
  }

  // Diagonal highway + twin crossing bridges
  const roadPairs = [
    [spawns[0].x, spawns[0].z, Math.floor(size / 2), Math.floor(size / 2)],
    [Math.floor(size / 2), Math.floor(size / 2), spawns[1].x, spawns[1].z],
    [16, 16, size - 16, size - 16],
  ];
  for (const [x0, z0, x1, z1] of roadPairs) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rx = Math.round(x0 + (x1 - x0) * t);
      const rz = Math.round(z0 + (z1 - z0) * t);
      for (let w = -1; w <= 1; w++) {
        const tx = rx + w;
        const tz = rz;
        if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
        const k = idx(tx, tz);
        if (tileType[k] === TILE_TYPE_INDEX.water || tileType[k] === TILE_TYPE_INDEX.shallow) {
          tileType[k] = TILE_TYPE_INDEX.bridge;
          elevation[k] = 2;
        } else if (tileType[k] !== TILE_TYPE_INDEX.concrete) {
          tileType[k] = TILE_TYPE_INDEX.road;
          elevation[k] = 2;
        }
      }
    }
  }

  // Resource fields (each player gets near supply + materials + contested mid)
  resources.push(
    { kind: 'supplies', x: spawns[0].x + 9, z: spawns[0].z + 1, amount: 6500 },
    { kind: 'materials', x: spawns[0].x - 1, z: spawns[0].z - 9, amount: 4000 },
    { kind: 'supplies', x: spawns[1].x - 9, z: spawns[1].z - 1, amount: 6500 },
    { kind: 'materials', x: spawns[1].x + 1, z: spawns[1].z + 9, amount: 4000 },
    { kind: 'oil', x: Math.round(size * 0.2), z: Math.round(size * 0.2), amount: 9999 },
    { kind: 'oil', x: Math.round(size * 0.8), z: Math.round(size * 0.8), amount: 9999 },
    { kind: 'supplies', x: Math.floor(size * 0.34), z: Math.floor(size * 0.34), amount: 5000 },
    { kind: 'supplies', x: Math.floor(size * 0.66), z: Math.floor(size * 0.66), amount: 5000 },
    { kind: 'materials', x: Math.floor(size / 2), z: Math.floor(size / 2), amount: 6000 }
  );

  // Strategic control points
  strategicPoints.push(
    { name: 'Alpha Relay', x: Math.round(size * 0.2), z: Math.round(size * 0.2) },
    { name: 'Central Plaza', x: Math.floor(size / 2), z: Math.floor(size / 2) },
    { name: 'Omega Refinery', x: Math.round(size * 0.8), z: Math.round(size * 0.8) }
  );

  // Scatter natural battlefield props away from spawns, roads, and water.
  const basePropCount = biome === 'jungle' ? 85 : biome === 'urban' ? 50 : biome === 'industrial' ? 42 : 55;
  const propCount = Math.round(basePropCount * (size * size) / (64 * 64));
  for (let i = 0; i < propCount * 3 && props.length < propCount; i++) {
    const px = 2 + Math.floor(rng.next() * (size - 4));
    const pz = 2 + Math.floor(rng.next() * (size - 4));
    const k = idx(px, pz);
    if (tileType[k] !== TILE_TYPE_INDEX.ground) continue;
    if (Math.hypot(px - spawns[0].x, pz - spawns[0].z) < 12) continue;
    if (Math.hypot(px - spawns[1].x, pz - spawns[1].z) < 12) continue;
    if (resources.some((r) => Math.hypot(px - r.x, pz - r.z) < 4)) continue;

    let kind: TerrainData['props'][0]['kind'] = 'rock';
    if (biome === 'jungle' || biome === 'mountain' || biome === 'snow' || biome === 'island' || biome === 'coastal') {
      kind = rng.next() < 0.72 ? 'tree' : 'rock';
    } else if (biome === 'desert') {
      kind = rng.next() < 0.45 ? 'cactus' : 'rock';
    } else if (biome === 'urban') {
      kind = rng.next() < 0.6 ? 'ruin' : rng.next() < 0.5 ? 'lamp' : 'tree';
    } else if (biome === 'industrial') {
      kind = rng.next() < 0.65 ? 'container' : 'lamp';
    }
    props.push({ x: px, z: pz, kind });
  }

  return { width: size, height: size, biome, elevation, tileType, craters, props, spawns, resources, strategicPoints };
}

export function getTerrainHeightAt(terrain: TerrainData, x: number, z: number): number {
  const tx = Math.max(0, Math.min(terrain.width - 1, Math.floor(x)));
  const tz = Math.max(0, Math.min(terrain.height - 1, Math.floor(z)));
  const k = tx + tz * terrain.width;
  const tt = terrain.tileType[k];
  if (tt === TILE_TYPE_INDEX.water || tt === TILE_TYPE_INDEX.shallow) return 0.3;
  return Math.max(0.25, terrain.elevation[k] * 0.5 - terrain.craters[k] * 0.2);
}

export function isWaterTile(terrain: TerrainData, tx: number, tz: number): boolean {
  if (tx < 0 || tz < 0 || tx >= terrain.width || tz >= terrain.height) return true;
  const t = terrain.tileType[tx + tz * terrain.width];
  return t === TILE_TYPE_INDEX.water;
}

const groundMaps = new Map<BiomeId, THREE.CanvasTexture>();
function getGroundMap(biome: BiomeId): THREE.CanvasTexture {
  const existing = groundMaps.get(biome);
  if (existing) return existing;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas texture context unavailable');
  const image = ctx.createImageData(256, 256);
  let seed = biome.split('').reduce((sum, char) => sum + char.charCodeAt(0) * 131, 19);
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const grain = 229 + (seed >>> 24) * .09;
    image.data[i] = grain; image.data[i + 1] = grain; image.data[i + 2] = grain; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  // Fine mineral grains and faint worn patches give the ground scale without a tiled checker.
  for (let i = 0; i < 190; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = (seed >>> 16) & 255; seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = (seed >>> 16) & 255; const radius = 1 + (seed & 3);
    ctx.fillStyle = (seed & 4) ? 'rgba(34,38,34,.14)' : 'rgba(255,250,222,.12)';
    ctx.beginPath(); ctx.ellipse(x, y, radius * 1.7, radius, (seed & 255) / 255, 0, Math.PI * 2); ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(8, 8); texture.anisotropy = 4;
  groundMaps.set(biome, texture); return texture;
}

/** Builds chunked triangulated terrain. Supports fast single-chunk rebuilds for cratering. */
export class ChunkedTerrainMesh {
  readonly group = new THREE.Group();
  readonly chunkSize = 16;
  private chunks = new Map<string, THREE.Mesh>();
  private waterMesh: THREE.Mesh | null = null;
  private terrain: TerrainData;

  constructor(terrain: TerrainData) {
    this.terrain = terrain;
    this.rebuildAll();
  }

  rebuildAll(): void {
    for (const m of this.chunks.values()) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.chunks.clear();
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      this.group.remove(this.waterMesh);
      this.waterMesh = null;
    }

    const cxCount = Math.ceil(this.terrain.width / this.chunkSize);
    const czCount = Math.ceil(this.terrain.height / this.chunkSize);
    for (let cz = 0; cz < czCount; cz++) {
      for (let cx = 0; cx < cxCount; cx++) {
        this.rebuildChunk(cx, cz);
      }
    }

    // Soft water surface over low coastal and river tiles.
    const pal = BIOME_PALETTES[this.terrain.biome];
    const wg = new THREE.PlaneGeometry(this.terrain.width, this.terrain.height);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshLambertMaterial({
      color: pal.water,
      transparent: true,
      opacity: 0.78,
      flatShading: true,
    });
    this.waterMesh = new THREE.Mesh(wg, wm);
    this.waterMesh.position.set(this.terrain.width * 0.5, 0.42, this.terrain.height * 0.5);
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  /** Releases per-instance terrain geometry. */
  dispose(): void {
    for (const m of this.chunks.values()) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.chunks.clear();
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.group.remove(this.waterMesh);
      this.waterMesh = null;
    }
  }

  rebuildChunkAtWorld(x: number, z: number): void {
    const cx = Math.floor(x / this.chunkSize);
    const cz = Math.floor(z / this.chunkSize);
    this.rebuildChunk(cx, cz);
  }

  rebuildChunk(cx: number, cz: number): void {
    const key = `${cx}_${cz}`;
    const old = this.chunks.get(key);
    if (old) {
      old.geometry.dispose();
      this.group.remove(old);
    }

    const pal = BIOME_PALETTES[this.terrain.biome];
    const x0 = cx * this.chunkSize;
    const z0 = cz * this.chunkSize;
    const cw = Math.min(this.chunkSize, this.terrain.width - x0);
    const ch = Math.min(this.chunkSize, this.terrain.height - z0);
    if (cw <= 0 || ch <= 0) return;

    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];

    for (let lz = 0; lz < ch; lz++) {
      for (let lx = 0; lx < cw; lx++) {
        const tx = x0 + lx;
        const tz = z0 + lz;
        const k = tx + tz * this.terrain.width;
        const tt = this.terrain.tileType[k];
        const crater = this.terrain.craters[k];
        const color = tt === TILE_TYPE_INDEX.water ? pal.water : tt === TILE_TYPE_INDEX.shallow ? pal.shallow : tt === TILE_TYPE_INDEX.bridge ? pal.bridge : tt === TILE_TYPE_INDEX.road ? new THREE.Color(pal.groundA).lerp(new THREE.Color(pal.road), .42) : tt === TILE_TYPE_INDEX.concrete ? new THREE.Color(pal.groundA).lerp(new THREE.Color(pal.concrete), .62) : crater >= .6 ? '#423b35' : pal.groundA;
        const y = (vx: number, vz: number): number => {
          const ix = Math.max(0, Math.min(this.terrain.width - 1, x0 + vx)), iz = Math.max(0, Math.min(this.terrain.height - 1, z0 + vz));
          const vk = ix + iz * this.terrain.width, vt = this.terrain.tileType[vk];
          if (vt === TILE_TYPE_INDEX.water) return .32;
          if (vt === TILE_TYPE_INDEX.shallow) return .38;
          return Math.max(.08, (this.terrain.elevation[vk] - this.terrain.craters[vk] * .5) * .5);
        };
        const c = (typeof color === 'string' ? new THREE.Color(color) : color).clone();
        // Stable low amplitude variation breaks up the painted miniature ground
        // without flicker and keeps roads, concrete, water, and craters coherent.
        let hash = Math.imul(tx + 1, 0x45d9f3b) ^ Math.imul(tz + 1, 0x119de1f3) ^ this.terrain.width;
        hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
        const variation = 0.965 + ((hash >>> 8) & 255) / 255 * 0.07;
        c.multiplyScalar(variation);
        const base = positions.length / 3;
        const points: [number, number][] = [[lx, lz], [lx + 1, lz], [lx + 1, lz + 1], [lx, lz + 1]];
        for (const [px, pz] of points) {
          const py = y(px, pz);
          positions.push(px, py, pz); uvs.push((x0 + px) / 16, (z0 + pz) / 16);
          const dx = y(px + 1, pz) - y(px - 1, pz), dz = y(px, pz + 1) - y(px, pz - 1);
          const normal = new THREE.Vector3(-dx, 2, -dz).normalize(); normals.push(normal.x, normal.y, normal.z);
          colors.push(c.r, c.g, c.b);
        }
        indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: getGroundMap(this.terrain.biome), vertexColors: true, roughness: .96, metalness: 0, side: THREE.DoubleSide }));
    mesh.position.set(x0, 0, z0);
    mesh.receiveShadow = true;
    this.chunks.set(key, mesh);
    this.group.add(mesh);
  }
}
