import { MODULE_ID, expect, test } from './fixtures/foundry-clients';

const GUIDE = 'cdxGmGuide000001';

test.describe('GM guide', () => {
  test.afterEach(async ({ gmPage }) => {
    await gmPage.evaluate(async (id) => {
      for (const app of (globalThis as any).foundry.applications.instances.values()) {
        if (app.id?.includes(id)) await app.close();
      }
    }, GUIDE);
  });

  test('every link in the guide resolves, and players cannot open it', async ({ gmPage: page }) => {
    const result = await page.evaluate(
      async ({ moduleId, id }) => {
        const pack = game.packs.get(`${moduleId}.gm-guide`);
        const entry = await pack.getDocument(id);
        const uuids = new Set<string>();
        for (const p of entry.pages) {
          for (const m of p.text.content.matchAll(/data-uuid="([^"]+)"|@UUID\[([^\]]+)\]/g)) uuids.add(m[1] ?? m[2]);
        }
        const missing: string[] = [];
        for (const uuid of uuids) if (!(await (globalThis as any).fromUuid(uuid))) missing.push(uuid);
        return { pages: entry.pages.size, links: uuids.size, missing, ownership: pack.ownership };
      },
      { moduleId: MODULE_ID, id: GUIDE },
    );
    expect(result.pages).toBe(7);
    expect(result.links).toBeGreaterThan(20);
    expect(result.missing).toEqual([]);
    expect(result.ownership.PLAYER).toBe('NONE');
  });

  test('each page renders in the journal', async ({ gmPage: page }, info) => {
    await page.setViewportSize({ width: 1440, height: 3200 });
    const pages = await page.evaluate(
      async ({ moduleId, id }) => {
        const entry = await game.packs.get(`${moduleId}.gm-guide`).getDocument(id);
        await entry.sheet.render({ force: true });
        entry.sheet.setPosition({ left: 80, top: 20, width: 980, height: 3100 });
        return entry.pages.contents.map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
      },
      { moduleId: MODULE_ID, id: GUIDE },
    );
    const sheet = page.locator(`[id*="${GUIDE}"]`).first();
    for (const [i, { id, name }] of pages.entries()) {
      await page.evaluate(
        async ({ moduleId, entryId, pageId }) => {
          const entry = await game.packs.get(`${moduleId}.gm-guide`).getDocument(entryId);
          entry.sheet.goToPage(pageId);
        },
        { moduleId: MODULE_ID, entryId: GUIDE, pageId: id },
      );
      const content = sheet.locator(`[data-page-id="${id}"] .kct-guide`);
      await expect(content.locator('.kct-mast h1')).toHaveText(name === 'Running the Codex' ? 'Codex of the Coterminous Gate' : name);
      await page.waitForFunction(
        (pid) => [...document.querySelectorAll<HTMLImageElement>(`[data-page-id="${pid}"] img`)].every((img) => img.complete),
        id,
      );
      await content.screenshot({ path: info.outputPath(`${i + 1}-${name.toLowerCase().replace(/\W+/g, '-')}.png`) });
    }
  });
});
