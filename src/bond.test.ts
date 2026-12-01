import { describe, expect, it } from 'vitest';
import { type Away, dueBack, wakes } from './bond';

const left = (holder: string, day: number): Away => ({ holder, day, item: { name: 'Codex' } });

describe('dueBack', () => {
  it('keeps the Codex away for the rest of the day it left', () => {
    const away = [left('a', 10)];

    expect(dueBack(away, 10, false)).toEqual({ due: [], waiting: away });
  });

  it('brings the Codex back once the world clock reaches the next day', () => {
    const away = [left('a', 10)];

    expect(dueBack(away, 11, false)).toEqual({ due: away, waiting: [] });
  });

  it('brings the Codex back when the party rests for the night, even on the day it left', () => {
    const away = [left('a', 10)];

    expect(dueBack(away, 10, true)).toEqual({ due: away, waiting: [] });
  });

  it('returns only the departures from earlier days', () => {
    const earlier = left('a', 9);
    const today = left('b', 10);

    expect(dueBack([earlier, today], 10, false)).toEqual({ due: [earlier], waiting: [today] });
  });
});

describe('wakes', () => {
  it('wakes a sleeping Codex when the murmur starts again', () => {
    expect(wakes(0, 1, true)).toBe(true);
  });

  it('leaves it asleep while Regard stays at 0 or was already murmuring', () => {
    expect(wakes(0, 0, true)).toBe(false);
    expect(wakes(2, 3, true)).toBe(false);
  });

  it('has nothing to wake when no Codex sleeps', () => {
    expect(wakes(0, 1, false)).toBe(false);
  });
});
