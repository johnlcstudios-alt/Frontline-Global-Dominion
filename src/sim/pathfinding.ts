import { TILE_TYPE_INDEX } from '../data/palettes';
import { TerrainData, Vec2 } from '../types/game';

/** Fast bounded A* grid pathfinding honoring water/bridges/elevation/buildings. */
export function findPath(
  terrain: TerrainData,
  blocked: Uint8Array,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  maxIter = 420
): Vec2[] {
  const w = terrain.width;
  const h = terrain.height;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  const sz = Math.max(0, Math.min(h - 1, Math.floor(startZ)));
  let gx = Math.max(0, Math.min(w - 1, Math.floor(goalX)));
  let gz = Math.max(0, Math.min(h - 1, Math.floor(goalZ)));

  // If goal tile is impassable water, nudge to nearest valid tile
  const isPassable = (x: number, z: number) => {
    if (x < 0 || z < 0 || x >= w || z >= h) return false;
    const k = x + z * w;
    if (terrain.tileType[k] === TILE_TYPE_INDEX.water) return false;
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

  const gScore = new Float32Array(w * h).fill(1e9);
  const fScore = new Float32Array(w * h).fill(1e9);
  const cameFrom = new Int32Array(w * h).fill(-1);
  const closed = new Uint8Array(w * h);
  const inOpen = new Uint8Array(w * h);

  const open: number[] = [startK];
  gScore[startK] = 0;
  fScore[startK] = Math.hypot(gx - sx, gz - sz);
  inOpen[startK] = 1;

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.41], [-1, 1, 1.41], [1, -1, 1.41], [-1, -1, 1.41],
  ];

  let iter = 0;
  let bestK = startK;
  let bestH = fScore[startK];

  while (open.length > 0 && iter++ < maxIter) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
    }
    const curr = open.splice(bestIdx, 1)[0];
    inOpen[curr] = 0;
    if (curr === goalK) {
      bestK = curr;
      break;
    }
    closed[curr] = 1;
    const cx = curr % w;
    const cz = (curr / w) | 0;
    const hNow = Math.hypot(gx - cx, gz - cz);
    if (hNow < bestH) {
      bestH = hNow;
      bestK = curr;
    }

    for (const [dx, dz, cost] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const nk = nx + nz * w;
      if (closed[nk]) continue;
      if (nk !== goalK && !isPassable(nx, nz)) continue;

      const roadBonus = terrain.tileType[nk] === TILE_TYPE_INDEX.road || terrain.tileType[nk] === TILE_TYPE_INDEX.bridge ? 0.85 : 1;
      const tentative = gScore[curr] + cost * roadBonus;
      if (tentative < gScore[nk]) {
        cameFrom[nk] = curr;
        gScore[nk] = tentative;
        fScore[nk] = tentative + Math.hypot(gx - nx, gz - nz);
        if (!inOpen[nk]) {
          open.push(nk);
          inOpen[nk] = 1;
        }
      }
    }
  }

  // Reconstruct path, simplify every other step for smooth RTS movement
  const rev: Vec2[] = [];
  let c = bestK;
  let guard = 0;
  while (c !== -1 && c !== startK && guard++ < 120) {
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
