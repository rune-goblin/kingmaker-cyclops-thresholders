import { describe, expect, it } from 'vitest';
import { GLIMPSES } from './glimpse';
import { LEARN_COST, SPELLS, isMastered, learnOptions, readLearnRoll, spellbookFor } from './learn';

const options = (rank: number, spell = 'gate') => ['skill-check', 'codex-learn', `codex-learn-rank-${rank}`, `codex-learn-spell-${spell}`];

describe('readLearnRoll', () => {
  it('reads the rank, spell and outcome of a Learn check rolled from the Codex', () => {
    expect(readLearnRoll({ options: options(10), outcome: 'success' })).toEqual({
      rank: 10,
      slug: 'gate',
      spell: 'Gate',
      outcome: 'success',
      reroll: false,
    });
  });

  it('marks a hero-point reroll so the first result can be undone', () => {
    expect(readLearnRoll({ options: options(9, 'power-word-kill'), outcome: 'failure', isReroll: true })).toMatchObject({
      spell: 'Power Word Kill',
      reroll: true,
    });
  });

  it('ignores checks rolled from anywhere else', () => {
    expect(readLearnRoll({ options: ['skill-check'], outcome: 'success' })).toBeNull();
  });

  it('ignores a Codex check rolled without a DC', () => {
    expect(readLearnRoll({ options: options(9), outcome: null })).toBeNull();
  });
});

describe('LEARN_COST', () => {
  it('matches the Codex Regard table', () => {
    expect(LEARN_COST[9]).toEqual({ criticalSuccess: 0, success: 1, failure: 2, criticalFailure: 3 });
    expect(LEARN_COST[10]).toEqual({ criticalSuccess: 1, success: 2, failure: 2, criticalFailure: 3 });
  });
});

describe('GLIMPSES', () => {
  it('follows the Codex d6 order, with Returned Gaze adding 2 Regard', () => {
    expect(GLIMPSES.map((g) => g.key)).toEqual([
      'withering',
      'crowding',
      'lagging',
      'lostTime',
      'strangersName',
      'returnedGaze',
    ]);
    expect(GLIMPSES[5].regard).toBe(2);
  });
});

describe('isMastered', () => {
  it('needs all six Codex spells', () => {
    const all = Object.keys(SPELLS);
    expect(all).toHaveLength(6);
    expect(isMastered(all)).toBe(true);
    expect(isMastered(all.slice(1))).toBe(false);
  });
});

describe('learnOptions', () => {
  it('produces options that readLearnRoll reads back', () => {
    const options = learnOptions('freeze-time');
    expect(readLearnRoll({ options, outcome: 'success' })).toMatchObject({ rank: 10, spell: 'Freeze Time' });
  });
});

describe('spellbookFor', () => {
  const entry = (id: string, prepared: string, tradition: string) => ({ id, prepared, tradition });

  it('puts the spell in the arcane prepared spellbook first', () => {
    const entries = [entry('occult', 'prepared', 'occult'), entry('arcane', 'prepared', 'arcane')];
    expect(spellbookFor(entries, ['arcane', 'occult'])).toBe('arcane');
  });

  it('falls back to a prepared entry of another of the spell\'s traditions', () => {
    expect(spellbookFor([entry('witch', 'prepared', 'occult')], ['arcane', 'occult'])).toBe('witch');
  });

  it('finds no spellbook among spontaneous, innate or foreign entries', () => {
    const entries = [entry('sorcerer', 'spontaneous', 'arcane'), entry('innate', 'innate', 'arcane'), entry('cleric', 'prepared', 'divine')];
    expect(spellbookFor(entries, ['arcane', 'occult'])).toBeNull();
  });
});
