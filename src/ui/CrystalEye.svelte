<script lang="ts">
  import { MODULE_ID } from '../constants';
  import { CRYSTAL, packBeads } from '../beads';

  let { regard, max, label }: { regard: number; max: number; label: string } = $props();

  const ART = `modules/${MODULE_ID}/assets/icons/regard`;
  const all = $derived(packBeads(max));
  const beads = $derived(all.slice(0, Math.max(0, Math.min(regard, all.length))));

  // Beads already in the glass stay put; only those added since the last change fall in.
  let dropFrom = $state(Infinity);
  let stirring = $state(false);
  let last: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const now = regard;
    if (last !== undefined && now > last) {
      dropFrom = last;
      stirring = false;
      clearTimeout(timer);
      // Restart the glow on the next frame so a second rise replays it.
      requestAnimationFrame(() => (stirring = true));
      timer = setTimeout(() => (stirring = false), 1600);
    }
    last = now;
  });

  $effect(() => () => clearTimeout(timer));

  const pct = (n: number) => `${n * 100}%`;
</script>

<div class="crystal" class:stirring role="img" aria-label={label}>
  <img class="glass" src="{ART}/crystal-eye.webp" alt="" />
  <div class="inside" style:clip-path="circle({pct(CRYSTAL.r)} at {pct(CRYSTAL.x)} {pct(CRYSTAL.y)})">
    {#each beads as bead, i (i)}
      <img
        class="bead"
        class:drop={i >= dropFrom}
        src="{ART}/beads/bead-{bead.sprite}.webp"
        alt=""
        style:left={pct(CRYSTAL.x + (bead.x - bead.r) * CRYSTAL.r)}
        style:top={pct(CRYSTAL.y + (bead.y - bead.r) * CRYSTAL.r)}
        style:width={pct(2 * bead.r * CRYSTAL.r)}
        style:--delay="{Math.max(0, i - dropFrom) * 140}ms"
      />
    {/each}
  </div>
  <img class="front" src="{ART}/crystal-eye.webp" alt="" />
</div>

<style>
  .crystal {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    filter: drop-shadow(0 0 10px rgb(180 142 240 / 0.25));
  }

  .crystal.stirring {
    animation: stir 1.6s ease-out;
  }

  img {
    position: absolute;
    border: none;
  }

  .glass,
  .front,
  .inside {
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .inside {
    position: absolute;
  }

  /* The glass laid back over the beads, so they sit inside it. */
  .front {
    mix-blend-mode: screen;
    opacity: 0.55;
    pointer-events: none;
  }

  .bead {
    aspect-ratio: 1;
  }

  .bead.drop {
    animation: drop 0.9s cubic-bezier(0.3, 0, 0.4, 1) both;
    animation-delay: var(--delay);
  }

  @keyframes drop {
    0% {
      transform: translateY(-420%);
      opacity: 0;
    }
    15% {
      opacity: 1;
    }
    70% {
      transform: translateY(6%);
    }
    85% {
      transform: translateY(-4%);
    }
    100% {
      transform: none;
    }
  }

  @keyframes stir {
    40% {
      filter: drop-shadow(0 0 22px rgb(180 142 240 / 0.7));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .crystal.stirring,
    .bead.drop {
      animation: none;
    }
  }
</style>
