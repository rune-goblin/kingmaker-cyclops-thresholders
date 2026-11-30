import { MODULE_ID, OUTCOMES, type Outcome, WATCHER_DC, WATCHER_MACRO } from './constants';
import { glimpse } from './glimpse';
import { addRegard, getRegard, setRegard } from './regard';

const OPTION = 'codex-rite';
export const RITE_SETTING = 'riteAt';

export const RITE_DC = 40;
export const RITE_OPTIONS = [OPTION];
export const RITE_INTERVAL = 7 * 86_400;

export const RITE_CHANGE: Record<Outcome, number> = {
  criticalSuccess: -4,
  success: -2,
  failure: 0,
  criticalFailure: 1,
};

export function riteResult(regard: number, outcome: Outcome): number {
  return Math.max(0, regard + RITE_CHANGE[outcome]);
}

/** Seconds of world time until the rite works again: it works once per week. */
export function riteWait(lastAt: number | null, now: number): number {
  return lastAt === null ? 0 : Math.max(0, lastAt + RITE_INTERVAL - now);
}

export function lastRite(): number | null {
  const value = game.settings.get(MODULE_ID as never, RITE_SETTING as never) as { at?: number } | undefined;
  return typeof value?.at === 'number' ? value.at : null;
}

export function riteWaitNow(): number {
  return riteWait(lastRite(), game.time.worldTime);
}

function t(key: string, data?: Record<string, string>): string {
  return data
    ? game.i18n.format(`${MODULE_ID}.codex.rite.${key}`, data)
    : game.i18n.localize(`${MODULE_ID}.codex.rite.${key}`);
}

/** "3 days" until the rite works again, counting a part day as a whole one. */
export function riteWaitText(seconds: number): string {
  const days = Math.max(1, Math.ceil(seconds / 86_400));
  return days === 1 ? t('oneDay') : t('days', { days: String(days) });
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

export function readRiteRoll(context: CheckContext | undefined): { outcome: Outcome; reroll: boolean } | null {
  if (!context?.options?.includes(OPTION)) return null;
  const outcome = OUTCOMES.find((o) => o === context.outcome);
  return outcome ? { outcome, reroll: !!context.isReroll } : null;
}

// A hero-point reroll replaces the first message; this remembers what the first result did so the reroll can
// take it back. Rerolls follow within moments, so memory suffices.
const applied = new Map<string, { change: number; glimpse: number; items: string[] }>();

async function undo(actor: Actor): Promise<void> {
  const before = applied.get(actor.id!);
  if (!before) return;
  applied.delete(actor.id!);
  if (before.change) await setRegard(getRegard() - before.change);
  if (before.glimpse) await addRegard(-before.glimpse);
  const items = before.items.filter((id) => actor.items.has(id));
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
}

interface RiteRoll {
  actor: Actor;
  outcome: Outcome;
  reroll: boolean;
}

/** The roll counts only for a performer the Codex is open to, once per week; a reroll replaces the first result. */
async function apply({ actor, outcome, reroll }: RiteRoll, isOpen: (actor: Actor) => boolean): Promise<void> {
  const refuse = (content: string) => ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${content}</p>` });
  if (reroll) {
    await undo(actor);
  } else {
    if (!isOpen(actor)) {
      await refuse(t('notOpen', { actor: actor.name ?? '' }));
      return;
    }
    const wait = riteWaitNow();
    if (wait > 0) {
      await refuse(t('notYet', { wait: riteWaitText(wait) }));
      return;
    }
    await game.settings.set(MODULE_ID as never, RITE_SETTING as never, { at: game.time.worldTime } as never);
  }

  const before = getRegard();
  await setRegard(riteResult(before, outcome));
  const after = getRegard();
  const seen = outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  if (seen.regard) await addRegard(seen.regard);
  applied.set(actor.id!, { change: after - before, glimpse: seen.regard, items: seen.items });

  const change = getRegard() - before;
  const result = game.i18n.format(`${MODULE_ID}.rite.result`, {
    actor: actor.name ?? '',
    outcome: game.i18n.localize(`${MODULE_ID}.rite.outcomes.${outcome}`),
    change: change > 0 ? `+${change}` : String(change),
    regard: String(getRegard()),
  });
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${result}</p>` });
}

const AID_UUID = 'Compendium.pf2e.actionspf2e.Item.HCl3pzVefiv9ZKQW';
export const AID_DC = 15;

/** Inline checks for the chat card. Only the rite's own check carries the roll option that moves the Regard. */
export function riteChecks(name: string, aidName: string, skill: string): { perform: string; aid: string } {
  return {
    perform: `@Check[religion|dc:${RITE_DC}|name:${name}|overrideTraits:concentrate,exploration|options:${OPTION}]{${skill}}`,
    aid: `@Check[religion|dc:${AID_DC}|name:${aidName}|overrideTraits:concentrate,exploration]{${skill}}`,
  };
}

/**
 * Post the rite to chat, so whoever is best at it can perform it and the rest of the party can Aid. The performer
 * meets the Watcher's gaze to open the book first.
 */
export async function postRite(actor: Actor): Promise<void> {
  const open = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.openStep.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.openStep.${key}`);
  const checks = riteChecks(t('name'), t('aidName'), game.i18n.localize(CONFIG.PF2E.skills.religion.label));
  const watcher = `@UUID[${WATCHER_MACRO}]{${open('watcher')}}`;
  const aid = `@UUID[${AID_UUID}]{${t('aid')}}`;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: [
      `<h3>${t('name')}</h3>`,
      `<p>${t('text')}</p>`,
      `<p><strong>${t('benefit')}</strong> ${t('benefitText')}</p>`,
      `<p><strong>${t('risk')}</strong> ${t('riskText')}</p>`,
      `<p><strong>${open('name')}</strong> ${open('text', { watcher, dc: String(WATCHER_DC) })}</p>`,
      `<p><strong>${t('perform')}</strong> ${checks.perform}</p>`,
      `<p><strong>${t('help')}</strong> ${t('aidText', { aid, check: checks.aid })}</p>`,
    ].join(''),
  });
}

/** isOpen: whether the Codex is open to a character, so only one who has met the Watcher's gaze can perform the rite. */
export function registerRite(isOpen: (actor: Actor) => boolean): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, RITE_SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: {},
    } as never);
  });

  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const context = (message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context;
    const rite = readRiteRoll(context);
    if (!rite) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor) return;
    apply({ actor, ...rite }, isOpen).catch((error: unknown) =>
      console.error(`${MODULE_ID} | Rite of Effacement result failed`, error),
    );
  }) as never);
}
