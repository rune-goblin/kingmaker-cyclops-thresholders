import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLIMPSES } from './glimpse';
import {
  LEARN_ACTION,
  LEARN_COST,
  LEARN_DC,
  SPELLS,
  failsAt,
  learnCheck,
  learnDC,
  learnedAll,
  learnOptions,
  materialCost,
  readLearnLink,
  readLearnRoll,
  spellbookFor,
  waitAt,
} from './learn';

const CODEX = JSON.parse(
  readFileSync(join(__dirname, '..', 'packs', '_source', 'items', 'codex-of-the-coterminous-gate_BZb2xDI3sp59Vi6w.json'), 'utf8'),
);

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

describe('materialCost', () => {
  it('expends half the materials on a critical success or critical failure, all on a success, none on a failure', () => {
    const outcomes = ['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const;
    expect(outcomes.map((o) => materialCost(9, o))).toEqual([750, 1500, 0, 750]);
    expect(materialCost(10, 'success')).toBe(7000);
  });
});

describe('learnDC', () => {
  it('rises by 2 for the one retry after a failure', () => {
    expect([learnDC('phantasmagoria', 0), learnDC('phantasmagoria', 1)]).toEqual([42, 44]);
    expect([learnDC('gate', 0), learnDC('gate', 1)]).toEqual([47, 49]);
  });
});

describe('failsAt', () => {
  const WEEK = 7 * 86_400;

  it('counts failures within a week at the reader\'s current level', () => {
    expect(failsAt({ fails: 2, level: 18, at: 1000 }, 18, 1000 + WEEK - 1)).toBe(2);
  });

  it('clears them after a week of world time or a new level', () => {
    expect(failsAt({ fails: 2, level: 18, at: 1000 }, 18, 1000 + WEEK)).toBe(0);
    expect(failsAt({ fails: 2, level: 18, at: 1000 }, 19, 1000)).toBe(0);
    expect(failsAt(undefined, 18, 1000)).toBe(0);
  });
});

describe('waitAt', () => {
  it('counts down the week after the retry also fails', () => {
    expect(waitAt({ fails: 2, level: 18, at: 1000 }, 18, 1000 + 86_400)).toBe(6 * 86_400);
  });

  it('asks no wait while the one retry is still open', () => {
    expect(waitAt({ fails: 1, level: 18, at: 1000 }, 18, 1000)).toBe(0);
  });
});

describe('readLearnLink', () => {
  it('reads the spell and skill of a Codex Learn link', () => {
    expect(readLearnLink('occultism', learnOptions('gate'))).toEqual({ slug: 'gate', skill: 'occultism' });
  });

  it('ignores a skill the spell does not allow and links from anywhere else', () => {
    expect(readLearnLink('religion', learnOptions('power-word-kill'))).toBeNull();
    expect(readLearnLink('arcana', ['skill-check'])).toBeNull();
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

describe('learnedAll', () => {
  it('needs all six Codex spells', () => {
    const all = Object.keys(SPELLS);
    expect(all).toHaveLength(6);
    expect(learnedAll(all)).toBe(true);
    expect(learnedAll(all.slice(1))).toBe(false);
  });
});

describe('learnOptions', () => {
  it('produces options that readLearnRoll reads back', () => {
    const options = learnOptions('freeze-time');
    expect(readLearnRoll({ options, outcome: 'success' })).toMatchObject({ rank: 10, spell: 'Freeze Time' });
  });

  it('marks the roll as Learn a Spell so pf2e applies its bonuses and feats', () => {
    expect(learnOptions('gate')).toContain(LEARN_ACTION);
  });
});

describe('Codex Learn checks', () => {
  it('mark every check in the description as Learn a Spell', () => {
    const checks = [...CODEX.system.description.value.matchAll(/@Check\[[^\]]*codex-learn[^\]]*\]/g)].map((m) => m[0]);
    expect(checks.length).toBeGreaterThan(0);
    for (const check of checks) expect(check).toContain(`options:${LEARN_ACTION},`);
  });

  it('match the retry card\'s check at the untried DC', () => {
    const label = (skill: string) => skill[0].toUpperCase() + skill.slice(1);
    for (const [slug, spell] of Object.entries(SPELLS)) {
      for (const skill of spell.skills) {
        expect(CODEX.system.description.value).toContain(learnCheck(slug, skill, LEARN_DC[spell.rank], 'Learn a Spell', label(skill)));
      }
    }
  });

  it('apply Magical Shorthand and Spellbook Prodigy even from a stale feat copy or an unheld Codex', () => {
    const rules = CODEX.system.rules.filter((r: { key: string }) => r.key === 'AdjustDegreeOfSuccess');
    const byFeat = Object.fromEntries(
      rules.map((r: { predicate: string[]; adjustment: object; requiresEquipped: boolean; selector: string }) => {
        expect(r.predicate).toContain('codex-learn');
        expect(r.requiresEquipped).toBe(false);
        expect(r.selector).toBe('skill-check');
        return [r.predicate.find((o) => o.startsWith('feat:')), r.adjustment];
      }),
    );
    expect(byFeat).toEqual({
      'feat:magical-shorthand': { success: 'one-degree-better' },
      'feat:spellbook-prodigy': { criticalFailure: 'one-degree-better' },
    });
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
