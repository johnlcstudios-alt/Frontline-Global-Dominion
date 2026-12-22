/**
 * MagicaVoxel .vox v150 binary parser & writer.
 * Handles MAIN, SIZE, XYZI, and RGBA chunks.
 */

export interface VoxVoxel {
  x: number;
  y: number;
  z: number;
  colorIndex: number; // 1..255
}

export interface VoxParsedModel {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  voxels: VoxVoxel[];
  palette: Array<[number, number, number, number]>; // index 0 unused, 1..255 RGBA
}

function readAscii4(view: DataView, offset: number): string {
  return (
    String.fromCharCode(view.getUint8(offset)) +
    String.fromCharCode(view.getUint8(offset + 1)) +
    String.fromCharCode(view.getUint8(offset + 2)) +
    String.fromCharCode(view.getUint8(offset + 3))
  );
}

export function parseVoxBuffer(buffer: ArrayBuffer): VoxParsedModel {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20) throw new Error('VOX buffer too short');

  const magic = readAscii4(view, 0);
  if (magic !== 'VOX ') throw new Error(`Invalid VOX magic: "${magic}"`);

  const version = view.getInt32(4, true);
  if (version < 150) throw new Error(`Unsupported VOX version: ${version}`);

  let sizeX = 0;
  let sizeY = 0;
  let sizeZ = 0;
  const voxels: VoxVoxel[] = [];
  const palette: Array<[number, number, number, number]> = new Array(256).fill([200, 200, 200, 255]);

  let offset = 8;
  const mainId = readAscii4(view, offset);
  if (mainId !== 'MAIN') throw new Error(`Expected MAIN chunk, got ${mainId}`);
  const mainContentSize = view.getInt32(offset + 4, true);
  const mainChildrenSize = view.getInt32(offset + 8, true);
  offset += 12 + mainContentSize;
  const end = Math.min(buffer.byteLength, offset + mainChildrenSize);

  while (offset + 12 <= end) {
    const id = readAscii4(view, offset);
    const contentSize = view.getInt32(offset + 4, true);
    const childrenSize = view.getInt32(offset + 8, true);
    const contentStart = offset + 12;

    if (id === 'SIZE' && contentSize >= 12) {
      sizeX = view.getInt32(contentStart, true);
      sizeY = view.getInt32(contentStart + 4, true);
      sizeZ = view.getInt32(contentStart + 8, true);
    } else if (id === 'XYZI' && contentSize >= 4) {
      const count = view.getInt32(contentStart, true);
      let p = contentStart + 4;
      for (let i = 0; i < count && p + 4 <= contentStart + contentSize; i++) {
        const x = view.getUint8(p);
        const y = view.getUint8(p + 1);
        const z = view.getUint8(p + 2);
        const colorIndex = view.getUint8(p + 3);
        voxels.push({ x, y, z, colorIndex });
        p += 4;
      }
    } else if (id === 'RGBA' && contentSize >= 1024) {
      for (let i = 0; i < 255; i++) {
        const p = contentStart + i * 4;
        palette[i + 1] = [
          view.getUint8(p),
          view.getUint8(p + 1),
          view.getUint8(p + 2),
          view.getUint8(p + 3),
        ];
      }
    }

    offset = contentStart + contentSize + childrenSize;
  }

  return { sizeX, sizeY, sizeZ, voxels, palette };
}

/** Write a valid MagicaVoxel v150 .vox binary buffer (useful for Map Editor export & tests). */
export function writeVoxBuffer(model: VoxParsedModel): ArrayBuffer {
  const numVoxels = model.voxels.length;
  const sizeChunkLen = 12 + 12;
  const xyziContentLen = 4 + numVoxels * 4;
  const xyziChunkLen = 12 + xyziContentLen;
  const rgbaChunkLen = 12 + 1024;
  const childrenLen = sizeChunkLen + xyziChunkLen + rgbaChunkLen;
  const totalLen = 8 + 12 + childrenLen;

  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < 4; i++) bytes[off + i] = s.charCodeAt(i);
  };

  let o = 0;
  writeStr(o, 'VOX ');
  view.setInt32(o + 4, 150, true);
  o += 8;

  writeStr(o, 'MAIN');
  view.setInt32(o + 4, 0, true);
  view.setInt32(o + 8, childrenLen, true);
  o += 12;

  writeStr(o, 'SIZE');
  view.setInt32(o + 4, 12, true);
  view.setInt32(o + 8, 0, true);
  view.setInt32(o + 12, model.sizeX, true);
  view.setInt32(o + 16, model.sizeY, true);
  view.setInt32(o + 20, model.sizeZ, true);
  o += 24;

  writeStr(o, 'XYZI');
  view.setInt32(o + 4, xyziContentLen, true);
  view.setInt32(o + 8, 0, true);
  view.setInt32(o + 12, numVoxels, true);
  o += 16;
  for (const v of model.voxels) {
    bytes[o++] = v.x & 255;
    bytes[o++] = v.y & 255;
    bytes[o++] = v.z & 255;
    bytes[o++] = v.colorIndex & 255;
  }

  writeStr(o, 'RGBA');
  view.setInt32(o + 4, 1024, true);
  view.setInt32(o + 8, 0, true);
  o += 12;
  for (let i = 0; i < 256; i++) {
    const c = model.palette[i + 1] ?? [0, 0, 0, 255];
    bytes[o++] = c[0];
    bytes[o++] = c[1];
    bytes[o++] = c[2];
    bytes[o++] = c[3];
  }

  return buf;
}
