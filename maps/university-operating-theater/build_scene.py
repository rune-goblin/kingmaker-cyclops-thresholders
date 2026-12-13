import hashlib
import json
import math
from pathlib import Path

from university_operating_theater import CX, CY, DOORS, GALLERY_R, GRID, NORTH, PIT_R, TABLE_C

ID = 'kingmaker-cyclops-thresholders'
ROOT = Path(__file__).resolve().parents[2]
ART = f'modules/{ID}/assets/maps/university-operating-theater'
SCENE, LEVEL, RIG = 'univTheater00001', 'theaterGround000', 'theaterSurgicRig'
PX, PADDING = 256, 0.25
WIDTH, HEIGHT = GRID.cols * PX, GRID.rows * PX
# Foundry rounds the padding up to whole squares on each axis.
OX, OY = (math.ceil(PADDING * side / PX) * PX for side in (WIDTH, HEIGHT))
PARAPET_R = PIT_R + 0.07


def px(x, y):
    return [round(OX + x * PX), round(OY + y * PX)]


def doc_id(*key):
    chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
    n = int.from_bytes(hashlib.sha256(repr(key).encode()).digest(), 'big')
    return ''.join(chars[n // 62 ** i % 62] for i in range(16))


def wall(a, b, door=False, parapet=False):
    see = 0 if parapet else 20
    _id = doc_id('wall', a, b)
    return {'_id': _id, 'c': [*px(*a), *px(*b)], 'levels': [LEVEL], 'light': see, 'move': 20, 'sight': see, 'sound': see,
            'dir': 0, 'door': int(door), 'ds': 0, **({'doorSound': 'woodBasic'} if door else {}),
            'threshold': {'light': None, 'sight': None, 'sound': None, 'attenuation': False}, 'animation': None, 'flags': {},
            '_key': f'!scenes.walls!{SCENE}.{_id}'}


def run(a, b):
    """A straight wall from a to b, broken by the doors that lie along it."""
    axis = 0 if a[1] == b[1] else 1
    out, at = [], a
    for d in sorted((d['edge'] for d in DOORS.values() if not d.get('arch')), key=lambda e: e[0][axis]):
        if any(p[1 - axis] != a[1 - axis] or not a[axis] <= p[axis] <= b[axis] for p in d):
            continue
        out += [wall(at, d[0]), wall(*d, door=True)]
        at = d[1]
    return [*out, wall(at, b)]


def arc(r, steps, **kw):
    pts = [(round(CX + r * math.cos(t), 4), round(CY + r * math.sin(t), 4)) for t in (math.pi * i / steps for i in range(steps + 1))]
    return [wall(a, b, **kw) for a, b in zip(pts, pts[1:])]


def walls():
    west, east = CX - GALLERY_R, CX + GALLERY_R
    return [
        *run((0, 2), (20, 2)), *run((west, 2), (west, CY)), *run((east, 2), (east, CY)),
        *run((6, 2), (6, NORTH)), *run((14, 2), (14, NORTH)), *run((3, NORTH), (17, NORTH)), *arc(GALLERY_R, 24),
        *[wall((CX + s * PARAPET_R, NORTH), (CX + s * PARAPET_R, CY), parapet=True) for s in (-1, 1)],
        *arc(PARAPET_R, 18, parapet=True), *[wall((x, 4), (x, NORTH), parapet=True) for x in (3, 17)],
    ]


def light(name, x, y, elevation, dim, bright, color, alpha):
    _id = doc_id('light', name)
    (cx, cy) = px(x, y)
    return {'_id': _id, 'name': name, 'x': cx, 'y': cy, 'elevation': elevation, 'levels': [LEVEL], 'rotation': 0, 'walls': True,
            'vision': False, 'config': {'dim': dim, 'bright': bright, 'color': color, 'alpha': alpha, 'angle': 360, 'luminosity': 0,
                                        'animation': {'type': None, 'speed': 5, 'intensity': 5, 'reverse': False}},
            'hidden': False, 'locked': False, 'flags': {}, '_key': f'!scenes.lights!{SCENE}.{_id}'}


def texture(src):
    return {'src': src, 'tint': '#ffffff', 'anchorX': 0.5, 'anchorY': 0.5, 'fit': 'fill', 'scaleX': 1, 'scaleY': 1, 'rotation': 0,
            'alphaThreshold': 0.75}


def scene():
    rig_x, rig_y = px(10, 12.5)
    mid_x, mid_y = px(GRID.cols / 2, GRID.rows / 2)
    return {
        '_id': SCENE, 'name': 'University Operating Theater', 'active': False, 'navigation': True, 'navOrder': 0, 'navName': '',
        'thumb': f'{ART}/thumb.webp', 'width': WIDTH, 'height': HEIGHT, 'padding': PADDING, 'shiftX': 0, 'shiftY': 0,
        'initial': {'x': mid_x, 'y': mid_y, 'scale': 0.15}, 'initialLevel': LEVEL,
        'grid': {'type': 1, 'size': PX, 'style': 'solidLines', 'thickness': 1, 'color': '#000000', 'alpha': 0.2, 'distance': 5, 'units': 'ft'},
        'tokenVision': True, 'fog': {'mode': 1, 'colors': {'explored': None, 'unexplored': None}},
        'environment': {
            'darknessLevel': 0, 'darknessLock': False,
            'globalLight': {'enabled': True, 'alpha': 0.5, 'bright': False, 'color': None, 'coloration': 1, 'luminosity': 0,
                            'saturation': 0, 'contrast': 0, 'shadows': 0, 'darkness': {'min': 0, 'max': 0.74}},
            'cycle': True, 'base': {'hue': 0, 'intensity': 0, 'luminosity': 0, 'saturation': 0, 'shadows': 0},
            'dark': {'hue': 0.7139, 'intensity': 0, 'luminosity': -0.25, 'saturation': 0, 'shadows': 0}},
        'transition': {'type': None, 'duration': 1500, 'activeOnly': False},
        'drawings': [], 'tokens': [], 'notes': [], 'sounds': [], 'regions': [],
        'levels': [{
            '_id': LEVEL, 'name': 'Theater', 'elevation': {'bottom': 0, 'top': 20},
            'background': {'color': '#121117', 'src': f'{ART}/operating-theater.webp', 'tint': '#ffffff', 'alphaThreshold': 0.75},
            'foreground': {'src': None, 'tint': '#ffffff', 'alphaThreshold': 0.75}, 'fog': {'src': None},
            'textures': {'anchorX': 0.5, 'anchorY': 0.5, 'offsetX': 0, 'offsetY': 0, 'fit': 'fill', 'scaleX': 1, 'scaleY': 1, 'rotation': 0},
            'visibility': {'levels': []}, 'sort': 0, 'flags': {}, '_key': f'!scenes.levels!{SCENE}.{LEVEL}'}],
        'lights': [light('Surgical rig lamps', *TABLE_C, 11, 60, 30, '#ffe2b0', 0.1),
                   light('Preparation room', 10, 5, 8, 30, 15, '#ffd9a0', 0.08),
                   light('West stair hall', 4.5, 5, 8, 25, 10, '#ffd9a0', 0.08),
                   light('East stair hall', 15.5, 5, 8, 25, 10, '#ffd9a0', 0.08)],
        'tiles': [{
            '_id': RIG, 'name': 'Surgical rig', 'texture': texture(f'{ART}/surgical-rig.webp'), 'width': 8 * PX, 'height': 9 * PX,
            'x': rig_x, 'y': rig_y, 'elevation': 12, 'levels': [LEVEL], 'sort': 0, 'rotation': 0, 'alpha': 1, 'hidden': False,
            'locked': True, 'restrictions': {'light': False, 'weather': False}, 'occlusion': {'modes': [1], 'alpha': 0.35},
            'video': {'loop': True, 'autoplay': True, 'volume': 0}, 'flags': {}, '_key': f'!scenes.tiles!{SCENE}.{RIG}'}],
        'walls': walls(), 'playlist': None, 'playlistSound': None, 'journal': None, 'journalEntryPage': None, 'weather': '',
        'folder': None, 'sort': 0, 'ownership': {'default': 0}, 'flags': {},
        # Foundry 14 discards the levels of a scene that carries no 14.x coreVersion.
        '_stats': {'compendiumSource': None, 'duplicateSource': None, 'exportSource': None, 'coreVersion': '14.371', 'systemId': 'pf2e',
                   'systemVersion': '8.7.2', 'createdTime': None, 'modifiedTime': None, 'lastModifiedBy': None},
        '_key': f'!scenes!{SCENE}',
    }


if __name__ == '__main__':
    out = ROOT / 'packs/_source/scenes' / f'university-operating-theater_{SCENE}.json'
    data = scene()
    ids = [w['_id'] for w in data['walls']]
    assert len(ids) == len(set(ids)), 'duplicate wall ids'
    out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
    print(out.name, len(ids), 'walls', sum(w['door'] for w in data['walls']), 'doors', 'offset', OX, OY)
