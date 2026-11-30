import { MODULE_ID } from './constants';
import { type ItemView, addRegard, getGate, getRegard, holdsCodex, isCodex, partyActors } from './regard';

const SETTING = 'codexAway';
const DAY_MS = 86_400_000;
// Moving the Codex between party members fires a create on one and a delete on the other; waiting
// out the burst tells a hand-off within the party from the book leaving it.
const SETTLE_MS = 250;

/** A Codex that left the party while the spheres watched, waiting to return to its last holder. */
export interface Away {
  holder: string;
  day: number;
  item: Record<string, unknown>;
}

/** The Codex comes back once the world clock reaches the next day, or as soon as the party rests for the night. */
export function dueBack(away: Away[], today: number, rested: boolean): { due: Away[]; waiting: Away[] } {
  const isDue = (a: Away) => rested || today > a.day;
  return { due: away.filter(isDue), waiting: away.filter((a) => !isDue(a)) };
}

function today(): number {
  const clock = (game as unknown as { pf2e?: { worldClock?: { worldTime: { toMillis(): number } } } }).pf2e?.worldClock;
  return Math.floor((clock ? clock.worldTime.toMillis() : game.time.worldTime * 1000) / DAY_MS);
}

function getAway(): Away[] {
  const value = game.settings.get(MODULE_ID as never, SETTING as never) as { away?: Away[] } | undefined;
  return value?.away ?? [];
}

async function setAway(away: Away[]): Promise<void> {
  await game.settings.set(MODULE_ID as never, SETTING as never, { away } as never);
}

function isActiveGM(): boolean {
  return !!game.users.activeGM?.isSelf;
}

function gmIds(): string[] {
  return game.users.filter((u) => u.isGM).map((u) => u.id!);
}

function t(key: string, data: Record<string, string>): string {
  return game.i18n.format(`${MODULE_ID}.regard.bond.${key}`, data);
}

function isPartyActor(actor: Actor): boolean {
  return partyActors().some((p) => p.actor.id === actor.id);
}

function partyHoldsCodex(): boolean {
  return partyActors().some(({ actor }) => holdsCodex(actor));
}

let running: Promise<void> = Promise.resolve();

function queue(task: () => Promise<void>): void {
  running = running.then(task).catch((error: unknown) => console.error(`${MODULE_ID} | Codex bond failed`, error));
}

async function leave(holder: Actor, item: Record<string, unknown>): Promise<void> {
  if (partyHoldsCodex()) return;
  await addRegard(1);
  await setAway([...getAway(), { holder: holder.id!, day: today(), item }]);
  const actor = holder.name ?? '';
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: holder }), content: `<p>${t('left', { actor })}</p>` });
  await ChatMessage.create({ content: t('cost', { actor, regard: String(getRegard()) }), whisper: gmIds() });
}

/** Every actor outside the party, including unlinked tokens, that could be holding the Codex. */
function outsiders(): Actor[] {
  const actors: Actor[] = game.actors.filter((a) => !isPartyActor(a));
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) actors.push(token.actor as unknown as Actor);
    }
  }
  return actors;
}

function returnTo(id: string): Actor | undefined {
  const party = partyActors();
  return (party.find((p) => p.actor.id === id) ?? party.find((p) => !p.member) ?? party[0])?.actor;
}

async function bringBack(rested: boolean): Promise<void> {
  const away = getAway();
  if (!away.length) return;
  if (getGate() === 'closed') return setAway([]);
  const { due, waiting } = dueBack(away, today(), rested);
  const back = due.at(-1);
  if (!back) return;
  await setAway(waiting);
  if (partyHoldsCodex()) return;

  // There is only one Codex: wherever it went, it leaves there when it returns.
  for (const actor of outsiders()) {
    const copies = ([...actor.items] as unknown as ItemView[]).filter(isCodex).map((i) => i.id);
    if (copies.length) await actor.deleteEmbeddedDocuments('Item', copies);
  }
  const holder = returnTo(back.holder);
  if (!holder) return;
  const { _id, ...item } = back.item;
  await holder.createEmbeddedDocuments('Item', [item] as never);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: holder }),
    content: `<p>${t('returned', { actor: holder.name ?? '' })}</p>`,
  });
}

let timer: ReturnType<typeof setTimeout> | undefined;

function onDeleteItem(item: ItemView & { parent?: unknown; toObject(): Record<string, unknown> }): void {
  if (!isActiveGM() || !isCodex(item) || getRegard() === 0) return;
  const holder = item.parent;
  if (!(holder instanceof Actor) || !isPartyActor(holder)) return;
  const source = item.toObject();
  clearTimeout(timer);
  timer = setTimeout(() => queue(() => leave(holder, source)), SETTLE_MS);
}

export function registerBond(): void {
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID as never, SETTING as never, {
      scope: 'world',
      config: false,
      type: Object,
      default: { away: [] },
    } as never);
  });

  Hooks.once('ready', () => {
    if (isActiveGM()) queue(() => bringBack(false));
  });

  Hooks.on('deleteItem', onDeleteItem as never);
  Hooks.on('updateWorldTime', (() => {
    if (isActiveGM()) queue(() => bringBack(false));
  }) as never);
  // pf2e passes this option to every client's hook, so the GM sees the party rest.
  Hooks.on('createChatMessage', ((message: ChatMessage, options: { restForTheNight?: boolean }) => {
    if (!isActiveGM() || !options.restForTheNight) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (actor && isPartyActor(actor)) queue(() => bringBack(true));
  }) as never);
}
