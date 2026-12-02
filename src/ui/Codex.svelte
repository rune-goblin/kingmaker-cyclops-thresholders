<script lang="ts">
  import { MODULE_ID } from '../constants';
  import { LEARN_DC, SPELLS, type LearnSkill, type Rank, failsOf, isMaster, learnDC, learnedAll, learnedBy, setLearned, setMastery, waitOf } from '../learn';
  import { MAX_REGARD, OMENS, SETTING, getRegard, holdsCodex, omenIndex } from '../regard';
  import { RITE_DC, RITE_SETTING, postRite, riteWaitNow, riteWaitText } from '../rite';
  import { SECOND_DC, SECOND_SETTING, pendingSecond, postSecond, secondNote } from '../second';
  import { type Power, leanThroughTheDoor, openPage, openPageSpell, readerRank, usedPowers } from '../powers';
  import { rollColophon, rollLearn, rollRite, rollWatcher, statistic } from '../reading';
  import { COLOPHON_DC, COLOPHON_SETTING, WAYS, type Way, colophonArt, colophonSealedArt, readToday, revealedWays, setWay } from '../colophon';
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { type Layout, coverOf, setCover } from '../cover';
  import CrystalEye from './CrystalEye.svelte';
  import CodexCover from './CodexCover.svelte';
  import { showColophonHero } from './colophonHero';

  let { actor, onLayout }: { actor: Actor; onLayout?: (layout: Layout) => void } = $props();

  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.${key}`);
  const isGM = game.user.isGM;
  const RANKS: Rank[] = [9, 10];
  const EYES = `modules/${MODULE_ID}/assets/icons`;
  const SPELL_COUNT = Object.keys(SPELLS).length;

  // Foundry documents aren't reactive; hooks bump this so every derived view rereads them.
  let tick = $state(0);

  $effect(() => {
    const mine = (doc: { parent?: unknown; id?: string | null }) => doc.parent === actor || doc.id === actor.id;
    const onDoc = (doc: { parent?: unknown; id?: string | null }) => {
      if (mine(doc)) tick++;
    };
    const onSetting = (setting: { key?: string }) => {
      const watched = [SETTING, SECOND_SETTING, RITE_SETTING, COLOPHON_SETTING].map((key) => `${MODULE_ID}.${key}`);
      if (setting.key && watched.includes(setting.key)) tick++;
    };
    const hooks: [string, (...args: never[]) => void][] = [
      // The Watcher's immunity runs on world time, so the cover can close again as the clock moves.
      ['updateWorldTime', () => tick++],
      ['updateActor', onDoc],
      ['createItem', onDoc],
      ['updateItem', onDoc],
      ['deleteItem', onDoc],
      ['createSetting', onSetting],
      ['updateSetting', onSetting],
    ];
    const ids = hooks.map(([name, fn]) => [name, Hooks.on(name as never, fn as never)] as const);
    return () => ids.forEach(([name, id]) => Hooks.off(name as never, id as never));
  });

  const view = $derived.by(() => {
    void tick;
    const learned = learnedBy(actor);
    const regard = getRegard();
    return {
      learned,
      fails: Object.fromEntries(Object.keys(SPELLS).map((slug) => [slug, failsOf(actor, slug)])),
      waits: Object.fromEntries(Object.keys(SPELLS).map((slug) => [slug, waitOf(actor, slug)])),
      mastered: isMaster(actor),
      finished: learnedAll(learned),
      regard,
      omen: game.i18n.localize(`${MODULE_ID}.regard.omens.${OMENS[omenIndex(regard)].key}.name`),
      holds: holdsCodex(actor),
      used: usedPowers(actor),
      opened: openPageSpell(actor),
      rank: readerRank(actor),
      cover: coverOf(actor),
      second: pendingSecond(),
      riteWait: riteWaitNow(),
      ways: revealedWays(),
      colophonRead: readToday(actor),
    };
  });

  const SWING_MS = 950;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state<Layout>(untrack(() => (coverOf(actor) === 'open' ? 'book' : 'cover')));
  let opening = $state(false);

  $effect(() => {
    const cover = view.cover;
    if (cover === 'open' && shown === 'cover' && !opening) {
      opening = true;
      setTimeout(() => {
        opening = false;
        shown = 'book';
      }, reduced ? 0 : SWING_MS);
    } else if (cover !== 'open' && shown === 'book') shown = 'cover';
  });

  $effect(() => onLayout?.(shown));

  // Every spell shows; those above the reader's highest slot stay greyed out.
  const choices = Object.entries(SPELLS);
  let choice = $state('');
  const castable = (slug: string) => SPELLS[slug].rank <= view.rank;
  const chosen = $derived(choice && castable(choice) ? choice : (choices.find(([slug]) => castable(slug))?.[0] ?? ''));

  let busy = $state(false);
  async function run(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (error) {
      console.error(`${MODULE_ID} | Codex action failed`, error);
    } finally {
      busy = false;
    }
  }

  function signed(n: number | undefined): string {
    if (n === undefined) return '';
    return n >= 0 ? `+${n}` : String(n);
  }

  function skillMod(skill: string): string {
    return signed(statistic(actor, skill)?.mod);
  }

  function skillName(skill: LearnSkill): string {
    return game.i18n.localize(CONFIG.PF2E.skills[skill].label);
  }

  async function showSpell(uuid: string): Promise<void> {
    const doc = (await fromUuid(uuid)) as { sheet?: { render(force: boolean): unknown } } | null;
    doc?.sheet?.render(true);
  }

  // Art not yet exported leaves bare vellum in its place.
  let unpainted = $state<Way[]>([]);
  let inkMissing = $state<Way[]>([]);

  // A way revealed while the book is open plays its reveal full screen; ways already revealed on opening don't.
  let seenWays: Way[] | null = null;
  $effect(() => {
    const ways = view.ways;
    const fresh = seenWays ? ways.filter((way) => !seenWays!.includes(way)) : [];
    seenWays = ways;
    if (fresh.length) showColophonHero(fresh[0], true);
  });

  const canUse = (power: Power) => view.mastered && view.holds && actor.isOwner && !view.used.includes(power) && !busy;
</script>

{#if shown === 'cover'}
  <!-- While the cover swings open the reader still sees it closed. -->
  <CodexCover
    {actor}
    cover={view.cover === 'open' ? 'closed' : view.cover}
    {opening}
    {busy}
    will={skillMod('will')}
    onRoll={() => run(() => rollWatcher(actor))}
    onOpen={() => run(() => setCover(actor, true))}
  />
{:else}
<div class="codex" class:awakened={view.mastered}>
  <div class="page left">
  <header class="head">
    <div class="eye-wrap" data-tooltip={isGM ? `${view.regard} / ${MAX_REGARD}` : t('gazeHint')}>
      <CrystalEye regard={view.regard} max={MAX_REGARD} label={view.omen} />
      {#if isGM}<span class="gm-count">{view.regard}<small>/{MAX_REGARD}</small></span>{/if}
    </div>
    <div class="heading">
      <p class="reader">{t('reader', { actor: actor.name ?? '' })}</p>
      <h1>{t('title')}</h1>
      <p class="omen"><span>{t('gaze')}</span> {view.omen}</p>
      <p class="marginalia">{t('marginalia')}</p>
      {#if isGM && !view.mastered}
        <button type="button" class="gm-close" disabled={busy} onclick={() => run(() => setCover(actor, false))}>
          {t('cover.gmClose')}
        </button>
      {/if}
      {#if isGM}
        <button type="button" class="gm-close" disabled={busy} onclick={() => run(() => setMastery(actor, !view.mastered))}>
          {t(view.mastered ? 'gmRevokeMastery' : 'gmGrantMastery')}
        </button>
      {/if}
    </div>
  </header>

  <section class="spells">
    <div class="section-head">
      <h2>{t('spells')}</h2>
      <span class="tally" style:--done={view.learned.filter((s) => s in SPELLS).length / SPELL_COUNT}>
        {t('learnedCount', { count: String(view.learned.filter((s) => s in SPELLS).length), total: String(SPELL_COUNT) })}
      </span>
    </div>

    {#each RANKS as rank (rank)}
      <div class="rank">
        <h3>{t('rank', { rank: String(rank) })}</h3>
        <span class="dc">{t('dc', { dc: String(LEARN_DC[rank]) })}</span>
      </div>
      <ul>
        {#each Object.entries(SPELLS).filter(([, s]) => s.rank === rank) as [slug, spell], i (slug)}
          {@const learned = view.learned.includes(slug)}
          <li class:learned style:--i={i}>
            {#if isGM}
              <button
                type="button"
                class="sigil"
                aria-label={t(learned ? 'unmarkLearned' : 'markLearned')}
                data-tooltip={t(learned ? 'unmarkLearned' : 'markLearned')}
                disabled={busy}
                onclick={() => run(() => setLearned(actor, slug, !learned))}
              >
                <img src="{EYES}/codex-eye-{learned ? 'open' : 'closed'}.webp" alt="" />
              </button>
            {:else}
              <span class="sigil" aria-hidden="true"><img src="{EYES}/codex-eye-{learned ? 'open' : 'closed'}.webp" alt="" /></span>
            {/if}
            <button type="button" class="spell-name" onclick={() => showSpell(spell.uuid)}>{spell.name}</button>
            {#if learned}
              <span class="learned-mark">{t('learned')}</span>
            {:else}
              <span class="skills">
                {#each spell.skills as skill (skill)}
                  <button
                    type="button"
                    class="skill"
                    disabled={busy || !actor.isOwner}
                    class:spent={view.waits[slug] > 0}
                    data-tooltip={view.waits[slug] > 0
                      ? t('learnWait', { wait: riteWaitText(view.waits[slug]) })
                      : t('learnTip', { skill: skillName(skill), dc: String(learnDC(slug, view.fails[slug])) })}
                    onclick={() => run(() => rollLearn(actor, slug, skill))}
                  >
                    {skillName(skill)} <b>{skillMod(skill)}</b>
                  </button>
                {/each}
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </section>
  </div>

  <div class="page right">
  {#if !view.finished}
    <section class="second">
      <div class="section-head">
        <h2>{t('second.name')}</h2>
        <span class="dc">{t('dc', { dc: String(SECOND_DC) })}</span>
      </div>
      <p>{t('second.text')}</p>
      {#if view.second}<p class="pending">{secondNote(view.second)}</p>{/if}
      <div class="row">
        <button type="button" class="skill" disabled={busy} data-tooltip={t('second.postTip')} onclick={() => run(() => postSecond(actor))}>
          <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
          {t('second.post')}
        </button>
      </div>
    </section>
  {/if}

  <section class="rite">
    <div class="section-head">
      <h2>{t('rite.name')}</h2>
      <span class="dc">{t('dc', { dc: String(RITE_DC) })}</span>
    </div>
    <p>{t('rite.text')}</p>
    {#if view.riteWait > 0}<p class="pending">{t('rite.waiting', { wait: riteWaitText(view.riteWait) })}</p>{/if}
    <div class="row rite-actions">
      <button
        type="button"
        class="skill"
        disabled={busy || !actor.isOwner || view.riteWait > 0}
        onclick={() => run(() => rollRite(actor))}
      >
        <i class="fa-solid fa-hands-praying" aria-hidden="true"></i>
        {t('rite.roll')} <b>{skillMod('religion')}</b>
      </button>
      <button type="button" class="skill" disabled={busy} data-tooltip={t('rite.postTip')} onclick={() => run(() => postRite(actor))}>
        <i class="fa-solid fa-comment" aria-hidden="true"></i>
        {t('rite.post')}
      </button>
    </div>
  </section>

  <section class="powers">
    <div class="section-head">
      <h2>{t('awakenedPowers')}</h2>
      {#if view.mastered && !view.holds}<span class="warn">{t('notHeld')}</span>{/if}
    </div>

    {#if !view.mastered}
      <p class="sealed">{t('sealed')}</p>
      <ul class="locked">
        <li>{t('openPage.name')}</li>
        <li>{t('lean.name')}</li>
        <li>{t('passage.name')}</li>
      </ul>
    {:else}
      <article class="power">
        <h3>{t('openPage.name')} <span class="freq">{t('daily')}</span></h3>
        <p>{t('openPage.text')}</p>
        {#if view.opened}
          <p class="opened">{t('openPage.today', { spell: view.opened })}</p>
        {:else}
          {#if !chosen}<p class="warn">{t('openPage.noRank')}</p>{/if}
          <div class="row">
            <select bind:value={() => chosen, (v) => (choice = v)} disabled={!canUse('openPage') || !chosen}>
              {#each choices as [slug, spell] (slug)}
                <option value={slug} disabled={!castable(slug)}>{spell.name} ({t('rank', { rank: String(spell.rank) })})</option>
              {/each}
            </select>
            <button type="button" class="act" disabled={!canUse('openPage') || !chosen} onclick={() => run(() => openPage(actor, chosen))}>
              {t('openPage.button')}
            </button>
          </div>
        {/if}
      </article>

      <article class="power">
        <h3>{t('lean.name')} <span class="action-glyph">1</span> <span class="freq">{t('daily')}</span></h3>
        <p>{t('lean.text')}</p>
        <button type="button" class="act" disabled={!canUse('lean')} onclick={() => run(() => leanThroughTheDoor(actor))}>
          {view.used.includes('lean') ? t('usedToday') : t('lean.button')}
        </button>
      </article>

      <article class="power">
        <h3>{t('passage.name')}</h3>
        <p>{t('passage.text')}</p>
        {#if view.used.includes('passage')}<p class="opened">{t('passage.done')}</p>{/if}
      </article>
    {/if}
  </section>

  <section class="colophon">
    <div class="section-head">
      <h2>{t('colophon.name')}</h2>
      <span class="dc">{t('dc', { dc: String(COLOPHON_DC) })}</span>
    </div>
    <p>{t('colophon.text')}</p>
    <svg class="ink-filter" aria-hidden="true" focusable="false">
      <!-- The noise holds still and circles, so the ink eddies. The region overhangs the page by more than the
           circle's radius, so the shifted noise never exposes an empty edge. -->
      <filter id="kct-ink-crawl" x="-0.6" y="-0.6" width="2.2" height="2.2">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="1" seed="7" result="noise" />
        <feOffset in="noise" result="eddy">
          <animate attributeName="dx" values="120;-120;120" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.37 0 0.63 1;0.37 0 0.63 1" dur="72s" repeatCount="indefinite" />
          <animate attributeName="dy" values="120;-120;120" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.37 0 0.63 1;0.37 0 0.63 1" dur="72s" begin="-18s" repeatCount="indefinite" />
        </feOffset>
        <feDisplacementMap in="SourceGraphic" in2="eddy" scale="28" />
      </filter>
    </svg>
    <ul class="ways">
      {#each WAYS as way (way)}
        {@const shown = view.ways.includes(way)}
        <li class:shown>
          <header>
            <h3>{shown ? t(`colophon.ways.${way}.name`) : t('colophon.indecipherable')}</h3>
            {#if isGM}
              <button
                type="button"
                class="sigil"
                aria-label={t(shown ? 'colophon.gmHide' : 'colophon.gmShow')}
                data-tooltip={t(shown ? 'colophon.gmHide' : 'colophon.gmShow')}
                disabled={busy}
                onclick={() => run(() => setWay(way, !shown))}
              >
                <img src="{EYES}/codex-eye-{shown ? 'open' : 'closed'}.webp" alt="" />
              </button>
            {/if}
          </header>
          <div class="plate">
            {#if shown && !unpainted.includes(way)}
              <button type="button" class="miniature" aria-label={t(`colophon.ways.${way}.name`)} onclick={() => showColophonHero(way, false)}>
                <img src={colophonArt(way)} alt="" onerror={() => (unpainted = [...unpainted, way])} />
              </button>
            {/if}
            {#if !inkMissing.includes(way)}
              <div class="ink" aria-hidden="true">
                <img src={colophonSealedArt(way)} alt="" onerror={() => (inkMissing = [...inkMissing, way])} />
                <img class="crawl" src={colophonSealedArt(way)} alt="" />
              </div>
            {/if}
          </div>
          {#if shown}
            <div class="caption" in:fade={{ duration: reduced ? 0 : 900, delay: reduced ? 0 : 500 }}>
              <p>{t(`colophon.ways.${way}.text`)}</p>
            </div>
          {:else}
            <div class="caption">
              <p class="unsettled">{t('colophon.sealed')}</p>
              <button
                type="button"
                class="skill"
                disabled={busy || !actor.isOwner || view.colophonRead}
                data-tooltip={t('colophon.rollTip', { dc: String(COLOPHON_DC) })}
                onclick={() => run(() => rollColophon(actor, way))}
              >
                <i class="fa-solid fa-book-open" aria-hidden="true"></i>
                {t('colophon.read')} <b>{skillMod('arcana')}</b>
              </button>
              <p class="spent" class:hidden={!view.colophonRead} aria-hidden={!view.colophonRead}>{t('colophon.readSpent')}</p>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
  </div>
</div>
{/if}

<style>
  .codex {
    --ink: #0e0c12;
    --hide: #1d1a22;
    --rule: rgb(217 207 191 / 0.14);
    --bone: #e4dccd;
    --faded: #9a90a3;
    --violet: #b48ef0;
    --teal: #4fb3a9;
    --rose: #d77fa8;
    --iridescent: linear-gradient(100deg, var(--violet), var(--teal) 55%, var(--rose));

    display: grid;
    grid-template-columns: 1fr 1fr;
    height: 100%;
    color: var(--bone);
    font-family: var(--sans-serif, Roboto, sans-serif);
    font-size: 0.92rem;
    line-height: 1.45;
    background:
      repeating-radial-gradient(circle at 92% -6%, transparent 0 44px, rgb(180 142 240 / 0.05) 45px 46px),
      radial-gradient(ellipse at 15% 0%, rgb(79 179 169 / 0.08), transparent 55%),
      radial-gradient(ellipse at 100% 100%, rgb(199 107 152 / 0.07), transparent 50%),
      var(--ink);
    animation: unfold 0.6s ease-out;
  }

  /* Two facing pages, each scrolling on its own, shadowed toward the spine. */
  .page {
    min-height: 0;
    overflow-y: auto;
    padding: 1.1rem 1.35rem 1.5rem;
    scrollbar-width: thin;
  }

  .left {
    border-right: 1px solid rgb(0 0 0 / 0.6);
    box-shadow: inset -28px 0 32px -26px rgb(0 0 0 / 0.95);
  }

  .right {
    border-left: 1px solid var(--rule);
    box-shadow: inset 28px 0 32px -26px rgb(0 0 0 / 0.95);
  }

  .right > section:first-child {
    padding-top: 0;
  }

  .pending {
    color: var(--violet);
  }

  .gm-close {
    width: auto;
    height: auto;
    margin: 0.35rem 0 0;
    padding: 0.1rem 0.55rem;
    border: 1px dashed var(--rule);
    border-radius: 999px;
    background: none;
    color: var(--faded);
    font-size: 0.72rem;
    cursor: pointer;
  }

  h1,
  h2,
  h3 {
    margin: 0;
    border: none;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    color: var(--bone);
    text-shadow: none;
  }

  p {
    margin: 0.25rem 0;
  }

  button {
    font-family: inherit;
  }

  /* Header */
  .head {
    display: grid;
    grid-template-columns: 108px 1fr;
    gap: 1.1rem;
    align-items: center;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--rule);
  }

  .eye-wrap {
    position: relative;
    width: 108px;
    height: 108px;
  }

  .gm-count {
    position: absolute;
    right: -6px;
    bottom: -2px;
    padding: 0.05rem 0.4rem;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: var(--hide);
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }

  .gm-count small {
    color: var(--faded);
  }

  .reader {
    color: var(--faded);
    font-size: 0.75rem;
  }

  h1 {
    font-size: 1.55rem;
    font-weight: 600;
    line-height: 1.1;
  }

  .omen {
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    font-size: 1rem;
    color: var(--violet);
  }

  .omen span {
    color: var(--faded);
    font-size: 0.72rem;
  }

  .marginalia {
    color: var(--faded);
    font-size: 0.85rem;
    font-style: italic;
  }

  /* Sections */
  section {
    padding: 1.1rem 0;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.4rem;
  }

  h2 {
    font-size: 1.15rem;
    font-weight: 500;
  }

  .tally {
    position: relative;
    padding-bottom: 4px;
    color: var(--faded);
    font-size: 0.8rem;
  }

  .tally::after {
    content: '';
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 2px;
    background: linear-gradient(90deg, var(--violet), var(--teal)) 0 0 / calc(var(--done) * 100%) 100% no-repeat, var(--rule);
  }

  .rank {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    margin: 0.7rem 0 0.25rem;
  }

  h3 {
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--faded);
  }

  .dc {
    color: var(--faded);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .spells li {
    display: grid;
    grid-template-columns: 36px minmax(8rem, 1fr) auto;
    gap: 0.6rem;
    align-items: center;
    padding: 0.4rem 0;
    border-bottom: 1px dashed var(--rule);
    animation: surface 0.5s both;
    animation-delay: calc(var(--i) * 60ms);
  }

  .sigil {
    display: block;
    width: 36px;
    height: auto;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    line-height: 0;
  }

  .sigil img {
    width: 100%;
    border: none;
    filter: drop-shadow(0 0 2px rgb(0 0 0 / 0.6));
  }

  button.sigil {
    cursor: pointer;
  }

  button.sigil:hover img {
    filter: drop-shadow(0 0 4px rgb(180 142 240 / 0.7));
  }

  .learned .sigil img {
    filter: drop-shadow(0 0 3px rgb(180 142 240 / 0.45));
  }

  .spell-name {
    all: unset;
    cursor: pointer;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    font-size: 1.02rem;
  }

  .spell-name:hover,
  .spell-name:focus-visible {
    color: var(--violet);
    text-decoration: underline dotted;
  }

  .learned .spell-name {
    color: var(--faded);
  }

  .learned-mark {
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
    color: var(--teal);
    font-size: 0.88rem;
    font-weight: 600;
  }

  .skills {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.3rem;
  }

  .skill,
  .act {
    flex: none;
    width: auto;
    height: auto;
    margin: 0;
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: rgb(255 255 255 / 0.03);
    color: var(--bone);
    font-size: 0.8rem;
    line-height: 1.4;
    white-space: nowrap;
    cursor: pointer;
    transition:
      border-color 0.2s,
      background 0.2s,
      box-shadow 0.2s;
  }

  .skill b {
    font-variant-numeric: tabular-nums;
    color: var(--teal);
  }

  .skill:hover:not(:disabled, .spent),
  .act:hover:not(:disabled) {
    border-color: var(--violet);
    background: rgb(180 142 240 / 0.12);
    box-shadow: 0 0 12px rgb(180 142 240 / 0.25);
  }

  /* Muted by colour, not opacity, so disabled labels keep WCAG AA contrast. */
  .skill:disabled,
  .skill.spent,
  .act:disabled {
    border-style: dashed;
    color: var(--faded);
    cursor: default;
  }

  .skill:disabled b,
  .skill.spent b {
    color: var(--faded);
  }

  .second p:not(.pending),
  .rite p:not(.pending),
  .colophon p,
  .power p,
  .sealed {
    color: var(--faded);
  }

  /* Colophon */
  .ink-filter {
    position: absolute;
    width: 0;
    height: 0;
  }

  .colophon {
    container-type: inline-size;
  }

  .ways {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 1rem;
    margin-top: 0.6rem;
  }

  .ways li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto 1fr;
    gap: 0.5rem;
    width: min(100%, 440px);
    min-width: min(100%, 240px);
    padding: 0.6rem;
    border: 1px solid var(--rule);
    background: rgb(255 255 255 / 0.02);
  }

  /* Three cards at their 240px minimum, plus the gaps between them. */
  @container (min-width: 752px) {
    .ways {
      grid-template-columns: repeat(3, minmax(240px, 1fr));
    }

    .ways li {
      width: auto;
    }
  }

  .ways header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 30px;
  }

  .plate {
    position: relative;
    aspect-ratio: 4 / 5;
    overflow: hidden;
    background: rgb(226 208 172 / 0.18);
  }

  .miniature {
    display: block;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    cursor: zoom-in;
  }

  .miniature img,
  .plate .ink img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border: none;
  }

  .plate .ink {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transition: opacity 1.4s ease-in;
  }

  .plate .ink img {
    position: absolute;
    inset: 0;
  }

  /* The warped copy fades out toward the edges, clear for half the warp's scale, so a still margin of the page beneath holds the outline. */
  .ink .crawl {
    filter: url(#kct-ink-crawl);
    mask-image:
      linear-gradient(to right, transparent 16px, #000 calc(16px + 12%), #000 calc(88% - 16px), transparent calc(100% - 16px)),
      linear-gradient(to bottom, transparent 16px, #000 calc(16px + 10%), #000 calc(90% - 16px), transparent calc(100% - 16px));
    mask-composite: intersect;
  }

  /* Hidden once faded, so a revealed page stops paying for the crawl it no longer shows. */
  .shown .plate .ink {
    opacity: 0;
    visibility: hidden;
    transition: opacity 1.4s ease-in, visibility 0s linear 1.4s;
  }

  .caption {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    align-items: flex-start;
  }

  .ways h3 {
    margin: 0;
    border: none;
    color: var(--bone);
    font-size: 1.05rem;
    font-weight: 500;
    line-height: 1.25;
  }

  .caption .skill {
    max-width: 100%;
    white-space: normal;
    text-align: left;
  }

  /* Holds its line while hidden, so the caption doesn't shift when the day's read is spent. */
  .caption .spent {
    color: var(--faded);
    font-size: 0.8rem;
  }

  .caption .spent.hidden {
    visibility: hidden;
  }

  .ways p {
    margin: 0;
  }

  .unsettled {
    font-style: italic;
    letter-spacing: 0.04em;
    opacity: 0.7;
  }

  @media (prefers-reduced-motion: reduce) {
    .plate .ink {
      transition: none;
    }

    .ink .crawl {
      display: none;
    }
  }

  /* Powers */
  .sealed {
    font-style: italic;
  }

  .locked {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .locked li {
    padding: 0.15rem 0.6rem;
    border: 1px dashed var(--rule);
    border-radius: 4px;
    color: var(--faded);
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
  }

  .power {
    margin-top: 0.6rem;
    padding: 0.7rem 0.85rem;
    border: 1px solid var(--rule);
    border-radius: 6px;
    background: linear-gradient(160deg, rgb(180 142 240 / 0.07), transparent 60%), var(--hide);
  }

  .power h3 {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    color: var(--bone);
    font-size: 1rem;
  }

  .freq {
    margin-left: auto;
    color: var(--faded);
    font-size: 0.72rem;
  }

  .action-glyph {
    font-family: 'Pathfinder2eActions', sans-serif;
    font-size: 1.1rem;
  }

  .row {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.4rem;
  }

  /* The native arrow hugs the edge; a drawn chevron sits as far in from the right as the text does from the left. */
  select {
    flex: 1;
    min-width: 0;
    height: auto;
    padding: 0.2rem calc(0.5rem + 0.75rem + 0.4rem) 0.2rem 0.5rem;
    border: 1px solid var(--rule);
    border-radius: 4px;
    background: var(--ink)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%23e4dccd' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
      no-repeat right 0.5rem center / 0.75rem 0.5rem;
    color: var(--bone);
    font-family: inherit;
    appearance: none;
  }

  option:disabled {
    color: var(--faded);
  }

  .act {
    margin-top: 0.35rem;
  }

  .row .act {
    margin-top: 0;
  }

  .opened {
    color: var(--bone) !important;
    font-family: var(--sans-serif-condensed, 'Roboto Condensed', sans-serif);
  }

  .warn {
    color: var(--rose) !important;
    font-size: 0.8rem;
  }

  .awakened .head {
    border-bottom-color: transparent;
    border-image: var(--iridescent) 1;
  }

  @keyframes unfold {
    from {
      opacity: 0;
      transform: scale(0.97);
      filter: brightness(1.6) blur(2px);
    }
  }

  @keyframes surface {
    from {
      opacity: 0;
      transform: translateY(4px);
      filter: blur(2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .codex,
    .spells li {
      animation: none;
    }
  }
</style>
