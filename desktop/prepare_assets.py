"""Generates a multi-size crisp voxel Windows .ico icon for FRONTLINE: GLOBAL DOMINION."""
import os
import struct
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESKTOP_DIR = os.path.join(ROOT, "desktop")
DIST_DIR = os.path.join(ROOT, "dist")


def make_bmp_entry(size: int) -> bytes:
    """Create a 32-bit BGRA BMP DIB image (without BITMAPFILEHEADER) for .ico."""
    # Draw crisp 8x8 voxel emblem scaled to `size`
    grid = [
        "00000000",
        "01111110",
        "01222210",
        "01200010",
        "01233010",
        "01200010",
        "01111110",
        "00000000",
    ]
    colors = {
        "0": (0x22, 0x17, 0x0F, 0xFF),  # deep navy BGRA
        "1": (0xE8, 0x6D, 0x1E, 0xFF),  # Helios blue BGRA
        "2": (0xFF, 0xF2, 0x2E, 0xFF),  # cyan glow BGRA
        "3": (0xF5, 0xEE, 0xE8, 0xFF),  # armor white BGRA
    }
    pixels = bytearray()
    for y in range(size - 1, -1, -1):  # bottom-up
        gy = min(7, (y * 8) // size)
        for x in range(size):
            gx = min(7, (x * 8) // size)
            c = colors[grid[gy][gx]]
            pixels.extend(c)
    and_mask_row = ((size + 31) // 32) * 4
    and_mask = b"\x00" * (and_mask_row * size)
    # BITMAPINFOHEADER (40 bytes)
    bih = struct.pack(
        "<IIIHHIIIIII",
        40,
        size,
        size * 2,
        1,
        32,
        0,
        len(pixels) + len(and_mask),
        0,
        0,
        0,
        0,
    )
    return bih + bytes(pixels) + and_mask


def write_ico(path: str) -> None:
    sizes = [16, 32, 48, 64]
    images = [make_bmp_entry(s) for s in sizes]
    header = struct.pack("<HHH", 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    entries = bytearray()
    for s, img in zip(sizes, images):
        w = s if s < 256 else 0
        entries.extend(struct.pack("<BBBBHHII", w, w, 0, 0, 1, 32, len(img), offset))
        offset += len(img)
    with open(path, "wb") as f:
        f.write(header + bytes(entries) + b"".join(images))


def zip_dist(out_zip: str) -> int:
    count = 0
    with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for root, _, files in os.walk(DIST_DIR):
            for name in files:
                full = os.path.join(root, name)
                rel = os.path.relpath(full, DIST_DIR).replace("\\", "/")
                zf.write(full, rel)
                count += 1
    return count


def main() -> None:
    os.makedirs(DESKTOP_DIR, exist_ok=True)
    ico = os.path.join(DESKTOP_DIR, "frontline.ico")
    bundle = os.path.join(DESKTOP_DIR, "dist.zip")
    write_ico(ico)
    n = zip_dist(bundle)
    print(f"Created {ico} and {bundle} ({n} files bundled)")


if __name__ == "__main__":
    main()
