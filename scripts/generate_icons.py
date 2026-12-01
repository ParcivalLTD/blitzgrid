"""
Pure-stdlib PNG icon generator for Drop-Chess (zero external dependencies).
Generates crisp, anti-aliased, opaque RGB PNG app icons for PWA, iOS App Store, and Google Play:
  - assets/icons/icon-192.png
  - assets/icons/icon-512.png
  - assets/icons/icon-1024.png
  - assets/icons/apple-touch-icon-180.png
"""

import math
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "icons"

# Drop-Chess Grounded Matte Palette (RGB)
COL_BG = (38, 36, 33)         # #262421 matte rail dark
COL_INK = (24, 23, 21)        # #181715 outline ink
COL_DIVIDER = (29, 28, 26)    # #1d1c1a center grid cross
COL_CREAM = (238, 238, 210)   # #eeeed2 light square
COL_GREEN = (118, 150, 86)    # #769656 tournament green
COL_BOLT_TOP = (247, 243, 231)  # #f7f3e7 warm ivory white
COL_BOLT_BOT = (221, 169, 56)   # #dda938 tournament gold

# Lightning bolt vertices in 512x512 virtual coordinates (matches icon.svg)
BOLT_VERTS = (
    (294.0, 110.0),
    (176.0, 268.0),
    (266.0, 268.0),
    (224.0, 402.0),
    (346.0, 238.0),
    (258.0, 238.0),
)

# Precompute bolt edges with segment vectors & inverse squared lengths
BOLT_EDGES = []
for _i in range(len(BOLT_VERTS)):
    _ax, _ay = BOLT_VERTS[_i]
    _bx, _by = BOLT_VERTS[(_i + 1) % len(BOLT_VERTS)]
    _dx = _bx - _ax
    _dy = _by - _ay
    _len2 = _dx * _dx + _dy * _dy
    BOLT_EDGES.append((_ax, _ay, _bx, _by, _dx, _dy, _len2))


def clamp01(x: float) -> float:
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    return x


def blend(bg, fg, alpha: float):
    if alpha <= 0.0:
        return bg
    if alpha >= 1.0:
        return fg
    inv = 1.0 - alpha
    return (
        bg[0] * inv + fg[0] * alpha,
        bg[1] * inv + fg[1] * alpha,
        bg[2] * inv + fg[2] * alpha,
    )


def sdf_rounded_box(px: float, py: float, half_size: float, radius: float) -> float:
    qx = abs(px) - (half_size - radius)
    qy = abs(py) - (half_size - radius)
    ox = qx if qx > 0.0 else 0.0
    oy = qy if qy > 0.0 else 0.0
    outside = math.hypot(ox, oy)
    inside = qx if qx > qy else qy
    if inside > 0.0:
        inside = 0.0
    return outside + inside - radius


def sdf_bolt(u: float, v: float) -> float:
    inside = False
    min_d2 = 1e18
    for ax, ay, bx, by, dx, dy, len2 in BOLT_EDGES:
        # Even-odd ray cast
        if (ay > v) != (by > v):
            if u < (bx - ax) * (v - ay) / (by - ay) + ax:
                inside = not inside
        # Closest point on segment
        t = ((u - ax) * dx + (v - ay) * dy) / len2
        if t < 0.0:
            t = 0.0
        elif t > 1.0:
            t = 1.0
        cx = ax + t * dx - u
        cy = ay + t * dy - v
        d2 = cx * cx + cy * cy
        if d2 < min_d2:
            min_d2 = d2
    dist = math.sqrt(min_d2)
    return -dist if inside else dist


def encode_png_rgb(width: int, height: int, scanlines: bytes) -> bytes:
    def chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype)
        crc = zlib.crc32(data, crc) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + ctype + data + struct.pack("!I", crc)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(scanlines, level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def render_icon(size: int) -> bytes:
    scale = 512.0 / size
    aa = max(0.75, scale * 0.9)
    inv_2aa = 0.5 / aa

    bg_row_full = b"\x00" + bytes(COL_BG) * size
    out = bytearray()

    # Geometry constants in 512-space
    outer_half = 224.0
    outer_rad = 60.0
    inner_half = 200.0
    inner_rad = 40.0
    cross_half = 7.0
    bolt_stroke = 11.5

    # Flat safe bounds where only single solid color exists (generous margin for bolt shadow)
    bolt_u_min, bolt_u_max = 140.0, 384.0
    bolt_v_min, bolt_v_max = 80.0, 444.0

    bg_bytes = bytes(COL_BG)
    cream_bytes = bytes(COL_CREAM)
    green_bytes = bytes(COL_GREEN)

    for y in range(size):
        v = (y + 0.5) * scale
        pv = v - 256.0

        # Entire row strictly outside outer rounded frame
        if abs(pv) > outer_half + aa + 1.0:
            out.extend(bg_row_full)
            continue

        row = bytearray(1 + size * 3)
        row[0] = 0  # PNG filter type 0 (None)

        in_bolt_v = bolt_v_min <= v <= bolt_v_max
        in_flat_v = (
            abs(pv) < inner_half - inner_rad - aa - 1.0
            and abs(pv) > cross_half + aa + 1.0
        )
        v_top = v < 256.0

        # Precompute vertical gradient bolt fill color for this scanline
        gt = clamp01((v - 140.0) / 235.0)
        gt_smooth = gt * gt * (3.0 - 2.0 * gt)
        bolt_fill = (
            COL_BOLT_TOP[0] + (COL_BOLT_BOT[0] - COL_BOLT_TOP[0]) * gt_smooth,
            COL_BOLT_TOP[1] + (COL_BOLT_BOT[1] - COL_BOLT_TOP[1]) * gt_smooth,
            COL_BOLT_TOP[2] + (COL_BOLT_BOT[2] - COL_BOLT_TOP[2]) * gt_smooth,
        )

        x = 0
        while x < size:
            u = (x + 0.5) * scale
            pu = u - 256.0

            # Fast span: outside outer frame on left or right
            if abs(pu) > outer_half + aa + 1.0:
                idx = 1 + x * 3
                row[idx:idx + 3] = bg_bytes
                x += 1
                continue

            # Fast span: strictly inside flat checkerboard square, outside bolt bbox
            if (
                in_flat_v
                and (not in_bolt_v or u < bolt_u_min or u > bolt_u_max)
                and abs(pu) < inner_half - inner_rad - aa - 1.0
                and abs(pu) > cross_half + aa + 1.0
            ):
                is_cream = (u < 256.0) == v_top
                idx = 1 + x * 3
                row[idx:idx + 3] = cream_bytes if is_cream else green_bytes
                x += 1
                continue

            # Evaluate rounded frame SDF
            d_outer = sdf_rounded_box(pu, pv, outer_half, outer_rad)
            if d_outer >= aa:
                col = COL_BG
            else:
                d_inner = sdf_rounded_box(pu, pv, inner_half, inner_rad)
                if d_inner >= aa:
                    board_col = COL_INK
                else:
                    # Inside checkerboard cavity
                    is_cream = (u < 256.0) == v_top
                    sq_col = COL_CREAM if is_cream else COL_GREEN

                    # Center cross lines
                    d_cross = min(abs(pu), abs(pv)) - cross_half
                    if d_cross < aa:
                        alpha_cross = clamp01(0.5 - d_cross * inv_2aa)
                        sq_col = blend(sq_col, COL_DIVIDER, alpha_cross)

                    # Blend inner border stroke
                    if d_inner > -aa:
                        alpha_in = clamp01(0.5 + d_inner * inv_2aa)
                        board_col = blend(sq_col, COL_INK, alpha_in)
                    else:
                        board_col = sq_col

                if d_outer > -aa:
                    alpha_out = clamp01(0.5 - d_outer * inv_2aa)
                    col = blend(COL_BG, board_col, alpha_out)
                else:
                    col = board_col

                # Lightning bolt shadow + ink outline + white/gold fill
                if in_bolt_v and bolt_u_min <= u <= bolt_u_max:
                    # Subtle offset shadow beneath bolt
                    d_shad = sdf_bolt(u - 6.0, v - 9.0) - bolt_stroke
                    if d_shad < 10.0:
                        shad_alpha = clamp01((10.0 - d_shad) / 14.0) * 0.24
                        col = blend(col, COL_INK, shad_alpha)

                    d_b = sdf_bolt(u, v)
                    d_b_stroke = d_b - bolt_stroke
                    if d_b_stroke < aa:
                        alpha_stroke = clamp01(0.5 - d_b_stroke * inv_2aa)
                        col = blend(col, COL_INK, alpha_stroke)
                    if d_b < aa:
                        alpha_fill = clamp01(0.5 - d_b * inv_2aa)
                        col = blend(col, bolt_fill, alpha_fill)

            idx = 1 + x * 3
            row[idx] = int(col[0] + 0.5)
            row[idx + 1] = int(col[1] + 0.5)
            row[idx + 2] = int(col[2] + 0.5)
            x += 1

        out.extend(row)

    return encode_png_rgb(size, size, bytes(out))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    targets = (
        ("apple-touch-icon-180.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
        ("icon-1024.png", 1024),
    )
    for filename, size in targets:
        png_bytes = render_icon(size)
        path = OUT_DIR / filename
        path.write_bytes(png_bytes)
        print(f"Generated {path.relative_to(ROOT)} ({size}x{size}, {len(png_bytes)} bytes)")


if __name__ == "__main__":
    main()
