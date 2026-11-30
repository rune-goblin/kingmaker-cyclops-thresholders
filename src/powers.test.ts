import { describe, expect, it } from 'vitest';
import { castableRank, isSpentPage } from './powers';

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
