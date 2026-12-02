import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { answersToName } from './glimpse';

const actor = (id: string) => `Compendium.kingmaker-cyclops-thresholders.actors.Actor.${id}`;

describe('answersToName', () => {
  it('names the three Heralds and the Waycarver', () => {
    const heralds = ['P4cAGDkQdl3sHx33', '1ZSlTAdT708g73gV', 'DyehX1VeIYFA1byI'];
    for (const id of [...heralds, 'ktwGioTilMQNi8CB']) expect(answersToName(actor(id))).toBe(true);
  });

  it('leaves out the Codex Resists hazard, other creatures and unsourced actors', () => {
    expect(answersToName(actor('cdxAwknHzrd16Tnt'))).toBe(false);
    expect(answersToName(actor('2mkfF43tP8IGVfBz'))).toBe(false);
    expect(answersToName(null)).toBe(false);
  });
});

describe("Spoke a Stranger's Name", () => {
  it('takes −2 to saves only against the Waycarver, which marks itself as the origin', () => {
    const read = (dir: string, file: string) => JSON.parse(readFileSync(join(__dirname, '..', 'packs', '_source', dir, file), 'utf8'));
    const [rule] = read('items', 'spoke-a-strangers-name_gSpkeTheNm0Mark6.json').system.rules;
    expect(rule).toMatchObject({ selector: 'saving-throw', type: 'circumstance', value: -2 });
    const answers = read('actors', 'iridescent-herald_ktwGioTilMQNi8CB.json').items.find(
      (i: { name: string }) => i.name === 'Answers to the Name',
    );
    const option = answers.system.rules[0].option.replace(/^self:/, 'origin:');
    expect(rule.predicate).toEqual([option]);
  });
});
