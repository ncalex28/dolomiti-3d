"""Draw the app icons: a dark grey Dolomite peak silhouette on a light cream background.

Usage: python tools/make_icons.py
Writes icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png and icon.svg.
Pure Python (no image libraries): scanline polygon fill with 4x4 supersampling.
"""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CREAM = (244, 241, 234)
GREY = (58, 61, 64)

# Sheer Dolomite rock towers above a scree base, in a 0..1 square (y down).
PEAKS = [
    (0.06, 0.80), (0.19, 0.65), (0.25, 0.62), (0.27, 0.40), (0.30, 0.35), (0.33, 0.37),
    (0.35, 0.47), (0.38, 0.47), (0.40, 0.24), (0.43, 0.18), (0.47, 0.17), (0.50, 0.21),
    (0.52, 0.37), (0.55, 0.38), (0.57, 0.28), (0.60, 0.25), (0.63, 0.28), (0.65, 0.43),
    (0.68, 0.45), (0.70, 0.54), (0.76, 0.60), (0.82, 0.64), (0.94, 0.80),
]


def scaled(points, s):
    """Shrink around the centre (for maskable icons, whose edges may be cropped)."""
    return [(0.5 + (x - 0.5) * s, 0.5 + (y - 0.5) * s) for x, y in points]


def render(size, points):
    ss = 4
    poly = [(x * size, y * size) for x, y in points]
    edges = list(zip(poly, poly[1:] + poly[:1]))
    cover = [[0.0] * size for _ in range(size)]
    for row in range(size):
        for sub in range(ss):
            y = row + (sub + 0.5) / ss
            xs = sorted(ax + (y - ay) * (bx - ax) / (by - ay)
                        for (ax, ay), (bx, by) in edges if (ay > y) != (by > y))
            for x0, x1 in zip(xs[::2], xs[1::2]):
                for col in range(max(0, int(x0)), min(size, int(x1) + 1)):
                    overlap = min(x1, col + 1) - max(x0, col)
                    if overlap > 0:
                        cover[row][col] += overlap / ss
    raw = bytearray()
    for row in cover:
        raw.append(0)
        for c in row:
            a = min(1.0, c)
            raw += bytes(round(CREAM[i] * (1 - a) + GREY[i] * a) for i in range(3))
    return png(size, size, bytes(raw))


def png(w, h, raw):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def svg(points):
    pts = " ".join(f"{x * 100:.1f},{y * 100:.1f}" for x, y in points)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            f'<rect width="100" height="100" rx="18" fill="#f4f1ea"/>'
            f'<polygon points="{pts}" fill="#3a3d40"/></svg>\n')


def main():
    out = ROOT / "icons"
    out.mkdir(exist_ok=True)
    (out / "icon-192.png").write_bytes(render(192, PEAKS))
    (out / "icon-512.png").write_bytes(render(512, PEAKS))
    (out / "apple-touch-icon.png").write_bytes(render(180, scaled(PEAKS, 0.9)))
    (out / "icon-maskable-512.png").write_bytes(render(512, scaled(PEAKS, 0.72)))
    (out / "icon.svg").write_text(svg(PEAKS), encoding="utf-8")
    print("icons written to", out)


if __name__ == "__main__":
    main()
