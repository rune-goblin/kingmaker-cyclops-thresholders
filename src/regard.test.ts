import { describe, expect, it } from 'vitest';
import { type Holder, type Omen, MAX_REGARD, canBurn, clampRegard, omenIndex, planRegard, risenEncounters } from './regard';

const glance: Omen = { name: 'The Glance', img: 'glance.webp', text: '<p>Clocks run wrong.</p>', gm: '<p>Guide</p>', counter: 'Regard: The Glance', counterText: '<p>Beads</p>', counterImg: 'regard-07.webp' };

function holder(id: string, over: Partial<Holder> = {}): Holder {
  return { id, member: true, carries: false, studied: false, omens: [], counters: [], ...over };
}

const current = {
  omens: [{ id: 'o1', name: glance.name, img: glance.img, text: glance.text, gm: glance.gm }],
  counters: [{ id: 'c1', name: glance.counter, img: glance.counterImg, value: 7, text: glance.counterText, gm: glance.gm }],
};

describe('omenIndex', () => {
  it('names the omen from its threshold up to the next', () => {
    expect([0, 1, 4, 5, 9, 10, 15, 19, 20].map(omenIndex)).toEqual([0, 1, 1, 2, 2, 3, 4, 4, 5]);
  });
});

describe('clampRegard', () => {
  it('keeps Regard between 0 and 20', () => {
    expect([-1, 0, 12, 20, 25].map(clampRegard)).toEqual([0, 0, 12, 20, 20]);
  });
});

describe('planRegard', () => {
  it('shows every member the Regard and lays the omen on the reader who holds the Codex', () => {
    const plans = planRegard([holder('a', { carries: true }), holder('b', { studied: true })], 7, glance);

    expect(plans).toEqual([
      { actor: 'a', create: ['omen', 'counter'], update: [], delete: [] },
      { actor: 'b', create: ['counter'], update: [], delete: [] },
    ]);
  });

  it('lays the omen on everyone who studied the Codex while the party stash holds it', () => {
    const plans = planRegard(
      [holder('a', { studied: true }), holder('b'), holder('party', { member: false, carries: true })],
      7,
      glance,
    );

    expect(plans).toEqual([
      { actor: 'a', create: ['omen', 'counter'], update: [], delete: [] },
      { actor: 'b', create: ['counter'], update: [], delete: [] },
    ]);
  });

  it('lifts the omen from a member who hands the Codex on', () => {
    const plans = planRegard([holder('a', { studied: true, ...current }), holder('b', { carries: true })], 7, glance);

    expect(plans).toEqual([
      { actor: 'a', create: [], update: [], delete: ['o1'] },
      { actor: 'b', create: ['omen', 'counter'], update: [], delete: [] },
    ]);
  });

  it('removes the effects once nobody in the party has the Codex', () => {
    const plans = planRegard([holder('a', current)], 7, glance);

    expect(plans).toEqual([{ actor: 'a', create: [], update: [], delete: ['o1', 'c1'] }]);
  });

  it('leaves effects that already match alone', () => {
    expect(planRegard([holder('a', { carries: true, ...current })], 7, glance)).toEqual([]);
  });

  it('moves the counter and renames the omen when Regard changes', () => {
    const quiet = { omens: [{ ...current.omens[0], name: 'Beyond the Spheres' }], counters: current.counters };
    const plans = planRegard([holder('a', { carries: true, ...quiet })], 8, glance);

    expect(plans[0].update).toEqual([
      {
        _id: 'o1',
        name: 'The Glance',
        img: 'glance.webp',
        'system.description.value': '<p>Clocks run wrong.</p>',
        'system.description.gm': '<p>Guide</p>',
        'system.tokenIcon.show': false,
      },
      {
        _id: 'c1',
        name: 'Regard: The Glance',
        img: 'regard-07.webp',
        'system.description.value': '<p>Beads</p>',
        'system.description.gm': '<p>Guide</p>',
        'system.badge.value': 8,
        'system.unidentified': false,
      },
    ]);
  });

  it('reveals a counter left hidden from before players could see the Regard', () => {
    const hidden = { omens: current.omens, counters: [{ ...current.counters[0], hidden: true }] };
    const plans = planRegard([holder('a', { carries: true, ...hidden })], 7, glance);

    expect(plans[0].update).toEqual([
      {
        _id: 'c1',
        name: glance.counter,
        img: glance.counterImg,
        'system.description.value': glance.counterText,
        'system.description.gm': glance.gm,
        'system.badge.value': 7,
        'system.unidentified': false,
      },
    ]);
  });

  it('rewrites a counter whose player text is out of date', () => {
    const stale = { omens: current.omens, counters: [{ ...current.counters[0], text: "<p>Players can't see this effect.</p>" }] };
    const plans = planRegard([holder('a', { carries: true, ...stale })], 7, glance);

    expect(plans[0].update).toEqual([expect.objectContaining({ _id: 'c1', 'system.description.value': glance.counterText })]);
  });

  it('adds the guide link to effects made before they carried it', () => {
    const bare = { omens: [{ ...current.omens[0], gm: '' }], counters: [{ ...current.counters[0], gm: '' }] };
    const plans = planRegard([holder('a', { carries: true, ...bare })], 7, glance);

    expect(plans[0].update.map((u) => u['system.description.gm'])).toEqual([glance.gm, glance.gm]);
  });

  it('deletes duplicate effects left by a race', () => {
    const doubled = { omens: [...current.omens, { ...current.omens[0], id: 'o2' }], counters: current.counters };
    const plans = planRegard([holder('a', { carries: true, ...doubled })], 7, glance);

    expect(plans).toEqual([{ actor: 'a', create: [], update: [], delete: ['o2'] }]);
  });
});

describe('planRegard after study', () => {
  it('keeps the gaze on the party after the book leaves it', () => {
    expect(planRegard([holder('a', { studied: true })], 7, glance, 'studied')).toEqual([
      { actor: 'a', create: ['omen', 'counter'], update: [], delete: [] },
    ]);
  });

  it('lifts every effect once the Codex burns, even if a copy survives', () => {
    expect(planRegard([holder('a', { carries: true, ...current })], 0, glance, 'closed')).toEqual([
      { actor: 'a', create: [], update: [], delete: ['o1', 'c1'] },
    ]);
  });
});

describe('risenEncounters', () => {
  it('brings the heralds when Regard rises to 10', () => {
    expect(risenEncounters(9, 10).map((o) => o.key)).toEqual(['heralds']);
  });

  it('brings every encounter a single jump crosses', () => {
    expect(risenEncounters(8, 20).map((o) => o.key)).toEqual(['heralds', 'rift']);
  });

  it('brings nothing when Regard falls or crosses an omen without an encounter', () => {
    expect(risenEncounters(12, 8)).toEqual([]);
    expect(risenEncounters(4, 6)).toEqual([]);
  });
});

describe('canBurn', () => {
  it('burns only in the open rift', () => {
    expect(canBurn(MAX_REGARD, 'studied')).toBe(true);
    expect(canBurn(MAX_REGARD - 1, 'studied')).toBe(false);
  });

  it('has nothing left to burn once the Codex is gone', () => {
    expect(canBurn(MAX_REGARD, 'closed')).toBe(false);
  });
});

describe('planRegard token icons', () => {
  it('hides the omen on the token, where the counter already shows', () => {
    const shown = { omens: [{ ...current.omens[0], icon: true }], counters: current.counters };
    const [plan] = planRegard([holder('a', { carries: true, ...shown })], 7, glance);
    expect(plan.update).toEqual([expect.objectContaining({ _id: 'o1', 'system.tokenIcon.show': false })]);
  });
});
