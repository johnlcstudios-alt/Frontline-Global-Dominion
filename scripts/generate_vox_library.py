"""
Generates the FRONTLINE: GLOBAL DOMINION original MagicaVoxel (.vox v150) asset library.
Every exported file is a valid binary RIFF VOX v150 file with MAIN, SIZE, XYZI, and RGBA chunks.
Master scale: 1 detail voxel = 0.25m (4 detail voxels = 1.0m terrain block).
"""

import json
import os
import struct
from typing import Dict, List, Tuple

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets", "vox")

# MagicaVoxel palette indices (1..255). 0 = empty.
RGBA = Tuple[int, int, int, int]


def hex_rgba(h: str, a: int = 255) -> RGBA:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


FACTIONS = {
    "helios": {
        "primary": hex_rgba("#e8eef5"),
        "secondary": hex_rgba("#b8c8dc"),
        "team": hex_rgba("#1e6de8"),
        "team_dark": hex_rgba("#143f85"),
        "dark": hex_rgba("#2b3646"),
        "track": hex_rgba("#1c222b"),
        "glow": hex_rgba("#2ef2ff"),
        "glass": hex_rgba("#5ec6ff"),
        "metal": hex_rgba("#7c8ea4"),
        "skin": hex_rgba("#d9b498"),
        "hazard": hex_rgba("#f5c542"),
    },
    "iron_pact": {
        "primary": hex_rgba("#464b54"),
        "secondary": hex_rgba("#5e6570"),
        "team": hex_rgba("#d92b3a"),
        "team_dark": hex_rgba("#8c1824"),
        "dark": hex_rgba("#25282e"),
        "track": hex_rgba("#181a1f"),
        "glow": hex_rgba("#ff8c2b"),
        "glass": hex_rgba("#ff4d4d"),
        "metal": hex_rgba("#747b87"),
        "skin": hex_rgba("#d9b498"),
        "hazard": hex_rgba("#e8b931"),
    },
    "meridian": {
        "primary": hex_rgba("#6a7a47"),
        "secondary": hex_rgba("#bfa574"),
        "team": hex_rgba("#c98a32"),
        "team_dark": hex_rgba("#7a4f1b"),
        "dark": hex_rgba("#38342a"),
        "track": hex_rgba("#23211b"),
        "glow": hex_rgba("#f0c44d"),
        "glass": hex_rgba("#7bb5b0"),
        "metal": hex_rgba("#6e6a60"),
        "skin": hex_rgba("#c69872"),
        "hazard": hex_rgba("#d46e33"),
    },
}

PROP_PALETTE = {
    "trunk": hex_rgba("#5e4028"),
    "leaf1": hex_rgba("#3f7332"),
    "leaf2": hex_rgba("#558f3d"),
    "leaf3": hex_rgba("#2e5725"),
    "rock1": hex_rgba("#757a82"),
    "rock2": hex_rgba("#595e66"),
    "crate1": hex_rgba("#b88a44"),
    "crate2": hex_rgba("#8a6630"),
    "oil": hex_rgba("#23262b"),
    "steel": hex_rgba("#8b949e"),
    "hazard": hex_rgba("#e8b931"),
    "crystal1": hex_rgba("#2ed9ff"),
    "crystal2": hex_rgba("#1e8be8"),
    "rubble1": hex_rgba("#4c4f54"),
    "rubble2": hex_rgba("#313338"),
    "scorch": hex_rgba("#201c1a"),
}


class VoxModel:
    def __init__(self, sx: int, sy: int, sz: int, palette_map: Dict[str, RGBA]):
        self.sx = sx
        self.sy = sy
        self.sz = sz
        self.palette_keys: List[str] = list(palette_map.keys())
        self.palette_idx: Dict[str, int] = {k: i + 1 for i, k in enumerate(self.palette_keys)}
        self.rgba: List[RGBA] = [palette_map[k] for k in self.palette_keys]
        while len(self.rgba) < 256:
            self.rgba.append((0, 0, 0, 255))
        self.voxels: Dict[Tuple[int, int, int], int] = {}

    def set(self, x: int, y: int, z: int, color_key: str) -> None:
        if 0 <= x < self.sx and 0 <= y < self.sy and 0 <= z < self.sz:
            self.voxels[(x, y, z)] = self.palette_idx[color_key]

    def box(self, x0: int, y0: int, z0: int, x1: int, y1: int, z1: int, color_key: str) -> None:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.set(x, y, z, color_key)

    def hollow_box(self, x0: int, y0: int, z0: int, x1: int, y1: int, z1: int, color_key: str) -> None:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    if x in (x0, x1) or y in (y0, y1) or z in (z0, z1):
                        self.set(x, y, z, color_key)

    def clear_box(self, x0: int, y0: int, z0: int, x1: int, y1: int, z1: int) -> None:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.voxels.pop((x, y, z), None)

    def to_bytes(self) -> bytes:
        def chunk(cid: bytes, content: bytes, children: bytes = b"") -> bytes:
            return cid + struct.pack("<II", len(content), len(children)) + content + children

        size_chunk = chunk(b"SIZE", struct.pack("<III", self.sx, self.sy, self.sz))
        xyzi_body = bytearray(struct.pack("<I", len(self.voxels)))
        for (x, y, z), c in sorted(self.voxels.items()):
            xyzi_body.extend(struct.pack("<BBBB", x, y, z, c))
        xyzi_chunk = chunk(b"XYZI", bytes(xyzi_body))

        rgba_body = bytearray()
        for r, g, b, a in self.rgba[:256]:
            rgba_body.extend(struct.pack("<BBBB", r, g, b, a))
        rgba_chunk = chunk(b"RGBA", bytes(rgba_body))

        children = size_chunk + xyzi_chunk + rgba_chunk
        main_chunk = chunk(b"MAIN", b"", children)
        return b"VOX " + struct.pack("<I", 150) + main_chunk


def build_infantry(pal: Dict[str, RGBA], heavy: bool = False) -> VoxModel:
    m = VoxModel(8, 8, 10, pal)
    # Boots / legs
    m.box(2, 3, 0, 2, 4, 2, "dark")
    m.box(5, 3, 0, 5, 4, 2, "dark")
    # Torso & armor
    if heavy:
        m.box(1, 2, 3, 6, 5, 6, "primary")
        m.box(1, 2, 5, 6, 5, 6, "team")
        m.box(2, 1, 4, 5, 1, 6, "dark")  # backpack
    else:
        m.box(2, 3, 3, 5, 4, 6, "primary")
        m.box(2, 3, 5, 5, 4, 6, "team")
        m.box(3, 2, 4, 4, 2, 5, "dark")  # pack
    # Head & helmet
    m.box(2, 3, 7, 5, 4, 8, "skin")
    m.box(2, 2, 8, 5, 5, 9, "team_dark")
    m.box(2, 5, 7, 5, 5, 7, "glow")  # visor
    # Rifle / weapon
    m.box(6, 3, 4, 6, 7, 5, "dark")
    m.set(6, 7, 5, "metal")
    if heavy:
        m.box(6, 5, 5, 7, 7, 6, "glow")
    return m


def build_tank(pal: Dict[str, RGBA], heavy: bool = False) -> VoxModel:
    sx, sy, sz = (14, 18, 11) if heavy else (12, 16, 10)
    m = VoxModel(sx, sy, sz, pal)
    cx = sx // 2
    # Tracks
    m.box(0, 1, 0, 2, sy - 2, 2, "track")
    m.box(sx - 3, 1, 0, sx - 1, sy - 2, 2, "track")
    for y in range(2, sy - 2, 3):
        m.set(0, y, 1, "metal")
        m.set(sx - 1, y, 1, "metal")
    # Armored hull
    m.box(2, 2, 1, sx - 3, sy - 3, 4, "primary")
    m.box(2, sy - 4, 2, sx - 3, sy - 2, 3, "secondary")  # glacis
    m.box(1, 2, 3, sx - 2, sy - 3, 3, "team")  # skirt stripe
    m.box(3, 1, 3, sx - 4, 2, 4, "dark")  # exhaust deck
    m.set(3, 1, 4, "glow")
    m.set(sx - 4, 1, 4, "glow")
    # Headlights
    m.set(3, sy - 2, 3, "glow")
    m.set(sx - 4, sy - 2, 3, "glow")
    # Turret
    tx0, tx1 = cx - 3, cx + 2
    m.box(tx0, 5, 5, tx1, 10, 7, "primary")
    m.box(tx0, 5, 6, tx1, 9, 6, "team")
    m.box(tx0 + 1, 6, 8, tx1 - 1, 9, 8, "secondary")
    # Barrels
    if heavy:
        m.box(cx - 2, 10, 6, cx - 2, sy - 1, 6, "dark")
        m.box(cx + 1, 10, 6, cx + 1, sy - 1, 6, "dark")
        m.set(cx - 2, sy - 1, 6, "metal")
        m.set(cx + 1, sy - 1, 6, "metal")
        m.box(tx0, 4, 5, tx1, 5, 8, "dark")  # bustle
    else:
        m.box(cx - 1, 10, 6, cx, sy - 1, 6, "dark")
        m.box(cx - 1, sy - 1, 6, cx, sy - 1, 6, "metal")
    # Sensor / antenna
    m.box(tx0, 5, 8, tx0, 5, sz - 1, "metal")
    m.set(tx0, 5, sz - 1, "glow")
    return m


def build_artillery(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(12, 16, 12, pal)
    m.box(0, 1, 0, 2, 14, 2, "track")
    m.box(9, 1, 0, 11, 14, 2, "track")
    m.box(2, 2, 1, 9, 13, 4, "primary")
    m.box(2, 10, 4, 9, 13, 6, "secondary")  # cab
    m.box(3, 13, 5, 8, 13, 5, "glass")
    m.box(1, 2, 3, 10, 12, 3, "team")
    # Angled heavy barrel / launcher
    for i in range(8):
        z = 4 + i
        y = 3 + i
        m.box(5, y, z, 6, y + 1, z, "dark")
    m.box(4, 3, 4, 7, 6, 6, "team_dark")
    m.set(5, 11, 11, "glow")
    return m


def build_scout(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(10, 14, 8, pal)
    # 4 chunky wheels
    for y in (2, 10):
        m.box(0, y, 0, 1, y + 2, 2, "track")
        m.box(8, y, 0, 9, y + 2, 2, "track")
    m.box(2, 2, 1, 7, 11, 3, "primary")
    m.box(2, 4, 4, 7, 9, 5, "secondary")
    m.box(3, 9, 4, 6, 9, 5, "glass")
    m.box(2, 2, 3, 7, 11, 3, "team")
    m.box(4, 5, 6, 5, 9, 6, "dark")
    m.set(5, 9, 6, "glow")
    return m


def build_helicopter(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(14, 18, 9, pal)
    # Skids
    m.box(4, 6, 0, 4, 13, 0, "dark")
    m.box(9, 6, 0, 9, 13, 0, "dark")
    m.box(5, 8, 1, 5, 8, 2, "dark")
    m.box(8, 8, 1, 8, 8, 2, "dark")
    # Fuselage
    m.box(5, 6, 2, 8, 14, 5, "primary")
    m.box(5, 13, 3, 8, 15, 4, "glass")
    m.box(4, 7, 3, 9, 11, 3, "team")  # winglet pylons
    m.set(3, 9, 3, "dark")
    m.set(10, 9, 3, "dark")
    # Tail boom
    m.box(6, 1, 3, 7, 6, 4, "primary")
    m.box(6, 1, 4, 7, 2, 6, "team")
    m.box(8, 0, 5, 8, 2, 7, "dark")  # tail rotor
    # Main rotor hub + blades
    m.box(6, 9, 6, 7, 10, 7, "dark")
    m.box(0, 9, 7, 13, 10, 7, "metal")
    m.box(6, 3, 7, 7, 16, 7, "metal")
    m.set(6, 9, 8, "glow")
    return m


def build_fighter(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(16, 18, 6, pal)
    # Fuselage
    m.box(6, 2, 2, 9, 15, 3, "primary")
    m.box(7, 15, 2, 8, 17, 2, "dark")  # nosecone
    m.box(7, 10, 4, 8, 13, 4, "glass")  # canopy
    # Swept wings
    for i in range(6):
        m.box(6 - i, 4 + i // 2, 2, 6 - i, 10 - i // 2, 2, "primary")
        m.box(9 + i, 4 + i // 2, 2, 9 + i, 10 - i // 2, 2, "primary")
    m.box(2, 6, 2, 5, 8, 2, "team")
    m.box(10, 6, 2, 13, 8, 2, "team")
    # Twin tail fins
    m.box(5, 2, 3, 5, 5, 5, "team_dark")
    m.box(10, 2, 3, 10, 5, 5, "team_dark")
    # Afterburner glow
    m.box(6, 1, 2, 6, 1, 3, "glow")
    m.box(9, 1, 2, 9, 1, 3, "glow")
    return m


def build_hq(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(20, 20, 16, pal)
    # Concrete base pad
    m.box(0, 0, 0, 19, 19, 1, "dark")
    m.box(1, 1, 2, 18, 18, 2, "secondary")
    # Main command block
    m.box(2, 2, 3, 17, 14, 7, "primary")
    m.box(2, 2, 6, 17, 14, 6, "team")
    # Command bay door
    m.clear_box(7, 14, 3, 12, 14, 5)
    m.box(7, 13, 3, 12, 13, 5, "glow")
    # Upper control tower
    m.box(11, 3, 8, 16, 8, 12, "primary")
    m.box(10, 3, 11, 17, 9, 12, "glass")
    m.box(11, 3, 13, 16, 8, 13, "team_dark")
    # Antenna mast
    m.box(13, 5, 14, 13, 5, 15, "metal")
    m.set(13, 5, 15, "glow")
    # Helipad H markings
    m.box(3, 5, 8, 8, 11, 8, "dark")
    m.box(4, 6, 8, 4, 10, 8, "hazard")
    m.box(7, 6, 8, 7, 10, 8, "hazard")
    m.box(4, 8, 8, 7, 8, 8, "hazard")
    # Perimeter bollards
    for x in (1, 18):
        for y in (1, 18):
            m.box(x, y, 2, x, y, 3, "glow")
    return m


def build_factory(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(18, 18, 12, pal)
    m.box(0, 0, 0, 17, 17, 1, "dark")
    m.box(1, 2, 2, 16, 15, 7, "primary")
    m.box(1, 2, 6, 16, 15, 6, "team")
    # Garage opening
    m.clear_box(5, 14, 2, 12, 15, 5)
    m.box(5, 13, 2, 12, 13, 4, "glow")
    # Roof truss & smokestacks
    m.box(2, 3, 8, 15, 10, 8, "secondary")
    for x in (3, 7):
        m.box(x, 3, 8, x + 1, 4, 11, "dark")
        m.box(x, 3, 10, x + 1, 4, 10, "team")
    m.box(13, 4, 8, 15, 6, 10, "metal")
    m.set(14, 5, 11, "glow")
    return m


def build_barracks(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(16, 14, 10, pal)
    m.box(0, 0, 0, 15, 13, 1, "dark")
    m.box(1, 2, 2, 14, 11, 6, "primary")
    m.box(1, 2, 5, 14, 11, 5, "team")
    m.box(2, 3, 7, 13, 10, 7, "secondary")
    # Doorway & windows
    m.box(6, 11, 2, 9, 11, 4, "dark")
    m.box(7, 11, 2, 8, 11, 3, "glow")
    for x in (2, 4, 11, 13):
        m.set(x, 11, 4, "glass")
    m.box(12, 4, 8, 12, 4, 9, "metal")
    m.set(12, 4, 9, "glow")
    return m


def build_power(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(12, 12, 12, pal)
    m.box(0, 0, 0, 11, 11, 1, "dark")
    m.box(1, 1, 2, 10, 10, 4, "primary")
    m.box(1, 1, 4, 10, 10, 4, "team")
    # Twin energy coils / cooling towers
    for x in (2, 7):
        m.box(x, 3, 5, x + 2, 8, 9, "secondary")
        m.box(x, 4, 6, x + 2, 7, 8, "glow")
        m.box(x, 3, 10, x + 2, 8, 10, "dark")
    return m


def build_turret(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(10, 10, 10, pal)
    m.box(1, 1, 0, 8, 8, 1, "dark")
    m.box(2, 2, 2, 7, 7, 3, "secondary")
    m.box(2, 2, 4, 7, 7, 6, "primary")
    m.box(2, 2, 5, 7, 7, 5, "team")
    m.box(4, 7, 5, 5, 9, 5, "dark")
    m.set(4, 9, 5, "glow")
    m.set(5, 9, 5, "glow")
    return m


def build_superweapon(pal: Dict[str, RGBA]) -> VoxModel:
    m = VoxModel(20, 20, 18, pal)
    m.box(0, 0, 0, 19, 19, 1, "dark")
    m.box(1, 1, 2, 18, 18, 4, "secondary")
    m.box(2, 2, 4, 17, 17, 4, "team")
    # Four corner pylons
    for x in (2, 15):
        for y in (2, 15):
            m.box(x, y, 5, x + 2, y + 2, 12, "primary")
            m.box(x + 1, y + 1, 6, x + 1, y + 1, 11, "glow")
    # Core emitter / launch silo
    m.box(6, 6, 5, 13, 13, 10, "dark")
    m.box(7, 7, 6, 12, 12, 15, "glow")
    m.box(8, 8, 14, 11, 11, 17, "metal")
    return m


def build_tree() -> VoxModel:
    m = VoxModel(8, 8, 12, PROP_PALETTE)
    m.box(3, 3, 0, 4, 4, 4, "trunk")
    m.box(1, 1, 5, 6, 6, 7, "leaf1")
    m.box(2, 2, 8, 5, 5, 9, "leaf2")
    m.box(3, 3, 10, 4, 4, 11, "leaf3")
    return m


def build_crate() -> VoxModel:
    m = VoxModel(8, 8, 6, PROP_PALETTE)
    m.box(1, 1, 0, 6, 6, 4, "crate1")
    m.box(1, 1, 0, 6, 6, 0, "crate2")
    m.box(1, 1, 4, 6, 6, 4, "crate2")
    m.box(3, 1, 2, 4, 6, 2, "hazard")
    return m


def build_oil_derrick() -> VoxModel:
    m = VoxModel(10, 10, 14, PROP_PALETTE)
    m.box(1, 1, 0, 8, 8, 1, "oil")
    m.box(2, 2, 2, 7, 7, 3, "hazard")
    for z in range(4, 13):
        off = z // 5
        m.set(2 + off, 2 + off, z, "steel")
        m.set(7 - off, 2 + off, z, "steel")
        m.set(2 + off, 7 - off, z, "steel")
        m.set(7 - off, 7 - off, z, "steel")
    m.box(4, 4, 12, 5, 5, 13, "hazard")
    return m


def validate_vox_bytes(data: bytes, expected_voxels: int) -> None:
    assert data[:4] == b"VOX ", "Invalid magic"
    version = struct.unpack("<I", data[4:8])[0]
    assert version == 150, f"Unexpected version {version}"
    assert data[8:12] == b"MAIN", "Missing MAIN chunk"
    # Verify XYZI count matches
    idx = data.find(b"XYZI")
    assert idx != -1, "Missing XYZI"
    csize = struct.unpack("<I", data[idx + 4 : idx + 8])[0]
    nv = struct.unpack("<I", data[idx + 12 : idx + 16])[0]
    assert nv == expected_voxels and csize == 4 + 4 * nv, "XYZI mismatch"


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = {
        "schema": "frontline-vox-manifest-v1",
        "masterScale": {
            "terrainBlockMeters": 1.0,
            "detailVoxelMeters": 0.25,
            "ratio": "4 detail voxels per 1 terrain meter",
        },
        "source": "procedural-authored (original IP, MIT license)",
        "assets": [],
    }

    for faction, pal in FACTIONS.items():
        fdir = os.path.join(OUT_DIR, faction)
        os.makedirs(fdir, exist_ok=True)
        models = {
            "infantry_rifle": (build_infantry(pal, False), "infantry", ["body", "head", "legs", "weapon"]),
            "infantry_heavy": (build_infantry(pal, True), "infantry", ["body", "head", "legs", "weapon"]),
            "tank_mbt": (build_tank(pal, False), "vehicle", ["hull", "turret", "barrel"]),
            "tank_heavy": (build_tank(pal, True), "vehicle", ["hull", "turret", "barrel"]),
            "artillery": (build_artillery(pal), "vehicle", ["hull", "turret", "barrel"]),
            "scout": (build_scout(pal), "vehicle", ["hull", "turret", "barrel"]),
            "helicopter": (build_helicopter(pal), "aircraft", ["hull", "mainRotor", "tailRotor"]),
            "fighter": (build_fighter(pal), "aircraft", ["fuselage"]),
            "hq": (build_hq(pal), "building", ["base", "radar"]),
            "factory": (build_factory(pal), "building", ["base"]),
            "barracks": (build_barracks(pal), "building", ["base"]),
            "power": (build_power(pal), "building", ["base"]),
            "turret": (build_turret(pal), "building", ["base", "turret"]),
            "superweapon": (build_superweapon(pal), "building", ["base", "emitter"]),
        }
        for name, (model, category, parts) in models.items():
            raw = model.to_bytes()
            validate_vox_bytes(raw, len(model.voxels))
            rel = f"{faction}/{name}.vox"
            with open(os.path.join(OUT_DIR, rel), "wb") as f:
                f.write(raw)
            manifest["assets"].append({
                "id": f"{faction}_{name}",
                "faction": faction,
                "category": category,
                "path": f"assets/vox/{rel}",
                "format": "MagicaVoxel v150",
                "size": [model.sx, model.sy, model.sz],
                "voxelCount": len(model.voxels),
                "bytes": len(raw),
                "parts": parts,
                "license": "Original IP — Project License",
            })

    pdir = os.path.join(OUT_DIR, "props")
    os.makedirs(pdir, exist_ok=True)
    props = {
        "tree_pine": build_tree(),
        "supply_crate": build_crate(),
        "oil_derrick": build_oil_derrick(),
    }
    for name, model in props.items():
        raw = model.to_bytes()
        validate_vox_bytes(raw, len(model.voxels))
        rel = f"props/{name}.vox"
        with open(os.path.join(OUT_DIR, rel), "wb") as f:
            f.write(raw)
        manifest["assets"].append({
            "id": f"prop_{name}",
            "faction": "neutral",
            "category": "prop",
            "path": f"assets/vox/{rel}",
            "format": "MagicaVoxel v150",
            "size": [model.sx, model.sy, model.sz],
            "voxelCount": len(model.voxels),
            "bytes": len(raw),
            "parts": ["static"],
            "license": "Original IP — Project License",
        })

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"Generated and validated {len(manifest['assets'])} MagicaVoxel .vox files in {OUT_DIR}")


if __name__ == "__main__":
    main()
