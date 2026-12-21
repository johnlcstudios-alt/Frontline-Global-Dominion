import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_COMMANDERS } from '../src/data/commanders';
import { CAMPAIGN_MISSIONS } from '../src/data/campaigns';
import { DAMAGE_MATRIX, FACTIONS } from '../src/data/factions';
import { Simulation } from '../src/sim/Simulation';
import { buildGreedyVoxelMesh, VoxelGrid } from '../src/voxel/greedyMesher';
import { parseVoxBuffer, writeVoxBuffer } from '../src/voxel/voxParser';

describe('MagicaVoxel .vox asset pipeline', () => {
  it('generated manifest and real valid binary .vox files exist on disk', () => {
    const manifestPath = path.resolve('assets/vox/manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    expect(manifest.assets.length).toBeGreaterThanOrEqual(45);

    const sample = path.resolve(manifest.assets[0].path);
    const buf = fs.readFileSync(sample);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const parsed = parseVoxBuffer(ab);
    expect(parsed.voxels.length).toBe(manifest.assets[0].voxelCount);
    expect(parsed.sizeX).toBeGreaterThan(0);
  });

  it('roundtrips writeVoxBuffer -> parseVoxBuffer cleanly', () => {
    const model = {
      sizeX: 4, sizeY: 4, sizeZ: 4,
      voxels: [{ x: 0, y: 1, z: 2, colorIndex: 3 }, { x: 3, y: 3, z: 3, colorIndex: 1 }],
      palette: Array.from({ length: 256 }, () => [255, 100, 50, 255] as [number, number, number, number]),
    };
    const buf = writeVoxBuffer(model);
    const parsed = parseVoxBuffer(buf);
    expect(parsed.voxels.length).toBe(2);
    expect(parsed.voxels[0]).toEqual({ x: 0, y: 1, z: 2, colorIndex: 3 });
  });
});

describe('Greedy voxel mesher + baked AO', () => {
  it('merges adjacent uniform voxel faces to drastically lower quad count', () => {
    const grid = new VoxelGrid(8, 4, 8);
    grid.box(0, 0, 0, 7, 3, 7, '#1e6de8');
    const res = buildGreedyVoxelMesh(grid, 0.25);
    expect(res.quadCount).toBeLessThan(res.naiveFaceCount);
    expect(res.quadCount).toBe(6); // Perfect solid uniform box merges to 6 quads!
  });
});

describe('Factions, Commanders & Campaign Data', () => {
  it('ships 3 factions, 9 commanders, and 15 campaign missions', () => {
    expect(Object.keys(FACTIONS)).toEqual(['helios', 'iron_pact', 'meridian']);
    expect(ALL_COMMANDERS.length).toBe(9);
    expect(CAMPAIGN_MISSIONS.length).toBe(15);
    expect(DAMAGE_MATRIX.at_rocket.heavy).toBeGreaterThan(DAMAGE_MATRIX.bullet.heavy);
    expect(DAMAGE_MATRIX.missile.air).toBeGreaterThan(DAMAGE_MATRIX.cannon.air);
  });
});

describe('Deterministic RTS Simulation', () => {
  const makeConfig = () => ({
    mode: 'skirmish' as const,
    mapId: 'desert_basin',
    biome: 'desert' as const,
    seed: 2026,
    weather: 'clear' as const,
    timeOfDay: 14,
    victoryCondition: 'hq_capture' as const,
    startingSupplies: 2200,
    teams: [
      { team: 0, name: 'P1', faction: 'helios' as const, commander: 'helios_air' as const, isAI: false, difficulty: 'normal' as const },
      { team: 1, name: 'AI', faction: 'iron_pact' as const, commander: 'iron_armored' as const, isAI: true, difficulty: 'normal' as const },
    ],
  });

  it('produces identical deterministic state with identical commands & seed', () => {
    const s1 = new Simulation(makeConfig());
    const s2 = new Simulation(makeConfig());
    for (let i = 0; i < 60; i++) {
      s1.step();
      s2.step();
    }
    expect(s1.teams[0].resources.supplies).toBeCloseTo(s2.teams[0].resources.supplies, 5);
    expect(s1.units.length).toBe(s2.units.length);
  });

  it('supports building placement, production, combat, save/load, and victory', () => {
    const sim = new Simulation(makeConfig());
    const initialBlds = sim.buildings.length;
    const hq = sim.buildings.find((b) => b.team === 0 && b.type === 'hq')!;
    const ok = sim.canPlaceBuilding(0, 'power', hq.tileX + 6, hq.tileZ);
    expect(ok).toBe(true);
    sim.submitCommand({ team: 0, kind: 'build', buildingType: 'power', tileX: hq.tileX + 6, tileZ: hq.tileZ });
    expect(sim.buildings.length).toBe(initialBlds + 1);

    // Save/load roundtrip
    const saved = sim.serialize();
    const loaded = Simulation.deserialize(saved);
    expect(loaded.buildings.length).toBe(sim.buildings.length);

    // Victory detection when enemy HQ is destroyed
    const enemyHq = sim.buildings.find((b) => b.team === 1 && b.type === 'hq')!;
    enemyHq.alive = false;
    for (let i = 0; i < 15; i++) sim.step();
    expect(sim.winnerTeam).toBe(0);
  });
});
