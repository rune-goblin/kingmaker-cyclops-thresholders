import { today } from './bond';
import { MODULE_ID, OUTCOMES, type Outcome } from './constants';
import { isMaster } from './learn';
import { type Gate, addRegard, getGate, getRegard, partyActors } from './regard';

export const THINNING_AT = 15;
export const THINNING_DC = 11;
export const THINNING_OPTION = 'codex-thinning';
const DAY_SETTING = 'thinningDay';
const CAST_OPTION = 'origin:action:slug:cast-a-spell';
const TELEPORT_OPTION = 'origin:item:trait:teleportation';

interface OriginFlag {
  type?: string;
  rollOptions?: string[];
}

interface CheckContext {
  type?: string;
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

/** A real cast of a teleportation spell; posting one to chat without casting it travels nowhere. */
export function isTeleportCast(origin: OriginFlag | undefined): boolean {
  if (origin?.type !== 'spell') return false;
  const options = origin.rollOptions ?? [];
  return options.includes(CAST_OPTION) && options.includes(TELEPORT_OPTION);
}

/** The Thinning holds from 15 Regard until the Codex burns; a party with a master among it walks through. */
export function thinningApplies(regard: number, gate: Gate, partyMastered: boolean): boolean {
  return gate !== 'closed' && regard >= THINNING_AT && !partyMastered;
}

export function thinningCheck(): string {
  return `@Check[flat|dc:${THINNING_DC}|options:${THINNING_OPTION}]`;
}

/** A flat check rolled from a Thinning card, read from the pf2e check context of its message. */
export function readThinningRoll(context: CheckContext | undefined): { outcome: Outcome; reroll: boolean } | null {
  if (context?.type !== 'flat-check' || !context.options?.includes(THINNING_OPTION)) return null;
  const outcome = OUTCOMES.find((o) => o === context.outcome);
  if (!outcome) return null;
  return { outcome, reroll: !!context.isReroll };
}

export function isFailure(outcome: Outcome): boolean {
  return outcome === 'failure' || outcome === 'criticalFailure';
}

function t(key: string, data: Record<string, string> = {}): string {
  return game.i18n.format(`${MODULE_ID}.thinning.${key}`, data);
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

function members(): Actor[] {
  return partyActors()
    .filter((p) => p.member)
    .map((p) => p.actor);
}

function lastDay(): number | null {
  const value = game.settings.get(MODULE_ID as never, DAY_SETTING as never) as { day?: number } | undefined;
  return value?.day ?? null;
}

async function setLastDay(day: number | null): Promise<void> {
  await game.settings.set(MODULE_ID as never, DAY_SETTING as never, (day === null ? {} : { day }) as never);
}

async function addCard(message: ChatMessage): Promise<void> {
  if ((message.flags as Record<string, { thinning?: boolean } | undefined>)[MODULE_ID]?.thinning) return;
  const caster = ChatMessage.getSpeakerActor(message.speaker);
  const partyCaster = !!caster && members().some((a) => a.id === caster.id);
  const partyMastered = partyCaster && members().some(isMaster);
  if (!thinningApplies(getRegard(), getGate(), partyMastered)) return;
  const card = `<section class="${MODULE_ID}-thinning"><p><strong>${t('title')}</strong> ${t('card', { check: thinningCheck() })}</p></section>`;
  await message.update({ content: `${message.content}${card}`, [`flags.${MODULE_ID}.thinning`]: true } as never);
}

// A hero-point reroll deletes the first message and posts a new one; this remembers the day a failure
// paid for, and the day it replaced, so a successful reroll can take the Regard back.
const paid = new Map<string, { day: number; previous: number | null }>();

async function applyRoll(actor: Actor, roll: { outcome: Outcome; reroll: boolean }): Promise<void> {
  if (!members().some((a) => a.id === actor.id)) return;
  const day = today();
  const earlier = paid.get(actor.id!);
  if (roll.reroll && earlier?.day === day) {
    if (isFailure(roll.outcome)) return;
    paid.delete(actor.id!);
    await setLastDay(earlier.previous);
    await addRegard(-1);
    await ChatMessage.create({ content: `<p>${t('refund', { actor: actor.name ?? '', regard: String(getRegard()) })}</p>`, whisper: gmIds() });
    return;
  }
  if (!isFailure(roll.outcome)) return;
  const previous = lastDay();
  if (previous === day) {
    await ChatMessage.create({ content: `<p>${t('paidToday', { actor: actor.name ?? '' })}</p>`, whisper: gmIds() });
    return;
  }
  paid.set(actor.id!, { day, previous });
  await setLastDay(day);
  await addRegard(1);
  await ChatMessage.create({ content: `<p>${t('cost', { actor: actor.name ?? '', regard: String(getRegard()) })}</p>`, whisper: gmIds() });
}

export function registerThinning(): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, DAY_SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: {},
    } as never);
  });

  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const flags = message.flags as { pf2e?: { origin?: OriginFlag; context?: CheckContext } };
    if (isTeleportCast(flags.pf2e?.origin)) {
      addCard(message).catch((error: unknown) => console.error(`${MODULE_ID} | Thinning card failed`, error));
      return;
    }
    const roll = readThinningRoll(flags.pf2e?.context);
    const actor = roll && ChatMessage.getSpeakerActor(message.speaker);
    if (!roll || !actor) return;
    applyRoll(actor, roll).catch((error: unknown) => console.error(`${MODULE_ID} | Thinning result failed`, error));
  }) as never);
}
