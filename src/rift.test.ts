import { describe, expect, it } from 'vitest';
import { COUNCIL_REGARD, SEALED_REGARD, actionFor, arrivalFor, arriving, regardAfter } from './rift';

describe('arrivalFor', () => {
  it('sends the heralds and the Waycarver to fight a party without a master', () => {
    expect(arrivalFor(false)).toBe('fight');
  });

  it('holds council with a party whose reader mastered the Codex', () => {
    expect(arrivalFor(true)).toBe('council');
  });
});

describe('arriving', () => {
  it('brings every encounter Regard rises past', () => {
    expect(arriving(8, 20).map((o) => o.key)).toEqual(['heralds', 'rift']);
  });

  it('brings only the Waycarver when the last page read opens the rift', () => {
    expect(arriving(8, 20, { only: 'rift' }).map((o) => o.key)).toEqual(['rift']);
  });

  it('brings nothing when a council drops Regard back to 10', () => {
    expect(arriving(20, COUNCIL_REGARD)).toEqual([]);
  });

  it('brings the Waycarver again on the next climb from 10 to 20', () => {
    expect(arriving(COUNCIL_REGARD, 20).map((o) => o.key)).toEqual(['rift']);
  });
});

describe('actionFor', () => {
  it('asks the GM how the fight with the Waycarver ended', () => {
    expect(actionFor('fight', 'rift')).toBe('seal');
  });

  it('leaves the heralds fight to the GM', () => {
    expect(actionFor('fight', 'heralds')).toBeNull();
  });

  it('asks the GM to send every council on its way', () => {
    expect(actionFor('council', 'heralds')).toBe('depart');
    expect(actionFor('council', 'rift')).toBe('depart');
  });
});

describe('regardAfter', () => {
  it('seals the rift at 5 when the slain Waycarver makes no master', () => {
    expect(regardAfter('seal', 'rift')).toBe(SEALED_REGARD);
  });

  it('seals the rift at 10 when slaying the Waycarver makes a master', () => {
    expect(regardAfter('seal', 'rift', true)).toBe(COUNCIL_REGARD);
  });

  it('drops Regard to 10 when a Waycarver departs a council', () => {
    expect(regardAfter('depart', 'rift')).toBe(COUNCIL_REGARD);
  });

  it('leaves Regard alone when the heralds depart', () => {
    expect(regardAfter('depart', 'heralds')).toBeNull();
  });
});

describe('after a Waycarver dies with no master made', () => {
  it('brings the Heralds again on the next climb until a reader masters the Codex', () => {
    expect(arriving(SEALED_REGARD, 10).map((o) => o.key)).toEqual(['heralds']);
  });
});
