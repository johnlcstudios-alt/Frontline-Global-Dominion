import { TILE_TYPE_INDEX } from '../data/palettes';
import { TerrainData, Vec2 } from '../types/game';

/** Reusable scratch buffers for zero-allocation A* queries on large maps (96–160). */
interface PathBuffers {
  size: number;
  gScore: Float32Array;
  fScore: Float32Array;
  cameFrom: Int32Array;
  visitStamp: Uint32Array;
  closedStamp: Uint32Array;
  openStamp: Uint32Array;
  heap: Int32Array;
  stamp: number;
}

let cachedBuffers: PathBuffers | null = null;

function getBuffers(size: number): PathBuffers {
  if (!cachedBuffers || cachedBuffers.size < size) {
    const cap = Math.max(size, 256 * 256);
    cachedBuffers = {
      size: cap,
      gScore: new Float32Array(cap),
      fScore: new Float32Array(cap),
      cameFrom: new Int32Array(cap),
      visitStamp: new Uint32Array(cap),
      closedStamp: new Uint32Array(cap),
      openStamp: new Uint32Array(cap),
      heap: new Int32Array(cap),
      stamp: 1,
    };
  }
  const b = cachedBuffers;
  b.stamp = (b.stamp + 1) >>> 0;
  if (b.stamp === 0) {
    b.visitStamp.fill(0);
    b.closedStamp.fill(0);
    b.openStamp.fill(0);
    b.stamp = 1;
  }
  return b;
}

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.41], [-1, 1, 1.41], [1, -1, 1.41], [-1, -1, 1.41],
];

/**
 * Fast bounded binary-heap A* grid pathfinding honoring water/bridges/roads/elevation/buildings.
 * Zero per-call typed-array allocation and scaled iteration budget for 96–160 Frontier maps.
 */
export function findPath(
  terrain: TerrainData,
  blocked: Uint8Array,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  maxIter?: number,
  domain: 'land' | 'naval' = 'land'
): Vec2[] {
  const w = terrain.width;
  const h = terrain.height;
  const iterLimit = maxIter ?? Math.max(420, Math.min(3600, (w + h) * 8));
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  const sz = Math.max(0, Math.min(h - 1, Math.floor(startZ)));
  let gx = Math.max(0, Math.min(w - 1, Math.floor(goalX)));
  let gz = Math.max(0, Math.min(h - 1, Math.floor(goalZ)));

  const isPassable = (x: number, z: number) => {
    if (x < 0 || z < 0 || x >= w || z >= h) return false;
    const k = x + z * w;
    const tt = terrain.tileType[k];
    if (domain === 'naval') {
      return tt === TILE_TYPE_INDEX.water || tt === TILE_TYPE_INDEX.shallow;
    }
    if (tt === TILE_TYPE_INDEX.water) return false;
    if (blocked[k] === 1) return false;
    return true;
  };

  if (!isPassable(gx, gz)) {
    let found = false;
    for (let r = 1; r <= 4 && !found; r++) {
      for (let dz = -r; dz <= r && !found; dz++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (isPassable(gx + dx, gz + dz)) {
            gx += dx;
            gz += dz;
            found = true;
          }
        }
      }
    }
    if (!found) return [{ x: goalX, z: goalZ }];
  }

  if (Math.hypot(gx - sx, gz - sz) <= 1.5) return [{ x: gx + 0.5, z: gz + 0.5 }];

  const startK = sx + sz * w;
  const goalK = gx + gz * w;
  const buf = getBuffers(w * h);
  const { gScore, fScore, cameFrom, visitStamp, closedStamp, openStamp, heap } = buf;
  const stamp = buf.stamp;

  let heapLen = 0;
  const heapPush = (node: number) => {
    let idx = heapLen++;
    heap[idx] = node;
    const nf = fScore[node];
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      const pn = heap[parent];
      if (fScore[pn] <= nf) break;
      heap[idx] = pn;
      idx = parent;
    }
    heap[idx] = node;
  };

  const heapPop = (): number => {
    const top = heap[0];
    const last = heap[--heapLen];
    if (heapLen > 0) {
      let idx = 0;
      const lf = fScore[last];
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        let sf = lf;
        if (left < heapLen && fScore[heap[left]] < sf) {
          smallest = left;
          sf = fScore[heap[left]];
        }
        if (right < heapLen && fScore[heap[right]] < sf) {
          smallest = right;
        }
        if (smallest === idx) break;
        heap[idx] = heap[smallest];
        idx = smallest;
      }
      heap[idx] = last;
    }
    return top;
  };

  visitStamp[startK] = stamp;
  gScore[startK] = 0;
  fScore[startK] = Math.hypot(gx - sx, gz - sz);
  cameFrom[startK] = -1;
  openStamp[startK] = stamp;
  heapPush(startK);

  let iter = 0;
  let bestK = startK;
  let bestH = fScore[startK];

  while (heapLen > 0 && iter++ < iterLimit) {
    const curr = heapPop();
    if (closedStamp[curr] === stamp) continue;
    openStamp[curr] = 0;
    if (curr === goalK) {
      bestK = curr;
      break;
    }
    closedStamp[curr] = stamp;

    const cx = curr % w;
    const cz = (curr / w) | 0;
    const hNow = Math.hypot(gx - cx, gz - cz);
    if (hNow < bestH) {
      bestH = hNow;
      bestK = curr;
    }

    const baseG = gScore[curr];
    for (let d = 0; d < DIRS.length; d++) {
      const dx = DIRS[d][0];
      const dz = DIRS[d][1];
      const cost = DIRS[d][2];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const nk = nx + nz * w;
      if (closedStamp[nk] === stamp) continue;
      if (nk !== goalK && !isPassable(nx, nz)) continue;

      const tile = terrain.tileType[nk];
      const roadBonus = tile === TILE_TYPE_INDEX.road || tile === TILE_TYPE_INDEX.bridge ? 0.85 : 1;
      const tentative = baseG + cost * roadBonus;
      const prevG = visitStamp[nk] === stamp ? gScore[nk] : 1e9;
      if (tentative < prevG) {
        visitStamp[nk] = stamp;
        cameFrom[nk] = curr;
        gScore[nk] = tentative;
        fScore[nk] = tentative + Math.hypot(gx - nx, gz - nz);
        // Push updated priority; stale duplicate entries are skipped via closedStamp check.
        openStamp[nk] = stamp;
        heapPush(nk);
      }
    }
  }

  // Reconstruct path, simplify every other step for smooth RTS movement
  const rev: Vec2[] = [];
  let c = bestK;
  let guard = 0;
  const maxGuard = Math.min(360, w + h);
  while (c !== -1 && c !== startK && guard++ < maxGuard) {
    rev.push({ x: (c % w) + 0.5, z: ((c / w) | 0) + 0.5 });
    c = cameFrom[c];
  }
  rev.reverse();
  if (rev.length === 0) return [{ x: gx + 0.5, z: gz + 0.5 }];

  const simplified: Vec2[] = [];
  for (let i = 0; i < rev.length; i++) {
    if (i % 2 === 1 || i === rev.length - 1) simplified.push(rev[i]);
  }
  return simplified;
}
