import { describe, expect, it } from 'vitest';
import { IMMUNE_SECONDS, coverState, readWatcherRoll } from './cover';

describe('coverState', () => {
  it('keeps the cover closed until the reader has faced the Watcher', () => {
    expect(coverState(false, undefined, 0)).toBe('closed');
  });

  it('opens the Codex while the reader is still immune after resisting', () => {
    expect(coverState(false, { outcome: 'success', at: 100 }, 100 + IMMUNE_SECONDS - 1)).toBe('open');
    expect(coverState(false, { outcome: 'criticalSuccess', at: 100 }, 100)).toBe('open');
  });

  it('closes the cover again once the immunity runs out', () => {
    expect(coverState(false, { outcome: 'success', at: 100 }, 100 + IMMUNE_SECONDS)).toBe('closed');
  });

  it('seals the Codex after a failed save however much time passes', () => {
    expect(coverState(false, { outcome: 'failure', at: 0 }, 1e6)).toBe('sealed');
    expect(coverState(false, { outcome: 'criticalFailure', at: 0 }, 0)).toBe('sealed');
  });

  it('always opens to a reader who has mastered it', () => {
    expect(coverState(true, { outcome: 'criticalFailure', at: 0 }, 0)).toBe('open');
  });
});

describe('readWatcherRoll', () => {
  it('reads the outcome of a Watcher save and ignores other checks', () => {
    expect(readWatcherRoll({ options: ['codex-watcher'], outcome: 'failure' })).toBe('failure');
    expect(readWatcherRoll({ options: ['codex-learn'], outcome: 'failure' })).toBeNull();
    expect(readWatcherRoll(undefined)).toBeNull();
  });
});
