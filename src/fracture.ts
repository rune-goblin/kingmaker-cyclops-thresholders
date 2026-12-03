import { castDC } from './cast';
import { MODULE_ID } from './constants';
import { effectSource } from './glimpse';
import { statistic } from './reading';
import { type Gate, addRegard, getGate, getRegard, partyActors } from './regard';

const ITEM_PACK = `${MODULE_ID}.items`;
export const SPELL_SLUG = 'the-hours-unbound';
const CASTER_ID = 'tmpFrctrAura0001';
export const CASTER_UUID = `Compendium.${ITEM_PACK}.Item.${CASTER_ID}`;
export const MARKER_UUID = `Compendium.${ITEM_PACK}.Item.tmpFrctrInside01`;
export const DAMAGE = '6d6[void]';
const SLOWED = 'Compendium.pf2e.conditionitems.Item.xYTAsEpcJE1Ccni3';
export const SLOWED_ID = 'tmpFrctrSlowed01';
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
  flags: { pf2e?: { aura?: { origin?: string } } } & Record<string, { dc?: number | null } | undefined>;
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

/** The DC the cast's card fixed, else that of the copy that was cast, else of any copy the caster knows. */
function spellDC(caster: Actor, aura: EffectView): number | null {
  const fixed = aura.flags[MODULE_ID]?.dc;
  if (typeof fixed === 'number') return fixed;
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
  const source = (await effectSource(CASTER_ID)) as { system: Record<string, unknown>; flags?: Record<string, unknown> };
  source.flags = { ...source.flags, [MODULE_ID]: { dc: castDC(message.content) } };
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

type Degree = 'criticalFailure' | 'failure' | 'success' | 'criticalSuccess';

export function slowedBy(outcome: Degree | undefined): number {
  return outcome === 'criticalFailure' ? 2 : outcome === 'failure' ? 1 : 0;
}

/** World time of the round the creature ended its turn in, so its slow lasts through its own next turn. */
export function effectStart(worldTime: number, round: number, endedRound: number, roundTime: number): number {
  return worldTime - Math.max(0, round - endedRound) * roundTime;
}

interface CardFlag {
  target: string;
  caster?: string;
  casterToken?: string | null;
  dc: number;
  round: number;
  initiative: number | null;
  spell: string | null;
  rolled?: boolean;
  saved?: boolean;
  slowed?: { outcome: Degree; effect: string | null };
}

interface FractureFlags {
  fracture?: CardFlag;
  fractureDamage?: { card: string };
  fractureSave?: string;
}

const TOOLBELT = 'pf2e-toolbelt';
const OPTIONS = ['damaging-effect', 'area-effect', 'item:trait:aura', 'item:trait:unholy', 'item:trait:void'];

const t = (key: string, data: Record<string, string> = {}) => game.i18n.format(`${MODULE_ID}.fracture.${key}`, data);
const slowedLink = (value: number) => `@UUID[${SLOWED}]{${t('slowed', { value: String(value) })}}`;

// The card speaks for the creature caught in the fracture; the caster rides in the flag. Older cards spoke for the caster.
function casterOf(card: ChatMessage, flag: CardFlag): Actor | null {
  return flag.caster ? (fromUuidSync(flag.caster) as Actor | null) : ChatMessage.getSpeakerActor(card.speaker);
}

function casterSpeaker(card: ChatMessage, flag: CardFlag): ChatMessage['speaker'] {
  if (!flag.caster) return card.speaker;
  const token = flag.casterToken ? (fromUuidSync(flag.casterToken) as TokenDocument | null) : null;
  return ChatMessage.getSpeaker({ actor: casterOf(card, flag), token });
}

function flagsOf(message: ChatMessage): FractureFlags {
  return (message.flags as Record<string, FractureFlags | undefined>)[MODULE_ID] ?? {};
}

function cardOf(message: ChatMessage): CardFlag | undefined {
  return flagsOf(message).fracture;
}

/** Toolbelt's Target Helper puts its own save button on the damage card. */
function toolbeltSaves(): boolean {
  const toolbelt = (game as { toolbelt?: { getToolSetting?(tool: string, key: string): unknown } }).toolbelt;
  return !!game.modules.get(TOOLBELT)?.active && !!toolbelt?.getToolSetting?.('targetHelper', 'enabled');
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
  const casterToken = aura.system.context?.origin?.token;
  const dc = spellDC(caster, aura);
  const ends = `<p>${t('ends', { target: combatant.name ?? actor.name ?? '' })}</p>`;
  const outcomes = [t('criticalSuccess'), t('success'), t('failure', { slowed: slowedLink(1) }), t('criticalFailure', { slowed: slowedLink(2) })];
  // Without a DC the GM resolves the save by hand from inline rolls.
  const check = dc === null ? `${fractureCheck(null)} @Damage[${DAMAGE}|options:area-effect]` : t('save', { dc: String(dc) });
  const flag: CardFlag | null =
    dc === null
      ? null
      : {
          target: combatant.token?.uuid ?? actor.uuid,
          caster: caster.uuid,
          casterToken: casterToken ?? null,
          dc,
          round: (combatant.flags as { pf2e?: { roundOfLastTurnEnd?: number } }).pf2e?.roundOfLastTurnEnd ?? combatant.combat?.round ?? 0,
          initiative: combatant.initiative,
          spell: aura.system.context?.origin?.item ?? null,
        };
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: combatant.token ?? null }),
    flavor: `<h4 class="action">${t('title')}</h4>`,
    content: `${ends}<p>${check}</p><p>${outcomes.join('<br>')}</p>`,
    whisper: combatant.hidden || combatant.token?.hidden ? gmIds() : [],
    ...(flag ? { flags: { [MODULE_ID]: { fracture: flag } } } : {}),
  });
}

/**
 * A plain pf2e damage roll. The Toolbelt flags name the creature for its Target Helper, which would otherwise take the
 * roller's own targets; without Toolbelt they sit unread.
 */
async function rollDamage(card: ChatMessage, flag: CardFlag): Promise<void> {
  const DamageRoll = CONFIG.Dice.rolls.find((r) => r.name === 'DamageRoll');
  if (!DamageRoll) throw new Error('pf2e DamageRoll missing');
  const roll = await new DamageRoll(DAMAGE).evaluate();
  await roll.toMessage({
    speaker: casterSpeaker(card, flag),
    flavor: `<h4 class="action">${t('title')}</h4>`,
    whisper: card.whisper,
    flags: {
      [MODULE_ID]: { fractureDamage: { card: card.id } },
      [TOOLBELT]: {
        targetHelper: {
          type: 'damage',
          targets: [flag.target],
          author: casterOf(card, flag)?.uuid ?? null,
          item: flag.spell,
          options: OPTIONS,
          traits: ['aura', 'unholy', 'void'],
          saveVariants: { null: { basic: true, dc: flag.dc, statistic: 'will' } },
        },
      },
    },
  } as never);
}

/** The creature's owner rolls its save: the GM for a monster, the player for a PC caught in an enemy's fracture. */
async function rollSave(card: ChatMessage, flag: CardFlag): Promise<void> {
  const token = fromUuidSync(flag.target) as TokenDocument | null;
  const target = token?.actor;
  if (!target) return;
  const spell = flag.spell ? await fromUuid(flag.spell) : null;
  await statistic(target, 'will')?.roll({
    dc: { value: flag.dc },
    token,
    item: spell,
    origin: casterOf(card, flag),
    extraRollOptions: OPTIONS,
    callback: async (_roll: unknown, _outcome: unknown, message: ChatMessage) => {
      await message.update({ [`flags.${MODULE_ID}.fractureSave`]: card.id } as never);
    },
  });
}

type ToolbeltFlags = Record<string, { targetHelper?: { saveVariants?: Record<string, { saves?: Record<string, { success?: Degree }> }> } } | undefined>;

/** The save result a message carries for its card: Toolbelt's record on a damage card, or pf2e's on a save roll. */
function outcomeOf(message: ChatMessage, card: CardFlag): Degree | undefined {
  if (flagsOf(message).fractureSave) {
    return (message.flags as { pf2e?: { context?: { outcome?: Degree | null } } }).pf2e?.context?.outcome ?? undefined;
  }
  const token = fromUuidSync(card.target) as TokenDocument | null;
  return token ? (message.flags as ToolbeltFlags)[TOOLBELT]?.targetHelper?.saveVariants?.null?.saves?.[token.id!]?.success : undefined;
}

/** Slow the creature by its save; a reroll swaps the slow for the new result. */
async function settle(card: ChatMessage, outcome: Degree): Promise<void> {
  const flag = cardOf(card);
  if (!flag || flag.slowed?.outcome === outcome) return;
  const target = (fromUuidSync(flag.target) as TokenDocument | null)?.actor;
  if (!target) return;
  const old = flag.slowed?.effect ? target.items.get(flag.slowed.effect) : null;
  if (old) await old.delete();
  const value = slowedBy(outcome);
  const effect = value > 0 ? await slow(target, value, flag, casterOf(card, flag)) : null;
  await card.update({ [`flags.${MODULE_ID}.fracture`]: { saved: true, slowed: { outcome, effect: effect?.id ?? null } } } as never);
}

async function slow(target: Actor, value: number, flag: CardFlag, caster: Actor | null): Promise<Item | null> {
  const source = (await effectSource(SLOWED_ID)) as { system: { rules: { alterations: { value: number }[] }[]; context?: unknown } };
  source.system.rules[0].alterations[0].value = value;
  source.system.context = {
    origin: { actor: caster?.uuid ?? null, token: null, item: flag.spell, spellcasting: null, rollOptions: [] },
    target: null,
    roll: null,
  };
  const [effect] = (await target.createEmbeddedDocuments('Item', [source] as never)) as unknown as Item[];
  // pf2e starts the clock on the caster's initiative; the slow runs to the end of the target's own next turn.
  await effect?.update({ 'system.start': startOf(flag) } as never);
  return effect ?? null;
}

function startOf(flag: CardFlag): { value: number; initiative: number | null } {
  return {
    value: effectStart(game.time.worldTime, game.combat?.round ?? flag.round, flag.round, CONFIG.time.roundTime),
    initiative: flag.initiative,
  };
}

/** The start for an effect a fracture save leaves, lasting through the creature's next turn; null for other messages. */
export function fractureStart(message: ChatMessage): { value: number; initiative: number | null } | null {
  const { fractureDamage, fractureSave } = flagsOf(message);
  const cardId = fractureSave ?? fractureDamage?.card;
  const card = cardId ? game.messages.get(cardId) : undefined;
  const flag = card ? cardOf(card) : undefined;
  return flag ? startOf(flag) : null;
}

function cardButton(label: string, onClick: () => Promise<void>): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => {
    button.disabled = true;
    onClick().catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture roll failed`, error));
  });
  return button;
}

function addButtons(message: ChatMessage, html: HTMLElement): void {
  const flag = cardOf(message);
  if (!flag) return;
  const content = html.querySelector('.message-content');
  if (!flag.rolled && (game.user.isGM || casterOf(message, flag)?.isOwner)) {
    content?.append(cardButton(t('rollDamage'), () => rollDamage(message, flag)));
  }
  const target = (fromUuidSync(flag.target) as TokenDocument | null)?.actor;
  if (!flag.saved && !toolbeltSaves() && target?.isOwner) {
    content?.append(cardButton(t('rollSave', { dc: String(flag.dc) }), () => rollSave(message, flag)));
  }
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
    postCard(combatant, marker).catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture card failed`, error));
  }) as never);

  // Toolbelt updates its damage card several times per save; one pass per card keeps the slow from doubling.
  const settling = new Map<string, Promise<void>>();
  const follow = (message: ChatMessage) => {
    const { fractureDamage, fractureSave } = flagsOf(message);
    const cardId = fractureSave ?? fractureDamage?.card;
    if (!game.users.activeGM?.isSelf || !cardId) return;
    const next = (settling.get(cardId) ?? Promise.resolve())
      .then(async () => {
        const card = game.messages.get(cardId);
        const flag = card ? cardOf(card) : undefined;
        if (!card || !flag) return;
        if (fractureDamage && !flag.rolled) await card.update({ [`flags.${MODULE_ID}.fracture.rolled`]: true } as never);
        const outcome = outcomeOf(message, flag);
        if (outcome) await settle(card, outcome);
      })
      .catch((error: unknown) => console.error(`${MODULE_ID} | Temporal Fracture save failed`, error));
    settling.set(cardId, next);
  };
  Hooks.on('createChatMessage', follow as never);
  Hooks.on('updateChatMessage', follow as never);

  Hooks.on('renderChatMessageHTML', addButtons as never);
}
