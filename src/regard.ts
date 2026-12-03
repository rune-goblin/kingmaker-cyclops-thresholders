import { LEARNED_FLAG, MODULE_ID } from './constants';
import { CODEX_ID } from './treasure';

const ITEM_PACK = `${MODULE_ID}.items`;
export const SETTING = 'regard';
const GATE_SETTING = 'gate';
const ASSETS = `modules/${MODULE_ID}/assets`;

export const CODEX_SLUG = 'codex-of-the-coterminous-gate';
export const OMEN_SLUG = 'effect-beyond-the-spheres';
export const COUNTER_SLUG = 'effect-regard-of-the-gate';
const OMEN_ID = 'qLm3Vx8RtNw2KpZa';
const COUNTER_ID = 'Hc7YgT4eWb9JsUdF';
const CODEX_UUID = `Compendium.${ITEM_PACK}.Item.${CODEX_ID}`;

export const MAX_REGARD = 20;

/** Fired on the GM's client with (before, after, options) whenever Regard changes. */
export const REGARD_HOOK = `${MODULE_ID}.regardChanged`;

export function regardIcon(regard: number): string {
  return `${ASSETS}/icons/regard/regard-${String(clampRegard(regard)).padStart(2, '0')}.webp`;
}

const ACTOR_PACK = `${MODULE_ID}.actors`;
const OMENS_PAGE = `Compendium.${MODULE_ID}.gm-guide.JournalEntry.cdxGmGuide000001.JournalEntryPage.cdxGuidePage0004`;
const REGARD_PAGE = `Compendium.${MODULE_ID}.journal.JournalEntry.1XCWSB4TCgbvQu3R.JournalEntryPage.cdxRegardPage001`;

/** Each omen starts at its threshold and lasts until the next. An encounter lists the module actors it brings. */
export const OMENS: readonly {
  at: number;
  key: string;
  img: string;
  encounter?: readonly string[];
}[] = [
  { at: 0, key: 'stirring', img: `${ASSETS}/icons/regard/regard-00.webp` },
  {
    at: 1,
    key: 'quiet',
    img: 'icons/magic/perception/eye-tendrils-web-purple.webp',
  },
  { at: 5, key: 'glance', img: `${ASSETS}/tokens/unspooled-hours.webp` },
  {
    at: 10,
    key: 'heralds',
    img: `${ASSETS}/tokens/unbound-reader.webp`,
    // The Unbound Reader, the Threshold Warden and the Unspooled Hours.
    encounter: ['P4cAGDkQdl3sHx33', '1ZSlTAdT708g73gV', 'DyehX1VeIYFA1byI'],
  },
  { at: 15, key: 'thinning', img: `${ASSETS}/tokens/threshold-warden.webp` },
  {
    at: 20,
    key: 'rift',
    img: `${ASSETS}/tokens/iridescent-herald.webp`,
    // The Waycarver, and the Codex itself fighting back as the rift opens.
    encounter: ['ktwGioTilMQNi8CB', 'cdxAwknHzrd16Tnt'],
  },
];

/** The encounter omens Regard rose into, in order; falling back below an omen brings nothing. */
export function risenEncounters(before: number, after: number): (typeof OMENS)[number][] {
  return OMENS.filter((o) => o.encounter && o.at > before && o.at <= after);
}

export function omenIndex(regard: number): number {
  let index = 0;
  OMENS.forEach((o, i) => {
    if (regard >= o.at) index = i;
  });
  return index;
}

export function clampRegard(value: number): number {
  return Math.min(MAX_REGARD, Math.max(0, Math.round(value)));
}

export interface Omen {
  name: string;
  img: string;
  text: string;
  /** GM notes on both effects; PF2e hides them from players. */
  gm: string;
  counter: string;
  counterText: string;
  /** The crystal eye holding one bead per point of Regard. */
  counterImg: string;
}

interface Effect {
  id: string;
  name: string;
  img: string;
}

export interface Holder {
  id: string;
  /** Party members receive the effects; the party's stash only counts as carrying. */
  member: boolean;
  carries: boolean;
  /** Learned at least one of the Codex's spells. */
  studied: boolean;
  /** `icon`: the omen still shows on the token, beside the counter that already does. */
  omens: (Effect & { text: string; gm: string; icon?: boolean })[];
  /** Hidden: a counter from before players could see the Regard. */
  counters: (Effect & {
    value: number;
    text: string;
    gm: string;
    hidden?: boolean;
  })[];
}

export interface ActorPlan {
  actor: string;
  create: ('omen' | 'counter')[];
  update: Record<string, unknown>[];
  delete: string[];
}

/**
 * Sealed: nobody has studied the Codex yet. Studied: the gaze rests on the party whether or not it
 * still holds the book. Closed: the Codex burned and the rift sealed for good.
 */
export type Gate = 'sealed' | 'studied' | 'closed';

/**
 * The reader is the member who holds the Codex, or, while no member holds it, every member who has studied it.
 * What each actor needs so that every member sees the Regard and only the reader bears the omen.
 */
export function planRegard(holders: Holder[], regard: number, omen: Omen, gate: Gate = 'sealed'): ActorPlan[] {
  const present = gate !== 'closed' && (gate === 'studied' || holders.some((h) => h.carries));
  const holding = holders.some((h) => h.member && h.carries);
  const isReader = (h: Holder) => (holding ? h.carries : h.studied);
  const plans: ActorPlan[] = [];
  for (const h of holders) {
    const plan: ActorPlan = { actor: h.id, create: [], update: [], delete: [] };
    const sees = present && h.member;
    const bears = sees && isReader(h);
    const [firstOmen, ...extraOmens] = h.omens;
    const [firstCounter, ...extraCounters] = h.counters;
    plan.delete.push(...extraOmens.map((e) => e.id), ...extraCounters.map((e) => e.id));

    if (!bears) {
      if (firstOmen) plan.delete.push(firstOmen.id);
    } else if (!firstOmen) plan.create.push('omen');
    else if (
      firstOmen.name !== omen.name ||
      firstOmen.img !== omen.img ||
      firstOmen.text !== omen.text ||
      firstOmen.gm !== omen.gm ||
      firstOmen.icon
    ) {
      plan.update.push({
        _id: firstOmen.id,
        name: omen.name,
        img: omen.img,
        'system.description.value': omen.text,
        'system.description.gm': omen.gm,
        'system.tokenIcon.show': false,
      });
    }

    if (!sees) {
      if (firstCounter) plan.delete.push(firstCounter.id);
    } else if (!firstCounter) plan.create.push('counter');
    else if (
      firstCounter.value !== regard ||
      firstCounter.name !== omen.counter ||
      firstCounter.img !== omen.counterImg ||
      firstCounter.text !== omen.counterText ||
      firstCounter.gm !== omen.gm ||
      firstCounter.hidden
    ) {
      plan.update.push({
        _id: firstCounter.id,
        name: omen.counter,
        img: omen.counterImg,
        'system.description.value': omen.counterText,
        'system.description.gm': omen.gm,
        'system.badge.value': regard,
        'system.unidentified': false,
      });
    }
    if (plan.create.length || plan.update.length || plan.delete.length) plans.push(plan);
  }
  return plans;
}

export interface ItemView {
  id: string;
  name: string;
  img: string;
  slug?: string | null;
  sourceId?: string | null;
  system: {
    slug?: string | null;
    badge?: { value?: number } | null;
    description?: { value?: string; gm?: string };
    unidentified?: boolean;
    tokenIcon?: { show?: boolean };
  };
}

function slugOf(item: ItemView): string | null | undefined {
  return item.slug ?? item.system.slug;
}

export function isCodex(item: ItemView): boolean {
  return slugOf(item) === CODEX_SLUG || item.sourceId === CODEX_UUID;
}

export function holdsCodex(actor: Actor): boolean {
  return ([...actor.items] as unknown as ItemView[]).some(isCodex);
}

function isTracker(item: ItemView): boolean {
  const slug = slugOf(item);
  return slug === OMEN_SLUG || slug === COUNTER_SLUG;
}

export function getGate(): Gate {
  const gate = game.settings.get(MODULE_ID as never, GATE_SETTING as never) as unknown;
  return gate === 'studied' || gate === 'closed' ? gate : 'sealed';
}

export function getRegard(): number {
  return clampRegard(Number(game.settings.get(MODULE_ID as never, SETTING as never)) || 0);
}

function guideLink(): string {
  return `<p>@UUID[${OMENS_PAGE}]{${game.i18n.localize(`${MODULE_ID}.regard.guide`)}}</p>`;
}

function playerLink(): string {
  return `<p>@UUID[${REGARD_PAGE}]{${game.i18n.localize(`${MODULE_ID}.regard.playerGuide`)}}</p>`;
}

function omenFor(regard: number): Omen {
  const { key, img } = OMENS[omenIndex(regard)];
  const name = game.i18n.localize(`${MODULE_ID}.regard.omens.${key}.name`);
  return {
    name,
    img,
    text: game.i18n.localize(`${MODULE_ID}.regard.omens.${key}.text`) + playerLink(),
    gm: guideLink(),
    counter: game.i18n.format(`${MODULE_ID}.regard.counter`, { omen: name }),
    counterText: game.i18n.localize(`${MODULE_ID}.regard.counterText`) + playerLink(),
    counterImg: regardIcon(regard),
  };
}

export function partyActors(): { actor: Actor; member: boolean }[] {
  const party = (game.actors as unknown as { party: (Actor & { members: Actor[] }) | null }).party;
  if (!party) {
    return game.actors
      .filter((a) => a.type === 'character' && a.hasPlayerOwner)
      .map((actor) => ({ actor, member: true }));
  }
  return [...party.members.map((actor) => ({ actor, member: true })), { actor: party, member: false }];
}

function holderOf(actor: Actor, member: boolean): Holder {
  const items = [...actor.items] as unknown as ItemView[];
  const effect = (i: ItemView) => ({ id: i.id, name: i.name, img: i.img });
  return {
    id: actor.id!,
    member,
    carries: items.some(isCodex),
    studied: ((actor.getFlag(MODULE_ID as never, LEARNED_FLAG as never) as string[] | undefined)?.length ?? 0) > 0,
    omens: items
      .filter((i) => slugOf(i) === OMEN_SLUG)
      .map((i) => ({
        ...effect(i),
        text: i.system.description?.value ?? '',
        gm: i.system.description?.gm ?? '',
        icon: !!i.system.tokenIcon?.show,
      })),
    counters: items
      .filter((i) => slugOf(i) === COUNTER_SLUG)
      .map((i) => ({
        ...effect(i),
        value: i.system.badge?.value ?? 0,
        text: i.system.description?.value ?? '',
        gm: i.system.description?.gm ?? '',
        hidden: !!i.system.unidentified,
      })),
  };
}

async function effectSource(id: string): Promise<Record<string, unknown>> {
  const pack = game.packs.get(ITEM_PACK);
  const doc = await pack?.getDocument(id);
  if (!doc) throw new Error(`${ITEM_PACK}.${id} missing`);
  return game.items.fromCompendium(doc as never) as Record<string, unknown>;
}

async function sync(): Promise<void> {
  const regard = getRegard();
  const omen = omenFor(regard);
  const actors = partyActors();
  const plans = planRegard(
    actors.map(({ actor, member }) => holderOf(actor, member)),
    regard,
    omen,
    getGate(),
  );
  if (!plans.length) return;

  const sources = {
    omen: await effectSource(OMEN_ID),
    counter: await effectSource(COUNTER_ID),
  };
  const create = {
    omen: () =>
      foundry.utils.mergeObject(foundry.utils.deepClone(sources.omen), {
        name: omen.name,
        img: omen.img,
        system: { description: { value: omen.text, gm: omen.gm } },
      }),
    counter: () =>
      foundry.utils.mergeObject(foundry.utils.deepClone(sources.counter), {
        name: omen.counter,
        img: omen.counterImg,
        system: {
          description: { value: omen.counterText, gm: omen.gm },
          badge: { value: regard },
        },
      }),
  };
  for (const plan of plans) {
    const actor = game.actors.get(plan.actor);
    if (!actor) continue;
    if (plan.delete.length) await actor.deleteEmbeddedDocuments('Item', plan.delete);
    if (plan.update.length) await actor.updateEmbeddedDocuments('Item', plan.update as never);
    if (plan.create.length) await actor.createEmbeddedDocuments('Item', plan.create.map((k) => create[k]()) as never);
  }
}

let running: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;

// Item hooks fire once per change, and moving the Codex fires a create and a delete; one pass
// after the burst settles keeps the effects from being created twice.
function scheduleSync(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    running = running.then(sync).catch((error: unknown) => console.error(`${MODULE_ID} | Regard sync failed`, error));
  }, 150);
}

function isActiveGM(): boolean {
  return !!game.users.activeGM?.isSelf;
}

/** Sync at once, after any sync already under way, so a caller can read the effects it leaves. */
function syncNow(): Promise<void> {
  clearTimeout(timer);
  running = running.then(sync).catch((error: unknown) => console.error(`${MODULE_ID} | Regard sync failed`, error));
  return running;
}

/** Links to the omen each reader now bears, so the GM opens the effect itself; the bare name when nobody bears it. */
function omenLinks(name: string): string {
  const borne = partyActors()
    .filter((p) => p.member)
    .flatMap(({ actor }) =>
      ([...actor.items] as unknown as (ItemView & { uuid: string })[]).filter((i) => slugOf(i) === OMEN_SLUG).map((i) => ({ actor, item: i })),
    );
  if (!borne.length) return name;
  return borne.map(({ actor, item }) => `@UUID[${item.uuid}]{${borne.length > 1 ? `${name}: ${actor.name}` : name}}`).join(', ');
}

export interface RegardOptions {
  /** The one encounter omen this change brings, skipping any others it passes. */
  only?: string;
}

export async function setRegard(value: number, options: RegardOptions = {}): Promise<void> {
  const before = getRegard();
  const after = clampRegard(value);
  if (after === before) return;
  await game.settings.set(MODULE_ID as never, SETTING as never, after as never);
  if (omenIndex(after) !== omenIndex(before)) {
    const omen = omenFor(after);
    if (isActiveGM()) await syncNow();
    await ChatMessage.create({
      content: [`<p>${game.i18n.format(`${MODULE_ID}.regard.reached`, { regard: String(after), omen: omenLinks(omen.name) })}</p>`, guideLink()].join(''),
      whisper: game.users.filter((u) => u.isGM).map((u) => u.id!),
    });
  }
  Hooks.callAll(REGARD_HOOK, before, after, options);
}

/** The Codex burns only in the open rift. */
export function canBurn(regard: number, gate: Gate): boolean {
  return gate !== 'closed' && regard >= MAX_REGARD;
}

export function encounterLinks(ids: readonly string[]): string {
  return ids.map((id) => `@UUID[Compendium.${ACTOR_PACK}.Actor.${id}]`).join(' ');
}

export function addRegard(amount: number): Promise<void> {
  return setRegard(getRegard() + amount);
}

/** The first study fixes the gaze on the party, so getting rid of the book no longer lifts it. */
export async function markStudied(): Promise<void> {
  if (getGate() !== 'sealed') return;
  await game.settings.set(MODULE_ID as never, GATE_SETTING as never, 'studied' as never);
}

/** The Codex burned in the open rift: the rift seals, the Waycarver goes back with it, Regard ends and every copy is gone. */
export async function burnCodex(): Promise<void> {
  const t = (key: string) => game.i18n.localize(`${MODULE_ID}.regard.burn.${key}`);
  if (!canBurn(getRegard(), getGate())) {
    ui.notifications.warn(t('shut'));
    return;
  }
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: t('title') },
    content: `<p>${t('content')}</p>`,
    rejectClose: false,
  });
  if (!confirmed) return;

  await game.settings.set(MODULE_ID as never, SETTING as never, 0 as never);
  await game.settings.set(MODULE_ID as never, GATE_SETTING as never, 'closed' as never);
  for (const { actor } of partyActors()) {
    const copies = ([...actor.items] as unknown as ItemView[]).filter(isCodex).map((i) => i.id);
    if (copies.length) await actor.deleteEmbeddedDocuments('Item', copies);
  }
  await ChatMessage.create({ content: `<p>${t('chat')}</p>` });
}

function onItemChange(item: ItemView & { parent?: unknown }): void {
  if (!isActiveGM() || !(item.parent instanceof Actor)) return;
  if (isCodex(item) || isTracker(item)) scheduleSync();
}

/** The effects panel lists every effect; the counter already shows the omen's eye there, so the omen stays on the sheet. */
function hideOmenInPanel(_app: unknown, html: HTMLElement): void {
  for (const el of html.querySelectorAll<HTMLElement>('.effect-item[data-item-uuid]')) {
    const item = fromUuidSync(el.dataset.itemUuid!) as ItemView | null;
    if (item && slugOf(item) === OMEN_SLUG) el.remove();
  }
}

export function registerRegard(): void {
  Hooks.on('renderEffectsPanel', hideOmenInPanel as never);
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, SETTING as never, {
      name: `${MODULE_ID}.regard.setting`,
      scope: 'world',
      config: false,
      type: Number,
      default: 0,
      onChange: () => {
        if (isActiveGM()) scheduleSync();
      },
    } as never);
    game.settings.register(MODULE_ID as never, GATE_SETTING as never, {
      name: `${MODULE_ID}.regard.gate`,
      scope: 'world',
      config: false,
      type: String,
      default: 'sealed',
      onChange: () => {
        if (isActiveGM()) scheduleSync();
      },
    } as never);
  });

  Hooks.once('ready', () => {
    if (isActiveGM()) scheduleSync();
  });

  Hooks.on('createItem', onItemChange as never);
  Hooks.on('deleteItem', onItemChange as never);
  Hooks.on('updateItem', ((
    item: ItemView & { parent?: unknown },
    changes: { system?: { badge?: { value?: number } } },
    _options: unknown,
    userId: string,
  ) => {
    if (!isActiveGM()) return;
    const value = changes.system?.badge?.value;
    // Players see the counter on their own sheets; only a GM's click moves the Regard, and the sync resets theirs.
    if (slugOf(item) === COUNTER_SLUG && typeof value === 'number' && game.users.get(userId)?.isGM) void setRegard(value);
    onItemChange(item);
  }) as never);
  Hooks.on('updateActor', ((actor: Actor) => {
    if (isActiveGM() && actor.type === 'party') scheduleSync();
  }) as never);
}
