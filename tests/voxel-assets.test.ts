import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseVoxBuffer } from '../src/voxel/voxParser';

const manifest = JSON.parse(readFileSync('assets/vox/manifest.json', 'utf8')) as {
  schema: string;
  assets: Array<{ id: string; path: string; size: number[]; voxelCount: number; technicalChecksPassed: boolean }>;
};

describe('Redesigned MagicaVoxel source library', () => {
  it('contains faction, unit-role, building-role, and environment families at the master scale', () => {
    expect(manifest.schema).toBe('frontline-vox-manifest-v2');
    expect(manifest.assets.length).toBeGreaterThanOrEqual(100);
    for (const faction of ['helios', 'iron_pact', 'meridian']) {
      expect(manifest.assets.some((a) => a.id === `${faction}_infantry_engineer`)).toBe(true);
      expect(manifest.assets.some((a) => a.id === `${faction}_vehicle_mbt`)).toBe(true);
      expect(manifest.assets.some((a) => a.id === `${faction}_aircraft_drone`)).toBe(true);
      expect(manifest.assets.some((a) => a.id === `${faction}_building_superweapon`)).toBe(true);
    }
    expect(manifest.assets.every((a) => a.technicalChecksPassed)).toBe(true);
  });

  it('parses every source model and matches dimensions and voxel counts from the manifest', () => {
    for (const entry of manifest.assets) {
      const bytes = readFileSync(entry.path);
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const model = parseVoxBuffer(data);
      expect([model.sizeX, model.sizeY, model.sizeZ], entry.id).toEqual(entry.size);
      expect(model.voxels.length, entry.id).toBe(entry.voxelCount);
      expect(model.voxels.every((v) => v.colorIndex > 0), entry.id).toBe(true);
    }
  });
});
