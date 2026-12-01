import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODULE_ID } from './constants';
import { CODEX_ID, TREASURE, addTreasure, refreshCodex } from './treasure';

const SUPPLIES = TREASURE[0].actor;
const codex = { _id: CODEX_ID, name: 'Codex of the Coterminous Gate' };

function supplies(received?: string[]) {
  const flags: Record<string, unknown> = { treasureAdded: received };
  return {
    id: SUPPLIES,
    getFlag: (scope: string, key: string) => (scope === MODULE_ID ? flags[key] : undefined),
    setFlag: vi.fn(async (_scope: string, key: string, value: unknown) => {
      flags[key] = value;
    }),
    createEmbeddedDocuments: vi.fn(),
  };
}

function setup(actor: ReturnType<typeof supplies> | undefined) {
  const fromCompendium = vi.fn((doc: typeof codex) => ({ name: doc.name, _stats: { compendiumSource: 'codex' } }));
  vi.stubGlobal('game', {
    packs: { get: () => ({ getDocument: async (id: string) => (id === CODEX_ID ? codex : undefined) }) },
    actors: { get: (id: string) => (id === actor?.id ? actor : undefined) },
    items: { fromCompendium },
  });
}

describe('addTreasure', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('puts the Codex among the Ritual Supplies in B14 and remembers it', async () => {
    const actor = supplies();
    setup(actor);

    expect(await addTreasure()).toBe(1);
    expect(actor.createEmbeddedDocuments).toHaveBeenCalledWith('Item', [
      { name: 'Codex of the Coterminous Gate', _stats: { compendiumSource: 'codex' } },
    ]);
    expect(actor.setFlag).toHaveBeenCalledWith(MODULE_ID, 'treasureAdded', [CODEX_ID]);
  });

  it('does not hand the Codex out again after the party looted it', async () => {
    const actor = supplies([CODEX_ID]);
    setup(actor);

    expect(await addTreasure()).toBe(0);
    expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
  });

  it('skips a world without the Ritual Supplies', async () => {
    setup(undefined);

    expect(await addTreasure()).toBe(0);
  });
});

describe('refreshCodex', () => {
  const current = {
    img: 'codex.webp',
    system: { description: { value: 'new' }, level: { value: 16 }, price: { value: { gp: 18500 } }, rules: [{ key: 'Note' }] },
  };
  const getProperty = (obj: object, path: string) =>
    path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

  function copy(id: string, data: object, sourceId = 'Compendium.kingmaker-cyclops-thresholders.items.Item.BZb2xDI3sp59Vi6w') {
    return { id, sourceId, slug: 'codex-of-the-coterminous-gate', toObject: () => data };
  }

  function setupWorld(items: ReturnType<typeof copy>[]) {
    const actor = { items, updateEmbeddedDocuments: vi.fn() };
    vi.stubGlobal('foundry', {
      utils: { getProperty, objectsEqual: (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b) },
    });
    vi.stubGlobal('game', {
      packs: { get: () => ({ getDocument: async () => ({ slug: 'codex-of-the-coterminous-gate', toObject: () => current }) }) },
      actors: [actor],
      items: [],
    });
    return actor;
  }

  beforeEach(() => vi.unstubAllGlobals());

  it('brings an old copy up to the module text, level, price and rules', async () => {
    const actor = setupWorld([copy('old', { ...current, system: { ...current.system, level: { value: 19 } } })]);

    expect(await refreshCodex()).toBe(1);
    expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith('Item', [
      {
        _id: 'old',
        img: 'codex.webp',
        'system.description': { value: 'new' },
        'system.level': { value: 16 },
        'system.price': { value: { gp: 18500 } },
        'system.rules': [{ key: 'Note' }],
      },
    ]);
  });

  it('leaves a current copy and other items alone', async () => {
    const actor = setupWorld([copy('same', current), copy('other', {}, 'Compendium.pf2e.equipment-srd.Item.x')]);
    actor.items[1].slug = 'rope';

    expect(await refreshCodex()).toBe(0);
    expect(actor.updateEmbeddedDocuments).not.toHaveBeenCalled();
  });
});
