import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESET_FLAGS, RESET_SETTINGS, type ResetItem, codexItems } from './reset';

const SRC = __dirname;
const sources = readdirSync(SRC)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.d.ts'))
  .map((f) => readFileSync(join(SRC, f), 'utf8'))
  .join('\n');
const declared = (pattern: RegExp) => [...sources.matchAll(pattern)].map((m) => m[1]);

const item = (id: string, over: Partial<ResetItem> = {}): ResetItem => ({
  id,
  type: 'effect',
  sourceId: null,
  fromCodex: false,
  openPage: false,
  location: null,
  grantedBy: null,
  ...over,
});
const MODULE_ITEM = 'Compendium.kingmaker-cyclops-thresholders.items.Item.x';

describe('codexItems', () => {
  it('takes the book and everything from its compendium', () => {
    expect(codexItems([item('codex', { type: 'equipment', sourceId: MODULE_ITEM }), item('omen', { sourceId: MODULE_ITEM })])).toEqual([
      'codex',
      'omen',
    ]);
  });

  it('takes spells learned from the Codex', () => {
    expect(codexItems([item('spell', { type: 'spell', sourceId: 'Compendium.pf2e.spells-srd.Item.y', fromCodex: true })])).toEqual(['spell']);
  });

  it('takes the Open Page entry and the spells in it', () => {
    const items = [item('page', { type: 'spellcastingEntry', openPage: true }), item('copied', { type: 'spell', location: 'page' })];
    expect(codexItems(items)).toEqual(['page', 'copied']);
  });

  it('leaves the reader\'s own gear and spells', () => {
    expect(codexItems([item('sword', { type: 'weapon', sourceId: 'Compendium.pf2e.equipment-srd.Item.z' }), item('spell', { type: 'spell' })])).toEqual(
      [],
    );
  });

  it('leaves granted items to pf2e, which deletes them with their granter', () => {
    const items = [item('awakened', { sourceId: MODULE_ITEM }), item('lean', { type: 'action', sourceId: MODULE_ITEM, grantedBy: 'awakened' })];
    expect(codexItems(items)).toEqual(['awakened']);
  });
});

describe('reset coverage', () => {
  it('resets every world setting the module keeps', () => {
    const settings = declared(/const \w*SETTING = '(\w+)'/g);
    expect([...RESET_SETTINGS].sort()).toEqual([...new Set(settings)].sort());
  });

  it('clears every actor flag the Codex sets on a reader', () => {
    // `added` and `treasureAdded` mark module content placed in the world, and the rest flag items the reset deletes.
    const notActorFlags = ['added', 'treasureAdded', 'fromCodex', 'openPage', 'pageSpent'];
    const flags = declared(/const \w*FLAG = '(\w+)'/g).filter((f) => !notActorFlags.includes(f));
    expect([...RESET_FLAGS].sort()).toEqual([...new Set(flags)].sort());
  });
});
