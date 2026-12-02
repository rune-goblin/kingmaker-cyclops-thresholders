import { MODULE_ID } from './constants';
import { SPELLS, isMaster, renewAwakening } from './learn';
import { addRegard, getRegard, holdsCodex } from './regard';
import { isTeleportCast } from './thinning';

const ITEM_PACK = `${MODULE_ID}.items`;
const USED_FLAG = 'codexUsed';
const ENTRY_FLAG = 'openPage';
const SPENT_FLAG = 'pageSpent';
const LEAN_ID = 'cdxLeanDoorEfct1';
const CODEX_IMG = `modules/${MODULE_ID}/assets/icons/codex-of-the-coterminous-gate.webp`;

export const POWERS = ['openPage', 'lean', 'passage'] as const;
export type Power = (typeof POWERS)[number];

export const POWER_COST: Record<Power, number> = { openPage: 2, lean: 1, passage: 1 };

/** The slugs of the action items the Codex Awakened effect grants, one per power. */
export const POWER_SLUG: Record<Power, string> = {
  openPage: 'codex-the-open-page',
  lean: 'codex-lean-through-the-door',
  passage: 'codex-readers-passage',
};

export function powerOfSlug(slug: string | null | undefined): Power | null {
  return POWERS.find((p) => POWER_SLUG[p] === slug) ?? null;
}

interface EntryView {
  prepared: string;
  slots?: Record<string, { max?: number } | undefined>;
}

const SLOTLESS = ['innate', 'focus', 'items', 'ritual'];

/** The highest spell rank the reader has a slot for; a reader can only open the Codex to a spell they could cast. */
export function castableRank(entries: EntryView[]): number {
  let rank = 0;
  for (const entry of entries) {
    if (SLOTLESS.includes(entry.prepared)) continue;
    for (const [key, slot] of Object.entries(entry.slots ?? {})) {
      const n = Number(key.replace('slot', ''));
      if (n > rank && (slot?.max ?? 0) > 0) rank = n;
    }
  }
  return rank;
}

interface ItemDoc {
  id: string;
  type: string;
  name: string;
  system: Record<string, unknown> & { location?: { value?: string | null }; prepared?: { value?: string }; slots?: EntryView['slots'] };
  getFlag(scope: string, key: string): unknown;
}

function itemsOf(actor: Actor): ItemDoc[] {
  return [...actor.items] as unknown as ItemDoc[];
}

export function readerRank(actor: Actor): number {
  const entries = itemsOf(actor)
    .filter((i) => i.type === 'spellcastingEntry')
    .map((i) => ({ prepared: i.system.prepared?.value ?? '', slots: i.system.slots }));
  return castableRank(entries);
}

export function usedPowers(actor: Actor): Power[] {
  const used = (actor.getFlag(MODULE_ID as never, USED_FLAG as never) as Power[] | undefined) ?? [];
  return used.filter((p) => POWERS.includes(p));
}

export function isAwakened(actor: Actor): boolean {
  return isMaster(actor);
}

export function canUsePower(actor: Actor, power: Power): boolean {
  return isMaster(actor) && holdsCodex(actor) && !usedPowers(actor).includes(power);
}

function powerItem(actor: Actor, power: Power): (ItemDoc & { update(data: object): Promise<unknown> }) | undefined {
  return itemsOf(actor).find((i) => i.type === 'action' && i.system.slug === POWER_SLUG[power]) as never;
}

/** Mirrors the power's daily use onto its action item, so the sheet's frequency pips match the Codex window. */
export async function setPowerUses(actor: Actor, power: Power, value: 0 | 1): Promise<void> {
  const item = powerItem(actor, power);
  const frequency = item?.system.frequency as { value?: number } | null | undefined;
  if (item && frequency && frequency.value !== value) await item.update({ 'system.frequency.value': value });
}

function openPageEntry(actor: Actor): ItemDoc | undefined {
  return itemsOf(actor).find((i) => i.type === 'spellcastingEntry' && i.getFlag(MODULE_ID, ENTRY_FLAG));
}

/** The Codex spell the reader opened the book to at their last daily preparations. */
export function openPageSpell(actor: Actor): string | null {
  const entry = openPageEntry(actor);
  if (!entry) return null;
  return (
    itemsOf(actor).find((i) => i.type === 'spell' && i.system.location?.value === entry.id && !i.getFlag(MODULE_ID, SPENT_FLAG))
      ?.name ?? null
  );
}

async function markUsed(actor: Actor, power: Power): Promise<void> {
  const used = usedPowers(actor);
  if (!used.includes(power)) await actor.setFlag(MODULE_ID as never, USED_FLAG as never, [...used, power] as never);
  await setPowerUses(actor, power, 0);
}

// Players can't change world settings, so a power announces itself in chat and the GM's client adds the Regard.
async function announce(actor: Actor, power: Power, data: Record<string, string> = {}): Promise<void> {
  await markUsed(actor, power);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`${MODULE_ID}.codex.${power}.chat`, { actor: actor.name ?? '', ...data })}</p>`,
    flags: { [MODULE_ID]: { power } },
  });
}

async function packSource(id: string): Promise<Record<string, unknown>> {
  const doc = await game.packs.get(ITEM_PACK)?.getDocument(id);
  if (!doc) throw new Error(`${ITEM_PACK}.${id} missing`);
  return game.items.fromCompendium(doc as never) as Record<string, unknown>;
}

/** The Open Page: the spell joins a once-per-day innate entry, emptied again at the next daily preparations. */
export async function openPage(actor: Actor, slug: string): Promise<void> {
  const spell = SPELLS[slug];
  if (!spell) return;
  let entry = openPageEntry(actor);
  if (!entry) {
    const [created] = await actor.createEmbeddedDocuments('Item', [
      {
        name: game.i18n.localize(`${MODULE_ID}.codex.title`),
        type: 'spellcastingEntry',
        img: CODEX_IMG,
        system: {
          tradition: { value: 'arcane' },
          prepared: { value: 'innate' },
          proficiency: { value: 1 },
          showSlotlessLevels: { value: false },
        },
        flags: { [MODULE_ID]: { [ENTRY_FLAG]: true } },
      },
    ] as never);
    entry = created as unknown as ItemDoc;
  }
  await clearOpenPage(actor);

  const doc = await fromUuid(spell.uuid);
  if (!doc) throw new Error(`${spell.uuid} missing`);
  const source = game.items.fromCompendium(doc as never) as { system: { location?: unknown } };
  source.system.location = { value: entry.id, uses: { max: 1, value: 1 } };
  await actor.createEmbeddedDocuments('Item', [source] as never);
  await announce(actor, 'openPage', { spell: spell.name });
}

/**
 * The Open Page used from the character sheet: a dialog lists every Codex spell, greying out those above the
 * reader's highest slot, and the chosen one opens as the window's button would open it.
 */
export async function promptOpenPage(actor: Actor): Promise<void> {
  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.${key}`);
  const opened = openPageSpell(actor);
  if (opened) {
    ui.notifications.info(t('openPage.today', { spell: opened }));
    return;
  }
  const rank = readerRank(actor);
  const spells = Object.entries(SPELLS);
  if (!spells.some(([, spell]) => spell.rank <= rank)) {
    ui.notifications.warn(t('openPage.noRank'));
    return;
  }
  const first = spells.find(([, spell]) => spell.rank <= rank)![0];
  const options = spells
    .map(([slug, spell]) => {
      const attrs = [spell.rank > rank ? 'disabled' : '', slug === first ? 'selected' : ''].filter(Boolean).join(' ');
      return `<option value="${slug}" ${attrs}>${spell.name} (${t('rank', { rank: String(spell.rank) })})</option>`;
    })
    .join('');
  const slug = await foundry.applications.api.DialogV2.prompt({
    window: { title: t('openPage.name'), icon: 'fa-solid fa-book-open' },
    content: `<p>${t('openPage.text')}</p><div class="form-group"><label>${t('openPage.choose')}</label><select name="spell">${options}</select></div>`,
    ok: {
      label: t('openPage.button'),
      icon: 'fa-solid fa-book-open',
      callback: (_event: Event, button: HTMLButtonElement) =>
        (button.form?.elements.namedItem('spell') as HTMLSelectElement | null)?.value ?? '',
    },
    rejectClose: false,
  });
  if (typeof slug === 'string' && slug in SPELLS) await openPage(actor, slug);
}

interface SpellUse {
  type: string;
  system: { location?: { value?: string | null; uses?: { value?: number } } };
}

/** The page closes once its spell is cast: the one use is spent. */
export function isSpentPage(item: SpellUse, entryId: string | undefined): boolean {
  return (
    !!entryId && item.type === 'spell' && item.system.location?.value === entryId && item.system.location?.uses?.value === 0
  );
}

async function clearOpenPage(actor: Actor, { spentOnly = false } = {}): Promise<void> {
  const entry = openPageEntry(actor);
  if (!entry) return;
  const spells = itemsOf(actor)
    .filter((i) => i.type === 'spell' && i.system.location?.value === entry.id && (!spentOnly || i.getFlag(MODULE_ID, SPENT_FLAG)))
    .map((i) => i.id);
  if (spells.length) await actor.deleteEmbeddedDocuments('Item', spells);
}

export async function leanThroughTheDoor(actor: Actor): Promise<void> {
  await actor.createEmbeddedDocuments('Item', [await packSource(LEAN_ID)] as never);
  await announce(actor, 'lean');
}

export async function readersPassage(actor: Actor): Promise<void> {
  await announce(actor, 'passage');
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

interface UsedItem {
  type?: string;
  slug?: string | null;
}

function warnSpent(actor: Actor, power: Power): void {
  const key = !isMaster(actor) ? 'sealed' : !holdsCodex(actor) ? 'notHeld' : 'usedToday';
  ui.notifications.warn(`${game.i18n.localize(`${MODULE_ID}.codex.${power}.name`)}: ${game.i18n.localize(`${MODULE_ID}.codex.${key}`)}`);
}

export function registerPowers(): void {
  // The user who posted the message owns the speaker, so their client applies the power.
  Hooks.on('createChatMessage', ((message: ChatMessage & { item?: UsedItem | null }, _options: unknown, userId: string) => {
    if (userId !== game.user.id) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor) return;
    const origin = (message.flags as { pf2e?: { origin?: { type?: string; rollOptions?: string[] } } }).pf2e?.origin;
    if (isTeleportCast(origin)) {
      if (canUsePower(actor, 'passage')) {
        readersPassage(actor).catch((error: unknown) => console.error(`${MODULE_ID} | Reader's Passage failed`, error));
      }
      return;
    }
    const item = message.item;
    if (item?.type !== 'action' || powerOfSlug(item.slug) !== 'lean') return;
    if (!canUsePower(actor, 'lean')) {
      warnSpent(actor, 'lean');
      return;
    }
    leanThroughTheDoor(actor).catch((error: unknown) => console.error(`${MODULE_ID} | Lean Through the Door failed`, error));
  }) as never);

  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const power = (message.flags as Record<string, { power?: Power } | undefined>)[MODULE_ID]?.power;
    if (!power || !POWERS.includes(power)) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const cost = POWER_COST[power];
    addRegard(cost)
      .then(() =>
        ChatMessage.create({
          content: game.i18n.format(`${MODULE_ID}.codex.cost`, {
            actor: actor?.name ?? '',
            power: game.i18n.localize(`${MODULE_ID}.codex.${power}.name`),
            cost: String(cost),
            regard: String(getRegard()),
          }),
          whisper: gmIds(),
        }),
      )
      .catch((error: unknown) => console.error(`${MODULE_ID} | Codex power Regard failed`, error));
  }) as never);

  // pf2e calls this only on the client that rested, which owns the actor. The open page stays open until its
  // spell is cast, so a reader who paid the Regard keeps the spell across later preparations.
  Hooks.on('pf2e.restForTheNight', ((actor: Actor) => {
    if (!actor.isOwner) return;
    actor
      .unsetFlag(MODULE_ID as never, USED_FLAG as never)
      .catch((error: unknown) => console.error(`${MODULE_ID} | Codex daily reset failed`, error));
    clearOpenPage(actor, { spentOnly: true }).catch((error: unknown) =>
      console.error(`${MODULE_ID} | Clearing the spent page failed`, error),
    );
    if (isMaster(actor) && POWERS.some((p) => !powerItem(actor, p))) {
      renewAwakening(actor).catch((error: unknown) => console.error(`${MODULE_ID} | Restoring Codex powers failed`, error));
    }
  }) as never);

  // The cast spell's chat card resolves its save and damage from the item, so the spent page stays on the sheet
  // until the next rest. pf2e refills innate uses before its rest hook runs, so the flag remembers it was spent.
  Hooks.on('updateItem', ((
    item: SpellUse & { parent?: unknown; getFlag(scope: string, key: string): unknown; setFlag(scope: string, key: string, value: unknown): Promise<unknown> },
    _changes: unknown,
    _options: unknown,
    userId: string,
  ) => {
    const actor = item.parent;
    if (userId !== game.user.id || !(actor instanceof Actor) || !isSpentPage(item, openPageEntry(actor)?.id)) return;
    if (item.getFlag(MODULE_ID, SPENT_FLAG)) return;
    item.setFlag(MODULE_ID, SPENT_FLAG, true).catch((error: unknown) => console.error(`${MODULE_ID} | Closing the open page failed`, error));
  }) as never);
}
