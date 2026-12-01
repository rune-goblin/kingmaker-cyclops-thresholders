<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';

  let {
    art,
    sealedArt,
    name,
    text,
    closeLabel,
    reveal,
    onclose,
  }: { art: string; sealedArt: string; name: string; text: string; closeLabel: string; reveal: boolean; onclose: () => void } = $props();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The ink holds long enough to be seen crawling before it lets go of the page.
  const HOLD_MS = reduced ? 0 : 1400;

  let lifted = $state(false);
  let settled = $state(false);
  let inkMissing = $state(false);
  let closeButton = $state<HTMLButtonElement>();

  onMount(() => {
    closeButton?.focus();
    if (!reveal) {
      lifted = settled = true;
      return;
    }
    const lift = setTimeout(() => (lifted = true), HOLD_MS);
    const settle = setTimeout(() => (settled = true), HOLD_MS + (reduced ? 0 : 1600));
    return () => {
      clearTimeout(lift);
      clearTimeout(settle);
    };
  });

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onclose();
    }
  }
</script>

<svelte:window {onkeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  class="kct-colophon-hero"
  class:reduced
  role="dialog"
  aria-modal="true"
  aria-label={name}
  tabindex="-1"
  transition:fade={{ duration: reduced ? 0 : 300 }}
  onclick={(event) => event.target === event.currentTarget && onclose()}
>
  <svg class="filter" aria-hidden="true" focusable="false">
    <filter id="kct-ink-crawl-hero">
      <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="11">
        <animate attributeName="baseFrequency" dur="8s" values="0.02;0.03;0.017;0.02" repeatCount="indefinite" />
      </feTurbulence>
      <feDisplacementMap in="SourceGraphic" scale="16" />
    </filter>
  </svg>

  <button type="button" class="close" aria-label={closeLabel} bind:this={closeButton} onclick={onclose}>
    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
  </button>

  <figure>
    <div class="plate">
      <img class="art" src={art} alt={name} />
      {#if !inkMissing}
        <img class="ink" class:lifted src={sealedArt} alt="" aria-hidden="true" onerror={() => (inkMissing = true)} />
      {/if}
    </div>
    {#if settled}
      <figcaption in:fade={{ duration: reduced ? 0 : 700 }}>
        <h2>{name}</h2>
        <p>{text}</p>
      </figcaption>
    {/if}
  </figure>
</div>

<style>
  .kct-colophon-hero {
    position: fixed;
    inset: 0;
    z-index: 10000;
    display: grid;
    place-items: center;
    padding: 3vh 3vw;
    background: rgb(12 9 6 / 0.88);
    backdrop-filter: blur(3px);
    cursor: zoom-out;
  }

  .filter {
    position: absolute;
    width: 0;
    height: 0;
  }

  figure {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    margin: 0;
    cursor: default;
  }

  .plate {
    position: relative;
    height: min(78vh, calc(94vw * 5 / 4));
    aspect-ratio: 4 / 5;
    box-shadow: 0 12px 48px rgb(0 0 0 / 0.6);
  }

  .plate img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border: none;
  }

  .ink {
    filter: url(#kct-ink-crawl-hero);
    transition: opacity 1.6s ease-in;
  }

  .ink.lifted {
    opacity: 0;
  }

  .reduced .ink {
    filter: none;
    transition: none;
  }

  figcaption {
    max-width: min(36rem, 90vw);
    color: #efe3c8;
    text-align: center;
  }

  figcaption h2 {
    margin: 0 0 0.3rem;
    border: none;
    color: #f4d98a;
    font-family: var(--font-h1, serif);
    font-size: 1.6rem;
  }

  figcaption p {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.45;
  }

  .close {
    position: absolute;
    top: 1.2rem;
    right: 1.2rem;
    width: 2.4rem;
    height: 2.4rem;
    border: 1px solid rgb(239 227 200 / 0.4);
    border-radius: 50%;
    background: rgb(12 9 6 / 0.6);
    color: #efe3c8;
    font-size: 1.1rem;
    line-height: 1;
    cursor: pointer;
  }

  .close:hover,
  .close:focus-visible {
    border-color: #f4d98a;
    color: #f4d98a;
  }
</style>
