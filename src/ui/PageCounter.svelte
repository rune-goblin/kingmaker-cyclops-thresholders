<script lang="ts">
  import { MODULE_ID } from '../constants';
  import { PAGES, PAGES_SETTING, type PageState, pageState, setPagesDestroyed, setPagesShown } from '../pages';

  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.pages.${key}`, data) : game.i18n.localize(`${MODULE_ID}.pages.${key}`);
  const ICONS = `modules/${MODULE_ID}/assets/icons/pages`;
  const isGM = game.user.isGM;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pages = $state<PageState>(pageState());
  // Pages that fell since the last update flare as they go; ones already gone on load stay still.
  let burning = $state<number[]>([]);

  $effect(() => {
    const onSetting = (setting: { key?: string }) => {
      if (setting.key !== `${MODULE_ID}.${PAGES_SETTING}`) return;
      const next = pageState();
      const fell = Array.from({ length: PAGES }, (_, i) => i).filter((i) => i >= pages.destroyed && i < next.destroyed);
      burning = reduced ? [] : fell;
      pages = next;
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
    <ol>
      {#each { length: PAGES } as _, i (i)}
        {@const gone = i < pages.destroyed}
        <li class:gone class:burning={burning.includes(i)}>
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
    border: 1px solid rgb(180 142 240 / 0.35);
    border-radius: 8px;
    background: rgb(29 26 34 / 0.92);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.5);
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

  .burning {
    animation: kct-page-burn 0.9s ease-out;
  }

  @keyframes kct-page-burn {
    0% {
      filter: brightness(1);
      transform: none;
    }
    30% {
      filter: brightness(1.8) sepia(1) saturate(4) hue-rotate(-20deg);
      transform: translateY(-2px) rotate(-3deg);
    }
    100% {
      filter: brightness(1);
      transform: none;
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
