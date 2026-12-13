import { LEARNED_FLAG, MASTER_FLAG, MODULE_ID, OUTCOMES, type Outcome, TRIES_FLAG, WATCHER_DC } from './constants';
import { MAX_REGARD, addRegard, getRegard, markStudied, setRegard } from './regard';
import { type SecondReading, studyCost, takeSecond } from './second';
import { effectSource, glimpse } from './glimpse';

const ITEM_PACK = `${MODULE_ID}.items`;
const OPTION = 'codex-learn';
export const LEARN_ACTION = 'action:learn-a-spell';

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

/** Learn a Spell's material price by rank, and the share of it each degree of success expends. */
export const LEARN_PRICE: Record<Rank, number> = { 9: 1500, 10: 7000 };
const MATERIALS: Record<Outcome, number> = { criticalSuccess: 0.5, success: 1, failure: 0, criticalFailure: 0.5 };

export function materialCost(rank: Rank, outcome: Outcome): number {
  return LEARN_PRICE[rank] * MATERIALS[outcome];
}

/**
 * A failed reader may retry at once at a higher DC (Obsessive Reading), spending another hour per rank and ending
 * fatigued; failing that too, they wait a week. The writhing ink is harder to follow, but never lets go for long.
 */
export const RETRY_STEP = 2;
export const MAX_FAILS = 2;
export const RETRY_WAIT = 7 * 86_400;

/** A reader's failures at one spell, with the level they were and the world time when they last failed. */
export interface Tries {
  fails: number;
  level: number;
  at?: number;
}

/** Failures that still count: a week of world time or a new level clears them. */
export function failsAt(tries: Tries | undefined, level: number, now: number): number {
  if (!tries || level > tries.level || now >= (tries.at ?? 0) + RETRY_WAIT) return 0;
  return tries.fails;
}

/** Seconds of world time until a reader who failed twice may try the spell again; 0 when they may now. */
export function waitAt(tries: Tries | undefined, level: number, now: number): number {
  return failsAt(tries, level, now) >= MAX_FAILS ? (tries!.at ?? 0) + RETRY_WAIT - now : 0;
}

/** Every spell in the Codex; a reader who learns them all calls the Waycarver, and masters the Codex by defeating it. */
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

/**
 * The roll options the Codex description's Learn checks carry, which the GM hook reads back. pf2e keys
 * Learn a Spell bonuses and degree adjustments (Endless Grimoire, Magical Shorthand) on the action option.
 */
export function learnOptions(slug: string): string[] {
  return [LEARN_ACTION, OPTION, `${OPTION}-rank-${SPELLS[slug].rank}`, `${OPTION}-spell-${slug}`];
}

export function learnDC(slug: string, fails: number): number {
  return LEARN_DC[SPELLS[slug].rank] + (fails > 0 ? RETRY_STEP : 0);
}

/** The spell and skill of a Learn check link, read from the roll options it carries. */
export function readLearnLink(check: string | undefined, options: readonly string[]): { slug: string; skill: LearnSkill } | null {
  if (!options.includes(OPTION)) return null;
  const slug = options.find((o) => o.startsWith(`${OPTION}-spell-`))?.slice(`${OPTION}-spell-`.length) ?? '';
  const skill = SPELLS[slug]?.skills.find((s) => s === check);
  return skill ? { slug, skill } : null;
}

/** The inline Learn check the Codex description and the retry card both carry. */
export function learnCheck(slug: string, skill: LearnSkill, dc: number, name: string, label: string): string {
  return `@Check[${skill}|dc:${dc}|name:${name}|overrideTraits:concentrate,exploration|options:${learnOptions(slug).join(',')}]{${label}}`;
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
const applied = new Map<
  string,
  { regard: number; items: string[]; learned?: string; tried?: string; retry?: string; second: SecondReading | null }
>();

export function learnedAll(learned: readonly string[]): boolean {
  return Object.keys(SPELLS).every((slug) => learned.includes(slug));
}

export function isMaster(actor: Actor): boolean {
  return actor.getFlag(MODULE_ID as never, MASTER_FLAG as never) === true;
}

async function awaken(actor: Actor): Promise<void> {
  await actor.setFlag(MODULE_ID as never, MASTER_FLAG as never, true as never);
  if (!itemsOf(actor).some((i) => i.sourceId?.endsWith(AWAKENED_ID))) {
    await actor.createEmbeddedDocuments('Item', [await effectSource(AWAKENED_ID)] as never);
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.learn.awakened`, { actor: actor.name ?? '' })}</p>`,
  });
}

/** A reader who learned every spell and then slew the Waycarver: the Codex awakens to them. */
export async function crown(actor: Actor): Promise<void> {
  if (isMaster(actor) || !learnedAll(learnedBy(actor))) return;
  await awaken(actor);
}

/** A fresh Codex Awakened effect re-grants every power action, linked to it so revoking mastery still removes them. */
export async function renewAwakening(actor: Actor): Promise<void> {
  const awakened = itemsOf(actor)
    .filter((i) => i.sourceId?.endsWith(AWAKENED_ID))
    .map((i) => i.id);
  if (awakened.length) await actor.deleteEmbeddedDocuments('Item', awakened);
  await actor.createEmbeddedDocuments('Item', [await effectSource(AWAKENED_ID)] as never);
}

/** The GM grants or revokes mastery by hand, for readers who mastered the Codex before the module tracked it. */
export async function setMastery(actor: Actor, master: boolean): Promise<void> {
  if (!game.user.isGM || master === isMaster(actor)) return;
  if (master) return awaken(actor);
  await actor.unsetFlag(MODULE_ID as never, MASTER_FLAG as never);
  const awakened = itemsOf(actor)
    .filter((i) => i.sourceId?.endsWith(AWAKENED_ID))
    .map((i) => i.id);
  if (awakened.length) await actor.deleteEmbeddedDocuments('Item', awakened);
}

export function learnedBy(actor: Actor): string[] {
  return (actor.getFlag(MODULE_ID as never, LEARNED_FLAG as never) as string[] | undefined) ?? [];
}

function levelOf(actor: Actor): number {
  return (actor as unknown as { level?: number }).level ?? 0;
}

function triesBy(actor: Actor): Record<string, Tries> {
  return (actor.getFlag(MODULE_ID as never, TRIES_FLAG as never) as Record<string, Tries> | undefined) ?? {};
}

export function failsOf(actor: Actor, slug: string): number {
  return failsAt(triesBy(actor)[slug], levelOf(actor), game.time.worldTime);
}

export function waitOf(actor: Actor, slug: string): number {
  return waitAt(triesBy(actor)[slug], levelOf(actor), game.time.worldTime);
}

async function addFail(actor: Actor, slug: string, change: number): Promise<number> {
  const fails = Math.max(0, failsOf(actor, slug) + change);
  const tries: Tries = { fails, level: levelOf(actor), at: game.time.worldTime };
  await actor.setFlag(MODULE_ID as never, TRIES_FLAG as never, { ...triesBy(actor), [slug]: tries } as never);
  return fails;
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
  if (before.tried) await addFail(actor, before.tried, -1);
  if (before.retry) await game.messages.get(before.retry)?.delete();
  await ChatMessage.create({
    content: game.i18n.format(`${MODULE_ID}.learn.reroll`, { actor: actor.name ?? '' }),
    whisper: gmIds(),
  });
  return before.second;
}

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
  if (learnedAll(after)) await callWaycarver(actor);
  return { learned: slug, items: book };
}

/** The last page read opens the rift: a Waycarver steps through to test the reader, and any Heralds it passes stay away. */
async function callWaycarver(actor: Actor): Promise<void> {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.learn.claimed`, { actor: actor.name ?? '' })}</p>`,
  });
  await setRegard(MAX_REGARD, { only: 'rift' });
}

/** The GM marks a spell learned or unlearned by hand; a player learns only by rolling. */
export async function setLearned(actor: Actor, slug: string, learned: boolean): Promise<void> {
  if (!game.user.isGM) return;
  if (learned) {
    await recordLearned(actor, slug);
    return;
  }
  await actor.setFlag(MODULE_ID as never, LEARNED_FLAG as never, learnedBy(actor).filter((s) => s !== slug) as never);
  await setMastery(actor, false);
  const remove = itemsOf(actor)
    .filter((i) => i.getFlag(MODULE_ID, BOOK_FLAG) === slug)
    .map((i) => i.id);
  if (remove.length) await actor.deleteEmbeddedDocuments('Item', remove);
}

/** The Will save a failed reader makes to set the Codex down; it carries no Watcher option, so the cover ignores it. */
export function compulsionCheck(name: string): string {
  return `@Check[will|dc:${WATCHER_DC}|name:${name}|traits:mental]`;
}

/** The Codex won't let a failed reader put it down: post one harder Learn check for the same spell. */
async function compel(actor: Actor, slug: string): Promise<string | undefined> {
  const spell = SPELLS[slug];
  const dc = learnDC(slug, failsOf(actor, slug));
  const name = game.i18n.localize(`${MODULE_ID}.learn.action`);
  const checks = spell.skills.map((skill) => learnCheck(slug, skill, dc, name, game.i18n.localize(CONFIG.PF2E.skills[skill].label)));
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: [
      `<h3>${game.i18n.format(`${MODULE_ID}.codex.learnLabel`, { spell: spell.name })}</h3>`,
      `<p>${game.i18n.localize(`${MODULE_ID}.learn.retry`)}</p>`,
      `<p>${game.i18n.format(`${MODULE_ID}.learn.compulsion`, {
        check: compulsionCheck(game.i18n.localize(`${MODULE_ID}.learn.compulsionName`)),
        step: String(RETRY_STEP),
      })}</p>`,
      `<p>${checks.join(' ')}</p>`,
      `<p><em>${game.i18n.format(`${MODULE_ID}.learn.retryCost`, { hours: String(spell.rank) })}</em></p>`,
    ].join(''),
  });
  return message?.id ?? undefined;
}

async function exhaust(actor: Actor, slug: string): Promise<string | undefined> {
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.learn.spent`, { actor: actor.name ?? '', spell: SPELLS[slug].name })}</p>`,
  });
  return message?.id ?? undefined;
}

async function apply(actor: Actor, learn: LearnRoll): Promise<void> {
  await markStudied();
  const second = learn.reroll ? await undo(actor) : await takeSecond();
  const finished = learnedAll(learnedBy(actor));
  const { regard: extra, items } = learn.outcome === 'criticalFailure' ? await glimpse(actor) : { regard: 0, items: [] };
  const learnedNow =
    learn.outcome === 'success' || learn.outcome === 'criticalSuccess' ? await recordLearned(actor, learn.slug) : { items: [] };
  const obsessive = learn.slug in SPELLS && failsOf(actor, learn.slug) === 1;
  // Fatigued has no value, so a hero-point reroll of the same retry leaves it as it is.
  if (obsessive) await (actor as unknown as { increaseCondition(slug: string): Promise<unknown> }).increaseCondition('fatigued');
  // A reader with nothing left to learn feeds the gaze nothing by studying.
  const cost = finished ? 0 : studyCost(LEARN_COST[learn.rank][learn.outcome], second) + extra;
  const failed = learn.outcome === 'failure' || learn.outcome === 'criticalFailure';
  const tried =
    failed && learn.slug in SPELLS && !learnedBy(actor).includes(learn.slug) && failsOf(actor, learn.slug) < MAX_FAILS
      ? learn.slug
      : undefined;
  const fails = tried ? await addFail(actor, tried, 1) : 0;
  const retry = tried ? await (fails < MAX_FAILS ? compel(actor, tried) : exhaust(actor, tried)) : undefined;
  applied.set(actor.id!, { regard: cost, items: [...items, ...learnedNow.items], learned: learnedNow.learned, tried, retry, second });
  await addRegard(cost);
  const change = second?.change ?? 0;
  const note = [
    change && !finished
      ? game.i18n.format(`${MODULE_ID}.learn.second`, { reader: second!.reader, change: change > 0 ? `+${change}` : String(change) })
      : '',
    obsessive ? game.i18n.format(`${MODULE_ID}.learn.obsessive`, { actor: actor.name ?? '' }) : '',
  ]
    .filter(Boolean)
    .map((text) => ` ${text}`)
    .join('');
  await ChatMessage.create({
    content: `${game.i18n.format(`${MODULE_ID}.learn.result`, {
      actor: actor.name ?? '',
      spell: learn.spell,
      rank: String(learn.rank),
      outcome: game.i18n.localize(`${MODULE_ID}.learn.outcomes.${learn.outcome}`),
      gp: materialCost(learn.rank, learn.outcome).toLocaleString(game.i18n.lang),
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
