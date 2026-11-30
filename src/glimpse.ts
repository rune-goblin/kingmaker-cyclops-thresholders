import { MODULE_ID } from './constants';

const ITEM_PACK = `${MODULE_ID}.items`;

/** The d6 Glimpse table, in roll order. */
export const GLIMPSES: { key: string; effect?: string; mark?: string; regard?: number }[] = [
  { key: 'withering', effect: 'gWthrMmnt0Glmps1' },
  { key: 'crowding', effect: 'gCrwdSphrs0Glmp2' },
  { key: 'lagging', effect: 'gLggngShdw0Glmp3' },
  { key: 'lostTime' },
  { key: 'strangersName', effect: 'gStrngrsNm0Glmp5', mark: 'gSpkeTheNm0Mark6' },
  { key: 'returnedGaze', regard: 2 },
];

export async function effectSource(id: string): Promise<Record<string, unknown>> {
  const doc = await game.packs.get(ITEM_PACK)?.getDocument(id);
  if (!doc) throw new Error(`${ITEM_PACK}.${id} missing`);
  return game.items.fromCompendium(doc as never) as Record<string, unknown>;
}

/** Roll a Glimpse for whoever stared too long: show it to the table and lay its burden on them. */
export async function glimpse(actor: Actor): Promise<{ regard: number; items: string[] }> {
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
