import { MODULE_ID } from './constants';
import { packBeads } from './beads';
import { MAX_REGARD, OMENS, SETTING, getRegard, omenIndex, regardIcon } from './regard';

const BEADS = `modules/${MODULE_ID}/assets/icons/regard/beads`;

export interface TrackStretch {
  key: string;
  at: number;
  beads: { sprite: number; filled: boolean }[];
  /** Omens stack, so every omen at or below the current Regard is in force. */
  reached: boolean;
  current: boolean;
}

/** Each omen's stretch runs from its threshold up to the next. */
export function trackStretches(regard: number): TrackStretch[] {
  const sprites = packBeads(MAX_REGARD).map((b) => b.sprite);
  const current = omenIndex(regard);
  return OMENS.map((omen, i) => {
    const first = Math.max(1, omen.at);
    const last = i + 1 < OMENS.length ? OMENS[i + 1].at - 1 : MAX_REGARD;
    return {
      key: omen.key,
      at: omen.at,
      beads: sprites.slice(first - 1, last).map((sprite, n) => ({ sprite, filled: first + n <= regard })),
      reached: regard >= omen.at,
      current: i === current,
    };
  }).filter((s) => s.beads.length > 0);
}

function omenName(key: string): string {
  return game.i18n.localize(`${MODULE_ID}.regard.omens.${key}.name`);
}

function labelFor(el: HTMLElement, regard: number): string {
  const label = game.i18n.format(`${MODULE_ID}.regard.track`, {
    regard: String(regard),
    max: String(MAX_REGARD),
    omen: omenName(OMENS[omenIndex(regard)].key),
  });
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  return label;
}

function renderTrack(el: HTMLElement): void {
  const regard = getRegard();
  const label = labelFor(el, regard);
  const stretch = (s: TrackStretch) => {
    const beads = s.beads
      .map((b) =>
        b.filled
          ? `<img class="kct-track-bead nopopout" src="${BEADS}/bead-${b.sprite}.webp" alt="">`
          : '<span class="kct-track-bead empty"></span>',
      )
      .join('');
    const classes = ['kct-track-stretch', s.reached ? 'reached' : '', s.current ? 'current' : ''];
    return `<div class="${classes.filter(Boolean).join(' ')}" style="flex-grow: ${s.beads.length}"><div class="kct-track-beads">${beads}</div><span class="kct-track-omen">${omenName(s.key)}</span></div>`;
  };
  el.innerHTML = `<p class="kct-track-label">${label}</p><div class="kct-track-row">${trackStretches(regard)
    .map(stretch)
    .join('')}</div>`;
}

function renderEye(el: HTMLElement): void {
  const regard = getRegard();
  labelFor(el, regard);
  el.innerHTML = `<img class="kct-mast-icon nopopout" src="${regardIcon(regard)}" alt=""><span class="kct-eye-value">${regard}</span>`;
}

const ELEMENTS = { 'kct-regard-track': renderTrack, 'kct-regard-eye': renderEye };

/**
 * `@CodexRegardTrack` draws the party's Regard as beads by omen, and `@CodexRegardEye` as the crystal eye with its
 * value. Both redraw whenever Regard changes.
 */
export function registerRegardTrack(): void {
  Hooks.once('init', () => {
    for (const [tag, render] of Object.entries(ELEMENTS)) {
      if (customElements.get(tag)) continue;
      // Defined here because HTMLElement exists only in the browser, and the unit tests import this module in Node.
      customElements.define(
        tag,
        class extends HTMLElement {
          #hook?: number;

          connectedCallback(): void {
            render(this);
            this.#hook = Hooks.on('updateSetting', ((setting: { key: string }) => {
              if (setting.key === `${MODULE_ID}.${SETTING}`) render(this);
            }) as never);
          }

          disconnectedCallback(): void {
            if (this.#hook !== undefined) Hooks.off('updateSetting', this.#hook);
          }
        },
      );
    }
    CONFIG.TextEditor.enrichers.push({
      pattern: /@CodexRegard(Track|Eye)/g,
      enricher: async (match) => document.createElement(`kct-regard-${match[1].toLowerCase()}`),
    });
  });
}
