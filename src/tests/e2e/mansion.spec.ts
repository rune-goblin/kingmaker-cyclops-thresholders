import { MODULE_ID, expect, test } from './fixtures/foundry-clients';

const SOURCE = 'intrdmMansion001';
const BASEMENT = 'mansionBasement0';
const MAIN = 'mansionMainFloor';
const UPPER = 'mansionUpperFlr0';

test.describe('Interdimensional Mansion', () => {
  test.beforeAll(async ({ gmPage }) => {
    await gmPage.evaluate(
      async ({ moduleId, source }) => {
        const pack = game.packs.get(`${moduleId}.scenes`);
        const scene = await game.scenes.importFromCompendium(pack, source, { name: '__e2e_mansion' });
        const actor = await (globalThis as any).Actor.create({ name: '__e2e_visitor', type: 'npc' });
        (globalThis as any).e2eMansion = { scene, actor };
        await scene.view();
        if (game.paused) game.togglePause(false);
      },
      { moduleId: MODULE_ID, source: SOURCE },
    );
  });

  test.afterAll(async ({ gmPage }) => {
    await gmPage.evaluate(async () => {
      for (const s of game.scenes.filter((x: any) => x.name === '__e2e_mansion')) await s.delete();
      for (const a of game.actors.filter((x: any) => x.name === '__e2e_visitor')) await a.delete();
    });
  });

  test('holds three levels and opens on the main floor', async ({ gmPage }) => {
    const scene = await gmPage.evaluate(() => {
      const { scene } = (globalThis as any).e2eMansion;
      return {
        levels: scene.levels.sorted.map((l: any) => [l.name, l.elevation.bottom, l.elevation.top]),
        viewed: (globalThis as any).canvas.level.id,
        counts: [scene.walls.size, scene.lights.size, scene.tiles.size, scene.regions.size],
        behaviors: scene.regions.contents[0].behaviors.map((b: any) => b.type),
        invalid: ['levels', 'walls', 'lights', 'tiles', 'regions'].flatMap((c) => [...scene[c].invalidDocumentIds]),
      };
    });
    expect(scene.levels).toEqual([['Basement', -10, 0], ['Main floor', 0, 10], ['Upper floor', 10, 20]]);
    expect(scene.viewed).toBe(MAIN);
    expect(scene.counts).toEqual([49, 14, 2, 1]);
    expect(scene.behaviors).toEqual(['changeLevel']);
    expect(scene.invalid).toEqual([]);
  });

  test('draws each floor, with the rig in the basement alone', async ({ gmPage }, info) => {
    for (const [level, tiles, doors] of [[BASEMENT, 2, 0], [MAIN, 0, 3], [UPPER, 0, 4]] as const) {
      const drawn = await gmPage.evaluate(async (id) => {
        const canvas = (globalThis as any).canvas;
        await (globalThis as any).e2eMansion.scene.view({ level: id });
        await canvas.animatePan({ x: 1536, y: 1536, scale: 0.4, duration: 0 });
        await new Promise((r) => setTimeout(r, 1500));
        return {
          level: canvas.level.id,
          tiles: canvas.tiles.placeables.filter((t: any) => t.visible && t.mesh?.texture?.valid).length,
          doors: canvas.walls.placeables.filter((w: any) => w.isDoor).length,
        };
      }, level);
      await gmPage.screenshot({ path: info.outputPath(`${level}.png`) });
      expect(drawn).toEqual({ level, tiles, doors });
    }
  });

  test('the rig fades above a token and returns when the token leaves', async ({ gmPage }, info) => {
    const occluded = async (x: number, y: number) =>
      gmPage.evaluate(
        async ({ x, y, level }) => {
          const canvas = (globalThis as any).canvas;
          const { scene, actor } = (globalThis as any).e2eMansion;
          await scene.view({ level });
          await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
          const data = await actor.getTokenDocument({ x, y, level, elevation: -10, width: 1, height: 1 });
          const [token] = await scene.createEmbeddedDocuments('Token', [data.toObject()]);
          token.object.control();
          await new Promise((r) => setTimeout(r, 1500));
          return canvas.tiles.get('mansionSurgicRig').mesh.occluded;
        },
        { x, y, level: BASEMENT },
      );
    expect(await occluded(512 + 256 * 3, 512 + 256 * 3)).toBe(true);
    await gmPage.screenshot({ path: info.outputPath('under-rig.png') });
    expect(await occluded(512 + 256 * 6, 512 + 256 * 6)).toBe(false);
  });

  test('the spiral stair carries a token to the floor it chooses', async ({ gmPage }, info) => {
    await gmPage.evaluate(async (level) => {
      const { scene, actor } = (globalThis as any).e2eMansion;
      await scene.view({ level });
      await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
      const data = await actor.getTokenDocument({ x: 512 + 256 * 2, y: 512 + 256 * 6, level, elevation: 0, width: 1, height: 1 });
      const [token] = await scene.createEmbeddedDocuments('Token', [data.toObject()]);
      (globalThis as any).e2eMansion.token = token;
      void token.move({ x: 512 + 256, y: 512 + 256 * 6 });
    }, MAIN);
    const dialog = gmPage.locator('[id^="dialog-"][id*="mansionStairsBhv"], dialog:has(select[name="level"])').first();
    await expect(dialog).toBeVisible();
    await gmPage.screenshot({ path: info.outputPath('stairs.png') });
    expect(await dialog.locator('select[name="level"] option').allTextContents()).toEqual(['Upper floor', 'Basement']);
    await dialog.locator('select[name="level"]').selectOption(UPPER);
    await dialog.locator('button[data-action="yes"]').click();
    await expect
      .poll(() =>
        gmPage.evaluate(() => {
          const { token } = (globalThis as any).e2eMansion;
          return [token.level, token.elevation, (globalThis as any).canvas.level.id];
        }),
      )
      .toEqual([UPPER, 10, UPPER]);
  });
});
