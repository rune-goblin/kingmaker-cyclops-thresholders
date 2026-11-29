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

const LEARNED_FLAG = 'codexLearned';
const AWAKENED_ID = 'cdxMstrAwknEfct1';

export type LearnSkill = 'arcana' | 'occultism' | 'religion';

export interface CodexSpell {
  name: string;
  rank: Rank;
  uuid: string;
  skills: LearnSkill[];
}

export const LEARN_DC: Record<Rank, number> = { 9: 42, 10: 47 };

/** Every spell in the Codex; a reader who learns them all masters it. */
export const SPELLS: Record<string, CodexSpell> = {
  'dimensional-excision': {
    name: 'Dimensional Excision',
    rank: 9,
    uuid: 'Compendium.pf2e.spells-srd.Item.MFPvs0ARxtThYPFq',
    skills: ['arcana', 'occultism', 'religion'],
  },
  phantasmagoria: {
    name: 'Phantasmagoria',
    rank: 9,
    uuid: 'Compendium.pf2e.spells-srd.Item.MJx7DmjsWYzDZ3a4',
    skills: ['arcana', 'occultism'],
  },
  'power-word-kill': {
    name: 'Power Word Kill',
    rank: 9,
    uuid: 'Compendium.pf2e.spells-srd.Item.m3lcOFm400lQCUps',
    skills: ['arcana'],
  },
  'the-hours-unbound': {
    name: 'The Hours Unbound',
    rank: 9,
    uuid: `Compendium.${ITEM_PACK}.Item.3XBb9RtCq9Wihewn`,
    skills: ['arcana', 'occultism'],
  },
  'freeze-time': {
    name: 'Freeze Time',
    rank: 10,
    uuid: 'Compendium.pf2e.spells-srd.Item.1dsahW4g1ggXtypx',
    skills: ['arcana', 'occultism'],
  },
  gate: {
    name: 'Gate',
    rank: 10,
    uuid: 'Compendium.pf2e.spells-srd.Item.U13bC0tNgrlHoeTK',
    skills: ['arcana', 'occultism', 'religion'],
  },
};

/** The roll options the Codex description's Learn checks carry, which the GM hook reads back. */
export function learnOptions(slug: string): string[] {
  return [OPTION, `${OPTION}-rank-${SPELLS[slug].rank}`, `${OPTION}-spell-${slug}`];
}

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
  slug: string;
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
  return { rank, slug, spell: SPELLS[slug]?.name ?? slug, outcome, reroll: !!context?.isReroll };
}

// A hero-point reroll deletes the first message and posts a new one; this remembers what the first
// one applied so the reroll can take it back. Rerolls follow within moments, so memory suffices.
const applied = new Map<string, { regard: number; items: string[]; learned?: string }>();

export function isMastered(learned: readonly string[]): boolean {
  return Object.keys(SPELLS).every((slug) => learned.includes(slug));
}

export function learnedBy(actor: Actor): string[] {
  return (actor.getFlag(MODULE_ID as never, LEARNED_FLAG as never) as string[] | undefined) ?? [];
}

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
  if (before.learned) {
    const learned = learnedBy(actor).filter((slug) => slug !== before.learned);
    await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, learned as never);
  }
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

/** Record a learned spell; on the sixth, the Codex awakens to its reader. Returns the effect it created, if any. */
async function recordLearned(actor: Actor, slug: string): Promise<{ learned?: string; items: string[] }> {
  const before = learnedBy(actor);
  if (before.includes(slug) || !(slug in SPELLS)) return { items: [] };
  const after = [...before, slug];
  await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, after as never);
  if (!isMastered(after)) return { learned: slug, items: [] };
  const created = await actor.createEmbeddedDocuments('Item', [await effectSource(AWAKENED_ID)] as never);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.learn.awakened`, { actor: actor.name ?? '' })}</p>`,
  });
  return { learned: slug, items: created.map((i) => i.id!) };
}

/** The GM marks a spell learned or unlearned by hand, for readers who learned it before the module tracked it. */
export async function setLearned(actor: Actor, slug: string, learned: boolean): Promise<void> {
  if (learned) {
    await recordLearned(actor, slug);
    return;
  }
  await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, learnedBy(actor).filter((s) => s !== slug) as never);
  const awakened = [...actor.items]
    .filter((i) => (i as unknown as { sourceId?: string }).sourceId?.endsWith(AWAKENED_ID))
    .map((i) => i.id!);
  if (awakened.length) await actor.deleteEmbeddedDocuments('Item', awakened);
}

async function apply(actor: Actor, learn: LearnRoll): Promise<void> {
  await markStudied();
  if (learn.reroll) await undo(actor);
  const mastered = isMastered(learnedBy(actor));
  const { regard: extra, items } = learn.outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  const learnedNow =
    learn.outcome === 'success' || learn.outcome === 'criticalSuccess' ? await recordLearned(actor, learn.slug) : { items: [] };
  // Study after mastery feeds the gaze nothing: the Codex already holds its reader.
  const cost = mastered ? 0 : LEARN_COST[learn.rank][learn.outcome] + extra;
  applied.set(actor.id!, { regard: cost, items: [...items, ...learnedNow.items], learned: learnedNow.learned });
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
