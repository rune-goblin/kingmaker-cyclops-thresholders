import { LEARNED_FLAG, MODULE_ID, OUTCOMES, type Outcome } from './constants';
import { addRegard, getRegard, markStudied } from './regard';
import { type SecondReading, studyCost, takeSecond } from './second';
import { effectSource, glimpse } from './glimpse';

const ITEM_PACK = `${MODULE_ID}.items`;
const OPTION = 'codex-learn';

export { OUTCOMES, type Outcome };
export type Rank = 9 | 10;

export const LEARN_COST: Record<Rank, Record<Outcome, number>> = {
  9: { criticalSuccess: 0, success: 1, failure: 2, criticalFailure: 3 },
  10: { criticalSuccess: 1, success: 2, failure: 2, criticalFailure: 3 },
};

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
    name: 'Temporal Fracture',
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
const applied = new Map<string, { regard: number; items: string[]; learned?: string; second: SecondReading | null }>();

export function isMastered(learned: readonly string[]): boolean {
  return Object.keys(SPELLS).every((slug) => learned.includes(slug));
}

export function learnedBy(actor: Actor): string[] {
  return (actor.getFlag(MODULE_ID as never, LEARNED_FLAG as never) as string[] | undefined) ?? [];
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

/** Takes back what the first roll applied and returns the Second reader's reading it spent, for the reroll to reuse. */
async function undo(actor: Actor): Promise<SecondReading | null> {
  const before = applied.get(actor.id!);
  if (!before) return null;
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
  return before.second;
}

/** Record a learned spell; on the sixth, the Codex awakens to its reader. Returns the effect it created, if any. */
const BOOK_FLAG = 'fromCodex';

export interface EntryView {
  id: string;
  prepared: string;
  tradition: string;
}

/** The spellbook a learned spell goes into: the reader's arcane prepared entry, else a prepared entry of another of the spell's traditions. */
export function spellbookFor(entries: EntryView[], traditions: readonly string[]): string | null {
  const books = entries.filter((e) => e.prepared === 'prepared' && traditions.includes(e.tradition));
  return (books.find((e) => e.tradition === 'arcane') ?? books[0])?.id ?? null;
}

interface ItemDoc {
  id: string;
  type: string;
  sourceId?: string | null;
  system: { prepared?: { value?: string }; tradition?: { value?: string }; location?: { value?: string | null } };
  getFlag(scope: string, key: string): unknown;
}

function itemsOf(actor: Actor): ItemDoc[] {
  return [...actor.items] as unknown as ItemDoc[];
}

/** Copy the learned spell, unmodified, from its compendium into the reader's spellbook. */
async function addToSpellbook(actor: Actor, slug: string): Promise<string[]> {
  const spell = SPELLS[slug];
  const doc = (await fromUuid(spell.uuid)) as { system: { traits: { traditions: string[] } } } | null;
  if (!doc) throw new Error(`${spell.uuid} missing`);
  const entries = itemsOf(actor)
    .filter((i) => i.type === 'spellcastingEntry')
    .map((i) => ({ id: i.id, prepared: i.system.prepared?.value ?? '', tradition: i.system.tradition?.value ?? '' }));
  const book = spellbookFor(entries, doc.system.traits.traditions);
  if (!book) {
    await ChatMessage.create({
      content: game.i18n.format(`${MODULE_ID}.learn.noSpellbook`, { actor: actor.name ?? '', spell: spell.name }),
      whisper: gmIds(),
    });
    return [];
  }
  if (itemsOf(actor).some((i) => i.type === 'spell' && i.sourceId === spell.uuid && i.system.location?.value === book)) return [];
  const source = game.items.fromCompendium(doc as never) as { system: { location?: unknown }; flags?: Record<string, unknown> };
  source.system.location = { value: book };
  source.flags = { ...source.flags, [MODULE_ID]: { [BOOK_FLAG]: slug } };
  const created = await actor.createEmbeddedDocuments('Item', [source] as never);
  return created.map((i) => i.id!);
}

async function recordLearned(actor: Actor, slug: string): Promise<{ learned?: string; items: string[] }> {
  const before = learnedBy(actor);
  if (before.includes(slug) || !(slug in SPELLS)) return { items: [] };
  const after = [...before, slug];
  await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, after as never);
  const book = await addToSpellbook(actor, slug);
  if (!isMastered(after)) return { learned: slug, items: book };
  const created = await actor.createEmbeddedDocuments('Item', [await effectSource(AWAKENED_ID)] as never);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.learn.awakened`, { actor: actor.name ?? '' })}</p>`,
  });
  return { learned: slug, items: [...book, ...created.map((i) => i.id!)] };
}

/** The GM marks a spell learned or unlearned by hand, for readers who learned it before the module tracked it. */
/** The GM marks a spell learned or unlearned by hand; a player learns only by rolling. */
export async function setLearned(actor: Actor, slug: string, learned: boolean): Promise<void> {
  if (!game.user.isGM) return;
  if (learned) {
    await recordLearned(actor, slug);
    return;
  }
  await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, learnedBy(actor).filter((s) => s !== slug) as never);
  const remove = itemsOf(actor)
    .filter((i) => i.sourceId?.endsWith(AWAKENED_ID) || i.getFlag(MODULE_ID, BOOK_FLAG) === slug)
    .map((i) => i.id);
  if (remove.length) await actor.deleteEmbeddedDocuments('Item', remove);
}

async function apply(actor: Actor, learn: LearnRoll): Promise<void> {
  await markStudied();
  const second = learn.reroll ? await undo(actor) : await takeSecond();
  const mastered = isMastered(learnedBy(actor));
  const { regard: extra, items } = learn.outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  const learnedNow =
    learn.outcome === 'success' || learn.outcome === 'criticalSuccess' ? await recordLearned(actor, learn.slug) : { items: [] };
  // Study after mastery feeds the gaze nothing: the Codex already holds its reader.
  const cost = mastered ? 0 : studyCost(LEARN_COST[learn.rank][learn.outcome], second) + extra;
  applied.set(actor.id!, { regard: cost, items: [...items, ...learnedNow.items], learned: learnedNow.learned, second });
  await addRegard(cost);
  const change = second?.change ?? 0;
  const note =
    change && !mastered
      ? ` ${game.i18n.format(`${MODULE_ID}.learn.second`, { reader: second!.reader, change: change > 0 ? `+${change}` : String(change) })}`
      : '';
  await ChatMessage.create({
    content: `${game.i18n.format(`${MODULE_ID}.learn.result`, {
      actor: actor.name ?? '',
      spell: learn.spell,
      rank: String(learn.rank),
      outcome: game.i18n.localize(`${MODULE_ID}.learn.outcomes.${learn.outcome}`),
      cost: String(cost),
      regard: String(getRegard()),
    })}${note}`,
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
