import { MODULE_ID } from './constants';
import { effectSource } from './glimpse';
import { type Gate, addRegard, getGate, getRegard, partyActors } from './regard';

const ITEM_PACK = `${MODULE_ID}.items`;
export const SPELL_SLUG = 'the-hours-unbound';
const CASTER_ID = 'tmpFrctrAura0001';
export const CASTER_UUID = `Compendium.${ITEM_PACK}.Item.${CASTER_ID}`;
export const MARKER_UUID = `Compendium.${ITEM_PACK}.Item.tmpFrctrInside01`;
export const DAMAGE = '6d6[void]';
const SLOWED = 'Compendium.pf2e.conditionitems.Item.xYTAsEpcJE1Ccni3';
const CAST_OPTION = 'origin:action:slug:cast-a-spell';

interface OriginFlag {
  type?: string;
  uuid?: string;
  rollOptions?: string[];
}

interface EffectView {
  id: string;
  type: string;
  sourceId: string | null;
  flags: { pf2e?: { aura?: { origin?: string } } };
  system: { context?: { origin?: { item?: string | null; token?: string | null } } | null };
  delete(): Promise<unknown>;
}

interface SpellView {
  type: string;
  slug: string | null;
  spellcasting?: { statistic?: { dc: { value: number } } | null } | null;
}

/** A real cast of Temporal Fracture; posting the spell to chat without casting it leaves the aura off. */
export function isFractureCast(origin: OriginFlag | undefined): boolean {
  if (origin?.type !== 'spell') return false;
  const options = origin.rollOptions ?? [];
  return options.includes(CAST_OPTION) && options.includes(`origin:item:slug:${SPELL_SLUG}`);
}

/** Only a party member's cast feeds the gaze, and only while the Codex exists. */
export function echoes(gate: Gate, partyCaster: boolean): boolean {
  return partyCaster && gate !== 'closed';
}

export function fractureCheck(dc: number | null): string {
  const params = ['will', ...(dc === null ? [] : [`dc:${dc}`]), 'basic', 'traits:aura,unholy,void', 'options:area-effect'];
  return `@Check[${params.join('|')}]`;
}

function effects(actor: Actor): EffectView[] {
  return ([...actor.items] as unknown as EffectView[]).filter((i) => i.type === 'effect');
}

function auraOf(caster: Actor): EffectView | undefined {
  return effects(caster).find((e) => e.sourceId === CASTER_UUID);
}

/** The DC of the copy that was cast, else of any copy the caster knows. */
function spellDC(caster: Actor, aura: EffectView): number | null {
  const cast = aura.system.context?.origin?.item;
  const fromCast = cast ? (fromUuidSync(cast) as SpellView | null) : null;
  const known = ([...caster.items] as unknown as SpellView[]).find((i) => i.type === 'spell' && i.slug === SPELL_SLUG);
  return (fromCast?.spellcasting?.statistic ?? known?.spellcasting?.statistic)?.dc.value ?? null;
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

async function raiseAura(message: ChatMessage, origin: OriginFlag): Promise<void> {
  const caster = ChatMessage.getSpeakerActor(message.speaker);
  if (!caster) return;
  // Recasting restarts the duration.
  const old = auraOf(caster);
  if (old) await old.delete();
  const source = (await effectSource(CASTER_ID)) as { system: Record<string, unknown> };
  const token = message.speaker.token && message.speaker.scene ? `Scene.${message.speaker.scene}.Token.${message.speaker.token}` : null;
  source.system.context = {
    origin: { actor: caster.uuid, token, item: origin.uuid ?? null, spellcasting: null, rollOptions: [] },
    target: null,
    roll: null,
  };
  await caster.createEmbeddedDocuments('Item', [source] as never);
}

async function echo(message: ChatMessage): Promise<void> {
  const caster = ChatMessage.getSpeakerActor(message.speaker);
  if (!caster) return;
  const partyCaster = partyActors().some((p) => p.member && p.actor.id === caster.id);
  if (!echoes(getGate(), partyCaster)) return;
  await addRegard(1);
  await ChatMessage.create({
    content: `<p>${game.i18n.format(`${MODULE_ID}.fracture.echo`, { actor: caster.name ?? '', regard: String(getRegard()) })}</p>`,
    whisper: gmIds(),
  });
}

async function postCard(combatant: Combatant, marker: EffectView): Promise<void> {
  const actor = combatant.actor!;
  const caster = marker.flags.pf2e?.aura?.origin ? (fromUuidSync(marker.flags.pf2e.aura.origin) as Actor | null) : null;
  const aura = caster ? auraOf(caster) : undefined;
  // The spell ended or was dismissed and pf2e has yet to sweep the marker away.
  if (!caster || !aura) {
    await marker.delete();
    return;
  }
  const t = (key: string, data: Record<string, string> = {}) => game.i18n.format(`${MODULE_ID}.fracture.${key}`, data);
  const slowed = (value: number) => `@UUID[${SLOWED}]{${t('slowed', { value: String(value) })}}`;
  const casterToken = aura.system.context?.origin?.token;
  const content = [
    `<p>${t('ends', { target: combatant.name ?? actor.name ?? '' })}</p>`,
    `<p>${fractureCheck(spellDC(caster, aura))} @Damage[${DAMAGE}|options:area-effect]</p>`,
    `<p>${t('failure', { slowed: slowed(1) })}<br>${t('criticalFailure', { slowed: slowed(2) })}</p>`,
  ].join('');
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: caster, token: casterToken ? (fromUuidSync(casterToken) as TokenDocument | null) : null }),
    flavor: `<h4 class="action">${t('title')}</h4>`,
    content,
    whisper: combatant.hidden || combatant.token?.hidden ? gmIds() : [],
  });
}

export function registerFracture(): void {
  Hooks.on('createChatMessage', ((message: ChatMessage) => {
    if (!game.users.activeGM?.isSelf) return;
    const origin = (message.flags as { pf2e?: { origin?: OriginFlag } }).pf2e?.origin;
    if (!isFractureCast(origin)) return;
    raiseAura(message, origin!).catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture aura failed`, error));
    echo(message).catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture Echo failed`, error));
  }) as never);

  // pf2e fires this once per combatant per round, on the active GM's client only.
  Hooks.on('pf2e.endTurn', ((combatant: Combatant) => {
    if (!game.users.activeGM?.isSelf || !combatant.actor) return;
    const marker = effects(combatant.actor).find((e) => e.sourceId === MARKER_UUID);
    if (!marker) return;
    postCard(combatant, marker).catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture save failed`, error));
  }) as never);
}
