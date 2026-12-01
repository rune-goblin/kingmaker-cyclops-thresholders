import { describe, expect, it } from 'vitest';
import { THINNING_AT, isFailure, isTeleportCast, readThinningRoll, thinningApplies, thinningCheck } from './thinning';

const CAST = 'origin:action:slug:cast-a-spell';
const TELEPORT = 'origin:item:trait:teleportation';

describe('isTeleportCast', () => {
  it('accepts a real cast of a teleportation spell', () => {
    expect(isTeleportCast({ type: 'spell', rollOptions: [CAST, TELEPORT] })).toBe(true);
  });

  it('ignores a teleportation spell posted to chat without casting it', () => {
    expect(isTeleportCast({ type: 'spell', rollOptions: [TELEPORT] })).toBe(false);
  });

  it('ignores other spells and non-spell messages', () => {
    expect(isTeleportCast({ type: 'spell', rollOptions: [CAST, 'origin:item:trait:fire'] })).toBe(false);
    expect(isTeleportCast({ type: 'action', rollOptions: [CAST, TELEPORT] })).toBe(false);
    expect(isTeleportCast(undefined)).toBe(false);
  });
});

describe('thinningApplies', () => {
  it('starts at the Thinning omen', () => {
    expect(thinningApplies(THINNING_AT - 1, 'studied', false)).toBe(false);
    expect(thinningApplies(THINNING_AT, 'studied', false)).toBe(true);
    expect(thinningApplies(20, 'studied', false)).toBe(true);
  });

  it('lifts once the Codex burns', () => {
    expect(thinningApplies(18, 'closed', false)).toBe(false);
  });

  it('lets a party with a master walk through', () => {
    expect(thinningApplies(18, 'studied', true)).toBe(false);
  });
});

describe('thinningCheck', () => {
  it('rolls a tagged DC 11 flat check', () => {
    expect(thinningCheck()).toBe('@Check[flat|dc:11|options:codex-thinning]');
  });
});

describe('readThinningRoll', () => {
  const options = ['codex-thinning', 'check:type:flat'];

  it('reads the outcome of a flat check rolled from a Thinning card', () => {
    expect(readThinningRoll({ type: 'flat-check', options, outcome: 'failure' })).toEqual({ outcome: 'failure', reroll: false });
    expect(readThinningRoll({ type: 'flat-check', options, outcome: 'success', isReroll: true })).toEqual({ outcome: 'success', reroll: true });
  });

  it('ignores other flat checks and other check types', () => {
    expect(readThinningRoll({ type: 'flat-check', options: ['check:type:flat'], outcome: 'failure' })).toBeNull();
    expect(readThinningRoll({ type: 'skill-check', options, outcome: 'failure' })).toBeNull();
    expect(readThinningRoll(undefined)).toBeNull();
  });

  it('ignores a check rolled without a DC', () => {
    expect(readThinningRoll({ type: 'flat-check', options, outcome: null })).toBeNull();
  });
});

describe('isFailure', () => {
  it('counts both failure degrees', () => {
    expect(isFailure('failure')).toBe(true);
    expect(isFailure('criticalFailure')).toBe(true);
    expect(isFailure('success')).toBe(false);
  });
});
