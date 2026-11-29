import { describe, expect, it } from 'vitest';
import { castableRank } from './powers';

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
