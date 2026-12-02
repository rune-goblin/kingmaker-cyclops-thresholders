<script lang="ts">
  import { onMount, untrack } from 'svelte';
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

  let lifted = $state(untrack(() => !reveal));
  let settled = $state(untrack(() => !reveal));
  let inkMissing = $state(false);
  let closeButton = $state<HTMLButtonElement>();

  onMount(() => {
    closeButton?.focus();
    if (!reveal) return;
    const lift = setTimeout(() => (lifted = true), HOLD_MS);
    const settle = setTimeout(() => (settled = true), HOLD_MS + (reduced ? 0 : 1600));
    return () => {
      clearTimeout(lift);
      clearTimeout(settle);
    };
  });

  // Foundry's styles can stretch the figure or the filter over the backdrop, so test what was hit, not where the listener sits.
  function onbackdrop(event: MouseEvent): void {
    if (!(event.target as Element).closest('.plate, h2, figcaption, .close')) onclose();
  }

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
  onclick={onbackdrop}
>
  <svg class="filter" aria-hidden="true" focusable="false">
    <!-- The noise holds still and circles, so the ink eddies. The region overhangs the page by more than the
         circle's radius, so the shifted noise never exposes an empty edge. -->
    <filter id="kct-ink-crawl-hero" x="-0.6" y="-0.6" width="2.2" height="2.2">
      <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="1" seed="11" result="noise" />
      <feOffset in="noise" result="eddy">
        <animate attributeName="dx" values="220;-220;220" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.37 0 0.63 1;0.37 0 0.63 1" dur="84s" repeatCount="indefinite" />
        <animate attributeName="dy" values="220;-220;220" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.37 0 0.63 1;0.37 0 0.63 1" dur="84s" begin="-21s" repeatCount="indefinite" />
      </feOffset>
      <feDisplacementMap in="SourceGraphic" in2="eddy" scale="56" />
    </filter>
  </svg>

  <button type="button" class="close" aria-label={closeLabel} bind:this={closeButton} onclick={onclose}>
    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
  </button>

  <figure>
    <h2 class:hidden={!settled}>{name}</h2>
    <div class="plate">
      <img class="art" src={art} alt={name} />
      {#if reveal && !inkMissing}
        <div class="ink" class:lifted aria-hidden="true">
          <img src={sealedArt} alt="" onerror={() => (inkMissing = true)} />
          <img class="crawl" src={sealedArt} alt="" />
        </div>
      {/if}
    </div>
    <figcaption class:hidden={!settled}>{text}</figcaption>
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
    pointer-events: none;
    width: 0;
    height: 0;
  }

  figure {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    margin: 0;
  }

  .plate,
  h2,
  figcaption {
    cursor: default;
  }

  .plate {
    position: relative;
    height: min(70vh, calc(94vw * 5 / 4));
    aspect-ratio: 4 / 5;
    overflow: hidden;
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

  .plate .ink {
    position: absolute;
    inset: 0;
    transition: opacity 1.6s ease-in;
  }

  /* The warped copy fades out toward the edges, clear for half the warp's scale, so a still margin of the page beneath holds the outline. */
  .ink .crawl {
    filter: url(#kct-ink-crawl-hero);
    mask-image:
      linear-gradient(to right, transparent 32px, #000 calc(32px + 12%), #000 calc(88% - 32px), transparent calc(100% - 32px)),
      linear-gradient(to bottom, transparent 32px, #000 calc(32px + 10%), #000 calc(90% - 32px), transparent calc(100% - 32px));
    mask-composite: intersect;
  }

  .ink.lifted {
    opacity: 0;
    visibility: hidden;
    transition: opacity 1.6s ease-in, visibility 0s linear 1.6s;
  }

  .reduced .ink {
    transition: none;
  }

  .reduced .ink .crawl {
    display: none;
  }

  /* Title and caption hold their space while hidden, so the page doesn't jump when they appear. */
  h2,
  figcaption {
    max-width: min(44rem, 90vw);
    text-align: center;
    transition: opacity 0.7s ease-out;
  }

  .hidden {
    opacity: 0;
  }

  .reduced h2,
  .reduced figcaption {
    transition: none;
  }

  /* Foundry's display fonts set headings in capitals. */
  h2 {
    margin: 0;
    border: none;
    color: #f4d98a;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    font-size: 2rem;
    font-weight: 600;
    line-height: 1.2;
    text-transform: none;
    text-shadow: none;
  }

  figcaption {
    color: #efe3c8;
    font-family: var(--sans-serif, Roboto, sans-serif);
    font-size: 1.3rem;
    font-style: normal;
    line-height: 1.5;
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
