import { MODULE_ID } from './constants';
import { addRegard, getRegard, markStudied } from './regard';

const ITEM_PACK = `${MODULE_ID}.items`;
const OPTION = 'codex-learn';

export const OUTCOMES = ['criticalFailure', 'failure', 'success', 'criticalSuccess'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type Rank = 9 | 10;

export const LEARN_COST: Record<Rank, Record<Outcome, number>> = {
  9: { criticalSuccess: 0, success: 1, failure: 2, criticalFailure: 3 },
  10: { criticalSuccess: 1, success: 2, failure: 2, criticalFailure: 3 },
};

const SPELLS: Record<string, string> = {
  'unfathomable-song': 'Unfathomable Song',
  'voracious-gestalt': 'Voracious Gestalt',
  'power-word-kill': 'Power Word Kill',
  'the-hours-unbound': 'The Hours Unbound',
  'freeze-time': 'Freeze Time',
  gate: 'Gate',
};

/** The d6 Glimpse table, in roll order. */
export const GLIMPSES: { key: string; effect?: string; mark?: string; regard?: number }[] = [
  { key: 'withering', effect: 'gWthrMmnt0Glmps1' },
  { key: 'crowding', effect: 'gCrwdSphrs0Glmp2' },
  { key: 'lagging', effect: 'gLggngShdw0Glmp3' },
  { key: 'lostTime' },
  { key: 'strangersName', effect: 'gStrngrsNm0Glmp5', mark: 'gSpkeTheNm0Mark6' },
  { key: 'returnedGaze', regard: 2 },
];

export interface LearnRoll {
  rank: Rank;
  spell: string;
  outcome: Outcome;
  reroll: boolean;
}

interface CheckContext {
  options?: string[];
  outcome?: string | null;
  isReroll?: boolean;
}

/** A Learn check rolled from the Codex description, read from the pf2e check context of its message. */
export function readLearnRoll(context: CheckContext | undefined): LearnRoll | null {
  const options = context?.options ?? [];
  if (!options.includes(OPTION)) return null;
  const outcome = OUTCOMES.find((o) => o === context?.outcome);
  const rank = options.includes(`${OPTION}-rank-10`) ? 10 : options.includes(`${OPTION}-rank-9`) ? 9 : null;
  if (!outcome || !rank) return null;
  const slug = options.find((o) => o.startsWith(`${OPTION}-spell-`))?.slice(`${OPTION}-spell-`.length) ?? '';
  return { rank, spell: SPELLS[slug] ?? slug, outcome, reroll: !!context?.isReroll };
}

// A hero-point reroll deletes the first message and posts a new one; this remembers what the first
// one applied so the reroll can take it back. Rerolls follow within moments, so memory suffices.
const applied = new Map<string, { regard: number; items: string[] }>();

async function effectSource(id: string): Promise<Record<string, unknown>> {
  const doc = await game.packs.get(ITEM_PACK)?.getDocument(id);
  if (!doc) throw new Error(`${ITEM_PACK}.${id} missing`);
  return game.items.fromCompendium(doc as never) as Record<string, unknown>;
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

async function undo(actor: Actor): Promise<void> {
  const before = applied.get(actor.id!);
  if (!before) return;
  applied.delete(actor.id!);
  if (before.regard) await addRegard(-before.regard);
  const items = before.items.filter((id) => actor.items.has(id));
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
  await ChatMessage.create({
    content: game.i18n.format(`${MODULE_ID}.learn.reroll`, { actor: actor.name ?? '' }),
    whisper: gmIds(),
  });
}

async function glimpse(actor: Actor): Promise<{ regard: number; items: string[] }> {
  const roll = await new Roll('1d6').evaluate();
  const entry = GLIMPSES[roll.total - 1];
  const t = (key: string) => game.i18n.format(`${MODULE_ID}.learn.glimpse.${entry.key}.${key}`, { actor: actor.name ?? '' });
  const title = game.i18n.format(`${MODULE_ID}.learn.glimpse.title`, { name: t('name') });
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `<h3>${title}</h3><p>${t('text')}</p><p><em>${t('cost')}</em></p>`,
  });

  const sources = [entry.effect, entry.mark].filter((id): id is string => !!id);
  const marked = (id: string) => [...actor.items].some((i) => (i as unknown as { sourceId?: string }).sourceId?.endsWith(id));
  const wanted = sources.filter((id) => id === entry.effect || !marked(id));
  const created = wanted.length
    ? await actor.createEmbeddedDocuments('Item', (await Promise.all(wanted.map(effectSource))) as never)
    : [];
  return { regard: entry.regard ?? 0, items: created.map((i) => i.id!) };
}

async function apply(actor: Actor, learn: LearnRoll): Promise<void> {
  await markStudied();
  if (learn.reroll) await undo(actor);
  const { regard: extra, items } = learn.outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  const cost = LEARN_COST[learn.rank][learn.outcome] + extra;
  applied.set(actor.id!, { regard: cost, items });
  await addRegard(cost);
  await ChatMessage.create({
    content: game.i18n.format(`${MODULE_ID}.learn.result`, {
      actor: actor.name ?? '',
      spell: learn.spell,
      rank: String(learn.rank),
      outcome: game.i18n.localize(`${MODULE_ID}.learn.outcomes.${learn.outcome}`),
      cost: String(cost),
      regard: String(getRegard()),
    }),
    whisper: gmIds(),
  });
}

export function registerLearn(): void {
  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const context = (message.flags as { pf2e?: { context?: CheckContext } }).pf2e?.context;
    const learn = readLearnRoll(context);
    if (!learn) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor) return;
    apply(actor, learn).catch((error: unknown) => console.error(`${MODULE_ID} | Learn a Spell result failed`, error));
  }) as never);
}
