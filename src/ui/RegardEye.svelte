<script lang="ts">
  let { regard, max, label }: { regard: number; max: number; label: string } = $props();

  const uid = $props.id();
  const fill = $derived(Math.min(1, Math.max(0, regard / max)));

  let stirring = $state(false);
  let last: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const now = regard;
    if (last !== undefined && now > last) {
      stirring = false;
      clearTimeout(timer);
      // Restart the animation on the next frame so a second rise replays it.
      requestAnimationFrame(() => (stirring = true));
      timer = setTimeout(() => (stirring = false), 1600);
    }
    last = now;
  });

  $effect(() => () => clearTimeout(timer));
</script>

<svg class="eye" class:stirring viewBox="0 0 120 120" role="img" aria-label={label} style:--fill={fill}>
  <defs>
    <radialGradient id="{uid}-sclera" cx="50%" cy="45%" r="60%">
      <stop offset="0%" stop-color="#231d2d" />
      <stop offset="100%" stop-color="#060509" />
    </radialGradient>
    <linearGradient id="{uid}-iris" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#b48ef0" />
      <stop offset="55%" stop-color="#4fb3a9" />
      <stop offset="100%" stop-color="#c76b98" />
    </linearGradient>
    <radialGradient id="{uid}-glow" cx="50%" cy="50%" r="50%">
      <stop offset="60%" stop-color="#b48ef0" stop-opacity="0" />
      <stop offset="100%" stop-color="#b48ef0" stop-opacity="0.5" />
    </radialGradient>
  </defs>

  <circle class="halo" cx="60" cy="60" r="59" fill="url(#{uid}-glow)" />
  <circle cx="60" cy="60" r="54" fill="url(#{uid}-sclera)" />
  <circle
    class="iris"
    cx="60"
    cy="60"
    r="23"
    fill="none"
    stroke="url(#{uid}-iris)"
    stroke-width="46"
    pathLength="100"
    stroke-dasharray="{fill * 100} 100"
    transform="rotate(-90 60 60)"
  />
  <g class="spheres" fill="none">
    <circle cx="60" cy="60" r="46" />
    <circle cx="60" cy="60" r="36" />
    <circle cx="60" cy="60" r="26" />
  </g>
  <ellipse class="pupil" cx="60" cy="60" rx="3.5" ry="24" />
  <circle cx="49" cy="44" r="3" fill="#fff" opacity="0.35" />
  <circle cx="60" cy="60" r="54" fill="none" stroke="#d9cfbf" stroke-opacity="0.25" stroke-width="1.5" />
</svg>

<style>
  .eye {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .iris {
    transition: stroke-dasharray 1.4s cubic-bezier(0.6, 0, 0.2, 1);
  }

  .spheres circle {
    stroke: #d9cfbf;
    stroke-opacity: 0.09;
    stroke-width: 0.75;
  }

  .pupil {
    fill: #040306;
    transform-box: fill-box;
    transform-origin: center;
    transform: scaleX(calc(1 + var(--fill) * 3.6));
    transition: transform 1.4s cubic-bezier(0.6, 0, 0.2, 1);
  }

  .halo {
    opacity: calc(var(--fill) * 0.9);
    transition: opacity 1.4s ease;
  }

  .stirring .pupil {
    animation: dilate 1.6s ease-out;
  }

  .stirring .halo {
    animation: flare 1.6s ease-out;
  }

  @keyframes dilate {
    30% {
      transform: scaleX(calc(1.6 + var(--fill) * 4.2));
    }
  }

  @keyframes flare {
    30% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .iris,
    .pupil,
    .halo {
      transition: none;
    }

    .stirring .pupil,
    .stirring .halo {
      animation: none;
    }
  }
</style>
