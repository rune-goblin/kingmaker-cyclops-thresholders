import { mount, unmount } from 'svelte';
import { MODULE_ID } from '../constants';
import { type Layout, coverOf } from '../cover';
import Codex from './Codex.svelte';

const { ApplicationV2 } = foundry.applications.api;

export class CodexApp extends ApplicationV2 {
  static override DEFAULT_OPTIONS = {
    tag: 'section',
    classes: ['kct-codex-app'],
    window: { icon: 'fa-solid fa-book-skull', resizable: true },
  };

  static SIZES: Record<Layout, { width: number; height: number }> = {
    cover: { width: 500, height: 800 },
    book: { width: 1040, height: 760 },
  };

  readonly actor: Actor;
  #component?: ReturnType<typeof mount>;
  #root?: HTMLElement;

  #layout: Layout;

  constructor(actor: Actor) {
    const layout: Layout = coverOf(actor) === 'open' ? 'book' : 'cover';
    super({ id: `kct-codex-${actor.id}`, position: { ...CodexApp.SIZES[layout] } });
    this.actor = actor;
    this.#layout = layout;
  }

  /** The cover is a tall single page and the open book a wide spread; the window keeps its centre as it changes. */
  #onLayout = (layout: Layout): void => {
    if (layout === this.#layout) return;
    this.#layout = layout;
    const { width, height } = CodexApp.SIZES[layout];
    const { left, top, width: was } = this.position;
    this.setPosition({ width, height, left: Math.max(0, left + (Number(was) - width) / 2), top });
  };

  override get title(): string {
    return game.i18n.localize(`${MODULE_ID}.codex.title`);
  }

  static open(actor: Actor): CodexApp {
    const existing = foundry.applications.instances.get(`kct-codex-${actor.id}`) as CodexApp | undefined;
    const app = existing ?? new CodexApp(actor);
    app.render({ force: true });
    if (existing) app.bringToFront();
    return app;
  }

  // AppV2 calls _renderHTML on every render; mounting once keeps Svelte's state and avoids leaking components.
  protected override async _renderHTML(): Promise<HTMLElement> {
    if (!this.#component) {
      this.#root = document.createElement('div');
      this.#root.classList.add('kct-codex-root');
      this.#component = mount(Codex, { target: this.#root, props: { actor: this.actor, onLayout: this.#onLayout } });
    }
    return this.#root!;
  }

  protected override _replaceHTML(result: HTMLElement, content: HTMLElement): void {
    content.replaceChildren(result);
  }

  protected override async _preClose(): Promise<void> {
    if (this.#component) {
      unmount(this.#component);
      this.#component = undefined;
      this.#root = undefined;
    }
  }
}
