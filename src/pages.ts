import { MODULE_ID, OUTCOMES, type Outcome } from './constants';
import { glimpse } from './glimpse';
import { addRegard, burnCodex } from './regard';

export const PAGES = 6;
export const PAGES_SETTING = 'codexPages';
export const DESTROY_OPTION = 'codex-destroy-pages';
const HAZARD = `Compendium.${MODULE_ID}.actors.Actor.cdxAwknHzrd16Tnt`;

export interface PageState {
  shown: boolean;
  destroyed: number;
}

/** A success destroys one page and a critical success two, up to the last of the six. */
export function pagesAfter(destroyed: number, outcome: Outcome): number {
  const gain = outcome === 'criticalSuccess' ? 2 : outcome === 'success' ? 1 : 0;
  return Math.min(PAGES, destroyed + gain);
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

export function readDestroyRoll(context: CheckContext | undefined): { outcome: Outcome; reroll: boolean } | null {
  if (!context?.options?.includes(DESTROY_OPTION)) return null;
  const outcome = OUTCOMES.find((o) => o === context.outcome);
  return outcome ? { outcome, reroll: !!context.isReroll } : null;
}

export function pageState(): PageState {
  const value = game.settings.get(MODULE_ID as never, PAGES_SETTING as never) as Partial<PageState> | undefined;
  return { shown: !!value?.shown, destroyed: Math.max(0, Math.min(PAGES, Number(value?.destroyed) || 0)) };
}

async function savePages(next: PageState): Promise<void> {
  await game.settings.set(MODULE_ID as never, PAGES_SETTING as never, next as never);
}

export async function setPagesShown(shown: boolean): Promise<void> {
  if (!game.user.isGM) return;
  await savePages({ ...pageState(), shown });
}

/** Set how many pages are gone; the last one ends the Codex, and the GM confirms the ending. */
export async function setPagesDestroyed(destroyed: number): Promise<void> {
  if (!game.user.isGM) return;
  const before = pageState().destroyed;
  const after = Math.max(0, Math.min(PAGES, destroyed));
  await savePages({ shown: true, destroyed: after });
  if (before < PAGES && after === PAGES) await finish();
}

export async function togglePages(): Promise<void> {
  if (!game.user.isGM) {
    ui.notifications.warn(game.i18n.localize(`${MODULE_ID}.gmOnly`));
    return;
  }
  await setPagesShown(!pageState().shown);
}

async function finish(): Promise<void> {
  await ChatMessage.create({ content: `<p>${game.i18n.localize(`${MODULE_ID}.pages.finished`)}</p>` });
  await burnCodex();
}

interface SourcedDoc {
  _stats?: { compendiumSource?: string | null };
  flags?: { core?: { sourceId?: string } };
}

function isHazard(actor: unknown): boolean {
  const doc = actor as SourcedDoc | null | undefined;
  return (doc?._stats?.compendiumSource ?? doc?.flags?.core?.sourceId) === HAZARD;
}

// A hero-point reroll deletes the first message and posts a new one; this remembers what the first one applied.
const applied = new Map<string, { before: number; regard: number; items: string[] }>();

async function undo(actor: Actor): Promise<void> {
  const first = applied.get(actor.id!);
  if (!first) return;
  applied.delete(actor.id!);
  if (first.regard) await addRegard(-first.regard);
  const items = first.items.filter((id) => actor.items.has(id));
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
  await savePages({ ...pageState(), destroyed: first.before });
}

async function applyRoll(actor: Actor, outcome: Outcome, reroll: boolean): Promise<void> {
  if (reroll) await undo(actor);
  const before = pageState().destroyed;
  const seen = outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  if (seen.regard) await addRegard(seen.regard);
  applied.set(actor.id!, { before, regard: seen.regard, items: seen.items });
  await setPagesDestroyed(pagesAfter(before, outcome));
}

export function registerPages(): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, PAGES_SETTING as never, {
      name: `${MODULE_ID}.pages.name`,
      scope: 'world',
      config: false,
      type: Object,
      default: { shown: false, destroyed: 0 },
    } as never);
  });

  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const roll = readDestroyRoll((message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context);
    const actor = roll ? ChatMessage.getSpeakerActor(message.speaker) : null;
    if (!roll || !actor) return;
    applyRoll(actor, roll.outcome, roll.reroll).catch((error: unknown) =>
      console.error(`${MODULE_ID} | Destroy the Pages failed`, error),
    );
  }) as never);

  // Fire that burns the Codex to 0 Hit Points takes every page with it.
  Hooks.on('updateActor', ((actor: Actor & { system: { attributes?: { hp?: { value?: number } } } }) => {
    if (!game.users.activeGM?.isSelf || !isHazard(actor)) return;
    if (actor.system.attributes?.hp?.value === 0 && pageState().destroyed < PAGES) {
      setPagesDestroyed(PAGES).catch((error: unknown) => console.error(`${MODULE_ID} | Burning the Codex failed`, error));
    }
  }) as never);

  // The counter goes up when the Codex rolls initiative, and the hazard resets when the encounter ends.
  Hooks.on('createCombatant', ((combatant: Combatant) => {
    if (!game.users.activeGM?.isSelf || !isHazard(combatant.actor)) return;
    savePages({ shown: true, destroyed: 0 }).catch((error: unknown) => console.error(`${MODULE_ID} | Page counter failed`, error));
  }) as never);

  Hooks.on('deleteCombat', ((combat: Combat) => {
    if (!game.users.activeGM?.isSelf || ![...combat.combatants].some((c) => isHazard(c.actor))) return;
    applied.clear();
    savePages({ shown: false, destroyed: 0 }).catch((error: unknown) => console.error(`${MODULE_ID} | Page counter failed`, error));
  }) as never);
}
