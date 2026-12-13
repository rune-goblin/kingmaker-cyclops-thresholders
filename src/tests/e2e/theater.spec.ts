import { MODULE_ID, expect, test } from './fixtures/foundry-clients';

const SOURCE = 'univTheater00001';
const LEVEL = 'theaterGround000';
const RIG = 'theaterSurgicRig';
const at = (col: number, row: number) => ({ x: 1280 + col * 256, y: 1536 + row * 256 });

test.describe('University Operating Theater', () => {
  test.beforeAll(async ({ gmPage }) => {
    await gmPage.evaluate(
      async ({ moduleId, source }) => {
        const pack = game.packs.get(`${moduleId}.scenes`);
        const scene = await game.scenes.importFromCompendium(pack, source, { name: '__e2e_theater' });
        const actor = await (globalThis as any).Actor.create({ name: '__e2e_student', type: 'npc' });
        (globalThis as any).e2eTheater = { scene, actor };
        await scene.view();
        if (game.paused) game.togglePause(false);
      },
      { moduleId: MODULE_ID, source: SOURCE },
    );
  });

  test.afterAll(async ({ gmPage }) => {
    await gmPage.evaluate(async () => {
      for (const s of game.scenes.filter((x: any) => x.name === '__e2e_theater')) await s.delete();
      for (const a of game.actors.filter((x: any) => x.name === '__e2e_student')) await a.delete();
    });
  });

  test('loads its art, walls and rig on the grid the plan uses', async ({ gmPage }, info) => {
    const scene = await gmPage.evaluate(async () => {
      const { scene } = (globalThis as any).e2eTheater;
      const canvas = (globalThis as any).canvas;
      await canvas.animatePan({ x: 3840, y: 4480, scale: 0.14, duration: 0 });
      await new Promise((r) => setTimeout(r, 1500));
      return {
        level: canvas.level.id,
        origin: [canvas.dimensions.sceneX, canvas.dimensions.sceneY],
        counts: [scene.walls.size, scene.lights.size, scene.tiles.size],
        doors: canvas.walls.placeables.filter((w: any) => w.isDoor).length,
        tiles: canvas.tiles.placeables.filter((t: any) => t.visible && t.mesh?.texture?.valid).length,
        invalid: ['levels', 'walls', 'lights', 'tiles'].flatMap((c) => [...scene[c].invalidDocumentIds]),
      };
    });
    await gmPage.screenshot({ path: info.outputPath('theater.png') });
    expect(scene).toEqual({ level: LEVEL, origin: [1280, 1536], counts: [64, 4, 1], doors: 6, tiles: 1, invalid: [] });
  });

  test('the parapet stops movement and leaves the view open; walls stop both', async ({ gmPage }) => {
    const blocked = (from: object, to: object) =>
      gmPage.evaluate(
        ({ from, to }) => {
          const { polygonBackends } = (globalThis as any).CONFIG.Canvas;
          const level = (globalThis as any).canvas.level;
          const hit = (type: string) =>
            polygonBackends[type].testCollision({ ...from, elevation: 11 }, { ...to, elevation: 11 }, { type, mode: 'any', level });
          return { move: hit('move'), sight: hit('sight') };
        },
        { from, to },
      );
    expect(await blocked(at(4.5, 12.5), at(7.5, 12.5))).toEqual({ move: true, sight: false });
    expect(await blocked(at(10, 18), at(10, 15.5))).toEqual({ move: true, sight: false });
    expect(await blocked(at(4.5, 6.5), at(7.5, 6.5))).toEqual({ move: true, sight: true });
    expect(await blocked(at(2, 6.5), at(2, 9.5))).toEqual({ move: false, sight: false });
  });

  test('the rig fades above a token and returns when the token leaves', async ({ gmPage }, info) => {
    const occluded = (col: number, row: number) =>
      gmPage.evaluate(
        async ({ x, y, level, rig }) => {
          const { scene, actor } = (globalThis as any).e2eTheater;
          await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
          const data = await actor.getTokenDocument({ x, y, level, elevation: 0, width: 1, height: 1 });
          const [token] = await scene.createEmbeddedDocuments('Token', [data.toObject()]);
          token.object.control();
          await new Promise((r) => setTimeout(r, 1500));
          return (globalThis as any).canvas.tiles.get(rig).mesh.occluded;
        },
        { ...at(col, row), level: LEVEL, rig: RIG },
      );
    expect(await occluded(9, 12)).toBe(true);
    await gmPage.screenshot({ path: info.outputPath('under-rig.png') });
    expect(await occluded(2, 14)).toBe(false);
    await gmPage.screenshot({ path: info.outputPath('from-gallery.png') });
  });
});
