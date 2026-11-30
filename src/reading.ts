import { MODULE_ID, WATCHER_DC } from './constants';
import { LEARN_DC, SPELLS, type LearnSkill, learnOptions } from './learn';
import { RITE_DC, RITE_OPTIONS } from './rite';
import { isAwakened } from './powers';
import { WATCHER_OPTIONS } from './cover';

interface Rollable {
  mod: number;
  roll(args: Record<string, unknown>): Promise<unknown>;
}

export function statistic(actor: Actor, slug: string): Rollable | null {
  return (actor as unknown as { getStatistic(slug: string): Rollable | null }).getStatistic(slug);
}

export async function rollLearn(actor: Actor, slug: string, skill: LearnSkill): Promise<void> {
  const spell = SPELLS[slug];
  await statistic(actor, skill)?.roll({
    dc: { value: LEARN_DC[spell.rank] },
    label: game.i18n.format(`${MODULE_ID}.codex.learnLabel`, { spell: spell.name }),
    traits: ['concentrate', 'exploration'],
    extraRollOptions: learnOptions(slug),
  });
}

export async function rollRite(actor: Actor): Promise<void> {
  await statistic(actor, 'religion')?.roll({
    dc: { value: RITE_DC },
    label: game.i18n.localize(`${MODULE_ID}.codex.rite.name`),
    traits: ['concentrate', 'exploration'],
    extraRollOptions: RITE_OPTIONS,
  });
}

const WARP_MIND = 'Compendium.pf2e.spells-srd.Item.8kJbiBEjMWG4VUjs';
export const WATCHER_RANK = 8;
export { WATCHER_DC };

// pf2e sets an incapacitation save's threshold from the item the roll carries: twice the rank for a spell, the
// level for any other item. Carrying the spell keeps the threshold at 16 whatever the Codex's own level, and a
// spell outside any actor takes its rank from its level, so the clone below counts as 8th rank.
async function watcherSpell(): Promise<unknown> {
  const spell = (await fromUuid(WARP_MIND)) as { clone(data: Record<string, unknown>): unknown } | null;
  if (!spell) throw new Error(`${WARP_MIND} missing`);
  return spell.clone({ 'system.level.value': WATCHER_RANK });
}

/** The Watcher casts Warp Mind on whoever touches or opens the Codex; a reader it has awakened to is spared. */
export async function rollWatcher(actor: Actor): Promise<void> {
  if (isAwakened(actor)) {
    ui.notifications.info(game.i18n.format(`${MODULE_ID}.codex.watcher.spared`, { actor: actor.name ?? '' }));
    return;
  }
  await statistic(actor, 'will')?.roll({
    dc: { value: WATCHER_DC },
    item: await watcherSpell(),
    label: game.i18n.localize(`${MODULE_ID}.codex.watcher.label`),
    traits: ['incapacitation', 'mental', 'emotion', 'occult'],
    extraRollOptions: WATCHER_OPTIONS,
  });
}
