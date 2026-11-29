import { describe, expect, it } from 'vitest';
import { readRiteRoll, riteResult } from './rite';

describe('riteResult', () => {
  it('removes 4 Regard on a critical success and 2 on a success', () => {
    expect(riteResult(4, 'criticalSuccess')).toBe(0);
    expect(riteResult(9, 'success')).toBe(7);
  });

  it('never lowers Regard past the threshold of the current omen', () => {
    expect(riteResult(12, 'criticalSuccess')).toBe(10);
    expect(riteResult(5, 'success')).toBe(5);
  });

  it('adds 1 Regard on a critical failure, even across a threshold', () => {
    expect(riteResult(9, 'criticalFailure')).toBe(10);
    expect(riteResult(9, 'failure')).toBe(9);
  });
});

describe('readRiteRoll', () => {
  it('reads a Rite of Effacement rolled from the Codex', () => {
    expect(readRiteRoll({ options: ['codex-rite'], outcome: 'success', isReroll: true })).toEqual({
      outcome: 'success',
      reroll: true,
    });
  });

  it('ignores other checks and checks without a DC', () => {
    expect(readRiteRoll({ options: ['codex-learn'], outcome: 'success' })).toBeNull();
    expect(readRiteRoll({ options: ['codex-rite'], outcome: null })).toBeNull();
  });
});
