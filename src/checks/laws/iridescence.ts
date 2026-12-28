// The iridescence law: foil.ts reads a page's foil and film.ts its film; a page with both is held to both.
import { worst } from "../combine.ts";
import { type Ctx, firstOf, KEY_KINDS, type LawResult, materialsOf, restore, WORD } from "./ctx.ts";
import { filmLimits, filmReading, filmVerdict } from "./film.ts";
import { iridescenceFoil } from "./foil.ts";

/**
 * The law's result on a page's foil and film. A page with one of them keeps that result exactly. With both, the worse
 * status (fail, partial, pass), each part's text after `foil:` or `film:`, and both parts' readings.
 */
export function iridescenceJoin(foil: LawResult | null, film: LawResult | null): LawResult {
  if (!film) return foil!;
  if (!foil) return film;
  const parts = [foil, film];
  const status = worst(parts.map((r) => r.status));
  const inner = (r: LawResult) => r.line.replace(/^iridescence \S+ \(/, "").replace(/\)$/, "");
  return { status, line: `iridescence ${WORD[status]} (foil: ${inner(foil)}; film: ${inner(film)})`, measured: { ...foil.measured, ...film.measured }, parts: [...(foil.parts ?? []), ...(film.parts ?? [])] };
}

export async function iridescence(c: Ctx): Promise<LawResult> {
  const i = firstOf(c, KEY_KINDS);
  if (i < 0) return { status: "partial", line: "iridescence PARTIAL (no key or sun light: the law reads foil under one directional key, as a lamp gives each point its own light direction)", measured: {} };
  const mats = await materialsOf(c);
  const slots = [...mats.keys()].filter((k) => mats[k]!.laws.includes("iridescence"));
  if (!slots.length) return { status: "partial", line: "iridescence PARTIAL (no material on the page declares the iridescence law)", measured: {} };
  const filmSlots = slots.filter((k) => mats[k]!.film);
  const foilSlots = slots.filter((k) => !mats[k]!.film);
  const foil = foilSlots.length ? await iridescenceFoil(c, i, foilSlots) : null;
  if (foil && filmSlots.length) await restore(c);
  const film = filmSlots.length ? filmVerdict(await filmReading(c, i, filmSlots, mats), filmLimits(c.th), `${c.lights[i]!.id} ${i}`) : null;
  return iridescenceJoin(foil, film);
}
