import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WAYS, colophonOptions, readColophon, readColophonRoll } from './colophon';

describe('readColophon', () => {
  it('reveals the page read on a success', () => {
    expect(readColophon([], 'burning', 'success')).toEqual({ revealed: ['burning'], regard: 0, ward: false });
  });

  it('keeps the pages already read, in page order', () => {
    expect(readColophon(['silence'], 'mastery', 'success').revealed).toEqual(['mastery', 'silence']);
  });

  it('reveals the page and wards the reader on a critical success', () => {
    expect(readColophon([], 'mastery', 'criticalSuccess')).toEqual({ revealed: ['mastery'], regard: 0, ward: true });
  });

  it('reveals nothing on a failure', () => {
    expect(readColophon(['mastery'], 'silence', 'failure')).toEqual({ revealed: ['mastery'], regard: 0, ward: false });
  });

  it('costs 1 Regard on a critical failure and reveals nothing', () => {
    expect(readColophon([], 'silence', 'criticalFailure')).toEqual({ revealed: [], regard: 1, ward: false });
  });
});

describe('readColophonRoll', () => {
  it('reads the page and outcome a Colophon check carries', () => {
    expect(readColophonRoll({ options: colophonOptions('silence'), outcome: 'success', isReroll: true })).toEqual({
      way: 'silence',
      outcome: 'success',
      reroll: true,
    });
  });

  it('ignores other checks, checks naming no page and checks rolled without a DC', () => {
    expect(readColophonRoll({ options: ['codex-rite'], outcome: 'success' })).toBeNull();
    expect(readColophonRoll({ options: ['codex-colophon'], outcome: 'success' })).toBeNull();
    expect(readColophonRoll({ options: colophonOptions('mastery'), outcome: null })).toBeNull();
  });

  it('reads back every page', () => {
    expect(WAYS.map((w) => readColophonRoll({ options: colophonOptions(w), outcome: 'failure' })?.way)).toEqual([...WAYS]);
  });
});

describe('Ward of the Spheres', () => {
  const ward = JSON.parse(
    readFileSync(join(__dirname, '..', 'packs', '_source', 'items', 'effect-ward-of-the-spheres_cdxWardSpheres01.json'), 'utf8'),
  );

  it('lasts 24 hours', () => {
    expect(ward.system.duration).toMatchObject({ value: 24, unit: 'hours' });
  });

  it('grants a +1 circumstance bonus to saves against magic', () => {
    expect(ward.system.rules).toEqual([
      { key: 'FlatModifier', predicate: ['item:magical'], selector: 'saving-throw', type: 'circumstance', value: 1 },
    ]);
  });
});
