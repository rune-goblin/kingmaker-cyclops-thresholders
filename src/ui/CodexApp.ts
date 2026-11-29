import { mount, unmount } from 'svelte';
import { MODULE_ID } from '../constants';
import Codex from './Codex.svelte';

const { ApplicationV2 } = foundry.applications.api;

export class CodexApp extends ApplicationV2 {
  static override DEFAULT_OPTIONS = {
    tag: 'section',
    classes: ['kct-codex-app'],
    window: { icon: 'fa-solid fa-book-skull', resizable: true },
    position: { width: 560, height: 720 },
  };

  readonly actor: Actor;
  #component?: ReturnType<typeof mount>;
  #root?: HTMLElement;

  constructor(actor: Actor) {
    super({ id: `kct-codex-${actor.id}` });
    this.actor = actor;
  }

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
      this.#component = mount(Codex, { target: this.#root, props: { actor: this.actor } });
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
