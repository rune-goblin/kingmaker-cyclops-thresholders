import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import depthkit
import labkit
from depthkit import DROP, INK, MASONRY, WALL_TOP, between, elevation
from planlib import Doc, Grid, check
from shapely import affinity
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

GRID = Grid(20, 23)
R, C, L, PT = GRID.rect, GRID.circle, GRID.line, GRID.pt

# Tiers are nested horseshoes round one centre, open to the north wall.
CX, CY, NORTH = 10, 13, 8
PIT_R, TIER1_R, TIER2_R, TIER3_R, GALLERY_R = 4, 5, 6, 7, 9
TIERS = [('Gallery', GALLERY_R, 10), ('Tier 3', TIER3_R, 8), ('Tier 2', TIER2_R, 6), ('Tier 1', TIER1_R, 4), ('Pit', PIT_R, 0)]
BELOW_NORTH = R(0, NORTH, GRID.cols, GRID.rows)


def horseshoe(r):
    return unary_union([R(CX - r, 0, CX + r, CY + 0.01), C(CX, CY, r, 64)]).buffer(1).buffer(-1)


def inside(r):
    return horseshoe(r).intersection(BELOW_NORTH)


def cells(shape):
    return {(i, j) for i in range(GRID.cols) for j in range(GRID.rows)
            if shape.contains(Point((i + 0.5) * PT, (j + 0.5) * PT))}


CORRIDOR = (0, 0, 20, 2)
WEST_HALL = (1, 2, 6, 8)
PREP = (6, 2, 14, 8)
EAST_HALL = (14, 2, 19, 8)

ROOMS = {
    'Corridor': CORRIDOR,
    'West stair hall': WEST_HALL,
    'Preparation room': PREP,
    'East stair hall': EAST_HALL,
    'Theater floor': cells(inside(PIT_R)),
    'Stands': cells(inside(GALLERY_R)) - cells(inside(PIT_R)),
}

DOORS = {
    'West hall door': dict(edge=((4, 2), (5, 2))),
    'Preparation doors': dict(edge=((9, 2), (11, 2)), double=True),
    'East hall door': dict(edge=((15, 2), (16, 2))),
    'West side door': dict(edge=((6, 4), (6, 5))),
    'East side door': dict(edge=((14, 4), (14, 5))),
    'Theater doors': dict(edge=((9, 8), (11, 8)), double=True),
    'West gallery arch': dict(edge=((1, 8), (3, 8)), arch=True),
    'East gallery arch': dict(edge=((17, 8), (19, 8)), arch=True),
}

STAIRS = [
    dict(name='West stair', flights=[(1, 4, 3, 8)], landings=[], ends=[(1, 3), (2, 3), (1, 8), (2, 8)]),
    dict(name='East stair', flights=[(17, 4, 19, 8)], landings=[], ends=[(17, 3), (18, 3), (17, 8), (18, 8)]),
]


def item(name, cells, label=None):
    return dict(name=name, cells=cells, label=label or name)


ITEMS = [
    item('Operating table', (9, 11, 11, 14)),
    item('Instrument cart', (12, 11, 13, 13)),
    item('Wash basin', (7, 12, 8, 13)),
    item('Theater cabinet W', (6, 8, 8, 9)),
    item('Theater cabinet E', (12, 8, 14, 9)),
    item('Prep cabinet W', (6, 2, 8, 3)),
    item('Prep cabinet E', (12, 2, 14, 3)),
    item('Stretcher', (7, 5, 8, 7)),
    item('Work table', (11, 4, 12, 6)),
    item('Specimen shelves', (13, 6, 14, 8)),
    item('West bench', (5, 6, 6, 8)),
    item('East bench', (14, 6, 15, 8)),
]

TABLE_C = (10, 12.5)


def aisles():
    """Stepped aisles from tier 1 up to the gallery: (treads, whole footprint) for each."""
    out = []
    run = TIER3_R - TIER1_R
    n = 10

    def steps(width, place):
        treads = []
        for i in range(n):
            a = CY + TIER1_R - 0.12 + (run + 0.12) * i / n
            b = CY + TIER1_R - 0.12 + (run + 0.12) * (i + 1) / n
            treads.append((place(R(CX - width / 2, a, CX + width / 2, b)), between(elevation(4), elevation(10), (i + 0.5) / n)))
        out.append((treads, unary_union([t for t, _ in treads])))

    steps(2, lambda g: g)
    for angle in (-50, 50):
        steps(1, lambda g, a=angle: affinity.rotate(g, a, origin=(CX * PT, CY * PT)))
    # Beside the north wall, so the arms of the horseshoe fill straight from the stair heads.
    for angle, dx in ((90, 0), (-90, 0)):
        steps(1, lambda g, a=angle: affinity.translate(affinity.rotate(g, a, origin=(CX * PT, CY * PT)), 0, (NORTH + 0.5 - CY) * PT))
    return out


def building_walls(thickness=0.3):
    h = thickness / 2
    lines = [GRID.area(ROOMS[n]).boundary for n in ('Corridor', 'West stair hall', 'Preparation room', 'East stair hall')]
    lines = unary_union(lines).difference(GRID.frame().exterior.buffer(0.01 * PT))
    cuts = []
    for d in DOORS.values():
        (x0, y0), (x1, y1) = d['edge']
        cuts.append(R(x0 + h, y0 - thickness, x1 - h, y0 + thickness) if y0 == y1 else R(x0 - thickness, y0 + h, x0 + thickness, y1 - h))
    shell = inside(GALLERY_R)
    shell = shell.buffer(h * PT, join_style=2).difference(shell.buffer(-h * PT, join_style=2))
    return unary_union([lines.buffer(h * PT, cap_style=2, join_style=2), shell]).difference(unary_union(cuts))


def pilasters():
    out = [C(CX - GALLERY_R + 0.1, y, 0.28) for y in (10, 12)] + [C(CX + GALLERY_R - 0.1, y, 0.28) for y in (10, 12)]
    for deg in range(10, 171, 20):
        a = math.radians(deg)
        out.append(C(CX + (GALLERY_R - 0.1) * math.cos(a), CY + (GALLERY_R - 0.1) * math.sin(a), 0.28))
    return out


def display_cases():
    """Glass-topped cases 1.5 ft deep, set flush against the gallery wall and filling six of the bays between pilasters."""
    face, deep, gap = GALLERY_R - 0.15, 0.3, 0.45
    out = [R(CX - face, 10 + gap, CX - face + deep, 12 - gap), R(CX + face - deep, 10 + gap, CX + face, 12 - gap)]
    trim = math.degrees(gap / face)
    for a, b in ((10, 30), (50, 70), (110, 130), (150, 170)):
        arc = [math.radians(a + trim + (b - a - 2 * trim) * k / 24) for k in range(25)]
        ring = [(r, t) for r, ts in ((face, arc), (face - deep, arc[::-1])) for t in ts]
        out.append(Polygon([((CX + r * math.cos(t)) * PT, (CY + r * math.sin(t)) * PT) for r, t in ring]))
    return out


def rig():
    tx, ty = TABLE_C
    ends = [(tx + 12 * math.cos(math.radians(d)), ty + 12 * math.sin(math.radians(d))) for d in (-90, 50, 130)]
    return labkit.rig(GRID, tx, ty, ends, clip=inside(PIT_R))


LABELS = [
    (10, 1.25, 'CORRIDOR', 18, 'bold'), (9.4, 4.2, 'PREPARATION', 14, 'bold'), (9.4, 4.75, 'ROOM', 14, 'bold'),
    (4.2, 3.6, 'WEST STAIR', 13, 'bold'), (15.8, 3.6, 'EAST STAIR', 13, 'bold'),
    (10, 9.7, 'THEATER FLOOR 0 FT', 13, 'bold'), (10, 12.45, 'OPERATING', 10, 'bold'), (10, 12.8, 'TABLE 12 x 8 FT', 8, 'bold'),
    (13.42, 12.05, 'CART', 10, 'bold'), (7.3, 13.2, 'BASIN', 9, 'bold'), (10, 15.2, 'OVERHEAD RIG', 9, 'bold'),
    (7, 8.6, 'CABINET', 9, 'normal'), (13, 8.6, 'CABINET', 9, 'normal'), (7, 2.6, 'CABINET', 9, 'normal'),
    (13, 2.6, 'CABINET', 9, 'normal'), (7.5, 6.1, 'STRETCHER', 7, 'normal'), (11.5, 5.1, 'TABLE', 9, 'normal'),
    (13.5, 7.1, 'JARS', 9, 'normal'), (5.5, 7.1, 'BENCH', 9, 'normal'), (14.5, 7.1, 'BENCH', 9, 'normal'),
    (2, 6.1, 'UP 10 FT', 10, 'bold'), (18, 6.1, 'UP 10 FT', 10, 'bold'),
    (4.5, 11.6, 'STANDS', 13, 'bold'), (4.5, 12.1, '+4  +6  +8 FT', 9, 'bold'),
    (15.5, 11.6, 'STANDS', 13, 'bold'), (15.5, 12.1, '+4  +6  +8 FT', 9, 'bold'),
    (2.1, 13.1, 'GALLERY', 11, 'bold'), (2.1, 13.5, '+10 FT', 9, 'bold'), (17.9, 13.1, 'GALLERY', 11, 'bold'),
    (17.9, 13.5, '+10 FT', 9, 'bold'), (10, 21.1, 'GALLERY +10 FT', 13, 'bold'),
]

# Each word names the object it sits on; the image model draws a second object under a word that stands clear of its own.
GUIDE_LABELS = [
    (10, 1.1, 'CORRIDOR', 18, 'bold'), (9.7, 3.6, 'PREPARATION ROOM', 14, 'bold'), (4.3, 3.2, 'STAIR HALL', 14, 'bold'),
    (15.7, 3.2, 'STAIR HALL', 14, 'bold'), (10, 9.9, 'OPERATING THEATER', 16, 'bold'), (10, 21.2, 'GALLERY', 16, 'bold'),
    (2.05, 12.6, 'GALLERY', 14, 'bold'), (17.95, 12.6, 'GALLERY', 14, 'bold'),
    (10, 12.4, 'OPERATING', 9, 'bold'), (10, 12.7, 'TABLE', 9, 'bold'), (12.6, 12.08, 'CART', 8, 'bold'),
    (7.4, 12.56, 'WATER', 6, 'bold'), (7.05, 8.52, 'CABINET', 10, 'bold'), (12.95, 8.52, 'CABINET', 10, 'bold'),
    (7.05, 2.52, 'CABINET', 10, 'bold'), (12.95, 2.52, 'CABINET', 10, 'bold'), (11.5, 4.95, 'WORK', 9, 'bold'),
    (11.5, 5.2, 'TABLE', 9, 'bold'), (7.5, 5.95, 'STRETCHER', 5, 'bold'), (13.57, 6.9, 'SHELF', 6, 'bold'),
    (13.57, 7.1, 'OF JARS', 5, 'bold'), (5.67, 7, 'BENCH', 5, 'bold'), (14.33, 7, 'BENCH', 5, 'bold'),
    (2.07, 6.1, 'STAIRS', 13, 'bold'), (17.93, 6.1, 'STAIRS', 13, 'bold'), (10, 18.95, 'STEPS', 12, 'bold'),
]


def depth(out, with_rig):
    doc = Doc(GRID)
    doc.path(doc.layer('Solid masonry'), GRID.frame(), 'Solid masonry', fill=MASONRY)

    fl = doc.layer('Floors (value = height)')
    g = doc.group(fl, 'Ground 0 ft')
    for n in ('Corridor', 'West stair hall', 'Preparation room', 'East stair hall'):
        doc.path(g, GRID.area(ROOMS[n]), n, fill=elevation(0))
    g = doc.group(fl, 'Horseshoe tiers')
    for n, r, h in TIERS:
        doc.path(g, inside(r), f'{n} +{h} ft', fill=elevation(h), stroke=INK, sw=1.6)

    g = doc.group(fl, 'Drops')
    for r, w in ((PIT_R, 0.2), (TIER1_R, 0.07), (TIER2_R, 0.07), (TIER3_R, 0.07)):
        band = horseshoe(r).difference(horseshoe(r).buffer(-w * PT)).intersection(BELOW_NORTH)
        doc.path(g, band, 'Drop', fill=DROP)
    for x0, x1 in ((3, 3.15), (16.85, 17)):
        doc.path(g, R(x0, 4, x1, 8), 'Stair side drop', fill=DROP)

    steps = aisles()
    taken = unary_union([f for _, f in steps])
    g = doc.group(fl, 'Benches')
    for r, h in ((PIT_R, 4), (TIER1_R, 6), (TIER2_R, 8)):
        ring = horseshoe(r + 0.88).difference(horseshoe(r + 0.5)).intersection(BELOW_NORTH)
        ring = ring.difference(taken.buffer(0.04 * PT))
        if r == PIT_R:
            lane = unary_union([R(CX - 1, CY, CX + 1, CY + 6), R(0, NORTH, GRID.cols, NORTH + 1.04),
                                *[affinity.rotate(R(CX - 0.5, CY, CX + 0.5, CY + 6), a, origin=(CX * PT, CY * PT)) for a in (-50, 50)]])
            ring = ring.difference(lane.buffer(0.04 * PT))
        doc.path(g, ring, f'Bench on +{h} ft', fill=elevation(h + 1.5, 'wood'), stroke=INK, sw=1.2)

    g = doc.group(fl, 'Stepped aisles, +4 to +10 ft')
    for treads, _ in steps:
        for shape, colour in treads:
            doc.path(g, shape, 'Tread', fill=colour, stroke=INK, sw=0.5)
    g = doc.group(fl, 'Stairs, 0 to +10 ft')
    for s in STAIRS:
        for shape, colour in depthkit.flight(GRID, s['flights'][0], 's', 0, 10):
            doc.path(g, shape, 'Tread', fill=colour, stroke=INK, sw=0.5)

    top = doc.layer('Wall tops (highest)')
    doc.outline = (INK, 2)
    doc.path(top, unary_union([building_walls(), *[p.intersection(inside(GALLERY_R).buffer(0.1 * PT)) for p in pilasters()]]),
             'Walls and pilasters', fill=elevation(WALL_TOP))
    for n, d in DOORS.items():
        if d.get('arch'):
            continue
        doc.path(top, depthkit.along(GRID, d['edge'], 0.12), n, fill=elevation(WALL_TOP, 'wood'))
        if d.get('double'):
            doc.path(top, depthkit.door_seam(GRID, d, 0.12), stroke=INK, sw=1.2)

    fx = doc.layer('Fixtures (value = height, tint = material)')
    doc.outline = (INK, 1.6)
    rail = horseshoe(PIT_R + 0.14).difference(horseshoe(PIT_R)).intersection(BELOW_NORTH)
    doc.path(fx, rail, 'Parapet round the theater floor', fill=elevation(7))
    for x in (3, 17):
        doc.path(fx, L((x, 4), (x, 8)).buffer(0.07 * PT, cap_style=2), 'Stair parapet', fill=elevation(12))

    doc.outline = (INK, 1.2)
    f = lambda n, shape, h, tint='stone': doc.path(fx, shape, n, fill=elevation(h, tint))
    labkit.draw(doc, fx, [*labkit.operating_table(GRID, *TABLE_C), *labkit.cart(GRID, 12.6, 12)])
    f('Wash basin', C(7.4, 12.5, 0.36), 3)
    f('Water', C(7.4, 12.5, 0.25), 2.2, 'water')
    for n, (x0, y0, x1, y1), tint, h in (
            ('Theater cabinet', (6.15, 8.15, 7.95, 8.75), 'wood', 7), ('Theater cabinet', (12.05, 8.15, 13.85, 8.75), 'wood', 7),
            ('Prep cabinet', (6.15, 2.15, 7.95, 2.75), 'wood', 7), ('Prep cabinet', (12.05, 2.15, 13.85, 2.75), 'wood', 7),
            ('Specimen shelves', (13.3, 6.1, 13.85, 7.85), 'wood', 7), ('Work table', (11.1, 4.1, 11.9, 5.9), 'wood', 3),
            ('West bench', (5.5, 6.1, 5.85, 7.85), 'wood', 1.5), ('East bench', (14.15, 6.1, 14.5, 7.85), 'wood', 1.5),
            ('Stretcher', (7.2, 5.1, 7.8, 6.7), 'iron', 2.5)):
        f(n, R(x0, y0, x1, y1), h, tint)
    for case in display_cases():
        f('Display case', case, 13, 'wood')
        f('Display case glass', case.buffer(-0.06 * PT), 13, 'glass')
    f('Stretcher cloth', R(7.27, 5.2, 7.73, 6.6), 2.8, 'parchment')

    if with_rig:
        labkit.draw(doc, doc.layer('Overhead rig (+12 ft, a separate tile)'), rig())

    doc.outline = None
    lab = doc.layer('Labels')
    for x, y, s, size, weight in LABELS if with_rig else GUIDE_LABELS:
        doc.text(lab, x, y, s, '#c0392b', size, weight)
    doc.grid_layer('#ffffff', 0.25)
    doc.structure_layer(ROOMS, DOORS, ITEMS, STAIRS)
    doc.write(out)


if __name__ == '__main__':
    problems = check(GRID, ROOMS, DOORS, ITEMS, STAIRS, start=(10, 1))
    if problems:
        sys.exit('Placement check failed:\n  ' + '\n  '.join(problems))
    out = Path(sys.argv[1])
    name = 'university-operating-theater'
    depth(out / f'{name}-depth.svg', with_rig=False)
    labkit.preview(GRID, out / f'{name}-depth.svg', out / f'{name}-depth-guide.png', 1120)
    labkit.preview(GRID, out / f'{name}-depth.svg', out / f'{name}-depth-guide-labeled.png', 1760, keep=('Labels',))
    labkit.rig_guide(GRID, rig(), out / f'{name}-rig.svg')
    labkit.preview(GRID, out / f'{name}-rig.svg', out / f'{name}-rig-guide.png', 1024, view=(6, 8, 14, 17))
    depth(out / f'{name}-plan.svg', with_rig=True)
    labkit.preview(GRID, out / f'{name}-plan.svg', out / f'{name}-plan.png', 1600, keep=('Labels', 'Grid'))
    print('placement check passed; wrote', out)
