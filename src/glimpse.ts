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

const NAME_MARK = 'gSpkeTheNm0Mark6';
/** The Heralds and the Waycarver: the creatures that answer to a stranger's name. */
const ANSWERERS = ['P4cAGDkQdl3sHx33', '1ZSlTAdT708g73gV', 'DyehX1VeIYFA1byI', 'ktwGioTilMQNi8CB'];

export function answersToName(source: string | null | undefined): boolean {
  return ANSWERERS.some((id) => source === `Compendium.${MODULE_ID}.actors.Actor.${id}`);
}

interface SourcedDoc {
  _stats?: { compendiumSource?: string | null };
  flags?: { core?: { sourceId?: string } };
}

function sourceOf(doc: SourcedDoc | null | undefined): string | null {
  return doc?._stats?.compendiumSource ?? doc?.flags?.core?.sourceId ?? null;
}

/**
 * A stranger's name holds until something answers to it: when an encounter with a Herald or the Waycarver ends,
 * every combatant who carried the name is free of it. A marked character who missed that fight keeps the mark.
 */
export function registerNameAnswer(): void {
  Hooks.on('deleteCombat', ((combat: Combat) => {
    if (!game.users.activeGM?.isSelf) return;
    const actors = [...combat.combatants].flatMap((c) => (c.actor ? [c.actor as unknown as Actor] : []));
    if (!actors.some((actor) => answersToName(sourceOf(actor as unknown as SourcedDoc)))) return;
    void (async () => {
      const freed: string[] = [];
      for (const actor of new Set(actors)) {
        const marks = [...actor.items].filter((i) => sourceOf(i as unknown as SourcedDoc)?.endsWith(NAME_MARK)).map((i) => i.id!);
        if (!marks.length) continue;
        await actor.deleteEmbeddedDocuments('Item', marks);
        freed.push(actor.name ?? '');
      }
      if (!freed.length) return;
      await ChatMessage.create({
        content: `<p>${game.i18n.format(`${MODULE_ID}.learn.glimpse.strangersName.answered`, { actors: freed.join(', ') })}</p>`,
      });
    })().catch((error: unknown) => console.error(`${MODULE_ID} | Clearing the stranger's name failed`, error));
  }) as never);
}
