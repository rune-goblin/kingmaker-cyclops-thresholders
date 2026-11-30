import { MODULE_ID } from './constants';
import { OUTCOMES, type Outcome, isMastered, learnedBy } from './learn';

const FLAG = 'watcher';
const OPTION = 'codex-watcher';
// Warp Mind leaves its target temporarily immune for 10 minutes, so a reader who resisted needn't save again until then.
export const IMMUNE_SECONDS = 600;

export const WATCHER_OPTIONS = [OPTION];

export interface WatcherMark {
  outcome: Outcome;
  at: number;
}

/**
 * Closed: the tentacles hold the cover until the reader meets the Watcher's gaze. Sealed: the reader failed, and
 * the Codex stays shut to them until their next daily preparations. Open: the reader resisted and is still immune,
 * or has mastered the Codex.
 */
export type Cover = 'closed' | 'sealed' | 'open';

/** The Codex window shows the cover as a tall single page and the open book as a wide spread. */
export type Layout = 'cover' | 'book';

export function coverState(mastered: boolean, mark: WatcherMark | undefined, now: number): Cover {
  if (mastered) return 'open';
  if (!mark) return 'closed';
  if (mark.outcome === 'failure' || mark.outcome === 'criticalFailure') return 'sealed';
  return now - mark.at < IMMUNE_SECONDS ? 'open' : 'closed';
}

export function watcherMark(actor: Actor): WatcherMark | undefined {
  const mark = actor.getFlag(MODULE_ID as never, FLAG as never) as WatcherMark | undefined;
  return mark && OUTCOMES.includes(mark.outcome) ? mark : undefined;
}

export function coverOf(actor: Actor): Cover {
  return coverState(isMastered(learnedBy(actor)), watcherMark(actor), game.time.worldTime);
}

/** The GM lifts the seal or closes the cover again by hand. */
export async function setCover(actor: Actor, open: boolean): Promise<void> {
  if (open) await actor.setFlag(MODULE_ID as never, FLAG as never, { outcome: 'success', at: game.time.worldTime } as never);
  else await actor.unsetFlag(MODULE_ID as never, FLAG as never);
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
}

export function readWatcherRoll(context: CheckContext | undefined): Outcome | null {
  if (!context?.options?.includes(OPTION)) return null;
  return OUTCOMES.find((o) => o === context.outcome) ?? null;
}

export function registerCover(): void {
  // The roller's client records the result, so a hero-point reroll, which posts a new card, replaces it.
  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (message.author?.id !== game.user.id) return;
    const outcome = readWatcherRoll((message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context);
    const actor = outcome ? ChatMessage.getSpeakerActor(message.speaker) : null;
    if (!outcome || !actor?.isOwner) return;
    actor
      .setFlag(MODULE_ID as never, FLAG as never, { outcome, at: game.time.worldTime } as never)
      .catch((error: unknown) => console.error(`${MODULE_ID} | Watcher result failed`, error));
  }) as never);

  Hooks.on('pf2e.restForTheNight', ((actor: Actor) => {
    if (!actor.isOwner || !watcherMark(actor)) return;
    actor
      .unsetFlag(MODULE_ID as never, FLAG as never)
      .catch((error: unknown) => console.error(`${MODULE_ID} | Codex cover reset failed`, error));
  }) as never);
}
