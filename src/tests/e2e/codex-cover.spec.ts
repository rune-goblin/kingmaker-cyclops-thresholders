import { MODULE_ID, expect, joinAs, test, waitForModuleActive } from './fixtures/foundry-clients';

const READER = '__e2e_codex_reader';
const CODEX_ID = 'BZb2xDI3sp59Vi6w';

test.describe('Codex cover', () => {
  let actorId = '';
  let messagesBefore: string[] = [];
  let regardBefore = 0;
  let gateBefore = 'sealed';

  test.beforeEach(async ({ gmPage }) => {
    messagesBefore = await gmPage.evaluate(() => game.messages.map((m: { id: string }) => m.id));
    regardBefore = await gmPage.evaluate((moduleId) => game.modules.get(moduleId).api.regard.get(), MODULE_ID);
    gateBefore = await gmPage.evaluate((moduleId) => game.settings.get(moduleId, 'gate'), MODULE_ID);
    actorId = await gmPage.evaluate(
      async ({ name, moduleId, codexId }) => {
        const codex = await game.packs.get(`${moduleId}.items`).getDocument(codexId);
        const [actor] = await (globalThis as any).Actor.createDocuments([{ name, type: 'character' }]);
        await actor.createEmbeddedDocuments('Item', [game.items.fromCompendium(codex)]);
        await game.user.update({ character: actor.id });
        return actor.id as string;
      },
      { name: READER, moduleId: MODULE_ID, codexId: CODEX_ID },
    );
  });

  test.afterEach(async ({ gmPage }) => {
    await gmPage.evaluate(
      async ({ id, before }) => {
        await (globalThis as any).foundry.applications.instances.get(`kct-codex-${id}`)?.close();
        await game.user.update({ character: null });
        await game.actors.get(id)?.delete();
        const added = game.messages.filter((m: { id: string }) => !before.includes(m.id)).map((m: { id: string }) => m.id);
        if (added.length) await (globalThis as any).ChatMessage.deleteDocuments(added);
      },
      { id: actorId, before: messagesBefore },
    );
    await gmPage.evaluate(
      async ({ moduleId, regard, gate }) => {
        await game.modules.get(moduleId).api.regard.set(regard);
        await game.settings.set(moduleId, 'gate', gate);
        await game.settings.set(moduleId, 'secondReader', {});
        await game.settings.set(moduleId, 'riteAt', {});
      },
      { moduleId: MODULE_ID, regard: regardBefore, gate: gateBefore },
    );
  });

  test('the Watcher save decides whether the cover opens to the spread', async ({ gmPage: page }, info) => {
    await page.evaluate((moduleId) => game.modules.get(moduleId).api.openCodex(), MODULE_ID);
    const win = page.locator(`#kct-codex-${actorId}`);
    const gaze = win.locator('.cover .gaze');
    await expect(gaze).toBeVisible();
    await page.waitForFunction(
      (id) => [...document.querySelectorAll<HTMLImageElement>(`#kct-codex-${id} img`)].every((i) => i.complete),
      actorId,
    );
    await win.screenshot({ path: info.outputPath('1-cover.png') });

    await gaze.click();
    // Worlds that keep pf2e's check dialog on show it before the roll.
    const roll = page.getByRole('button', { name: /^Roll \(/ });
    if (await roll.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await roll.click();
    const outcome = await page.waitForFunction(
      ({ id, moduleId }) => game.actors.get(id)?.getFlag(moduleId, 'watcher')?.outcome,
      { id: actorId, moduleId: MODULE_ID },
    );
    const failed = ['failure', 'criticalFailure'].includes((await outcome.jsonValue()) as string);
    const spread = win.locator('.codex .page.left');

    if (failed) {
      await expect(win.locator('.cover.sealed')).toBeVisible();
      await page.waitForTimeout(800);
      await win.screenshot({ path: info.outputPath('2-sealed.png') });
      await win.locator('.cover .gm').click();
    }

    await expect(spread).toBeVisible({ timeout: 5_000 });
    await expect(win.locator('.codex .page.right .rite')).toBeVisible();
    await win.locator('.spells button.sigil').first().click();
    await expect(win.locator('.spells .learned-mark')).toHaveCount(1);
    await page.waitForTimeout(900);
    await win.screenshot({ path: info.outputPath('3-spread.png') });
    const box = await win.boundingBox();
    expect(box?.width).toBeGreaterThan(900);
  });

  test('the rite posted to chat can be performed from the card', async ({ gmPage: page }, info) => {
    await page.evaluate(
      async ({ id, moduleId }) => {
        await game.settings.set(moduleId, 'riteAt', {});
        await game.actors.get(id).setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime });
        game.modules.get(moduleId).api.openCodex();
        (globalThis as any).canvas.tokens.releaseAll();
        ui.sidebar.expand();
        ui.sidebar.changeTab('chat', 'primary');
      },
      { id: actorId, moduleId: MODULE_ID },
    );
    const win = page.locator(`#kct-codex-${actorId}`);
    await win.locator('.rite-actions button').filter({ hasText: 'Post to chat' }).click();

    const card = page.locator('#chat .chat-message, #chat-log .chat-message').filter({ hasText: 'Aid the rite' }).last();
    await expect(card).toBeVisible();
    await win.locator('[data-action="close"]').click();
    await expect(win).toBeHidden();
    await card.screenshot({ path: info.outputPath('rite-card.png') });

    await card.locator('a.inline-check[data-pf2-dc="40"]').click();
    const roll = page.getByRole('button', { name: /^Roll \(/ });
    if (await roll.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await roll.click();

    const newMessage = (text: string) =>
      page.waitForFunction(
        ({ before, text }) =>
          game.messages.some((m: { id: string; content: string }) => !before.includes(m.id) && m.content.includes(text)),
        { before: messagesBefore, text },
      );
    await newMessage('performed the Rite of Effacement');

    await card.locator('a.inline-check[data-pf2-dc="40"]').click();
    if (await roll.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await roll.click();
    await newMessage('already worked this week');

    await page.evaluate((moduleId) => game.modules.get(moduleId).api.openCodex(), MODULE_ID);
    await expect(win.locator('.rite .pending')).toContainText('Ready again in 7 days');
    await expect(win.locator('.rite-actions button').filter({ hasText: 'Religion' })).toBeDisabled();
  });

  test('the open page survives a rest and closes once its spell is cast', async ({ gmPage: page }) => {
    const spellId = await page.evaluate(
      async ({ id, moduleId }) => {
        const actor = game.actors.get(id);
        const [entry] = await actor.createEmbeddedDocuments('Item', [
          {
            name: 'Codex',
            type: 'spellcastingEntry',
            system: { tradition: { value: 'arcane' }, prepared: { value: 'innate' }, proficiency: { value: 1 } },
            flags: { [moduleId]: { openPage: true } },
          },
        ]);
        const gate = await (globalThis as any).fromUuid('Compendium.pf2e.spells-srd.Item.U13bC0tNgrlHoeTK');
        const source = game.items.fromCompendium(gate);
        source.system.location = { value: entry.id, uses: { max: 1, value: 1 } };
        const [spell] = await actor.createEmbeddedDocuments('Item', [source]);
        await game.pf2e.actions.restForTheNight({ actors: [actor], skipDialog: true });
        return spell.id as string;
      },
      { id: actorId, moduleId: MODULE_ID },
    );
    expect(await page.evaluate(({ id, spell }) => !!game.actors.get(id).items.get(spell), { id: actorId, spell: spellId })).toBe(true);

    await page.evaluate(
      ({ id, spell }) => game.actors.get(id).items.get(spell).update({ 'system.location.uses.value': 0 }),
      { id: actorId, spell: spellId },
    );
    await page.waitForFunction(({ id, spell }) => !game.actors.get(id).items.get(spell), { id: actorId, spell: spellId });
  });

  test('a Second reader rolled from chat changes the next Learn a Spell result', async ({ gmPage: page }, info) => {
    const openBook = () =>
      page.evaluate(
        async ({ id, moduleId }) => {
          await game.actors.get(id).setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime });
          game.modules.get(moduleId).api.openCodex();
        },
        { id: actorId, moduleId: MODULE_ID },
      );
    const rollIfAsked = async () => {
      const roll = page.getByRole('button', { name: /^Roll \(/ });
      if (await roll.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await roll.click();
    };
    const newMessage = (text: string) =>
      page.waitForFunction(
        ({ before, text }) =>
          game.messages.some((m: { id: string; content: string }) => !before.includes(m.id) && m.content.includes(text)),
        { before: messagesBefore, text },
      );

    await openBook();
    await page.evaluate(() => {
      (globalThis as any).canvas.tokens.releaseAll();
      ui.sidebar.expand();
      ui.sidebar.changeTab('chat', 'primary');
    });
    const win = page.locator(`#kct-codex-${actorId}`);
    await win.locator('.second button').filter({ hasText: 'Add Second Reader' }).click();
    await win.locator('[data-action="close"]').click();
    const card = page.locator('#chat .chat-message, #chat-log .chat-message').filter({ hasText: 'marginalia aloud' }).last();
    await card.screenshot({ path: info.outputPath('second-card.png') });

    // The test character is also the second reader: with the book shut to them, the reading doesn't count.
    await page.evaluate(({ id, moduleId }) => game.actors.get(id).unsetFlag(moduleId, 'watcher'), { id: actorId, moduleId: MODULE_ID });
    await card.locator('a.inline-check[data-pf2-dc="38"]').click();
    await rollIfAsked();
    await newMessage('is shut to');

    await card.locator('a.content-link').filter({ hasText: "Meet the Watcher's gaze" }).click();
    await rollIfAsked();
    await page.waitForFunction(
      ({ id, moduleId }) => !!game.actors.get(id).getFlag(moduleId, 'watcher'),
      { id: actorId, moduleId: MODULE_ID },
    );
    // A +0 character can't beat DC 37, so stand in for a successful save.
    await page.evaluate(
      ({ id, moduleId }) => game.actors.get(id).setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime }),
      { id: actorId, moduleId: MODULE_ID },
    );
    await card.locator('a.inline-check[data-pf2-dc="38"]').click();
    await rollIfAsked();
    await newMessage('Read aloud:');

    await openBook();
    await expect(win.locator('.second .pending')).toBeVisible();
    await win.screenshot({ path: info.outputPath('second-reader.png') });

    await win.locator('.spells li').first().locator('button.skill').first().click();
    await rollIfAsked();
    await newMessage("'s reading:");
    await expect(win.locator('.second .pending')).toHaveCount(0);
  });

  test('Magical Shorthand and Spellbook Prodigy adjust Learn a Spell from stale feat copies', async ({ gmPage: page }) => {
    await page.evaluate(
      async ({ id, moduleId }) => {
        const actor = game.actors.get(id);
        const feats = game.packs.get('pf2e.feats-srd');
        const stale = async (name: string) => {
          const doc = await feats.getDocument(feats.index.getName(name)._id);
          const source = game.items.fromCompendium(doc);
          source.system.rules = [];
          return source;
        };
        const studied = {
          name: '__e2e_studied',
          type: 'effect',
          system: {
            rules: [{ key: 'FlatModifier', selector: 'arcana', type: 'item', value: 30, predicate: ['action:learn-a-spell'] }],
          },
        };
        await actor.createEmbeddedDocuments('Item', [await stale('Spellbook Prodigy'), await stale('Magical Shorthand'), studied]);
        await actor.setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime });
        game.modules.get(moduleId).api.openCodex();
      },
      { id: actorId, moduleId: MODULE_ID },
    );
    const win = page.locator(`#kct-codex-${actorId}`);
    const learn = async (spell: number, face: number) => {
      const before = await page.evaluate(() => game.messages.map((m: { id: string }) => m.id));
      await page.evaluate((face) => {
        const g = globalThis as any;
        g.__e2eUniform ??= g.CONFIG.Dice.randomUniform;
        g.CONFIG.Dice.randomUniform = () => 1 - (face - 0.5) / 20;
      }, face);
      await win.locator('.spells li').nth(spell).locator('button.skill').first().click();
      const roll = page.getByRole('button', { name: /^Roll \(/ });
      if (await roll.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await roll.click();
      return page
        .waitForFunction(
          (before) =>
            game.messages.find((m: any) => !before.includes(m.id) && m.flags?.pf2e?.context?.options?.includes('codex-learn'))
              ?.flags.pf2e.context.outcome,
          before,
        )
        .then((h) => h.jsonValue());
    };

    try {
      // +30 only with the Learn a Spell option, so 12 makes 42: a bare success that Shorthand lifts.
      expect(await learn(0, 12)).toBe('criticalSuccess');
      // A natural 1 makes 31: a critical failure that Prodigy lifts to a failure.
      expect(await learn(1, 1)).toBe('failure');
    } finally {
      await page.evaluate(() => {
        const g = globalThis as any;
        if (g.__e2eUniform) g.CONFIG.Dice.randomUniform = g.__e2eUniform;
        delete g.__e2eUniform;
      });
    }
  });

  test('the GM marks a spell learned into the arcane spellbook and unlearns it', async ({ gmPage: page }) => {
    const entryId = await page.evaluate(
      async ({ id, moduleId }) => {
        const actor = game.actors.get(id);
        const [entry] = await actor.createEmbeddedDocuments('Item', [
          {
            name: 'Arcane Prepared Spells',
            type: 'spellcastingEntry',
            system: { tradition: { value: 'arcane' }, prepared: { value: 'prepared' }, proficiency: { value: 1 } },
          },
        ]);
        await actor.setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime });
        game.modules.get(moduleId).api.openCodex();
        return entry.id as string;
      },
      { id: actorId, moduleId: MODULE_ID },
    );
    const inBook = () =>
      page.evaluate(
        ({ id, entry }) =>
          game.actors.get(id).items.filter((i: any) => i.type === 'spell' && i.system.location.value === entry).map((i: any) => i.name),
        { id: actorId, entry: entryId },
      );
    const eye = page.locator(`#kct-codex-${actorId} .spells button.sigil`).first();

    await eye.click();
    await expect.poll(inBook).toEqual(['Dimensional Excision']);
    await eye.click();
    await expect.poll(inBook).toEqual([]);
  });

  test('a player sees the learned eyes but cannot toggle them', async ({ gmPage: page, browser }) => {
    const userId = await page.evaluate(async (id) => {
      const [user] = await (globalThis as any).User.createDocuments([{ name: '__e2e_player', role: 1 }]);
      await game.actors.get(id).update({ [`ownership.${user.id}`]: 3 });
      await user.update({ character: id });
      return user.id as string;
    }, actorId);
    const context = await browser.newContext();
    try {
      const player = await context.newPage();
      await joinAs(player, userId);
      await waitForModuleActive(player);
      await player.evaluate(
        async ({ id, moduleId }) => {
          await game.actors.get(id).setFlag(moduleId, 'watcher', { outcome: 'success', at: game.time.worldTime });
          game.modules.get(moduleId).api.openCodex();
        },
        { id: actorId, moduleId: MODULE_ID },
      );
      const spells = player.locator(`#kct-codex-${actorId} .spells`);
      await expect(spells.locator('.sigil')).toHaveCount(6);
      await expect(spells.locator('button.sigil')).toHaveCount(0);
    } finally {
      await context.close();
      await page.evaluate((uid) => game.users.get(uid)?.delete(), userId);
    }
  });

  test('rising into the Heralds whispers the GM draggable links to its encounter', async ({ gmPage: page }, info) => {
    await page.evaluate(async (moduleId) => {
      await game.modules.get(moduleId).api.regard.set(9);
      ui.sidebar.expand();
      ui.sidebar.changeTab('chat', 'primary');
      await game.modules.get(moduleId).api.regard.set(10);
    }, MODULE_ID);
    const message = page.locator('#chat .chat-message, #chat-log .chat-message').filter({ hasText: 'Regard 10: The Heralds' }).last();
    await expect(message.locator('a.content-link[data-type="Actor"]')).toHaveText([
      'Unbound Reader',
      'Threshold Warden',
      'Unspooled Hours',
    ]);
    await message.screenshot({ path: info.outputPath('heralds.png') });
  });
});

