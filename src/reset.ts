import { LEARNED_FLAG, MASTER_FLAG, MODULE_ID, TRIES_FLAG } from './constants';
import { withoutBond } from './bond';
import { type ItemView, isCodex, partyActors } from './regard';
import { TREASURE, addTreasure } from './treasure';

const ITEM_SOURCE = `Compendium.${MODULE_ID}.items.`;

/** Every world setting that holds Codex state, back to its registered default. */
export const RESET_SETTINGS = [
  'regard',
  'gate',
  'codexAway',
  'colophon',
  'codexPages',
  'riteAt',
  'thinningDay',
  'loosed',
  'secondReader',
] as const;

/** Every actor flag the Codex leaves on a reader. */
export const RESET_FLAGS = [LEARNED_FLAG, MASTER_FLAG, TRIES_FLAG, 'codexUsed', 'colophonRead', 'leanCasts', 'watcher'] as const;

export interface ResetItem {
  id: string;
  type: string;
  sourceId: string | null;
  fromCodex: boolean;
  openPage: boolean;
  location: string | null;
  grantedBy: string | null;
}

/**
 * The items a party member owes the Codex: anything from the module's items pack (the book, its effects and powers),
 * the spells learned from it, and the Open Page's spellcasting entry with its spells. Items another of these grants
 * are left to pf2e, which deletes them with their granter.
 */
export function codexItems(items: ResetItem[]): string[] {
  const pages = new Set(items.filter((i) => i.type === 'spellcastingEntry' && i.openPage).map((i) => i.id));
  const owed = new Set(
    items
      .filter((i) => i.sourceId?.startsWith(ITEM_SOURCE) || i.fromCodex || pages.has(i.id) || (i.location !== null && pages.has(i.location)))
      .map((i) => i.id),
  );
  return [...owed].filter((id) => {
    const granter = items.find((i) => i.id === id)?.grantedBy;
    return !granter || !owed.has(granter);
  });
}

interface ItemDoc {
  id: string;
  type: string;
  sourceId?: string | null;
  flags: Record<string, Record<string, unknown> | undefined>;
  system: { location?: { value?: string | null } | string | null };
}

function view(item: ItemDoc): ResetItem {
  const location = item.system.location;
  return {
    id: item.id,
    type: item.type,
    sourceId: item.sourceId ?? null,
    fromCodex: !!item.flags[MODULE_ID]?.fromCodex,
    openPage: !!item.flags[MODULE_ID]?.openPage,
    location: (typeof location === 'string' ? location : location?.value) ?? null,
    grantedBy: ((item.flags.pf2e?.grantedBy as { id?: string } | undefined)?.id as string | undefined) ?? null,
  };
}

/** Every actor that could hold a stray Codex, unlinked tokens included. */
function everyActor(): Actor[] {
  const actors: Actor[] = [...game.actors];
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) actors.push(token.actor as unknown as Actor);
    }
  }
  return actors;
}

async function clearActors(): Promise<void> {
  const members = new Set(partyActors().map((p) => p.actor.id));
  for (const actor of everyActor()) {
    const items = [...actor.items] as unknown as (ItemDoc & ItemView)[];
    const ids = members.has(actor.id) ? codexItems(items.map(view)) : items.filter(isCodex).map((i) => i.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('Item', ids);
  }
  for (const actor of game.actors) {
    const flags = (actor.flags as Record<string, Record<string, unknown> | undefined>)[MODULE_ID] ?? {};
    const keys = RESET_FLAGS.filter((key) => key in flags);
    if (keys.length) await actor.update(Object.fromEntries(keys.map((key) => [`flags.${MODULE_ID}.-=${key}`, null])) as never);
  }
}

async function clearSettings(): Promise<void> {
  const registered = game.settings.settings as unknown as Map<string, { default: unknown }>;
  for (const key of RESET_SETTINGS) {
    const setting = registered.get(`${MODULE_ID}.${key}`);
    if (setting) await game.settings.set(MODULE_ID as never, key as never, foundry.utils.deepClone(setting.default) as never);
  }
}

/** Put the Codex back on Foras's worktable, as a fresh world has it. */
async function replaceTreasure(): Promise<void> {
  for (const { actor: id } of TREASURE) {
    await game.actors.get(id)?.unsetFlag(MODULE_ID as never, 'treasureAdded' as never);
  }
  await addTreasure();
}

/** Wipe every trace of the Codex from the world, for a GM who tested it or burned it and wants to start over. */
export async function resetCodex(): Promise<void> {
  const t = (key: string) => game.i18n.localize(`${MODULE_ID}.reset.${key}`);
  if (!game.user.isGM) {
    ui.notifications.warn(game.i18n.localize(`${MODULE_ID}.gmOnly`));
    return;
  }
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: t('title') },
    content: `<p>${t('content')}</p>`,
    rejectClose: false,
  });
  if (!confirmed) return;

  // Deleting the party's Codex would otherwise read as the party letting go of it.
  await withoutBond(clearActors);
  await clearSettings();
  await replaceTreasure();
  await ChatMessage.create({ content: `<p>${t('chat')}</p>`, whisper: game.users.filter((u) => u.isGM).map((u) => u.id!) });
}
