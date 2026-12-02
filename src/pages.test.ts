import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESTROY_OPTION, PAGES, pagesAfter, readDestroyRoll } from './pages';

describe('pagesAfter', () => {
  it('destroys one page on a success and two on a critical success', () => {
    expect(pagesAfter(0, 'success')).toBe(1);
    expect(pagesAfter(1, 'criticalSuccess')).toBe(3);
  });

  it('destroys nothing on a failure and stops at the sixth page', () => {
    expect(pagesAfter(2, 'failure')).toBe(2);
    expect(pagesAfter(2, 'criticalFailure')).toBe(2);
    expect(pagesAfter(5, 'criticalSuccess')).toBe(PAGES);
  });
});

describe('readDestroyRoll', () => {
  it('reads a Destroy the Pages check and marks a hero-point reroll', () => {
    expect(readDestroyRoll({ options: [DESTROY_OPTION], outcome: 'success', isReroll: true })).toEqual({
      outcome: 'success',
      reroll: true,
    });
  });

  it('ignores other checks and checks rolled without a DC', () => {
    expect(readDestroyRoll({ options: ['skill-check'], outcome: 'success' })).toBeNull();
    expect(readDestroyRoll({ options: [DESTROY_OPTION], outcome: null })).toBeNull();
  });
});

describe('The Codex Resists', () => {
  it('marks both Destroy the Pages checks so the counter counts them', () => {
    const hazard = JSON.parse(
      readFileSync(join(__dirname, '..', 'packs', '_source', 'actors', 'the-codex-resists_cdxAwknHzrd16Tnt.json'), 'utf8'),
    );
    const checks = [...hazard.system.details.disable.matchAll(/@Check\[[^\]]*\]/g)].map((m) => m[0]);
    expect(checks).toHaveLength(2);
    for (const check of checks) expect(check).toContain(`options:${DESTROY_OPTION}`);
  });
});
