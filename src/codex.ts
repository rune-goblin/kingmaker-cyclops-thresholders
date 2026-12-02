import { MODULE_ID } from './constants';
import { isCodex, type ItemView } from './regard';
import { readLearnLink } from './learn';
import { canUsePower, powerOfSlug, promptOpenPage, setPowerUses } from './powers';
import { rollLearn, rollWatcher } from './reading';
import { CodexApp } from './ui/CodexApp';

/** The character reading the book: whoever carries it, else the user's own character or selected token. */
export function codexReader(item?: { actor?: Actor | null } | null): Actor | null {
  const owner = item?.actor;
  if (owner?.type === 'character') return owner;
  return game.user.character ?? canvas?.tokens?.controlled[0]?.actor ?? null;
}

export function openCodex(item?: { actor?: Actor | null } | null): void {
  const reader = codexReader(item);
  if (!reader) {
    ui.notifications.warn(game.i18n.localize(`${MODULE_ID}.codex.noReader`));
    return;
  }
  CodexApp.open(reader);
}

type CodexSource = { actor?: Actor | null } | null | undefined;

interface AppLike {
  actor?: Actor | null;
  item?: { actor?: Actor | null } | null;
}

function appOf(element: Element): AppLike | undefined {
  const window = element.closest('.application, .app');
  if (!window) return undefined;
  const appId = (window as HTMLElement).dataset.appid;
  const v1 = appId ? (ui.windows as Record<string, unknown>)[appId] : undefined;
  return (v1 ?? foundry.applications.instances.get(window.id)) as AppLike | undefined;
}

/** The Codex whose description link was clicked: a row on an actor sheet, an item sheet or a chat card. */
function codexFromEvent(event: Event | undefined): CodexSource {
  const target = event?.target;
  if (!(target instanceof Element)) return undefined;
  const app = appOf(target);
  const itemId = (target.closest('[data-item-id]') as HTMLElement | null)?.dataset.itemId;
  if (app?.actor && itemId) return app.actor.items.get(itemId) as CodexSource;
  if (app?.item) return app.item;
  const messageId = (target.closest('[data-message-id]') as HTMLElement | null)?.dataset.messageId;
  return messageId ? ((game.messages.get(messageId) as { item?: CodexSource } | undefined)?.item ?? undefined) : undefined;
}

/** Who rolls a Learn link, in pf2e's order: the owned actor sheet it sits on, the selected tokens or assigned character, then the Codex's holder or the card's speaker. */
function learnReaders(link: Element): Actor[] {
  const app = appOf(link);
  if (app?.actor?.isOwner && !app.item) return [app.actor];
  const selected = (canvas?.tokens?.controlled ?? []).flatMap((t) => (t.actor?.isOwner ? [t.actor as unknown as Actor] : []));
  if (selected.length) return selected;
  if (game.user.character) return [game.user.character];
  const messageId = (link.closest('[data-message-id]') as HTMLElement | null)?.dataset.messageId;
  const speaker = messageId ? (game.messages.get(messageId)?.speakerActor as Actor | null | undefined) : undefined;
  const parent = app?.item?.actor ?? speaker;
  return parent?.isOwner ? [parent] : [];
}

function skipDialog(event: MouseEvent): boolean {
  const skip = !(game.user as unknown as { settings: { showCheckDialogs: boolean } }).settings.showCheckDialogs;
  return event.shiftKey ? !skip : skip;
}

/**
 * Learn links in the Codex description and the retry card print one DC, but each reader rolls against their own.
 * pf2e handles inline checks on the document's bubble phase; this window capture listener takes Codex links first.
 */
export function registerLearnLinks(): void {
  window.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[data-pf2-repost]')) return;
      const link = target.closest<HTMLElement>('a[data-pf2-check], span[data-pf2-check]');
      const options = (link?.dataset.pf2RollOptions ?? '').split(',').map((o) => o.trim());
      const learn = link ? readLearnLink(link.dataset.pf2Check, options) : null;
      if (!link || !learn) return;
      event.stopPropagation();
      event.preventDefault();
      const readers = learnReaders(link);
      if (!readers.length) {
        ui.notifications.warn(game.i18n.localize(`${MODULE_ID}.codex.noReader`));
        return;
      }
      for (const reader of readers) {
        rollLearn(reader, learn.slug, learn.skill, skipDialog(event)).catch((error: unknown) =>
          console.error(`${MODULE_ID} | Learn a Spell roll failed`, error),
        );
      }
    },
    { capture: true },
  );
}

/** The Open the Codex macro, run from the hotbar or from the link in the Codex's own description. */
export function openCodexFrom(event?: Event): void {
  openCodex(codexFromEvent(event));
}

/** The GM's Watcher macro: every selected token, else the user's own character. */
export async function runWatcher(): Promise<void> {
  const selected = (canvas?.tokens?.controlled ?? []).flatMap((t) => (t.actor ? [t.actor as unknown as Actor] : []));
  const actors = selected.length ? selected : game.user.character ? [game.user.character] : [];
  if (!actors.length) {
    ui.notifications.warn(game.i18n.localize(`${MODULE_ID}.codex.noReader`));
    return;
  }
  for (const actor of actors) await rollWatcher(actor);
}

interface SheetLike {
  item: ItemView & { actor?: Actor | null };
}

function codexButton(sheet: SheetLike): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'kct-open-codex-button';
  const icon = document.createElement('i');
  icon.className = 'fa-solid fa-book-skull';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, ` ${game.i18n.localize(`${MODULE_ID}.codex.open`)}`);
  button.addEventListener('click', (event) => {
    event.preventDefault();
    openCodex(sheet.item);
  });
  return button;
}

const OPEN_ATTR = 'data-kct-open-codex';

function codexOpener(): HTMLElement {
  const figure = document.createElement('figure');
  figure.className = 'kct-codex-open';
  const img = document.createElement('img');
  img.className = 'nopopout';
  img.src = `modules/${MODULE_ID}/assets/icons/codex-of-the-coterminous-gate.webp`;
  img.alt = '';
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute(OPEN_ATTR, '');
  const icon = document.createElement('i');
  icon.className = 'fa-solid fa-book-skull';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, ` ${game.i18n.localize(`${MODULE_ID}.codex.open`)}`);
  figure.append(img, button);
  return figure;
}

/** `@CodexOpen` draws the Codex's icon over a button that opens it for the user's character or selected token. */
export function registerCodexOpener(): void {
  Hooks.once('init', () => {
    CONFIG.TextEditor.enrichers.push({ pattern: /@CodexOpen\b/g, enricher: async () => codexOpener() });
  });
  // Enriched journal HTML is re-parsed from a string, so a listener on the button itself would not survive.
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest(`[${OPEN_ATTR}]`)) return;
    event.preventDefault();
    openCodex();
  });
}

/** Using the Open Page from the sheet opens the Codex, where the reader picks the page. */
export function registerOpenPageAction(): void {
  Hooks.on('createChatMessage', ((message: ChatMessage & { item?: { type?: string; slug?: string | null } | null }, _options: unknown, userId: string) => {
    if (userId !== game.user.id) return;
    const item = message.item;
    if (item?.type !== 'action' || powerOfSlug(item.slug) !== 'openPage') return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor) return;
    // A reader who can't use the power sees why in the window.
    if (!canUsePower(actor, 'openPage')) {
      CodexApp.open(actor);
      return;
    }
    // pf2e spent the use before posting, but the page only opens once the reader picks a spell.
    setPowerUses(actor, 'openPage', 1)
      .then(() => promptOpenPage(actor))
      .catch((error: unknown) => console.error(`${MODULE_ID} | Open Page failed`, error));
  }) as never);
}

export function registerCodexSheet(): void {
  // pf2e item sheets are ApplicationV1 and rebuild their content on every render, so the button goes back in each time.
  Hooks.on('renderItemSheetPF2e', ((sheet: SheetLike, html: HTMLElement | { 0?: HTMLElement }) => {
    if (!isCodex(sheet.item)) return;
    const root = html instanceof HTMLElement ? html : html[0];
    if (!root || root.querySelector('.kct-open-codex-button')) return;
    const target = root.querySelector('.sheet-content > .sidebar') ?? root.querySelector('.tab.description');
    target?.prepend(codexButton(sheet));
  }) as never);

  Hooks.on('getItemSheetPF2eHeaderButtons', ((sheet: SheetLike, buttons: Record<string, unknown>[]) => {
    if (!isCodex(sheet.item)) return;
    buttons.unshift({
      label: `${MODULE_ID}.codex.open`,
      class: 'kct-open-codex',
      icon: 'fa-solid fa-book-skull',
      onclick: () => openCodex(sheet.item),
    });
  }) as never);
}
