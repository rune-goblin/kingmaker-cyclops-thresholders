import { MODULE_ID, expect, test } from './fixtures/foundry-clients';

const READER = 'P4cAGDkQdl3sHx33';
const MARKER = `Compendium.${MODULE_ID}.items.Item.tmpFrctrInside01`;
const AURA = `Compendium.${MODULE_ID}.items.Item.tmpFrctrAura0001`;

let messagesBefore: string[] = [];

test.describe('Temporal Fracture', () => {
  test.beforeEach(async ({ gmPage: page }) => {
    messagesBefore = await page.evaluate(() => game.messages.contents.map((m: any) => m.id));
  });

  test.afterEach(async ({ gmPage: page }) => {
    await page.evaluate(async (before) => {
      const made = game.messages.filter((m: any) => !before.includes(m.id)).map((m: any) => m.id);
      await (globalThis as any).ChatMessage.deleteDocuments(made);
      for (const c of game.combats.filter((c: any) => c.scene?.name.startsWith('__e2e_'))) await c.delete();
      for (const s of game.scenes.filter((s: any) => s.name.startsWith('__e2e_'))) await s.delete();
      for (const a of game.actors.filter((a: any) => a.name.startsWith('__e2e_'))) await a.delete();
    }, messagesBefore);
  });

  test('casting raises the aura, and an enemy ending its turn inside gets a save card', async ({ gmPage: page }, info) => {
    const ids = await page.evaluate(
      async ({ moduleId, readerId }) => {
        const pack = game.packs.get(`${moduleId}.actors`);
        const reader = await game.actors.importFromCompendium(pack, readerId, { name: '__e2e_reader' });
        // createDocuments doesn't keep input order, so look each one up by name.
        const made = await (globalThis as any).Actor.createDocuments([
          { name: '__e2e_hero', type: 'npc', system: { details: { alliance: 'party' } } },
          { name: '__e2e_far_hero', type: 'npc', system: { details: { alliance: 'party' } } },
          { name: '__e2e_ally', type: 'npc', system: { details: { alliance: 'opposition' } } },
        ]);
        const named = (name: string) => made.find((a: any) => a.name === name);
        const [hero, farHero, ally] = ['__e2e_hero', '__e2e_far_hero', '__e2e_ally'].map(named);
        const scene = await (globalThis as any).Scene.create({ name: '__e2e_fracture', width: 3000, height: 1200, grid: { size: 100 } });
        await scene.view();
        // Tokens created while the canvas is still drawing the scene get redrawn, and pf2e's aura check misses them.
        const canvas = (globalThis as any).canvas;
        while (!(canvas.ready && canvas.scene?.id === scene.id && !canvas.loading)) await new Promise((r) => setTimeout(r, 50));
        // 5-foot squares of 100 px: the hero and ally stand 10 feet away, the far hero 75 feet.
        const at = (actor: any, col: number) => ({ ...actor.prototypeToken.toObject(), actorId: actor.id, x: col * 100, y: 500 });
        const placed = await scene.createEmbeddedDocuments('Token', [at(reader, 5), at(hero, 7), at(ally, 4), at(farHero, 20)]);
        const tokens = [reader, hero, ally, farHero].map((a: any) => placed.find((t: any) => t.actorId === a.id).id);
        return { scene: scene.id, tokens };
      },
      { moduleId: MODULE_ID, readerId: READER },
    );

    // pf2e only counts a token inside an aura once the canvas has drawn it.
    await page.waitForFunction(
      ({ scene, tokens }) => tokens.every((id: string) => game.scenes.get(scene).tokens.get(id)?.object?.renderable),
      { scene: ids.scene, tokens: ids.tokens },
    );

    // Imported NPC tokens are unlinked, so the effects land on each token's own actor.
    const [readerToken, heroToken, allyToken, farToken] = ids.tokens;
    const has = (tokenId: string, uuid: string) =>
      page.evaluate(
        ({ scene, tokenId, uuid }) =>
          game.scenes.get(scene).tokens.get(tokenId).actor.itemTypes.effect.some((e: any) => e.sourceId === uuid),
        { scene: ids.scene, tokenId, uuid },
      );

    const cast = (actually: boolean) =>
      page.evaluate(
        async ({ scene, tokenId, actually }) => {
          const actor = game.scenes.get(scene).tokens.get(tokenId).actor;
          const spell = actor.items.find((i: any) => i.slug === 'the-hours-unbound');
          if (actually) await spell.spellcasting.cast(spell, { consume: false });
          else await spell.toMessage();
        },
        { scene: ids.scene, tokenId: readerToken, actually },
      );
    await cast(false);
    await page.waitForTimeout(1_000);
    expect(await has(readerToken, AURA)).toBe(false);

    await cast(true);
    await expect.poll(() => has(readerToken, AURA)).toBe(true);
    await expect.poll(() => has(heroToken, MARKER)).toBe(true);
    expect(await has(allyToken, MARKER)).toBe(false);
    expect(await has(farToken, MARKER)).toBe(false);
    expect(await has(readerToken, MARKER)).toBe(false);

    await page.evaluate(async ({ scene, tokens }) => {
      const combat = await (globalThis as any).Combat.create({ scene });
      const [reader, hero] = await combat.createEmbeddedDocuments('Combatant', [
        { tokenId: tokens[0], sceneId: scene, initiative: 20 },
        { tokenId: tokens[1], sceneId: scene, initiative: 10 },
      ]);
      await combat.startCombat();
      if (combat.combatant?.id !== reader.id) await combat.update({ turn: combat.turns.findIndex((c: any) => c.id === reader.id) });
      await combat.nextTurn();
      if (combat.combatant?.id !== hero.id) throw new Error('hero is not up');
      await combat.nextTurn();
      ui.sidebar.expand();
      ui.sidebar.changeTab('chat', 'primary');
    }, ids);

    const cards = () =>
      page.evaluate(
        (before) =>
          game.messages.filter((m: any) => !before.includes(m.id) && m.content.includes('ends its turn in the fracture')).map((m: any) => m.id),
        messagesBefore,
      );
    await expect.poll(cards).toHaveLength(1);
    await page.waitForTimeout(1_000);
    const made = await cards();
    expect(made).toHaveLength(1);

    const card = page.locator('#chat .chat-message, #chat-log .chat-message').filter({ hasText: '__e2e_hero ends its turn in the fracture.' }).last();
    await expect(card.locator('a.inline-check[data-pf2-dc="40"]').first()).toBeVisible();
    await expect(card.locator('a.inline-roll, a[data-damage-roll]').first()).toBeVisible();
    await card.screenshot({ path: info.outputPath('fracture-card.png') });
  });
});
