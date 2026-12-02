import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPELLS } from './learn';
import { POWERS, POWER_SLUG, castableRank, isSpentPage, powerOfSlug } from './powers';

const ITEMS = join(__dirname, '..', 'packs', '_source', 'items');
const item = (id: string) => JSON.parse(readFileSync(join(ITEMS, readdirSync(ITEMS).find((f) => f.endsWith(`_${id}.json`))!), 'utf8'));

describe('castableRank', () => {
  it('takes the highest rank with a slot across the reader\'s entries', () => {
    expect(
      castableRank([
        { prepared: 'prepared', slots: { slot1: { max: 3 }, slot9: { max: 2 }, slot10: { max: 0 } } },
        { prepared: 'spontaneous', slots: { slot8: { max: 4 } } },
      ]),
    ).toBe(9);
  });

  it('ignores innate, focus and ritual entries', () => {
    expect(castableRank([{ prepared: 'innate', slots: { slot10: { max: 1 } } }, { prepared: 'focus' }])).toBe(0);
  });
});

describe('isSpentPage', () => {
  const spell = (value: number, entry = 'page') => ({ type: 'spell', system: { location: { value: entry, uses: { value } } } });

  it('closes the page once its spell has been cast', () => {
    expect(isSpentPage(spell(0), 'page')).toBe(true);
  });

  it('keeps an uncast page open', () => {
    expect(isSpentPage(spell(1), 'page')).toBe(false);
  });

  it('ignores spells in other entries', () => {
    expect(isSpentPage(spell(0, 'prepared'), 'page')).toBe(false);
    expect(isSpentPage(spell(0), undefined)).toBe(false);
  });
});

describe('awakened power actions', () => {
  const grants = item('cdxMstrAwknEfct1').system.rules.map((r: { key: string; uuid: string }) => {
    expect(r.key).toBe('GrantItem');
    return item(r.uuid.split('.').at(-1)!);
  });

  it('grants one action per power, found again by its slug', () => {
    expect(grants.map((a: { system: { slug: string } }) => powerOfSlug(a.system.slug)).sort()).toEqual([...POWERS].sort());
    for (const a of grants) expect(a.type).toBe('action');
  });

  it('limits the activated powers to once per day and leaves the Passage untracked by pf2e', () => {
    const bySlug = Object.fromEntries(grants.map((a: { system: { slug: string } }) => [a.system.slug, a.system]));
    expect(bySlug[POWER_SLUG.openPage].frequency).toEqual({ max: 1, per: 'day' });
    expect(bySlug[POWER_SLUG.lean].frequency).toEqual({ max: 1, per: 'day' });
    expect(bySlug[POWER_SLUG.passage].frequency).toBeNull();
  });
});

describe('Lean Through the Door', () => {
  it('boosts only the Codex\'s own spells', () => {
    const [rule] = item('cdxLeanDoorEfct1').system.rules;
    expect(rule.predicate).toEqual([{ or: Object.keys(SPELLS).map((slug) => `item:slug:${slug}`) }]);
  });
});
