import { MODULE_ID } from './constants';
import { OUTCOMES, type Outcome } from './learn';
import { OMENS, getRegard, omenIndex, setRegard } from './regard';

const OPTION = 'codex-rite';

export const RITE_DC = 40;
export const RITE_OPTIONS = [OPTION];

export const RITE_CHANGE: Record<Outcome, number> = {
  criticalSuccess: -4,
  success: -2,
  failure: 0,
  criticalFailure: 1,
};

/** Regard after a Rite of Effacement. The rite never lowers Regard past the threshold of the current omen. */
export function riteResult(regard: number, outcome: Outcome): number {
  const change = RITE_CHANGE[outcome];
  if (change >= 0) return regard + change;
  return Math.max(OMENS[omenIndex(regard)].at, regard + change);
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

// A hero-point reroll replaces the first message; this remembers the first result's change so the
// reroll can take it back.
const applied = new Map<string, number>();

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

async function apply(actor: Actor, outcome: Outcome, reroll: boolean): Promise<void> {
  if (reroll) {
    const change = applied.get(actor.id!) ?? 0;
    applied.delete(actor.id!);
    if (change) await setRegard(getRegard() - change);
  }
  const before = getRegard();
  await setRegard(riteResult(before, outcome));
  const after = getRegard();
  const change = after - before;
  applied.set(actor.id!, change);
  await ChatMessage.create({
    content: game.i18n.format(`${MODULE_ID}.rite.result`, {
      actor: actor.name ?? '',
      outcome: game.i18n.localize(`${MODULE_ID}.rite.outcomes.${outcome}`),
      change: change > 0 ? `+${change}` : String(change),
      regard: String(after),
    }),
    whisper: gmIds(),
  });
}

export function registerRite(): void {
  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const context = (message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context;
    const rite = readRiteRoll(context);
    if (!rite) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor) return;
    apply(actor, rite.outcome, rite.reroll).catch((error: unknown) =>
      console.error(`${MODULE_ID} | Rite of Effacement result failed`, error),
    );
  }) as never);
}
