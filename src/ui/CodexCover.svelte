<script lang="ts">
  import { MODULE_ID } from '../constants';
  import type { Cover } from '../cover';
  import { WATCHER_DC } from '../reading';

  let {
    actor,
    cover,
    opening,
    busy,
    will,
    onRoll,
    onOpen,
  }: {
    actor: Actor;
    cover: Exclude<Cover, 'open'>;
    opening: boolean;
    busy: boolean;
    will: string;
    onRoll: () => void;
    onOpen: () => void;
  } = $props();

  const ASSETS = `modules/${MODULE_ID}/assets`;
  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.cover.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.cover.${key}`);

  // The book clenches when a save seals it while the reader watches.
  let clench = $state(false);
  let was: Cover | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const now = cover;
    if (was === 'closed' && now === 'sealed') {
      clench = true;
      timer = setTimeout(() => (clench = false), 700);
    }
    was = now;
  });
  $effect(() => () => clearTimeout(timer));

  let reaching = $state(false);
</script>

<div class="cover" class:sealed={cover === 'sealed'} class:opening class:clench class:reaching>
  <div class="stage">
    {#if cover === 'sealed'}
      <img class="book clasped" src="{ASSETS}/icons/codex-of-the-coterminous-gate.webp" alt="" />
    {:else}
      <div class="frame">
        <div class="breath"><img class="book" src="{ASSETS}/images/codex-cover-reaching.webp" alt="" /></div>
        <button
        type="button"
        class="gaze"
        disabled={busy || opening || !actor.isOwner}
        data-tooltip={game.i18n.format(`${MODULE_ID}.codex.watcher.tip`, { dc: String(WATCHER_DC) })}
        onclick={onRoll}
        onpointerenter={() => (reaching = true)}
        onpointerleave={() => (reaching = false)}
        onfocus={() => (reaching = true)}
        onblur={() => (reaching = false)}
      >
        <i class="fa-solid fa-eye" aria-hidden="true"></i>
        <span class="verb">{t('meet')}</span>
        <span class="numbers"><b>{will}</b> · {t('dc', { dc: String(WATCHER_DC) })}</span>
        </button>
      </div>
    {/if}
  </div>

  <footer>
    {#if cover === 'sealed'}
      <h2>{t('sealed')}</h2>
      <p class="subtitle">{t('sealedText', { actor: actor.name ?? '' })}</p>
    {:else}
      <h2>{t('reach')}</h2>
      <p class="subtitle">{t('prompt')}</p>
      <p class="stakes">{t('stakes')}</p>
    {/if}
    {#if game.user.isGM}
      <button type="button" class="gm" disabled={busy || opening} onclick={onOpen}>{t('gmOpen')}</button>
    {/if}
  </footer>
</div>

<style>
  .cover {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    height: 100%;
    color: #e4dccd;
    font-family: var(--sans-serif, Roboto, sans-serif);
    background:
      radial-gradient(ellipse at 50% 38%, rgb(180 142 240 / 0.22), transparent 62%),
      radial-gradient(ellipse at 50% 100%, rgb(199 107 152 / 0.1), transparent 55%),
      #0e0c12;
    overflow: hidden;
  }

  .stage {
    display: grid;
    place-items: center;
    min-height: 0;
    padding: 0.6rem 0.6rem 0;
    container-type: size;
  }

  /* Sized to the art, so the button stays on the keyhole at any window size. */
  .frame {
    position: relative;
    width: min(100cqw, 100cqh * 2 / 3);
    aspect-ratio: 2 / 3;
  }

  .breath {
    width: 100%;
    height: 100%;
    animation: breathe 5.5s ease-in-out infinite;
  }

  .book {
    width: 100%;
    height: 100%;
    border: none;
    object-fit: contain;
    /* The art's own backdrop fades into the window. */
    mask-image: radial-gradient(ellipse 62% 58% at 50% 48%, #000 70%, transparent 100%);
    transition:
      transform 0.5s cubic-bezier(0.2, 0.8, 0.3, 1.2),
      filter 0.5s;
  }

  .reaching .book {
    transform: scale(1.05) translateY(-1%);
    filter: drop-shadow(0 0 28px rgb(180 142 240 / 0.55)) saturate(1.15);
  }

  .clasped {
    width: auto;
    height: auto;
    max-width: 78%;
    max-height: 100%;
    mask-image: none;
    filter: saturate(0.7) brightness(0.8) drop-shadow(0 0 18px rgb(0 0 0 / 0.8));
  }

  /* Straddles the bottom edge of the book, clear of the cover. */
  .gaze {
    position: absolute;
    top: 88%;
    left: 50%;
    display: grid;
    grid-template-columns: auto auto;
    align-items: center;
    column-gap: 0.6rem;
    width: auto;
    height: auto;
    margin: 0;
    padding: 0.5rem 1.2rem 0.5rem 1rem;
    border: 1px solid rgb(228 220 205 / 0.35);
    border-radius: 999px;
    background: radial-gradient(circle, rgb(14 12 18 / 0.88) 55%, rgb(14 12 18 / 0.6));
    box-shadow:
      0 0 0 4px rgb(180 142 240 / 0.18),
      0 0 30px rgb(180 142 240 / 0.55);
    color: #e4dccd;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    line-height: 1.2;
    cursor: pointer;
    transform: translate(-50%, -50%);
    animation: pulse 2.8s ease-in-out infinite;
  }

  .gaze i {
    grid-row: span 2;
    color: #b48ef0;
    font-size: 1.5rem;
  }

  .verb,
  .numbers {
    justify-self: start;
    white-space: nowrap;
  }

  .verb {
    font-size: 1.1rem;
    font-weight: 600;
  }

  .numbers {
    color: #b9b0c2;
    font-size: 1.05rem;
    font-variant-numeric: tabular-nums;
  }

  .numbers b {
    color: #4fb3a9;
    font-size: 1.25rem;
  }

  .gaze:hover:not(:disabled),
  .gaze:focus-visible {
    border-color: #b48ef0;
    box-shadow:
      0 0 0 5px rgb(180 142 240 / 0.3),
      0 0 44px rgb(180 142 240 / 0.8);
  }

  .gaze:disabled {
    border-style: dashed;
    color: #9a90a3;
    cursor: default;
    animation: none;
  }

  .gaze:disabled b,
  .gaze:disabled i {
    color: #9a90a3;
  }

  footer {
    padding: 0.4rem 1.6rem 1.2rem;
    text-align: center;
  }

  h2 {
    margin: 0 0 0.35rem;
    border: none;
    color: #e4dccd;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 1.05;
    text-wrap: balance;
    text-shadow: 0 0 18px rgb(180 142 240 / 0.55);
  }

  p {
    margin: 0.15rem 0;
    color: #9a90a3;
    font-size: 0.88rem;
  }

  .subtitle {
    color: #c9bfd4;
    font-size: 1.02rem;
  }

  .stakes {
    font-size: 0.78rem;
    font-style: italic;
  }

  .sealed h2 {
    color: #d77fa8;
  }

  .gm {
    width: auto;
    height: auto;
    margin-top: 0.5rem;
    padding: 0.15rem 0.6rem;
    border: 1px dashed rgb(228 220 205 / 0.2);
    border-radius: 999px;
    background: none;
    color: #9a90a3;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .opening .book {
    animation: open 0.95s cubic-bezier(0.5, 0, 0.75, 0.5) forwards;
  }

  .opening .gaze,
  .opening footer {
    opacity: 0;
    transition: opacity 0.3s;
  }

  .clench .stage {
    animation: clench 0.6s ease-in-out;
  }

  @keyframes breathe {
    50% {
      transform: scale(1.018);
    }
  }

  @keyframes pulse {
    50% {
      box-shadow:
        0 0 0 6px rgb(180 142 240 / 0.12),
        0 0 40px rgb(180 142 240 / 0.7);
    }
  }

  /* The tentacles draw back, the seams flare, and the book swells toward the reader as it opens. */
  @keyframes open {
    30% {
      transform: scale(0.97);
      filter: brightness(1.3) drop-shadow(0 0 30px rgb(180 142 240 / 0.8));
    }
    100% {
      transform: scale(1.35);
      filter: brightness(2.2) blur(6px) drop-shadow(0 0 60px rgb(180 142 240 / 1));
      opacity: 0;
    }
  }

  @keyframes clench {
    15%,
    55% {
      transform: translateX(-6px) scale(0.97);
      filter: drop-shadow(0 0 24px rgb(199 107 152 / 0.9));
    }
    35%,
    75% {
      transform: translateX(6px) scale(0.97);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .breath,
    .gaze,
    .opening .book,
    .clench .stage {
      animation: none;
    }

    .reaching .book {
      transform: none;
    }
  }
</style>
