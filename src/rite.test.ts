import { describe, expect, it } from 'vitest';
import { RITE_INTERVAL, readRiteRoll, riteChecks, riteResult, riteWait } from './rite';

describe('riteResult', () => {
  it('removes 4 Regard on a critical success and 2 on a success', () => {
    expect(riteResult(4, 'criticalSuccess')).toBe(0);
    expect(riteResult(9, 'success')).toBe(7);
  });

  it('pulls Regard back below an omen threshold, never below 0', () => {
    expect(riteResult(12, 'criticalSuccess')).toBe(8);
    expect(riteResult(5, 'success')).toBe(3);
    expect(riteResult(1, 'criticalSuccess')).toBe(0);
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

describe('riteChecks', () => {
  const checks = riteChecks('Rite of Effacement', 'Aid the Rite of Effacement', 'Religion');

  it('rolls the rite at its DC with the option that moves the Regard', () => {
    expect(checks.perform).toBe(
      '@Check[religion|dc:40|name:Rite of Effacement|overrideTraits:concentrate,exploration|options:codex-rite]{Religion}',
    );
  });

  it('rolls an Aid that leaves the Regard alone', () => {
    expect(checks.aid).toContain('dc:15');
    expect(checks.aid).not.toContain('codex-rite');
  });
});

describe('riteWait', () => {
  it('lets the first rite work at once', () => {
    expect(riteWait(null, 1000)).toBe(0);
  });

  it('holds the next rite until a week of world time has passed', () => {
    expect(riteWait(1000, 1000 + RITE_INTERVAL - 1)).toBe(1);
    expect(riteWait(1000, 1000 + RITE_INTERVAL)).toBe(0);
  });
});
