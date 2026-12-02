import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CASTER_UUID, DAMAGE, MARKER_UUID, SLOWED_ID, SPELL_SLUG, echoes, effectStart, fractureCheck, isFractureCast, slowedBy } from './fracture';

const ITEMS = join(__dirname, '..', 'packs', '_source', 'items');
const ACTORS = join(__dirname, '..', 'packs', '_source', 'actors');
const read = (file: string) => JSON.parse(readFileSync(join(ITEMS, file), 'utf8'));

const CAST = 'origin:action:slug:cast-a-spell';
const SLUG = `origin:item:slug:${SPELL_SLUG}`;

describe('isFractureCast', () => {
  it('accepts a real cast of Temporal Fracture', () => {
    expect(isFractureCast({ type: 'spell', rollOptions: [CAST, SLUG] })).toBe(true);
  });

  it('ignores the spell posted to chat without casting it', () => {
    expect(isFractureCast({ type: 'spell', rollOptions: [SLUG] })).toBe(false);
  });

  it('ignores other spells and non-spell messages', () => {
    expect(isFractureCast({ type: 'spell', rollOptions: [CAST, 'origin:item:slug:bless'] })).toBe(false);
    expect(isFractureCast({ type: 'action', rollOptions: [CAST, SLUG] })).toBe(false);
    expect(isFractureCast(undefined)).toBe(false);
  });
});

describe('echoes', () => {
  it('adds Regard when a party member casts while the Codex exists', () => {
    expect(echoes('studied', true)).toBe(true);
    expect(echoes('sealed', true)).toBe(true);
  });

  it('adds nothing once the Codex burns', () => {
    expect(echoes('closed', true)).toBe(false);
  });

  it('adds nothing when an enemy casts it', () => {
    expect(echoes('studied', false)).toBe(false);
  });
});

describe('fractureCheck', () => {
  it('rolls a basic Will save against the caster spell DC', () => {
    expect(fractureCheck(40)).toBe('@Check[will|dc:40|basic|traits:aura,unholy,void|options:area-effect]');
  });

  it('leaves the DC off when the caster has no copy of the spell', () => {
    expect(fractureCheck(null)).toBe('@Check[will|basic|traits:aura,unholy,void|options:area-effect]');
  });
});

describe('slowedBy', () => {
  it('slows only on a failed save, harder on a critical failure', () => {
    expect(slowedBy('criticalSuccess')).toBe(0);
    expect(slowedBy('success')).toBe(0);
    expect(slowedBy('failure')).toBe(1);
    expect(slowedBy('criticalFailure')).toBe(2);
    expect(slowedBy(undefined)).toBe(0);
  });
});

describe('effectStart', () => {
  it('starts the slow in the round the creature ended its turn', () => {
    expect(effectStart(120, 3, 3, 6)).toBe(120);
  });

  it('winds back to that round when the player rolls after the round turns over', () => {
    expect(effectStart(126, 4, 3, 6)).toBe(120);
  });
});

describe('Temporal Fracture items', () => {
  it('deals the damage the spell describes', () => {
    const spell = read('the-hours-unbound_3XBb9RtCq9Wihewn.json');
    expect(spell.system.description.value).toContain(`@Damage[${DAMAGE}]`);
    expect(spell.system.slug).toBe(SPELL_SLUG);
  });

  it('marks enemies inside a 60-foot emanation that lasts as long as the spell', () => {
    const caster = read('spell-effect-temporal-fracture_tmpFrctrAura0001.json');
    const spell = read('the-hours-unbound_3XBb9RtCq9Wihewn.json');
    const [aura] = caster.system.rules;

    expect(CASTER_UUID.endsWith(caster._id)).toBe(true);
    expect(aura).toMatchObject({ key: 'Aura', radius: spell.system.area.value, effects: [{ uuid: MARKER_UUID, affects: 'enemies' }] });
    expect(caster.system.duration).toMatchObject({ value: 1, unit: 'minutes', sustained: spell.system.duration.sustained });
  });

  it('slows a failed save until the end of the creature\'s next turn', () => {
    const slowed = read(`effect-temporal-fracture-slowed_${SLOWED_ID}.json`);
    expect(slowed.system.duration).toMatchObject({ value: 1, unit: 'rounds', expiry: 'turn-end' });
    expect(slowed.system.rules[0]).toMatchObject({ key: 'GrantItem', alterations: [{ property: 'badge-value' }] });
  });
});

describe('module NPCs', () => {
  it('declare their alliance, which decides who the aura marks', () => {
    const npcs = readdirSync(ACTORS)
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(join(ACTORS, f), 'utf8')))
      .filter((a) => a.type === 'npc');
    expect(npcs.filter((a) => a.system.details.alliance !== 'opposition').map((a) => a.name)).toEqual([]);
  });
});
