import { type OriginFlag, isSpellCast } from './cast';
import { MODULE_ID } from './constants';
import { SPELL_SLUG as FRACTURE_SLUG, fractureStart } from './fracture';
import { effectSource } from './glimpse';
import { SPELLS } from './learn';

export const LEAN_ID = 'cdxLeanDoorEfct1';
export const LEAN_UUID = `Compendium.${MODULE_ID}.items.Item.${LEAN_ID}`;
export const STUPEFIED_ID = 'cdxLeanStupfd001';
const FLAG = 'leanCasts';
const TOOLBELT = 'pf2e-toolbelt';

export type Degree = 'criticalFailure' | 'failure' | 'success' | 'criticalSuccess';

export interface Applied {
  target: string;
  source: string;
  outcome: Degree;
  effect: string | null;
}

export interface LeanRecord {
  spell: string;
  slug: string;
  applied: Applied[];
}

export function codexCastSlug(origin: OriginFlag | undefined): string | null {
  if (!isSpellCast(origin)) return null;
  const options = origin!.rollOptions!;
  return Object.keys(SPELLS).find((slug) => options.includes(`origin:item:slug:${slug}`)) ?? null;
}

// Flag keys can't hold dots, so a spell is keyed by its item id alone; ids are unique within one caster.
export function recordKey(spellUuid: string): string {
  return spellUuid.split('.').pop()!;
}

export function failed(outcome: Degree): boolean {
  return outcome === 'failure' || outcome === 'criticalFailure';
}

/**
 * What a save result changes for one target. A save already counted is skipped; a reroll, or Temporal Fracture's
 * next turn, replaces the stupefied effect the target's previous save left.
 */
export function settleSave(record: LeanRecord, target: string, source: string, outcome: Degree): { replace: Applied | null } | null {
  const previous = record.applied.find((a) => a.target === target) ?? null;
  if (previous?.source === source && previous.outcome === outcome) return null;
  return { replace: previous };
}

interface EffectView {
  id: string;
  type: string;
  sourceId: string | null;
  delete(): Promise<unknown>;
}

function leanEffect(actor: Actor): EffectView | undefined {
  return ([...actor.items] as unknown as EffectView[]).find((i) => i.type === 'effect' && i.sourceId === LEAN_UUID);
}

function recordsOf(actor: Actor): Record<string, LeanRecord> {
  return (actor.getFlag(MODULE_ID as never, FLAG as never) as Record<string, LeanRecord> | undefined) ?? {};
}

function casterOf(spellUuid: string): Actor | null {
  return (fromUuidSync(spellUuid) as { actor?: Actor | null } | null)?.actor ?? null;
}

// Save results land from several messages at once; one queue per caster keeps the record's applied list whole.
const queues = new Map<string, Promise<void>>();
function enqueue(actor: Actor, task: () => Promise<void>): void {
  const next = (queues.get(actor.id!) ?? Promise.resolve())
    .then(task)
    .catch((error: unknown) => console.error(`${MODULE_ID} | Lean Through the Door failed`, error));
  queues.set(actor.id!, next);
}

/** Any spell is the next action, so it spends the lean; only a Codex spell carries it to its saves. */
function onCast(message: ChatMessage): void {
  const origin = (message.flags as { pf2e?: { origin?: OriginFlag } }).pf2e?.origin;
  if (!isSpellCast(origin) || !origin?.uuid) return;
  const caster = ChatMessage.getSpeakerActor(message.speaker);
  if (!caster) return;
  const lean = leanEffect(caster);
  const slug = codexCastSlug(origin);
  const key = recordKey(origin.uuid);
  const stale = !!slug && key in recordsOf(caster);
  if (!lean && !stale) return;
  const spell = origin.uuid;
  enqueue(caster, async () => {
    if (lean) await lean.delete();
    if (slug && lean) {
      const record: LeanRecord = { spell, slug, applied: [] };
      await caster.update({ [`flags.${MODULE_ID}.${FLAG}.${key}`]: record } as never);
    } else if (stale) {
      await caster.update({ [`flags.${MODULE_ID}.${FLAG}.-=${key}`]: null } as never);
    }
  });
}

interface SaveResult {
  target: string;
  outcome: Degree;
}

interface CheckFlags {
  pf2e?: { origin?: OriginFlag | null; context?: { type?: string; outcome?: Degree | null } };
}

type ToolbeltFlags = Record<
  string,
  { targetHelper?: { item?: string | null; targets?: string[]; saveVariants?: Record<string, { saves?: Record<string, { success?: Degree }> }> } } | undefined
>;

/** The saves a message reports: pf2e's own save roll, or every result on a Toolbelt Target Helper card. */
function savesOf(message: ChatMessage): { spell: string; results: SaveResult[] } | null {
  const pf2e = (message.flags as CheckFlags).pf2e;
  if (pf2e?.context?.type === 'saving-throw' && pf2e.origin?.uuid && pf2e.context.outcome) {
    const speaker = message.speaker;
    const target = speaker.token && speaker.scene ? `Scene.${speaker.scene}.Token.${speaker.token}` : speaker.actor ? `Actor.${speaker.actor}` : null;
    return target ? { spell: pf2e.origin.uuid, results: [{ target, outcome: pf2e.context.outcome }] } : null;
  }
  const helper = (message.flags as ToolbeltFlags)[TOOLBELT]?.targetHelper;
  const saves = helper?.saveVariants?.null?.saves;
  if (!helper?.item || !saves) return null;
  const results = Object.entries(saves).flatMap(([tokenId, save]) => {
    const target = helper.targets?.find((t) => t.endsWith(`.Token.${tokenId}`));
    return target && save?.success ? [{ target, outcome: save.success }] : [];
  });
  return { spell: helper.item, results };
}

async function stupefy(target: Actor, caster: Actor, spell: string, message: ChatMessage): Promise<string | null> {
  const source = (await effectSource(STUPEFIED_ID)) as { system: Record<string, unknown> & { duration: { expiry: string } } };
  source.system.context = {
    origin: { actor: caster.uuid, token: null, item: spell, spellcasting: null, rollOptions: [] },
    target: null,
    roll: null,
  };
  // A fracture save comes at the end of the creature's own turn, so it stays stupefied through its next one.
  const fracture = fractureStart(message);
  if (fracture) {
    source.system.duration.expiry = 'turn-end';
    source.system.start = fracture;
  } else {
    source.system.start = { value: game.time.worldTime, initiative: game.combat?.combatant?.initiative ?? null };
  }
  const [effect] = (await target.createEmbeddedDocuments('Item', [source] as never)) as unknown as Item[];
  return effect?.id ?? null;
}

function onSave(message: ChatMessage): void {
  const saves = savesOf(message);
  if (!saves?.results.length) return;
  const caster = casterOf(saves.spell);
  if (!caster || !recordsOf(caster)[recordKey(saves.spell)]) return;
  enqueue(caster, async () => {
    const key = recordKey(saves.spell);
    const record = recordsOf(caster)[key];
    if (record?.spell !== saves.spell) return;
    // pf2e posts a fracture save before the module tags it with its card; the tagging update carries the save here.
    if (record.slug === FRACTURE_SLUG && !fractureStart(message)) return;
    let applied = [...record.applied];
    for (const { target, outcome } of saves.results) {
      const change = settleSave({ ...record, applied }, target, message.id!, outcome);
      if (!change) continue;
      const doc = fromUuidSync(target) as { actor?: Actor | null } | null;
      const targetActor: Actor | null = doc instanceof Actor ? doc : (doc?.actor ?? null);
      if (!targetActor) continue;
      const old = ([...targetActor.items] as unknown as EffectView[]).find((i) => i.id === change.replace?.effect);
      if (old) await old.delete();
      const effect = failed(outcome) ? await stupefy(targetActor, caster, saves.spell, message) : null;
      applied = [...applied.filter((a) => a.target !== target), { target, source: message.id!, outcome, effect }];
    }
    await caster.update({ [`flags.${MODULE_ID}.${FLAG}.${key}.applied`]: applied } as never);
  });
}

export function registerLean(): void {
  const gm = (handler: (message: ChatMessage) => void) => (message: ChatMessage) => {
    if (game.users.activeGM?.isSelf) handler(message);
  };
  Hooks.on('createChatMessage', gm(onCast) as never);
  Hooks.on('createChatMessage', gm(onSave) as never);
  Hooks.on('updateChatMessage', gm(onSave) as never);
}
