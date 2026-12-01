import { MODULE_ID, WATCHER_DC } from './constants';
import { SPELLS, type LearnSkill, failsOf, learnDC, learnOptions, waitOf } from './learn';
import { RITE_DC, RITE_OPTIONS, riteWaitText } from './rite';
import { COLOPHON_DC, type Way, colophonOptions } from './colophon';
import { isAwakened } from './powers';
import { WATCHER_OPTIONS } from './cover';

interface Rollable {
  mod: number;
  roll(args: Record<string, unknown>): Promise<unknown>;
}

export function statistic(actor: Actor, slug: string): Rollable | null {
  return (actor as unknown as { getStatistic(slug: string): Rollable | null }).getStatistic(slug);
}

/** Roll Learn a Spell at the reader's own DC: higher on their one retry, refused for a week once that fails too. */
export async function rollLearn(actor: Actor, slug: string, skill: LearnSkill, skipDialog?: boolean): Promise<void> {
  const spell = SPELLS[slug];
  const wait = waitOf(actor, slug);
  if (wait > 0) {
    ui.notifications.warn(
      game.i18n.format(`${MODULE_ID}.learn.blocked`, { actor: actor.name ?? '', spell: spell.name, wait: riteWaitText(wait) }),
    );
    return;
  }
  const fails = failsOf(actor, slug);
  await statistic(actor, skill)?.roll({
    ...(skipDialog === undefined ? {} : { skipDialog }),
    dc: { value: learnDC(slug, fails) },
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

export async function rollColophon(actor: Actor, way: Way): Promise<void> {
  await statistic(actor, 'arcana')?.roll({
    dc: { value: COLOPHON_DC },
    label: game.i18n.localize(`${MODULE_ID}.codex.colophon.roll`),
    traits: ['concentrate', 'exploration'],
    extraRollOptions: colophonOptions(way),
  });
}

const WARP_MIND = 'Compendium.pf2e.spells-srd.Item.8kJbiBEjMWG4VUjs';
export const WATCHER_RANK = 8;
export { WATCHER_DC };

// pf2e sets an incapacitation save's threshold from the item the roll carries: twice the rank for a spell, the
// level for any other item. Carrying the spell keeps the threshold at 16 whatever the Codex's own level, and a
// spell outside any actor takes its rank from its level, so the clone below counts as 8th rank.
async function watcherSpell(): Promise<unknown> {
  const spell = (await fromUuid(WARP_MIND)) as {
    clone(data: Record<string, unknown>): unknown;
  } | null;
  if (!spell) throw new Error(`${WARP_MIND} missing`);
  return spell.clone({ 'system.level.value': WATCHER_RANK });
}

/** The Watcher casts Warp Mind on whoever touches or opens the Codex; a reader it has awakened to is spared. */
export async function rollWatcher(actor: Actor): Promise<void> {
  if (isAwakened(actor)) {
    ui.notifications.info(
      game.i18n.format(`${MODULE_ID}.codex.watcher.spared`, {
        actor: actor.name ?? '',
      }),
    );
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
