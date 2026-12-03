export const CAST_OPTION = 'origin:action:slug:cast-a-spell';

export interface OriginFlag {
  type?: string;
  uuid?: string;
  rollOptions?: string[];
}

/** A real cast; posting a spell to chat without casting it carries no cast option. */
export function isSpellCast(origin: OriginFlag | null | undefined): boolean {
  return origin?.type === 'spell' && (origin.rollOptions ?? []).includes(CAST_OPTION);
}

/** The save DC pf2e baked into the cast's card when it rendered, with every bonus the caster had at that moment. */
export function castDC(content: string | null | undefined): number | null {
  const button = content?.match(/<button[^>]*data-action="spell-save"[^>]*>/)?.[0];
  const dc = Number(button?.match(/data-dc="(\d+)"/)?.[1] ?? NaN);
  return Number.isInteger(dc) ? dc : null;
}
