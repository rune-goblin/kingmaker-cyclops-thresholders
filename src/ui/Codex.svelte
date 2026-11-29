<script lang="ts">
  import { MODULE_ID } from '../constants';
  import { LEARN_DC, SPELLS, type LearnSkill, type Rank, isMastered, learnedBy, setLearned } from '../learn';
  import { MAX_REGARD, OMENS, SETTING, getRegard, holdsCodex, omenIndex } from '../regard';
  import { RITE_DC } from '../rite';
  import { type Power, leanThroughTheDoor, openPage, openPageSpell, readerRank, readersPassage, usedPowers } from '../powers';
  import { WATCHER_DC, rollLearn, rollRite, rollWatcher, statistic } from '../reading';
  import RegardEye from './RegardEye.svelte';

  let { actor }: { actor: Actor } = $props();

  const t = (key: string, data?: Record<string, string>) =>
    data ? game.i18n.format(`${MODULE_ID}.codex.${key}`, data) : game.i18n.localize(`${MODULE_ID}.codex.${key}`);
  const isGM = game.user.isGM;
  const RANKS: Rank[] = [9, 10];
  const SPELL_COUNT = Object.keys(SPELLS).length;

  // Foundry documents aren't reactive; hooks bump this so every derived view rereads them.
  let tick = $state(0);

  $effect(() => {
    const mine = (doc: { parent?: unknown; id?: string | null }) => doc.parent === actor || doc.id === actor.id;
    const onDoc = (doc: { parent?: unknown; id?: string | null }) => {
      if (mine(doc)) tick++;
    };
    const onSetting = (setting: { key?: string }) => {
      if (setting.key === `${MODULE_ID}.${SETTING}`) tick++;
    };
    const hooks: [string, (...args: never[]) => void][] = [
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
      mastered: isMastered(learned),
      regard,
      omen: game.i18n.localize(`${MODULE_ID}.regard.omens.${OMENS[omenIndex(regard)].key}.name`),
      holds: holdsCodex(actor),
      used: usedPowers(actor),
      opened: openPageSpell(actor),
      rank: readerRank(actor),
    };
  });

  const choices = $derived(Object.entries(SPELLS).filter(([, spell]) => spell.rank <= view.rank));
  let choice = $state('');
  const chosen = $derived(choices.some(([slug]) => slug === choice) ? choice : (choices[0]?.[0] ?? ''));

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

  const canUse = (power: Power) => view.mastered && view.holds && actor.isOwner && !view.used.includes(power) && !busy;
</script>

<div class="codex" class:awakened={view.mastered}>
  <header class="head">
    <div class="eye-wrap" data-tooltip={isGM ? `${view.regard} / ${MAX_REGARD}` : t('gazeHint')}>
      <RegardEye regard={view.regard} max={MAX_REGARD} label={view.omen} />
      {#if isGM}<span class="gm-count">{view.regard}<small>/{MAX_REGARD}</small></span>{/if}
    </div>
    <div class="heading">
      <p class="reader">{t('reader', { actor: actor.name ?? '' })}</p>
      <h1>{t('title')}</h1>
      <p class="omen"><span>{t('gaze')}</span> {view.omen}</p>
      <p class="marginalia">{t('marginalia')}</p>
      {#if !view.mastered}
        <button
          type="button"
          class="skill watcher"
          disabled={busy || !actor.isOwner}
          data-tooltip={t('watcher.tip', { dc: String(WATCHER_DC) })}
          onclick={() => run(() => rollWatcher(actor))}
        >
          <i class="fa-solid fa-eye" aria-hidden="true"></i>
          {t('watcher.button')} <b>{skillMod('will')}</b>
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
              ></button>
            {:else}
              <span class="sigil" aria-hidden="true"></span>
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
                    data-tooltip={t('learnTip', { skill: skillName(skill), dc: String(LEARN_DC[rank]) })}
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

  <section class="rite">
    <div class="section-head">
      <h2>{t('rite.name')}</h2>
      <span class="dc">{t('dc', { dc: String(RITE_DC) })}</span>
    </div>
    <p>{t('rite.text')}</p>
    <button type="button" class="skill wide" disabled={busy || !actor.isOwner} onclick={() => run(() => rollRite(actor))}>
      <i class="fa-solid fa-hands-praying" aria-hidden="true"></i>
      {t('rite.roll')} <b>{skillMod('religion')}</b>
    </button>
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
        {:else if !choices.length}
          <p class="warn">{t('openPage.noRank')}</p>
        {:else}
          <div class="row">
            <select bind:value={() => chosen, (v) => (choice = v)} disabled={!canUse('openPage')}>
              {#each choices as [slug, spell] (slug)}
                <option value={slug}>{spell.name} ({t('rank', { rank: String(spell.rank) })})</option>
              {/each}
            </select>
            <button type="button" class="act" disabled={!canUse('openPage')} onclick={() => run(() => openPage(actor, chosen))}>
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
        <button type="button" class="act" disabled={!canUse('passage')} onclick={() => run(() => readersPassage(actor))}>
          {view.used.includes('passage') ? t('passage.done') : t('passage.button')}
        </button>
      </article>
    {/if}
  </section>
</div>

<style>
  .codex {
    --ink: #0e0c12;
    --hide: #1d1a22;
    --rule: rgb(217 207 191 / 0.14);
    --bone: #e4dccd;
    --faded: #9a90a3;
    --violet: #b48ef0;
    --teal: #4fb3a9;
    --rose: #c76b98;
    --iridescent: linear-gradient(100deg, var(--violet), var(--teal) 55%, var(--rose));

    min-height: 100%;
    padding: 1.1rem 1.35rem 1.5rem;
    color: var(--bone);
    font-family: var(--body-serif, Gelasio, Georgia, serif);
    font-size: 0.92rem;
    line-height: 1.45;
    background:
      repeating-radial-gradient(circle at 92% -6%, transparent 0 44px, rgb(180 142 240 / 0.05) 45px 46px),
      radial-gradient(ellipse at 15% 0%, rgb(79 179 169 / 0.08), transparent 55%),
      radial-gradient(ellipse at 100% 100%, rgb(199 107 152 / 0.07), transparent 50%),
      var(--ink);
  }

  h1,
  h2,
  h3 {
    margin: 0;
    border: none;
    font-family: var(--serif, Eczar, Georgia, serif);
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
    font-family: var(--serif, Eczar, serif);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }

  .gm-count small {
    color: var(--faded);
  }

  .reader {
    color: var(--faded);
    font-size: 0.75rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  h1 {
    font-size: 1.55rem;
    font-weight: 600;
    line-height: 1.1;
  }

  .omen {
    font-family: var(--serif, Eczar, serif);
    font-size: 1rem;
    background: var(--iridescent);
    background-clip: text;
    color: transparent;
  }

  .omen span {
    color: var(--faded);
    font-size: 0.72rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    -webkit-text-fill-color: var(--faded);
  }

  .marginalia {
    font-family: var(--journal-cursive, 'La Belle Aurore', cursive);
    color: var(--faded);
    font-size: 0.95rem;
    transform: rotate(-1.5deg);
    transform-origin: left;
  }

  /* Sections */
  section {
    padding-top: 1.1rem;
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
    letter-spacing: 0.04em;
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
    letter-spacing: 0.14em;
    text-transform: uppercase;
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
    grid-template-columns: 14px minmax(9rem, 1fr) auto;
    gap: 0.6rem;
    align-items: center;
    padding: 0.4rem 0;
    border-bottom: 1px dashed var(--rule);
    animation: surface 0.5s both;
    animation-delay: calc(var(--i) * 60ms);
  }

  .sigil {
    width: 10px;
    height: 10px;
    margin: 0;
    padding: 0;
    border: 1px solid var(--faded);
    border-radius: 50%;
    background: none;
  }

  button.sigil {
    cursor: pointer;
  }

  button.sigil:hover {
    box-shadow: 0 0 0 3px rgb(180 142 240 / 0.3);
  }

  .learned .sigil {
    border-color: transparent;
    background: var(--iridescent);
    box-shadow: 0 0 8px rgb(180 142 240 / 0.6);
  }

  .spell-name {
    all: unset;
    cursor: pointer;
    font-family: var(--serif, Eczar, serif);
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
    font-family: var(--journal-cursive, 'La Belle Aurore', cursive);
    background: var(--iridescent);
    background-clip: text;
    color: transparent;
    font-size: 1rem;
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

  .skill:hover:not(:disabled),
  .act:hover:not(:disabled) {
    border-color: var(--violet);
    background: rgb(180 142 240 / 0.12);
    box-shadow: 0 0 12px rgb(180 142 240 / 0.25);
  }

  .skill:disabled,
  .act:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .wide,
  .watcher {
    margin-top: 0.35rem;
  }

  .rite p,
  .power p,
  .sealed {
    color: var(--faded);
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
    font-family: var(--serif, Eczar, serif);
    filter: blur(0.6px);
    opacity: 0.6;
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
    letter-spacing: 0.02em;
    text-transform: none;
  }

  .freq {
    margin-left: auto;
    color: var(--faded);
    font-size: 0.72rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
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

  select {
    flex: 1;
    min-width: 0;
    height: auto;
    padding: 0.2rem 0.4rem;
    border: 1px solid var(--rule);
    border-radius: 4px;
    background: var(--ink);
    color: var(--bone);
    font-family: inherit;
  }

  .act {
    margin-top: 0.35rem;
  }

  .row .act {
    margin-top: 0;
  }

  .opened {
    color: var(--bone) !important;
    font-family: var(--serif, Eczar, serif);
  }

  .warn {
    color: var(--rose) !important;
    font-size: 0.8rem;
  }

  .awakened .head {
    border-bottom-color: transparent;
    border-image: var(--iridescent) 1;
  }

  @keyframes surface {
    from {
      opacity: 0;
      transform: translateY(4px);
      filter: blur(2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spells li {
      animation: none;
    }
  }
</style>
