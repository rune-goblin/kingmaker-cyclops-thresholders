import { MODULE_ID, OUTCOMES, type Outcome, WATCHER_DC, WATCHER_MACRO } from './constants';
import { glimpse } from './glimpse';
import { addRegard } from './regard';

export const SECOND_SETTING = 'secondReader';
const OPTION = 'codex-second-reader';
export const SECOND_DC = 38;

/** What the reading does to the next Learn a Spell result's Regard. */
export const SECOND_CHANGE: Record<Outcome, number> = {
  criticalSuccess: -1,
  success: -1,
  failure: 0,
  criticalFailure: 1,
};

/** A reading waiting for the next Learn a Spell result: who read aloud, and how it changes the cost. */
export interface SecondReading {
  reader: string;
  change: number;
}

export function studyCost(base: number, reading: SecondReading | null): number {
  return Math.max(0, base + (reading?.change ?? 0));
}

export function secondCheck(name: string, skill: string): string {
  return `@Check[occultism|dc:${SECOND_DC}|name:${name}|overrideTraits:concentrate,exploration|options:${OPTION}]{${skill}}`;
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

export function readSecondRoll(context: CheckContext | undefined): { outcome: Outcome; reroll: boolean } | null {
  if (!context?.options?.includes(OPTION)) return null;
  const outcome = OUTCOMES.find((o) => o === context.outcome);
  return outcome ? { outcome, reroll: !!context.isReroll } : null;
}

export function pendingSecond(): SecondReading | null {
  const value = game.settings.get(MODULE_ID as never, SECOND_SETTING as never) as Partial<SecondReading> | undefined;
  return typeof value?.change === 'number' ? { reader: value.reader ?? '', change: value.change } : null;
}

/** The GM's client spends the waiting reading on a Learn a Spell result. */
export async function takeSecond(): Promise<SecondReading | null> {
  const reading = pendingSecond();
  if (reading) await game.settings.set(MODULE_ID as never, SECOND_SETTING as never, {} as never);
  return reading;
}

function t(key: string, data?: Record<string, string>): string {
  return data
    ? game.i18n.format(`${MODULE_ID}.codex.second.${key}`, data)
    : game.i18n.localize(`${MODULE_ID}.codex.second.${key}`);
}

/**
 * Post the call for a Second reader. Whoever answers first meets the Watcher's gaze to open the book, then reads the
 * marginalia aloud.
 */
export async function postSecond(actor: Actor): Promise<void> {
  const check = secondCheck(t('name'), game.i18n.localize(CONFIG.PF2E.skills.occultism.label));
  const open = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.openStep.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.openStep.${key}`);
  const watcher = `@UUID[${WATCHER_MACRO}]{${open('watcher')}}`;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: [
      `<h3>${t('name')}</h3>`,
      `<p>${t('cardText', { actor: actor.name ?? '' })}</p>`,
      `<p><strong>${t('benefit')}</strong> ${t('benefitText')}</p>`,
      `<p><strong>${t('risk')}</strong> ${t('riskText')}</p>`,
      `<p><strong>${open('name')}</strong> ${open('text', { watcher, dc: String(WATCHER_DC) })}</p>`,
      `<p><strong>${t('read')}</strong> ${check}</p>`,
    ].join(''),
  });
}

function effectKey(change: number): string {
  return change < 0 ? 'less' : change > 0 ? 'more' : 'same';
}

export function secondNote(reading: SecondReading): string {
  return t(`pending.${effectKey(reading.change)}`, { reader: reading.reader });
}

// A hero-point reroll posts a new card; this remembers the Glimpse the first result laid on its reader so the
// reroll can take it back. Rerolls follow within moments, so memory suffices.
const glimpsed = new Map<string, { items: string[]; regard: number }>();

async function undoGlimpse(actor: Actor): Promise<void> {
  const before = glimpsed.get(actor.id!);
  if (!before) return;
  glimpsed.delete(actor.id!);
  if (before.regard) await addRegard(-before.regard);
  const items = before.items.filter((id) => actor.items.has(id));
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
}

interface Roll {
  actor: Actor | null;
  outcome: Outcome;
  reroll: boolean;
}

async function apply({ actor, outcome, reroll }: Roll, isOpen: (actor: Actor) => boolean): Promise<void> {
  const reader = actor?.name ?? '';
  const speaker = ChatMessage.getSpeaker({ actor: actor ?? undefined });
  if (!actor || !isOpen(actor)) {
    await ChatMessage.create({ speaker, content: `<p>${t('notOpen', { reader })}</p>` });
    return;
  }
  if (reroll) await undoGlimpse(actor);
  const reading: SecondReading = { reader, change: SECOND_CHANGE[outcome] };
  await game.settings.set(MODULE_ID as never, SECOND_SETTING as never, reading as never);
  if (outcome === 'criticalFailure') {
    const { items, regard } = await glimpse(actor);
    glimpsed.set(actor.id!, { items, regard });
    if (regard) await addRegard(regard);
  }
  await ChatMessage.create({
    speaker,
    content: `<p>${t('result', { outcome: game.i18n.localize(`${MODULE_ID}.learn.outcomes.${outcome}`), note: secondNote(reading) })}</p>`,
  });
}

/** isOpen: whether the Codex is open to a character, so only one who has met the Watcher's gaze can read aloud. */
export function registerSecond(isOpen: (actor: Actor) => boolean): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, SECOND_SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: {},
    } as never);
  });

  // A hero-point reroll posts a new card, and its result replaces the first.
  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const roll = readSecondRoll((message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context);
    if (!roll) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    apply({ actor, ...roll }, isOpen).catch((error: unknown) =>
      console.error(`${MODULE_ID} | Second reader result failed`, error),
    );
  }) as never);
}
