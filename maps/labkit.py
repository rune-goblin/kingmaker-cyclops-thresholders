import math
import tempfile
from pathlib import Path

import depthkit
from PIL import Image
from depthkit import INK, MASONRY, between, elevation
from planlib import Doc
from shapely import affinity
from shapely.geometry import Polygon

TABLE_FT = (8, 12)
RAIL_R = 2.1


def centred(grid, cx, cy, w_ft, h_ft):
    w, h = w_ft / grid.feet / 2, h_ft / grid.feet / 2
    return grid.rect(cx - w, cy - h, cx + w, cy + h)


def operating_table(grid, cx, cy):
    """(name, shape, height, tint) parts."""
    return [('Operating table', centred(grid, cx, cy, *TABLE_FT), 3.5, 'bronze'),
            ('Operating table pad', centred(grid, cx, cy, TABLE_FT[0] - 1.6, TABLE_FT[1] - 1.6), 3.8, 'cloth')]


def cart(grid, cx, cy):
    C = grid.circle
    out = [('Instrument cart', centred(grid, cx, cy, 3.4, 8.4), 3, 'wood')]
    for k, (dx, w) in enumerate([(0, 2.4), (-0.04, 2.0), (0.05, 2.5), (0, 1.7), (-0.06, 2.1)]):
        out.append(('Fine instrument', centred(grid, cx + dx, cy - 0.58 + k * 0.17, w, 0.22), 3.4, 'iron'))
    for dx, dy, r in ((-0.14, 0.5, 0.13), (0.16, 0.48, 0.1), (0, 0.7, 0.09)):
        out.append(('Vial or dish', C(cx + dx, cy + dy, r), 3.6, 'glass'))
    return out


def arms(grid, tx, ty, heads, radius, k=1):
    """Jointed arms from a ring rail of this radius to each (kind, dx, dy) head. k scales the fittings. Returns the arms
    and the heads, so the rail can be drawn between them."""
    C, L, pt = grid.circle, grid.line, grid.pt
    out, tools = [], []
    for kind, dx, dy in heads:
        x, y, a = tx + dx, ty + dy, math.atan2(dy, dx)
        mount = (tx + (radius - 0.08 * k) * math.cos(a), ty + (radius - 0.08 * k) * math.sin(a))
        out += [('Jointed arm', L(mount, (x, y)).buffer(0.07 * k * pt, cap_style=2), 12, 'bronze'),
                ('Arm mount', C(*mount, 0.15 * k), 12, 'bronze')]
        slab = lambda w, h: grid.rect(x - w * k, y - h * k, x + w * k, y + h * k)
        turned = lambda shape: affinity.rotate(shape, math.degrees(a) + 90, origin=(x * pt, y * pt))
        if kind == 'lamp':
            tools += [('Lamp', C(x, y, 0.3 * k), 11, 'bronze'), ('Lamp glass', C(x, y, 0.21 * k), 11, 'glass')]
        elif kind == 'saw':
            teeth = [((x + r * k * math.cos(i * math.pi / 14)) * pt, (y + r * k * math.sin(i * math.pi / 14)) * pt)
                     for i in range(28) for r in [0.36 if i % 2 else 0.29]]
            tools += [('Circular saw', Polygon(teeth), 11, 'iron'), ('Saw hub', C(x, y, 0.09 * k), 11, 'bronze')]
        elif kind == 'blade':
            tools.append(('Heavy blade', turned(slab(0.4, 0.2)), 11, 'iron'))
        elif kind == 'bonesaw':
            tools.append(('Bone saw', turned(slab(0.42, 0.11)), 11, 'iron'))
        else:
            tools += [('Drill', C(x, y, 0.2 * k), 11, 'bronze'), ('Drill bit', C(x, y, 0.09 * k), 11, 'iron')]
    return out, tools


def rig(grid, tx, ty, beam_ends, clip):
    """The fixed rig: a ring rail round the table, hung on beams, with seven arms that stop at the table's rim so the
    patient stays in view."""
    beams = []
    for x, y in beam_ends:
        a = math.atan2(y - ty, x - tx)
        p0 = (tx + (RAIL_R - 0.05) * math.cos(a), ty + (RAIL_R - 0.05) * math.sin(a))
        beams.append(('Beam', grid.line(p0, (x, y)).buffer(0.11 * grid.pt, cap_style=2).intersection(clip), 13, 'iron'))
    limbs, tools = arms(grid, tx, ty, [('lamp', -0.8, -1.15), ('lamp', 0.8, -1.15), ('lamp', 0, 1.25), ('saw', -1.05, -0.1),
                                       ('blade', 1.0, -0.1), ('bonesaw', -1.0, 0.95), ('drill', 1.0, 0.95)], RAIL_R)
    ring = grid.circle(tx, ty, RAIL_R, 64).difference(grid.circle(tx, ty, RAIL_R - 0.16, 64))
    return [*beams, *limbs, ('Ring rail', ring, 13, 'bronze'), *tools]


def track(grid, rails, y0, y1):
    """Ceiling rails running north to south at each x in rails."""
    out = []
    for x in rails:
        out.append(('Ceiling rail', grid.rect(x - 0.07, y0, x + 0.07, y1), 14, 'iron'))
        out += [('Rail bracket', grid.rect(x - 0.13, y - 0.05, x + 0.13, y + 0.05), 14, 'bronze') for y in (y0 + 0.06, y1 - 0.06)]
    return out


def carriage(grid, tx, ty, rails, radius=1):
    """The sliding bridge: a truck on each rail and a ring of lamps and tools, open in the middle over the patient."""
    R = grid.rect
    west, east = rails
    out = [('Bridge', R(west, ty - 0.08, tx - radius + 0.04, ty + 0.08), 13, 'iron'),
           ('Bridge', R(tx + radius - 0.04, ty - 0.08, east, ty + 0.08), 13, 'iron')]
    out += [('Truck', R(x - 0.14, ty - 0.28, x + 0.14, ty + 0.28), 15, 'bronze') for x in rails]
    kinds = ['lamp', 'blade', 'drill', 'lamp', 'bonesaw', 'lamp', 'saw']
    at = [math.radians(-90 + i * 360 / len(kinds)) for i in range(len(kinds))]
    limbs, tools = arms(grid, tx, ty, [(n, 0.64 * radius * math.cos(a), 0.64 * radius * math.sin(a)) for n, a in zip(kinds, at)],
                        radius, 0.72)
    ring = grid.circle(tx, ty, radius, 64).difference(grid.circle(tx, ty, radius - 0.1, 64))
    return [*out, *limbs, ('Ring rail', ring, 13, 'bronze'), *tools]


def spiral(grid, cx, cy, r, start, sweep, h0, h1, n=15):
    """Wedge treads round a newel post, climbing clockwise as drawn from the start angle. The open wedge left over is
    the way in at the foot."""
    pt, out = grid.pt, []
    for i in range(n):
        arc = [math.radians(start + sweep * (i + k / 4) / n) for k in range(5)]
        wedge = Polygon([(cx * pt, cy * pt), *(((cx + r * math.cos(a)) * pt, (cy + r * math.sin(a)) * pt) for a in arc)])
        out.append((wedge, between(elevation(h0, 'iron'), elevation(h1, 'iron'), (i + 0.5) / n)))
    return out


def draw(doc, layer, parts):
    for name, shape, height, tint in parts:
        doc.path(layer, shape, name, fill=elevation(height, tint))


def rig_guide(grid, parts, out):
    """The rig alone, on the near-black that stands for empty."""
    doc = Doc(grid, outline=(INK, 1.2))
    doc.path(doc.layer('Empty'), grid.frame(), 'Empty', fill=MASONRY, outline=False)
    draw(doc, doc.layer('Overhead rig'), parts)
    doc.write(out)


def preview(grid, svg, png, width, view=None, keep=()):
    """PNG of the squares in view (x0, y0, x1, y1). Quick Look crops a portrait SVG to a square, so this renders on a
    square canvas and trims the margin."""
    x0, y0, x1, y1 = view or (0, 0, grid.cols, grid.rows)
    side = max(x1 - x0, y1 - y0)
    pt, W, H = grid.pt, grid.cols * grid.pt, grid.rows * grid.pt
    size = round(width * side / (x1 - x0))
    with tempfile.TemporaryDirectory() as tmp:
        square, shot = Path(tmp) / 'square.svg', Path(tmp) / 'square.png'
        square.write_text(Path(svg).read_text().replace(
            f'width="{W}" height="{H}" viewBox="0 0 {W} {H}"',
            f'width="{side * pt}" height="{side * pt}" viewBox="{x0 * pt} {y0 * pt} {side * pt} {side * pt}"', 1))
        depthkit.preview(square, shot, size, keep)
        Image.open(shot).convert('RGB').crop((0, 0, width, round(size * (y1 - y0) / side))).save(png)
