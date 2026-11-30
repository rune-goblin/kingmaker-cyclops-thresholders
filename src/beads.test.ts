import { describe, expect, it } from 'vitest';
import { packBeads } from './beads';

describe('packBeads', () => {
  const beads = packBeads(20);

  it('fits all twenty beads inside the glass', () => {
    expect(beads).toHaveLength(20);
    for (const b of beads) expect(Math.hypot(b.x, b.y) + b.r).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('never lets two beads overlap', () => {
    for (const [i, a] of beads.entries()) {
      for (const b of beads.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r - 1e-9);
    }
  });

  it('keeps earlier beads where they lay when more are added', () => {
    expect(packBeads(20).slice(0, 7)).toEqual(packBeads(7));
  });
});
