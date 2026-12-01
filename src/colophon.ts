import { MODULE_ID, OUTCOMES, type Outcome } from './constants';
import { effectSource } from './glimpse';
import { addRegard, getRegard } from './regard';

const OPTION = 'codex-colophon';
export const COLOPHON_SETTING = 'colophon';
const READ_FLAG = 'colophonRead';
const WARD_ID = 'cdxWardSpheres01';

export const COLOPHON_DC = 40;

/** The Colophon's three pages, each a way out of the Codex. */
export const WAYS = ['mastery', 'burning', 'silence'] as const;
export type Way = (typeof WAYS)[number];

/** Each way's miniature, painted as a page of the Colophon. */
export function colophonArt(way: Way): string {
  return `modules/${MODULE_ID}/assets/images/colophon/colophon-${way}.webp`;
}

/** Each way's page of crawling ink, which covers it until it is revealed. */
export function colophonSealedArt(way: Way): string {
  return `modules/${MODULE_ID}/assets/images/colophon/colophon-sealed-${way}.webp`;
}

/** The roll options a reading of one page carries, which the GM hook reads back. */
export function colophonOptions(way: Way): string[] {
  return [OPTION, `${OPTION}-way-${way}`];
}

export interface Reading {
  revealed: Way[];
  /** Regard the prying costs. */
  regard: number;
  /** A critical success wards the reader: Ward of the Spheres for 24 hours. */
  ward: boolean;
}

/** A success reveals the page read; a critical success also wards the reader; a critical failure draws the gaze. */
export function readColophon(revealed: readonly Way[], way: Way, outcome: Outcome): Reading {
  const shown = outcome === 'success' || outcome === 'criticalSuccess';
  return {
    revealed: WAYS.filter((w) => revealed.includes(w) || (shown && w === way)),
    regard: outcome === 'criticalFailure' ? 1 : 0,
    ward: outcome === 'criticalSuccess',
  };
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

export function readColophonRoll(context: CheckContext | undefined): { way: Way; outcome: Outcome; reroll: boolean } | null {
  const options = context?.options ?? [];
  if (!options.includes(OPTION)) return null;
  const way = WAYS.find((w) => options.includes(`${OPTION}-way-${w}`));
  const outcome = OUTCOMES.find((o) => o === context?.outcome);
  return way && outcome ? { way, outcome, reroll: !!context?.isReroll } : null;
}

export function revealedWays(): Way[] {
  const value = game.settings.get(MODULE_ID as never, COLOPHON_SETTING as never) as { revealed?: string[] } | undefined;
  return WAYS.filter((w) => value?.revealed?.includes(w));
}

async function setRevealed(revealed: readonly Way[]): Promise<void> {
  await game.settings.set(MODULE_ID as never, COLOPHON_SETTING as never, { revealed: [...revealed] } as never);
}

/** The GM reveals or hides a way by hand. */
export async function setWay(way: Way, shown: boolean): Promise<void> {
  if (!game.user.isGM) return;
  const revealed = revealedWays().filter((w) => w !== way);
  await setRevealed(shown ? [...revealed, way] : revealed);
}

export function readToday(actor: Actor): boolean {
  return actor.getFlag(MODULE_ID as never, READ_FLAG as never) === true;
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

function t(key: string, data: Record<string, string> = {}): string {
  return game.i18n.format(`${MODULE_ID}.codex.colophon.${key}`, data);
}

// A hero-point reroll deletes the first message and posts a new one; this remembers what the first
// one changed so the reroll can take it back. Rerolls follow within moments, so memory suffices.
const applied = new Map<string, { before: Way[]; regard: number; items: string[] }>();

async function undo(actor: Actor): Promise<void> {
  const earlier = applied.get(actor.id!);
  if (!earlier) return;
  applied.delete(actor.id!);
  await setRevealed(earlier.before);
  if (earlier.regard) await addRegard(-earlier.regard);
  const items = earlier.items.filter((id) => actor.items.has(id));
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
}

async function apply(actor: Actor, roll: { way: Way; outcome: Outcome; reroll: boolean }): Promise<void> {
  if (roll.reroll) await undo(actor);
  const before = revealedWays();
  const result = readColophon(before, roll.way, roll.outcome);
  await setRevealed(result.revealed);
  if (result.regard) await addRegard(result.regard);
  const created = result.ward ? await actor.createEmbeddedDocuments('Item', [await effectSource(WARD_ID)] as never) : [];
  applied.set(actor.id!, { before, regard: result.regard, items: created.map((i) => i.id!) });
  await actor.setFlag(MODULE_ID as never, READ_FLAG as never, true as never);

  const name = actor.name ?? '';
  const key = result.ward
    ? 'warded'
    : result.revealed.includes(roll.way) && !before.includes(roll.way)
      ? 'revealed'
      : result.regard
        ? 'pried'
        : 'nothing';
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${t(key, { actor: name, way: t(`ways.${roll.way}.name`) })}</p>`,
  });
  if (result.regard) {
    await ChatMessage.create({ content: t('cost', { actor: name, regard: String(getRegard()) }), whisper: gmIds() });
  }
}

export function registerColophon(): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, COLOPHON_SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: { revealed: [] },
    } as never);
  });

  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const context = (message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context;
    const roll = readColophonRoll(context);
    const actor = roll && ChatMessage.getSpeakerActor(message.speaker);
    if (!roll || !actor) return;
    apply(actor, roll).catch((error: unknown) => console.error(`${MODULE_ID} | Colophon reading failed`, error));
  }) as never);

  // pf2e calls this only on the client that rested, which owns the actor.
  Hooks.on('pf2e.restForTheNight', ((actor: Actor) => {
    if (!actor.isOwner || !readToday(actor)) return;
    actor
      .unsetFlag(MODULE_ID as never, READ_FLAG as never)
      .catch((error: unknown) => console.error(`${MODULE_ID} | Colophon daily reset failed`, error));
  }) as never);
}
