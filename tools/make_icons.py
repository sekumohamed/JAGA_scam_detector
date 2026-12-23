"""Draw JAGA's app icons (the shield and tick from ui.tsx) as PNGs, standard library only.

  python -I tools/make_icons.py      writes web/public/icons/icon-{192,512}.png and maskable-512.png
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'web' / 'public' / 'icons'
BG = (10, 15, 20)
C1, C2 = (94, 234, 212), (34, 211, 238)


def shield(t):
    """Shield outline in a 32x32 box (from the SVG path), as a polygon."""
    pts = [(16, 2), (28, 6.5), (28, 14.7)]
    for i in range(1, 13):           # right curve down to the tip
        s = i / 12
        pts.append((28 - 12 * s ** 1.6, 14.7 + 15.3 * s))
    pts += [(16, 30)]
    for i in range(1, 13):           # left curve back up
        s = 1 - i / 12
        pts.append((4 + 12 * s ** 1.6, 14.7 + 15.3 * s))
    pts += [(4, 6.5)]
    return pts


def inside(poly, x, y):
    c = False
    for i in range(len(poly)):
        x1, y1 = poly[i]
        x2, y2 = poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def seg_dist(px, py, a, b):
    (x1, y1), (x2, y2) = a, b
    dx, dy = x2 - x1, y2 - y1
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
    return ((px - x1 - t * dx) ** 2 + (py - y1 - t * dy) ** 2) ** 0.5


def draw(size, pad):
    poly = shield(0)
    tick = [(10.5, 16), (14.5, 20), (21.5, 12)]
    scale = (size * (1 - 2 * pad)) / 32
    off = size * pad
    rows = []
    ss = 2
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            acc = [0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    u = (x + (sx + .5) / ss - off) / scale
                    v = (y + (sy + .5) / ss - off) / scale
                    if inside(poly, u, v):
                        g = max(0.0, min(1.0, (u + v) / 64))
                        col = tuple(int(C1[k] + (C2[k] - C1[k]) * g) for k in range(3))
                        if min(seg_dist(u, v, tick[0], tick[1]), seg_dist(u, v, tick[1], tick[2])) < 1.5:
                            col = BG
                    else:
                        col = BG
                    for k in range(3):
                        acc[k] += col[k]
            row += bytes(a // (ss * ss) for a in acc)
        rows.append(bytes(row))
    raw = zlib.compress(b''.join(rows), 9)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', raw) + chunk(b'IEND', b''))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'icon-192.png').write_bytes(draw(192, 0.08))
    (OUT / 'icon-512.png').write_bytes(draw(512, 0.08))
    (OUT / 'maskable-512.png').write_bytes(draw(512, 0.2))   # safe zone for round masks
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
