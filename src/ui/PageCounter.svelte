<script lang="ts">
  import { tick } from 'svelte';
  import { MODULE_ID } from '../constants';
  import { PAGES, PAGES_SETTING, type PageState, pageState, setPagesDestroyed, setPagesShown } from '../pages';
  import { PageFire } from './pageFire';

  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.pages.${key}`, data) : game.i18n.localize(`${MODULE_ID}.pages.${key}`);
  const ICONS = `modules/${MODULE_ID}/assets/icons/pages`;
  const isGM = game.user.isGM;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pages = $state<PageState>(pageState());
  // Pages that fell since the last update burn as they go; ones already gone on load stay still.
  const BURN_MS = 1600;
  interface Burn {
    id: number;
    page: number;
    flash: string;
  }
  let burns = $state<Burn[]>([]);
  let nextBurn = 0;
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  const burnOf = (page: number) => burns.find((b) => b.page === page);

  let stage = $state<HTMLCanvasElement>();
  const pageEls: HTMLElement[] = [];
  let fire: PageFire | undefined;

  $effect(() => {
    if (!stage || reduced) return;
    try {
      fire = new PageFire(stage);
    } catch (error) {
      // No WebGL context to spare: the CSS flash still marks each fallen page.
      console.warn(`${MODULE_ID} | Page fire unavailable`, error);
      return;
    }
    return () => {
      fire?.destroy();
      fire = undefined;
    };
  });

  function ignite(page: number): void {
    const el = pageEls[page];
    if (!el || !stage || !fire) return;
    const box = el.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    fire.burn({ x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height });
  }

  $effect(() => {
    const onSetting = (setting: { key?: string }) => {
      if (setting.key !== `${MODULE_ID}.${PAGES_SETTING}`) return;
      const next = pageState();
      const fell = Array.from({ length: PAGES }, (_, i) => i).filter((i) => i >= pages.destroyed && i < next.destroyed);
      pages = next;
      if (reduced) return;
      for (const page of fell) {
        const burn = { id: nextBurn++, page, flash: `--fx: ${rand(40, 60)}%; --fy: ${rand(48, 64)}%; --time: ${Math.round(rand(600, 800))}ms` };
        burns = [...burns.filter((b) => b.page !== page), burn];
        setTimeout(() => (burns = burns.filter((b) => b.id !== burn.id)), BURN_MS);
      }
      // A fall can also reveal the counter, so the canvas and its fire mount only after this update.
      void tick().then(() => fell.forEach(ignite));
    };
    const ids = (['createSetting', 'updateSetting'] as const).map((hook) => [hook, Hooks.on(hook as never, onSetting as never)] as const);
    return () => ids.forEach(([hook, id]) => Hooks.off(hook as never, id as never));
  });

  function setTo(index: number): void {
    const destroyed = pages.destroyed === index + 1 ? index : index + 1;
    setPagesDestroyed(destroyed).catch((error: unknown) => console.error(`${MODULE_ID} | Page counter failed`, error));
  }

  const label = $derived(t('count', { destroyed: String(pages.destroyed), total: String(PAGES) }));
</script>

{#if pages.shown}
  <section class="kct-page-counter" role="status" aria-label={label}>
    <h2>{t('name')}</h2>
    <div class="pages">
      <ol>
        {#each { length: PAGES } as _, i (i)}
          {@const gone = i < pages.destroyed}
          {@const burn = burnOf(i)}
          <li class:gone class:burning={!!burn} bind:this={pageEls[i]}>
            {#if burn}
              {#key burn.id}<span class="flash" style={burn.flash} aria-hidden="true"></span>{/key}
            {/if}
            {#if isGM}
              <button
                type="button"
                aria-label={t('gmSet', { destroyed: String(pages.destroyed === i + 1 ? i : i + 1) })}
                data-tooltip={t('gmSet', { destroyed: String(pages.destroyed === i + 1 ? i : i + 1) })}
                onclick={() => setTo(i)}
              >
                <img class="intact" src="{ICONS}/page-intact.webp" alt="" />
                <img class="destroyed" src="{ICONS}/page-destroyed.webp" alt="" />
              </button>
            {:else}
              <img class="intact" src="{ICONS}/page-intact.webp" alt="" />
              <img class="destroyed" src="{ICONS}/page-destroyed.webp" alt="" />
            {/if}
          </li>
        {/each}
      </ol>
      <canvas class="stage" bind:this={stage} aria-hidden="true"></canvas>
    </div>
    <p>{label}</p>
    {#if isGM}
      <div class="gm">
        <button type="button" aria-label={t('gmReset')} data-tooltip={t('gmReset')} onclick={() => setPagesDestroyed(0)}>
          <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
        </button>
        <button type="button" aria-label={t('gmHide')} data-tooltip={t('gmHide')} onclick={() => setPagesShown(false)}>
          <i class="fa-solid fa-eye-slash" aria-hidden="true"></i>
        </button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .kct-page-counter {
    position: fixed;
    top: 0.75rem;
    left: 50%;
    z-index: 60;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 0.5rem 0.9rem 0.45rem;
    border: 1px solid rgb(180 142 240 / 0.25);
    border-radius: 8px;
    background: rgb(29 26 34 / 0.55);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.35);
    backdrop-filter: blur(6px);
    color: #e4dccd;
    transform: translateX(-50%);
  }

  h2 {
    margin: 0;
    border: none;
    color: #f4d98a;
    font-size: 0.95rem;
    letter-spacing: 0.04em;
  }

  ol {
    display: flex;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    width: 2.6rem;
    aspect-ratio: 4 / 5;
  }

  li button {
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }

  li img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border: none;
    transition: opacity 0.6s ease;
  }

  .destroyed,
  .gone .intact {
    opacity: 0;
  }

  .gone .destroyed {
    opacity: 1;
  }

  /* The swap lands while the flames are thickest, so the fire masks it. */
  .burning img {
    transition: opacity 0.2s linear 0.4s;
  }

  .pages {
    position: relative;
  }

  .stage {
    position: absolute;
    inset: -4.5rem -1.5rem -0.75rem;
    width: calc(100% + 3rem);
    height: calc(100% + 5.25rem);
    pointer-events: none;
    z-index: 2;
  }

  .flash {
    position: absolute;
    z-index: 1;
    pointer-events: none;
    left: var(--fx);
    top: var(--fy);
    width: 120%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(255 190 90 / 0.45) 0%, rgb(255 130 40 / 0.3) 25%, rgb(200 60 10 / 0.12) 48%, rgb(120 20 0 / 0) 70%);
    mix-blend-mode: screen;
    transform: translate(-50%, -50%) scale(0.15);
    animation: kct-flash var(--time) ease-out forwards;
  }

  @keyframes kct-flash {
    0% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.15);
    }
    15% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(1.15);
    }
  }

  p {
    margin: 0;
    font-size: 0.8rem;
    color: #b9afc6;
  }

  .gm {
    position: absolute;
    top: 0.3rem;
    right: 0.35rem;
    display: flex;
    gap: 0.15rem;
  }

  .gm button {
    width: 1.4rem;
    height: 1.4rem;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    color: #b9afc6;
    font-size: 0.75rem;
    line-height: 1;
    cursor: pointer;
  }

  .gm button:hover,
  .gm button:focus-visible {
    color: #f4d98a;
  }

  @media (prefers-reduced-motion: reduce) {
    li img {
      transition: none;
    }
  }
</style>
