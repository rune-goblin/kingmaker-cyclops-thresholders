import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAST_OPTION, castDC, isSpellCast } from './cast';
import { type LeanRecord, STUPEFIED_ID, codexCastSlug, failed, recordKey, settleSave } from './lean';

const ITEMS = join(__dirname, '..', 'packs', '_source', 'items');
const read = (file: string) => JSON.parse(readFileSync(join(ITEMS, file), 'utf8'));
const STUPEFIED = 'Compendium.pf2e.conditionitems.Item.e1XGnhKNSQIm5IXg';

describe('isSpellCast', () => {
  it('accepts a cast', () => {
    expect(isSpellCast({ type: 'spell', rollOptions: [CAST_OPTION] })).toBe(true);
  });

  it('ignores a spell posted to chat without casting it', () => {
    expect(isSpellCast({ type: 'spell', rollOptions: [] })).toBe(false);
  });

  it('ignores other items', () => {
    expect(isSpellCast({ type: 'action', rollOptions: [CAST_OPTION] })).toBe(false);
  });
});

describe('codexCastSlug', () => {
  it('names the Codex spell cast', () => {
    expect(codexCastSlug({ type: 'spell', rollOptions: [CAST_OPTION, 'origin:item:slug:phantasmagoria'] })).toBe('phantasmagoria');
  });

  it('is null for a spell outside the Codex', () => {
    expect(codexCastSlug({ type: 'spell', rollOptions: [CAST_OPTION, 'origin:item:slug:fireball'] })).toBeNull();
  });

  it('is null when the Codex spell is only posted', () => {
    expect(codexCastSlug({ type: 'spell', rollOptions: ['origin:item:slug:phantasmagoria'] })).toBeNull();
  });
});

describe('castDC', () => {
  it('reads the DC pf2e wrote on the save button', () => {
    const content = '<section><button type="button" data-action="spell-save" data-save="will" data-dc="44" data-owner-title="x">Save</button></section>';
    expect(castDC(content)).toBe(44);
  });

  it('ignores a DC on another button', () => {
    expect(castDC('<button data-action="spell-damage" data-dc="30">Damage</button>')).toBeNull();
  });

  it('is null without a save button', () => {
    expect(castDC('<p>Freeze Time</p>')).toBeNull();
    expect(castDC(undefined)).toBeNull();
  });
});

describe('recordKey', () => {
  it('keys a spell by its item id', () => {
    expect(recordKey('Actor.abc123.Item.spell0000000001')).toBe('spell0000000001');
  });
});

describe('failed', () => {
  it('counts failure and critical failure', () => {
    expect(failed('failure')).toBe(true);
    expect(failed('criticalFailure')).toBe(true);
    expect(failed('success')).toBe(false);
    expect(failed('criticalSuccess')).toBe(false);
  });
});

describe('settleSave', () => {
  const record = (applied: LeanRecord['applied']): LeanRecord => ({ spell: 'Actor.a.Item.s', slug: 'phantasmagoria', applied });

  it('takes a first save', () => {
    expect(settleSave(record([]), 'T1', 'm1', 'failure')).toEqual({ replace: null });
  });

  it('skips a save already counted', () => {
    const applied = [{ target: 'T1', source: 'm1', outcome: 'failure' as const, effect: 'e1' }];
    expect(settleSave(record(applied), 'T1', 'm1', 'failure')).toBeNull();
  });

  it('replaces the effect when a reroll changes the result', () => {
    const previous = { target: 'T1', source: 'm1', outcome: 'failure' as const, effect: 'e1' };
    expect(settleSave(record([previous]), 'T1', 'm1', 'success')).toEqual({ replace: previous });
  });

  it("replaces the effect on a fracture's next save", () => {
    const previous = { target: 'T1', source: 'm1', outcome: 'failure' as const, effect: 'e1' };
    expect(settleSave(record([previous]), 'T1', 'm2', 'failure')).toEqual({ replace: previous });
  });

  it('leaves other targets alone', () => {
    const other = { target: 'T2', source: 'm1', outcome: 'failure' as const, effect: 'e2' };
    expect(settleSave(record([other]), 'T1', 'm1', 'failure')).toEqual({ replace: null });
  });
});

describe('Stupefied effect', () => {
  const effect = read(`effect-lean-through-the-door-stupefied_${STUPEFIED_ID}.json`);

  it('grants stupefied 1', () => {
    const [rule] = effect.system.rules;
    expect(rule.key).toBe('GrantItem');
    expect(rule.uuid).toBe(STUPEFIED);
    expect(rule.alterations).toEqual([{ mode: 'override', property: 'badge-value', value: 1 }]);
  });

  it('lasts 1 round', () => {
    expect(effect.system.duration).toMatchObject({ unit: 'rounds', value: 1 });
  });
});
