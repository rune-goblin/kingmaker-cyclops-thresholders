import { describe, expect, it } from 'vitest';
import { trackStretches } from './regard-track';

describe('trackStretches', () => {
  it('starts each omen stretch at its threshold and runs it up to the next', () => {
    const stretches = trackStretches(0);

    expect(stretches.map((s) => [s.key, s.at, s.beads.length])).toEqual([
      ['quiet', 1, 4],
      ['glance', 5, 5],
      ['heralds', 10, 5],
      ['thinning', 15, 5],
      ['rift', 20, 1],
    ]);
  });

  it('fills one bead per point of Regard', () => {
    const filled = trackStretches(7).map((s) => s.beads.filter((b) => b.filled).length);

    expect(filled).toEqual([4, 3, 0, 0, 0]);
  });

  it('lights every omen reached, since omens stack', () => {
    expect(
      trackStretches(17)
        .filter((s) => s.reached)
        .map((s) => s.key),
    ).toEqual(['quiet', 'glance', 'heralds', 'thinning']);
  });

  it('marks the omen in force from the moment Regard reaches its threshold', () => {
    expect(
      trackStretches(15)
        .filter((s) => s.current)
        .map((s) => s.key),
    ).toEqual(['thinning']);
    expect(
      trackStretches(20)
        .filter((s) => s.current)
        .map((s) => s.key),
    ).toEqual(['rift']);
  });

  it('leaves the bead-less zero state off the track', () => {
    expect(trackStretches(0).map((s) => s.key)).not.toContain('stirring');
    expect(trackStretches(0).filter((s) => s.current)).toEqual([]);
  });

  it('lights only the Murmur before the Glance', () => {
    expect(
      trackStretches(4)
        .filter((s) => s.reached)
        .map((s) => s.key),
    ).toEqual(['quiet']);
  });
});
