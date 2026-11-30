// Renders assets/icons/regard/regard-00.webp … regard-20.webp, the Regard counter's icon at each value, from the
// crystal eye and bead sprites. Needs ImageMagick 7 (`magick`) on the PATH. Run after changing the art or src/beads.ts.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CRYSTAL, packBeads } from '../src/beads.ts';

const dir = fileURLToPath(new URL('../assets/icons/regard/', import.meta.url));
const SIZE = 512;
const OUT = 256;

const all = packBeads(20);
for (let n = 0; n <= 20; n++) {
  const beads = all.slice(0, n).flatMap((b) => {
    const r = b.r * CRYSTAL.r * SIZE;
    const x = (CRYSTAL.x + b.x * CRYSTAL.r) * SIZE - r;
    const y = (CRYSTAL.y + b.y * CRYSTAL.r) * SIZE - r;
    const d = Math.round(2 * r);
    return ['(', `${dir}beads/bead-${b.sprite}.webp`, '-resize', `${d}x${d}`, ')', '-geometry', `+${Math.round(x)}+${Math.round(y)}`, '-composite'];
  });
  const cx = CRYSTAL.x * SIZE;
  const cy = CRYSTAL.y * SIZE;
  const file = `${dir}regard-${String(n).padStart(2, '0')}.webp`;
  execFileSync('magick', [
    `${dir}crystal-eye.webp`,
    '(', '-size', `${SIZE}x${SIZE}`, 'xc:none', ...beads,
    '(', '-size', `${SIZE}x${SIZE}`, 'xc:none', '-fill', 'white', '-draw', `circle ${cx},${cy} ${cx},${cy + CRYSTAL.r * SIZE}`, ')',
    '+geometry', '-compose', 'dst-in', '-composite', ')',
    '-compose', 'over', '-composite',
    // The glass in front of the beads: its rim, ring and highlights laid back over them.
    '(', `${dir}crystal-eye.webp`, '-channel', 'A', '-evaluate', 'multiply', '0.55', '+channel', ')',
    '-compose', 'screen', '-composite',
    '-resize', `${OUT}x${OUT}`, '-quality', '80', file,
  ]);
  console.log(file);
}
