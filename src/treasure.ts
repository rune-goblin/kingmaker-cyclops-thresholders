import { MODULE_ID } from './constants';

const ITEM_PACK = `${MODULE_ID}.items`;
const FLAG = 'treasureAdded';

export const CODEX_ID = 'BZb2xDI3sp59Vi6w';

export interface Treasure {
  /** A Kingmaker loot actor; the Adventure imports with keepId, so the id holds in every world. */
  actor: string;
  item: string;
}

export const TREASURE: Treasure[] = [
  // B14, the Ritual Chamber: Foras's worktable.
  { actor: 'mxGasmiHaza9lkME', item: CODEX_ID },
];

/**
 * Put the module's items into Kingmaker's treasure. The actor remembers each item it received, so an
 * item the party has already looted is not handed out again.
 */
export async function addTreasure(): Promise<number> {
  const pack = game.packs.get(ITEM_PACK);
  if (!pack) throw new Error(`${ITEM_PACK} missing`);
  let added = 0;
  for (const { actor: actorId, item: itemId } of TREASURE) {
    const actor = game.actors.get(actorId);
    if (!actor) continue;
    const done = (actor.getFlag(MODULE_ID, FLAG) as string[] | undefined) ?? [];
    if (done.includes(itemId)) continue;

    const item = await pack.getDocument(itemId);
    if (!item) throw new Error(`${ITEM_PACK}.${itemId} missing`);
    await actor.createEmbeddedDocuments('Item', [game.items.fromCompendium(item as never)] as never);
    await actor.setFlag(MODULE_ID, FLAG, [...done, itemId]);
    added++;
  }
  return added;
}

const CODEX_UUID = `Compendium.${ITEM_PACK}.Item.${CODEX_ID}`;
// Fields the module owns. Everything else, such as quantity or who carries it, belongs to the world.
const CODEX_FIELDS = ['img', 'system.description', 'system.level', 'system.price', 'system.rules'] as const;

interface ItemLike {
  id: string | null;
  sourceId?: string | null;
  slug?: string | null;
}

/**
 * Bring every world copy of the Codex up to the module's current text, art, level and price. A copy
 * keeps the data it was created with, so rules changes would otherwise never reach a looted Codex.
 */
export async function refreshCodex(): Promise<number> {
  const pack = game.packs.get(ITEM_PACK);
  const source = (await pack?.getDocument(CODEX_ID)) as { toObject(): Record<string, unknown>; slug?: string } | undefined;
  if (!source) throw new Error(`${ITEM_PACK}.${CODEX_ID} missing`);
  const data = source.toObject();
  const wanted = Object.fromEntries(CODEX_FIELDS.map((f) => [f, foundry.utils.getProperty(data, f)]));
  const isCodex = (i: ItemLike) => i.sourceId === CODEX_UUID || (!!source.slug && i.slug === source.slug);
  const stale = (doc: object) =>
    CODEX_FIELDS.some((f) => !foundry.utils.objectsEqual({ v: foundry.utils.getProperty(doc, f) }, { v: wanted[f] }));

  let refreshed = 0;
  for (const actor of game.actors) {
    const updates = [...actor.items]
      .map((i) => i as unknown as ItemLike & { toObject(): object })
      .filter((i) => isCodex(i) && stale(i.toObject()))
      .map((i) => ({ _id: i.id, ...wanted }));
    if (!updates.length) continue;
    await actor.updateEmbeddedDocuments('Item', updates as never);
    refreshed += updates.length;
  }
  for (const item of game.items) {
    const i = item as unknown as ItemLike & { toObject(): object; update(data: object): Promise<unknown> };
    if (!isCodex(i) || !stale(i.toObject())) continue;
    await i.update(wanted);
    refreshed++;
  }
  return refreshed;
}
