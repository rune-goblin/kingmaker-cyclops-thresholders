import { MODULE_ID } from './constants';
import { crown, isMaster, learnedAll, learnedBy } from './learn';
import { OMENS, REGARD_HOOK, type RegardOptions, encounterLinks, getGate, getRegard, partyActors, risenEncounters, setRegard } from './regard';

const LOOSED_SETTING = 'loosed';
/** Slaying the Waycarver without making a master seals the rift low enough that the next climb passes the Heralds again. */
export const SEALED_REGARD = 5;
/** Once a reader masters the Codex, the rift closes at 10, and only Waycarvers come back. */
export const COUNCIL_REGARD = 10;

type Omen = (typeof OMENS)[number];
export type Arrival = 'fight' | 'council';
type Action = 'seal' | 'depart';

interface RiftFlag {
  action: Action;
  omen: string;
  done?: boolean;
}

export interface Loosed {
  omen: string;
  at: number;
}

/** Until a reader masters the Codex, the heralds and the Waycarver come to fight; afterwards they hold council with the master. */
export function arrivalFor(partyHasMaster: boolean): Arrival {
  return partyHasMaster ? 'council' : 'fight';
}

/** Only the fight with the Waycarver and every council need the GM to say how they ended. */
export function actionFor(arrival: Arrival, omen: string): Action | null {
  if (arrival === 'council') return 'depart';
  return omen === 'rift' ? 'seal' : null;
}

/** Where Regard lands when the GM closes an encounter: the Heralds leave it where it is. */
export function regardAfter(action: Action, omen: string, crowned = false): number | null {
  if (action === 'seal') return crowned ? COUNCIL_REGARD : SEALED_REGARD;
  return omen === 'rift' ? COUNCIL_REGARD : null;
}

export function arriving(before: number, after: number, options: RegardOptions = {}): Omen[] {
  return risenEncounters(before, after).filter((o) => !options.only || o.key === options.only);
}

function t(key: string, data: Record<string, string> = {}): string {
  return game.i18n.format(`${MODULE_ID}.rift.${key}`, data);
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

function members(): Actor[] {
  return partyActors()
    .filter((p) => p.member)
    .map((p) => p.actor);
}

function omenName(key: string): string {
  return game.i18n.localize(`${MODULE_ID}.regard.omens.${key}.name`);
}

export function getLoosed(): Loosed[] {
  const value = game.settings.get(MODULE_ID as never, LOOSED_SETTING as never) as { loosed?: Loosed[] } | undefined;
  return value?.loosed ?? [];
}

async function announce(omen: Omen): Promise<void> {
  const masters = members().filter(isMaster);
  const arrival = arrivalFor(masters.length > 0);
  const action = actionFor(arrival, omen.key);
  const text =
    arrival === 'council'
      ? t('council', { omen: omenName(omen.key), master: masters.map((a) => a.name ?? '').join(', ') })
      : t('fight', { omen: omenName(omen.key) });
  await ChatMessage.create({
    content: `<p>${text}</p><p>${encounterLinks(omen.encounter ?? [])}</p>`,
    whisper: gmIds(),
    flags: action ? { [MODULE_ID]: { rift: { action, omen: omen.key } satisfies RiftFlag } } : {},
  });
}

/** Adds 1 Unrest to the party's kingdom; false when the party runs no pf2e kingdom. */
async function addUnrest(): Promise<number | null> {
  const party = (game.actors as unknown as { party: { campaign?: unknown } | null }).party;
  const kingdom = party?.campaign as { unrest?: { value: number }; update?(data: unknown): Promise<void> } | null | undefined;
  if (!kingdom?.unrest || typeof kingdom.update !== 'function') return null;
  const unrest = kingdom.unrest.value + 1;
  await kingdom.update({ unrest: { value: unrest } });
  return unrest;
}

async function seal(): Promise<string[]> {
  const claimants = members().filter((a) => !isMaster(a) && learnedAll(learnedBy(a)));
  for (const actor of claimants) await crown(actor);
  await setRegard(regardAfter('seal', 'rift', claimants.length > 0)!);
  return [t('sealed', { regard: String(getRegard()) })];
}

async function depart(omen: string): Promise<string[]> {
  const loosed = [...getLoosed(), { omen, at: game.time.worldTime }];
  await game.settings.set(MODULE_ID as never, LOOSED_SETTING as never, { loosed } as never);
  const unrest = await addUnrest();
  const lines = [
    t('departed', { omen: omenName(omen), count: String(loosed.length) }),
    unrest === null ? t('unrestByHand') : t('unrest', { unrest: String(unrest) }),
  ];
  const after = regardAfter('depart', omen);
  if (after !== null) {
    await setRegard(after);
    lines.push(t('closed', { regard: String(getRegard()) }));
  }
  return lines;
}

async function resolve(message: ChatMessage, flag: RiftFlag): Promise<void> {
  // Burning the Codex mid-council drags the Waycarver back, so nothing departs.
  if (flag.done || getGate() === 'closed') return;
  await message.update({ [`flags.${MODULE_ID}.rift.done`]: true } as never);
  const lines = flag.action === 'seal' ? await seal() : await depart(flag.omen);
  await ChatMessage.create({ content: lines.map((l) => `<p>${l}</p>`).join(''), whisper: gmIds() });
}

function addButton(message: ChatMessage, html: HTMLElement): void {
  const flag = (message.flags as Record<string, { rift?: RiftFlag } | undefined>)[MODULE_ID]?.rift;
  if (!flag || flag.done || !game.user.isGM) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = t(flag.action === 'seal' ? 'seal' : 'depart');
  button.addEventListener('click', () => {
    button.disabled = true;
    resolve(message, flag).catch((error: unknown) => console.error(`${MODULE_ID} | Closing the encounter failed`, error));
  });
  html.querySelector('.message-content')?.append(button);
}

export function registerRift(): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, LOOSED_SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: { loosed: [] },
    } as never);
  });

  Hooks.on(REGARD_HOOK as never, ((before: number, after: number, options: RegardOptions = {}) => {
    for (const omen of arriving(before, after, options)) {
      announce(omen).catch((error: unknown) => console.error(`${MODULE_ID} | Encounter message failed`, error));
    }
  }) as never);

  Hooks.on('renderChatMessageHTML', addButton as never);
}
