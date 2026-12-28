import { type Ctx, type LawResult } from "./ctx.ts";
/**
 * The law's result on a page's foil and film. A page with one of them keeps that result exactly. With both, the worse
 * status (fail, partial, pass), each part's text after `foil:` or `film:`, and both parts' readings.
 */
export declare function iridescenceJoin(foil: LawResult | null, film: LawResult | null): LawResult;
export declare function iridescence(c: Ctx): Promise<LawResult>;
