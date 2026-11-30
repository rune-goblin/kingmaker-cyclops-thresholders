export const BEAD_SPRITES = 8;

/** The hollow inside the crystal eye art, as fractions of the image's width: centre and radius. */
export const CRYSTAL = { x: 0.495, y: 0.499, r: 0.383 };

export interface Bead {
  /** Centre and radius as fractions of the glass's inner radius, measured from its centre; y grows downward. */
  x: number;
  y: number;
  r: number;
  sprite: number;
}

// A fixed seed gives every world the same beads in the same places, so Regard 7 always looks like Regard 7.
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const STEPS = 48;

/** Drop one bead after another into a round glass; each settles at the lowest spot it fits. */
export function packBeads(count: number, seed = 20): Bead[] {
  const random = seeded(seed);
  const beads: Bead[] = [];
  for (let n = 0; n < count; n++) {
    const r = 0.13 + random() * 0.09;
    const sprite = Math.floor(random() * BEAD_SPRITES);
    const room = 1 - r;
    let best: { x: number; y: number } | undefined;
    for (let i = 0; i <= STEPS; i++) {
      const x = -room + (2 * room * i) / STEPS;
      const floor = Math.sqrt(Math.max(0, room * room - x * x));
      let y = floor;
      for (const b of beads) {
        const reach = r + b.r;
        const dx = x - b.x;
        if (Math.abs(dx) < reach) y = Math.min(y, b.y - Math.sqrt(reach * reach - dx * dx));
      }
      if (y < -floor) continue;
      if (!best || y > best.y + 1e-9 || (Math.abs(y - best.y) <= 1e-9 && Math.abs(x) < Math.abs(best.x))) best = { x, y };
    }
    if (!best) break;
    beads.push({ ...best, r, sprite });
  }
  return beads;
}
