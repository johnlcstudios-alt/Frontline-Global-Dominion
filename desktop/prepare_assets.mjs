import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const desktop = path.join(root, 'desktop');
const dist = path.join(root, 'dist');

function bmpEntry(size) {
  const grid = [
    '00011000', '00122100', '01233210', '12233221',
    '12333321', '01233210', '00122100', '00011000',
  ];
  const colors = {
    '0': [0x16, 0x20, 0x1c, 0xff],
    '1': [0x78, 0x89, 0x69, 0xff],
    '2': [0xd2, 0xa9, 0x57, 0xff],
    '3': [0xe6, 0xe9, 0xdf, 0xff],
  };
  const pixels = Buffer.alloc(size * size * 4);
  let offset = 0;
  for (let y = size - 1; y >= 0; y--) {
    const gy = Math.min(7, Math.floor((y * 8) / size));
    for (let x = 0; x < size; x++) {
      const gx = Math.min(7, Math.floor((x * 8) / size));
      for (const channel of colors[grid[gy][gx]]) pixels[offset++] = channel;
    }
  }
  const maskRow = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(maskRow * size);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeUInt32LE(size, 4);
  header.writeUInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(pixels.length + andMask.length, 20);
  return Buffer.concat([header, pixels, andMask]);
}

function writeIcon(file) {
  const sizes = [16, 32, 48, 64];
  const images = sizes.map(bmpEntry);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length + sizes.length * 16;
  const entries = [];
  for (let i = 0; i < sizes.length; i++) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(sizes[i], 0);
    entry.writeUInt8(sizes[i], 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(images[i].length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += images[i].length;
  }
  fs.writeFileSync(file, Buffer.concat([header, ...entries, ...images]));
}

// Build a standards-compliant ZIP using stored entries, avoiding a Python dependency.
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipDirectory(source, output) {
  const files = [];
  const visit = (folder) => {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const absolute = path.join(folder, item.name);
      if (item.isDirectory()) visit(absolute);
      else files.push(absolute);
    }
  };
  visit(source);
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const absolute of files) {
    const name = path.relative(source, absolute).split(path.sep).join('/');
    const nameBytes = Buffer.from(name, 'utf8');
    const data = fs.readFileSync(absolute);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0x21, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0x21, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, nameBytes);
    localOffset += local.length + nameBytes.length + data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(localOffset, 16);
  fs.writeFileSync(output, Buffer.concat([...localParts, ...centralParts, end]));
  return files.length;
}

fs.mkdirSync(desktop, { recursive: true });
writeIcon(path.join(desktop, 'iron-horizon.ico'));
const count = zipDirectory(dist, path.join(desktop, 'dist.zip'));
console.log(`Created desktop/iron-horizon.ico and desktop/dist.zip (${count} files bundled)`);
