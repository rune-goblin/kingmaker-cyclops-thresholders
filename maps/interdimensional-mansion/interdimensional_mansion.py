import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import depthkit
import labkit
from depthkit import INK, WALL_TOP, elevation
from PIL import Image
from planlib import Doc, Grid, check
from shapely import affinity
from shapely.geometry import Polygon
from shapely.ops import unary_union

# Three stacked floors, each 40 x 40 ft with its walls. Heights count from each floor's own level.
GRID = Grid(8, 8, pt=80)
R, C, L, PT = GRID.rect, GRID.circle, GRID.line, GRID.pt
WALL = 0.12
STOREY = 10

# One spiral stair climbs the same shaft through every floor. Angles run clockwise as drawn, from due east.
STAIR_C, STAIR_R = (1.06, 6.94), 0.8
LOWER_START, LOWER_SWEEP = 45, 300
UPPER_START, UPPER_SWEEP = 15, 270


def item(name, cells, group=None):
    return dict(name=name, cells=cells, group=group)


def door(x0, y0, x1, y1, **kind):
    return dict(edge=((x0, y0), (x1, y1)), **kind)


SHAFT = item('Spiral stair', (0, 6, 2, 8))


def stair(*ends):
    return [dict(name='Spiral stair', flights=[], landings=[], ends=list(ends))]


BASEMENT = dict(
    slug='basement',
    title='BASEMENT: LABORATORY',
    rooms={'Laboratory': GRID.squares((0, 0, 8, 8)) - {(0, 0), (7, 0), (7, 7)}},
    doors={}, windows=[], stairs=stair((2, 7)), start=(4, 7),
    items=[SHAFT, item('Operating table', (3, 3, 5, 6)), item('Instrument cart', (6, 3, 7, 5)),
           item('Alchemy bench', (2, 0, 6, 1)), item('Viewing bench', (0, 2, 1, 5)),
           item('Specimen trunk', (7, 1, 8, 2)), item('Aether engine', (7, 6, 8, 7))],
    labels=[(4, 5.78, 'OPERATING TABLE', 10), (4, 5.93, '12 x 8 FT', 9), (6.6, 5.1, 'CART', 12), (4, 1.2, 'ALCHEMY BENCH', 13),
            (1.4, 3.4, 'VIEWING', 11), (1.4, 3.58, 'BENCH +2 FT', 10), (7.3, 2.2, 'SPECIMEN TRUNK', 9),
            (7.3, 5.9, 'AETHER ENGINE', 9), (1.06, 5.8, 'SPIRAL STAIR', 11), (1.06, 5.98, 'UP 10 FT', 10),
            (4, 6.6, 'CEILING TRACK', 12), (4, 6.78, 'WITH 10 FT SLIDING RIG', 10)])

MAIN = dict(
    slug='main-floor',
    title='MAIN FLOOR',
    rooms={'Lounge': (0, 0, 4, 5), 'Dining room': (4, 0, 8, 5), 'Entrance hall': (0, 5, 8, 8)},
    doors={'Main entrance': door(4, 8, 6, 8, double=True), 'Dining doors': door(5, 5, 7, 5, double=True),
           'Lounge arch': door(2, 5, 4, 5, arch=True), 'Dining side door': door(4, 2, 4, 3)},
    windows=[door(8, 1, 8, 2), door(8, 3, 8, 4), door(5, 0, 7, 0)],
    stairs=stair((2, 6), (2, 7)), start=(4, 7),
    items=[SHAFT, item('Bookshelves', (0, 0, 4, 1)), item('Hearth', (0, 2, 1, 4), 'fireside'), item('Sofa', (2, 2, 3, 4), 'fireside'),
           item('Armchair', (0, 4, 1, 5), 'fireside'), item('Dining table', (5, 1, 6, 4)), item('Sideboard', (7, 1, 8, 4)),
           item('Cloak wardrobe', (7, 6, 8, 8))],
    labels=[(2, 1.35, 'LOUNGE', 15), (6, 0.45, 'DINING ROOM', 14), (4.9, 5.5, 'ENTRANCE HALL', 15), (5, 7.6, 'MAIN ENTRANCE', 11),
            (1.06, 5.72, 'SPIRAL STAIR', 11), (1.06, 5.9, 'UP TO BEDROOMS, DOWN TO LAB', 7.5), (0.5, 3.04, 'HEARTH', 8),
            (2.5, 3.04, 'SOFA', 9), (5.5, 2.54, 'TABLE', 11), (7.45, 2.54, 'SIDEBOARD', 8), (7.45, 7.04, 'CLOAKS', 9),
            (2, 0.5, 'BOOKSHELVES', 10)])


def mirrored(items, axis):
    return [item(n, (2 * axis - x1, y0, 2 * axis - x0, y1)) for n, (x0, y0, x1, y1) in items]


SUITE = [('Canopy bed', (0, 0, 2, 2)), ('Wardrobe', (3, 0, 4, 2)), ('Bathtub', (0, 3, 1, 4)), ('Writing desk', (3, 3, 4, 4))]
CHAMBER = [('Bed', (2, 6, 3, 8)), ('Wardrobe', (4, 7, 5, 8)), ('Writing desk', (4, 5, 5, 6))]

UPPER = dict(
    slug='upper-floor',
    title='UPPER FLOOR',
    rooms={'West suite': (0, 0, 4, 4), 'East suite': (4, 0, 8, 4), 'West chamber': (2, 5, 5, 8), 'East chamber': (5, 5, 8, 8),
           'Hall': GRID.squares((0, 4, 8, 5)) | GRID.squares((0, 5, 2, 8))},
    doors={'West suite door': door(2, 4, 3, 4), 'East suite door': door(5, 4, 6, 4),
           'West chamber door': door(3, 5, 4, 5), 'East chamber door': door(6, 5, 7, 5)},
    windows=[door(2, 0, 3, 0), door(5, 0, 6, 0), door(0, 2, 0, 3), door(8, 2, 8, 3), door(8, 4, 8, 5), door(3, 8, 4, 8), door(6, 8, 7, 8)],
    stairs=stair((1, 5)), start=(4, 4),
    items=[SHAFT, *[item(n, c) for n, c in SUITE], *mirrored(SUITE, 4), *[item(n, c) for n, c in CHAMBER], *mirrored(CHAMBER, 5)],
    labels=[(2.1, 2.6, 'WEST SUITE', 13), (5.9, 2.6, 'EAST SUITE', 13), (3.5, 6.3, 'WEST', 11), (3.5, 6.5, 'CHAMBER', 11),
            (6.5, 6.3, 'EAST', 11), (6.5, 6.5, 'CHAMBER', 11), (4.5, 4.55, 'HALL', 13), (0.75, 5.5, 'DOWN', 10)])

FLOORS = [BASEMENT, MAIN, UPPER]
TABLE_C = (4, 4.5)
RAILS = (2.85, 5.15)


def track():
    return labkit.track(GRID, RAILS, WALL, GRID.rows - WALL)


def carriage():
    return labkit.carriage(GRID, *TABLE_C, RAILS)


def walls(floor):
    if floor is BASEMENT:
        k, lo, hi = 0.95, WALL, GRID.cols - WALL
        pts = [(lo + k, lo), (hi - k, lo), (hi, lo + k), (hi, hi - k), (hi - k, hi), (lo, hi), (lo, lo + k)]
        return GRID.frame().difference(Polygon([(x * PT, y * PT) for x, y in pts]))
    lines = unary_union([GRID.area(r).boundary for r in floor['rooms'].values()])
    band = lines.buffer(WALL * PT, cap_style=3, join_style=2).intersection(GRID.frame())
    cuts = []
    for o in [*floor['doors'].values(), *floor['windows']]:
        (x0, y0), (x1, y1) = o['edge']
        w = WALL * 2
        cuts.append(R(x0 + WALL, y0 - w, x1 - WALL, y0 + w) if y0 == y1 else R(x0 - w, y0 + WALL, x0 + w, y1 - WALL))
    return band.difference(unary_union(cuts))


def stairwell(floor):
    """(name, shape, colour) parts of the spiral as seen from this floor."""
    spin = lambda *a: [('Tread', s, c) for s, c in labkit.spiral(GRID, *STAIR_C, STAIR_R, *a)]
    if floor is BASEMENT:
        return spin(LOWER_START, LOWER_SWEEP, 0, STOREY)
    if floor is MAIN:
        # The top of the lower flight shows through the gap the upper flight leaves.
        gap = UPPER_START + UPPER_SWEEP
        top = LOWER_START + LOWER_SWEEP
        return spin(gap, top - gap, -STOREY * (top - gap) / LOWER_SWEEP, 0, 4) + spin(UPPER_START, UPPER_SWEEP, 0, STOREY)
    return [('Stairwell', C(*STAIR_C, STAIR_R), elevation(-STOREY)), *spin(UPPER_START, UPPER_SWEEP, -STOREY, 0)]


def stair_rail():
    """The rail round the open well, broken where the stair arrives."""
    cx, cy = STAIR_C
    ring = C(cx, cy, STAIR_R).difference(C(cx, cy, STAIR_R - 0.07))
    arc = [math.radians(a) for a in range(235, 291, 5)]
    gap = Polygon([(cx * PT, cy * PT), *(((cx + 2 * math.cos(a)) * PT, (cy + 2 * math.sin(a)) * PT) for a in arc)])
    return ring.difference(gap)


def chairs(spots):
    return [('Chair', R(x - 0.17, y - 0.17, x + 0.17, y + 0.17), 3, 'cloth') for x, y in spots]


def bed(x0, y0, x1, y1, head):
    """A bed with pillows at its north or south end."""
    py0, py1 = (y0 + 0.08, y0 + 0.34) if head == 'n' else (y1 - 0.34, y1 - 0.08)
    parts = [('Bed frame', R(x0, y0, x1, y1), 2.5, 'wood'), ('Coverlet', R(x0 + 0.07, y0 + 0.05, x1 - 0.07, y1 - 0.05), 3, 'cloth')]
    n = 2 if x1 - x0 > 1.2 else 1
    w = (x1 - x0 - 0.2) / n
    return parts + [('Pillow', R(x0 + 0.13 + i * w, py0, x0 + 0.07 + (i + 1) * w, py1), 3.4, 'parchment') for i in range(n)]


def flip(parts, axis):
    return [(n, affinity.scale(s, -1, 1, origin=(axis * PT, 0)), h, t) for n, s, h, t in parts]


def furniture(floor):
    if floor is BASEMENT:
        flasks = [('Flask', C(x, 0.58, r), 4, 'glass') for x, r in ((2.35, 0.14), (2.75, 0.1), (3.1, 0.17), (4.55, 0.12), (4.9, 0.16))]
        return [('Alchemy bench', R(2.05, 0.3, 5.95, 0.9), 3, 'wood'), *flasks, ('Burner', C(3.75, 0.6, 0.18), 4, 'ember'),
                ('Open notes', R(5.25, 0.44, 5.75, 0.76), 3.2, 'parchment'),
                ('Viewing platform', R(0.2, 2.05, 0.95, 4.95), 2, 'wood'), ('Viewing bench', R(0.26, 2.15, 0.56, 4.85), 3.5, 'wood'),
                ('Specimen trunk', R(7.22, 1.15, 7.8, 1.9), 2.5, 'wood'), *[('Specimen jar', C(7.5, y, 0.13), 3, 'glass') for y in (1.35, 1.7)],
                ('Aether engine', R(7.15, 6.12, 7.8, 6.8), 4, 'bronze'), ('Aether globe', C(7.47, 6.46, 0.22), 5, 'glass'),
                *labkit.operating_table(GRID, *TABLE_C), *labkit.cart(GRID, 6.6, 4)]
    if floor is MAIN:
        return [('Bookshelves', R(0.16, 0.16, 3.84, 0.52), 7, 'wood'),
                ('Hearth', R(0.12, 2.1, 0.75, 3.9), 5, 'stone'), ('Fire', R(0.3, 2.6, 0.62, 3.4), 1, 'ember'),
                ('Sofa', R(2.15, 2.1, 2.85, 3.9), 3, 'cloth'), ('Sofa seat', R(2.2, 2.28, 2.62, 3.72), 1.5, 'cloth'),
                ('Armchair', R(0.25, 4.15, 0.85, 4.75), 3, 'cloth'), ('Armchair seat', R(0.37, 4.15, 0.73, 4.58), 1.5, 'cloth'),
                *chairs([(x, y) for x in (4.86, 6.14) for y in (1.6, 2.5, 3.4)] + [(5.5, 0.88), (5.5, 4.12)]),
                ('Dining table', R(5.08, 1.1, 5.92, 3.9), 3, 'wood'), *[('Candelabrum', C(5.5, y, 0.1), 4, 'bronze') for y in (1.8, 3.2)],
                ('Sideboard', R(7.3, 1.1, 7.84, 3.9), 3.5, 'wood'), ('Cloak wardrobe', R(7.3, 6.15, 7.84, 7.75), 7, 'wood')]
    suite = [*bed(0.3, 0.16, 1.85, 1.8, 'n'), *[('Canopy post', C(x, y, 0.08), 8, 'bronze') for x in (0.3, 1.85) for y in (0.24, 1.8)],
             ('Wardrobe', R(3.35, 0.2, 3.84, 1.85), 7, 'wood'), ('Bathtub', C(0.56, 3.44, 0.38), 2.5, 'stone'), ('Bathwater', C(0.56, 3.44, 0.28), 1.8, 'water'),
             *chairs([(3.22, 3.45)]), ('Writing desk', R(3.4, 3.1, 3.84, 3.8), 2.5, 'wood')]
    chamber = [*bed(2.18, 6.15, 2.98, 7.84, 's'), ('Wardrobe', R(4.1, 7.4, 4.84, 7.84), 7, 'wood'),
               *chairs([(4.22, 5.5)]), ('Writing desk', R(4.4, 5.16, 4.84, 5.86), 2.5, 'wood')]
    return [*suite, *flip(suite, 4), *chamber, *flip(chamber, 5)]


def depth(floor, out, with_rig=False):
    doc = Doc(GRID)
    level = doc.layer('Floor (0 ft)')
    doc.path(level, GRID.frame(), 'Floor', fill=elevation(0))
    if floor is MAIN:
        doc.path(level, C(5, 6.5, 0.8).difference(C(5, 6.5, 0.72)), 'Inlaid compass ring', fill=elevation(0, 'bronze'))

    doc.outline = (INK, 2)
    top = doc.layer('Wall tops (highest)')
    doc.path(top, walls(floor), 'Walls', fill=elevation(WALL_TOP))
    for w in floor['windows']:
        doc.path(top, depthkit.along(GRID, w['edge'], WALL).intersection(GRID.frame()), 'Window', fill=elevation(WALL_TOP, 'glass'))
    for n, d in floor['doors'].items():
        if d.get('arch'):
            continue
        doc.path(top, depthkit.along(GRID, d['edge'], 0.1).intersection(GRID.frame()), n, fill=elevation(WALL_TOP, 'wood'))
        if d.get('double'):
            doc.path(top, depthkit.door_seam(GRID, d, 0.1).intersection(GRID.frame()), stroke=INK, sw=1.4)

    doc.outline = (INK, 1.2)
    fx = doc.layer('Fixtures (value = height, tint = material)')
    g = doc.group(fx, 'Spiral stair')
    for name, shape, colour in stairwell(floor):
        doc.path(g, shape, name, fill=colour, stroke=INK, sw=0.8)
    if floor is UPPER:
        doc.path(g, stair_rail(), 'Stair rail', fill=elevation(3, 'bronze'))
    doc.path(g, C(*STAIR_C, 0.12), 'Newel post', fill=elevation(4 if floor is UPPER else 14, 'bronze'))
    labkit.draw(doc, fx, furniture(floor))
    if with_rig:
        labkit.draw(doc, doc.layer('Ceiling track (+14 ft, a separate tile)'), track())
        labkit.draw(doc, doc.layer('Rig carriage (+12 ft, a separate tile that slides)'), carriage())

    doc.outline = None
    lab = doc.layer('Labels')
    for x, y, s, size in floor['labels']:
        doc.text(lab, x, y, s, '#c0392b', size, 'bold')
    doc.grid_layer('#ffffff', 0.25)
    doc.structure_layer(floor['rooms'], floor['doors'], floor['items'], floor['stairs'])
    doc.write(out)


if __name__ == '__main__':
    problems = [f'{f["slug"]}: {p}' for f in FLOORS
                for p in check(GRID, f['rooms'], f['doors'], f['items'], f['stairs'], start=f['start'])]
    if problems:
        sys.exit('Placement check failed:\n  ' + '\n  '.join(problems))
    out = Path(sys.argv[1])
    plans = []
    for f in FLOORS:
        stem = out / f['slug']
        depth(f, f'{stem}-depth.svg')
        labkit.preview(GRID, f'{stem}-depth.svg', f'{stem}-depth-guide.png', 1232)
        depth(f, f'{stem}-plan.svg', with_rig=f is BASEMENT)
        labkit.preview(GRID, f'{stem}-plan.svg', f'{stem}-plan.png', 1400, keep=('Labels', 'Grid'))
        plans.append(Image.open(f'{stem}-plan.png'))
    for name, parts, view in (('track', track(), None), ('carriage', carriage(), (2, 2.5, 6, 6.5))):
        labkit.rig_guide(GRID, parts, out / f'basement-{name}.svg')
        labkit.preview(GRID, out / f'basement-{name}.svg', out / f'basement-{name}-guide.png', 1024, view=view)
    sheet = Image.new('RGB', (1400 * 3 + 80, 1400), 'white')
    for i, p in enumerate(plans):
        sheet.paste(p, (i * 1440, 0))
    sheet.save(out / 'all-floors-plan.png')
    print('placement check passed; wrote', out)
