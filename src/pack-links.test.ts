import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODULE_ID } from './constants';

const SOURCE = join(__dirname, '..', 'packs', '_source');

interface Doc {
  _id: string;
  pages?: { _id: string }[];
}

function sources(): { pack: string; raw: string; doc: Doc }[] {
  return readdirSync(SOURCE, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .flatMap((d) =>
      readdirSync(join(SOURCE, d.name))
        .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
        .map((f) => {
          const raw = readFileSync(join(SOURCE, d.name, f), 'utf8');
          return { pack: d.name, raw, doc: JSON.parse(raw) as Doc };
        }),
    );
}

describe('compendium links', () => {
  it('point at documents and journal pages the module ships', () => {
    const all = sources();
    const known = new Set<string>();
    for (const { pack, doc } of all) {
      known.add(`${pack}.${doc._id}`);
      for (const page of doc.pages ?? []) known.add(`${pack}.${doc._id}.${page._id}`);
    }
    const link = new RegExp(`Compendium\\.${MODULE_ID}\\.([\\w-]+)\\.\\w+\\.(\\w{16})(?:\\.JournalEntryPage\\.(\\w{16}))?`, 'g');
    const broken: string[] = [];
    for (const { raw } of all) {
      for (const [uuid, pack, id, page] of raw.matchAll(link)) {
        if (!known.has(page ? `${pack}.${id}.${page}` : `${pack}.${id}`)) broken.push(uuid);
      }
    }
    expect([...new Set(broken)]).toEqual([]);
  });

  // Without data-pack, Foundry's dragstart treats the link as a world document and calls toDragData()
  // on the bare compendium index entry, so the drag carries no data.
  it('name their pack on every hand-built draggable link', () => {
    const missing: string[] = [];
    for (const { raw } of sources()) {
      const html = raw.replaceAll('\\"', '"');
      for (const [anchor] of html.matchAll(/<a\s[^>]*data-link[^>]*>/g)) {
        const uuid = anchor.match(/data-uuid="Compendium\.([\w-]+)\.([\w-]+)\./);
        if (uuid && !anchor.includes(`data-pack="${uuid[1]}.${uuid[2]}"`)) missing.push(anchor);
      }
    }
    expect(missing).toEqual([]);
  });
});
