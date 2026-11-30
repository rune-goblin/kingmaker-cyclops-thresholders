import { describe, expect, it } from 'vitest';
import { SECOND_CHANGE, readSecondRoll, secondCheck, studyCost } from './second';

describe('secondCheck', () => {
  it('rolls Occultism at DC 38 with the option that marks a Second reader', () => {
    expect(secondCheck('Second Reader', 'Occultism')).toBe(
      '@Check[occultism|dc:38|name:Second Reader|overrideTraits:concentrate,exploration|options:codex-second-reader]{Occultism}',
    );
  });
});

describe('readSecondRoll', () => {
  it('reads a Second reader check and ignores the rest', () => {
    expect(readSecondRoll({ options: ['codex-second-reader'], outcome: 'success' })).toEqual({ outcome: 'success', reroll: false });
    expect(readSecondRoll({ options: ['codex-second-reader'], outcome: 'failure', isReroll: true })).toEqual({
      outcome: 'failure',
      reroll: true,
    });
    expect(readSecondRoll({ options: ['codex-rite'], outcome: 'success' })).toBeNull();
  });
});

describe('studyCost', () => {
  it('takes 1 Regard off a result after a successful reading, never below 0', () => {
    expect(studyCost(2, { reader: 'Amiri', change: SECOND_CHANGE.success })).toBe(1);
    expect(studyCost(0, { reader: 'Amiri', change: SECOND_CHANGE.criticalSuccess })).toBe(0);
  });

  it('adds 1 Regard after a critical failure and leaves the cost alone without a reading', () => {
    expect(studyCost(2, { reader: 'Amiri', change: SECOND_CHANGE.criticalFailure })).toBe(3);
    expect(studyCost(2, null)).toBe(2);
  });
});
