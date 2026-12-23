import * as THREE from 'three';
import { BIOME_PALETTES, TILE_TYPE_INDEX } from '../data/palettes';
import { SeededRNG } from '../sim/rng';
import { BiomeId, TerrainData } from '../types/game';
import { buildGreedyVoxelMesh, VoxelGrid } from './greedyMesher';
import { getVoxelMaterial } from './modelBuilder';

/** Generates deterministic voxel terrain across all 8 biomes with roads, rivers, bridges, resources, and props. */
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
      let elev = 2 + Math.round(hill);
      if (biome === 'mountain') elev = 2 + Math.max(0, Math.round(hill * 1.8));
      if (biome === 'desert' || biome === 'urban' || biome === 'industrial') elev = 2 + (Math.abs(hill) > 0.72 ? 1 : 0);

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

  // Scatter voxel props away from spawns/roads/water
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

/** Builds a chunked greedy-meshed THREE.Group for the voxel terrain. Supports fast single-chunk rebuilds for cratering! */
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

    // Translucent flat voxel water plane
    const pal = BIOME_PALETTES[this.terrain.biome];
    const wg = new THREE.PlaneGeometry(this.terrain.width, this.terrain.height);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshStandardMaterial({
      color: pal.water,
      transparent: true,
      opacity: 0.78,
      flatShading: true,
      metalness: 0.08,
      roughness: 0.24,
    });
    this.waterMesh = new THREE.Mesh(wg, wm);
    this.waterMesh.position.set(this.terrain.width * 0.5, 0.42, this.terrain.height * 0.5);
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  /** Releases all per-instance terrain geometries (voxel materials are shared and cached). */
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

    const maxY = 6;
    const grid = new VoxelGrid(cw, maxY, ch);

    for (let lz = 0; lz < ch; lz++) {
      for (let lx = 0; lx < cw; lx++) {
        const tx = x0 + lx;
        const tz = z0 + lz;
        const k = tx + tz * this.terrain.width;
        const tt = this.terrain.tileType[k];
        const crater = this.terrain.craters[k];
        const rawElev = Math.max(0, Math.round(this.terrain.elevation[k] - crater));

        if (tt === TILE_TYPE_INDEX.water) {
          grid.set(lx, 0, lz, pal.water);
          continue;
        }
        if (tt === TILE_TYPE_INDEX.shallow) {
          grid.set(lx, 0, lz, pal.shallow);
          continue;
        }
        if (tt === TILE_TYPE_INDEX.bridge) {
          grid.set(lx, 0, lz, pal.cliff);
          grid.set(lx, 1, lz, pal.bridge);
          continue;
        }

        const topY = Math.max(1, Math.min(maxY - 1, rawElev));
        const checker = (tx + tz) & 1;
        let topColor = checker ? pal.groundA : pal.groundB;
        if (tt === TILE_TYPE_INDEX.road) topColor = pal.road;
        else if (tt === TILE_TYPE_INDEX.concrete) topColor = pal.concrete;
        else if (crater >= 0.6) topColor = '#2e2926'; // scorched crater!
        else if (topY >= 3) topColor = pal.elevHigh;

        for (let y = 0; y <= topY; y++) {
          grid.set(lx, y, lz, y === topY ? topColor : pal.cliff);
        }
      }
    }

    // Build greedy mesh at 1.0m X/Z with 0.5m Y visual scale
    const { geometry } = buildGreedyVoxelMesh(grid, 1.0, false, 0);
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, pos.getY(i) * 0.5);
    }
    pos.needsUpdate = true;
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, getVoxelMaterial('terrain'));
    mesh.position.set(x0, 0, z0);
    mesh.receiveShadow = true;
    this.chunks.set(key, mesh);
    this.group.add(mesh);
  }
}
