// The bounce and the bounce law (Phase 4 Task 7), on two pages: test/pages/bounce (a ribbed wall, up at +y) and
// test/pages/bounce-card (a ribbed card held tipped 45 degrees by the page's tilt, up at +z). Each row is one page in one
// scheme at one seed, read by the bounce law alone (`checkScheme`'s `only`), so each stays well under the page suite's
// 120 s:
//   1. both pages pass the bounce law at seeds 1 to 3, light and dark;
//   2. each planted fault fails its letter, in both schemes and on both pages: test/faults/bounce-constant and
//      bounce-constant-card (the term has no key level in it) fail (a); test/faults/bounce-white and bounce-white-card
//      (no ground colour in it) fail (b); test/faults/bounce-even (every face gets half) fails (c), on the wall;
//   3. a flat page with up at +z (the wall's `?flat=1`: no ribs, the default up) reads the law partial, never pass, in
//      both schemes;
//   4. a casting key's shadow leaves its bounce as it is (the wall's `?shadow=1`, seeds 1 to 3, both schemes), and
//      test/faults/bounce-shadowed (the key's visibility multiplies its bounce) fails that row.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/bounce/bounce.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { hideText, open } from "../../../src/checks/frames.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { LIN8, MIN_SET_PX, RELIGHT_T, SHOULDER_KNEE } from "../../../src/checks/laws/ctx.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawLine, lawStatus, partText, partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The bounce law alone on `rel` (with `query`, if any) in one scheme at one seed. */
async function bounceOn(rel: string, seed: number, scheme: "light" | "dark", query = "") {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const target = query ? { ...t, url: `${t.url.split("?")[0]}?${query}` } : t;
  const part = await checkScheme(target, { seed }, scheme, ["bounce"]);
  console.log(`${rel}${query ? `?${query}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

/**
 * How far the bounce in the key's shadow may differ from the bounce with the shadow off, as a share (|keep - 1|), by the
 * gap rule on this file's own readings (Task 7 fix round 1, dist of the round's tree, 960x600, dpr 1, t 2, grain 0).
 * Honest, test/pages/bounce?shadow=1: keep 1.00081 / 1.00013 / 1.00018 light and 0.99999 / 1.00137 / 1.00117 dark
 * (seeds 1 to 3); the largest |keep - 1| is 0.00137 (dark, seed 2), what the 8-bit frames leave of two equal bounces on
 * two different bases. Fault, test/faults/bounce-shadowed?shadow=1 (the key's visibility multiplies its bounce): keep
 * 0.48229 light and 0.48038 dark at seed 1; the nearest |keep - 1| is 0.51771. sqrt(0.00137 x 0.51771) = 0.0266,
 * written 0.027. Margins: 19.7 over the largest honest reading, 19.2 under the fault.
 */
const SHADOW_KEEP_TOL = 0.027;

/**
 * The bounce inside a casting key's shadow, on `rel?shadow=1` (text hidden, grain 0, t 2). Four frames: the page as
 * declared, `{ bounce: null }`, `{ shadow: null }` and `{ shadow: null, bounce: null }`. The shadow's pixels are the
 * fully covered ones the key's shadow darkens at all (8-bit, as the fill law's mask) and that stay under the finish's
 * knee in every frame. `keep` is the bounce alone there with the shadow on (declared minus bounce off) over the bounce
 * alone there with the shadow off, in summed linear luminance: 1 when the shadow leaves the bounce as it is.
 */
async function bounceInShadow(rel: string, seed: number, scheme: "light" | "dark"): Promise<{ keep: number; shadowPx: number }> {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const h = await open({ ...t, url: `${t.url.split("?")[0]}?shadow=1` }, { seed, ...(scheme === "dark" ? { dark: true } : {}) }, { t: RELIGHT_T, dark: scheme === "dark" });
  try {
    await hideText(h);
    await h.hook("__paint.setGrain(0)");
    const shot = async (p: Record<string, unknown> | null) => {
      await h.hook("__paint.setLight(0, null)");
      if (p) await h.hook(`__paint.setLight(0, ${JSON.stringify(p)})`);
      return h.shot();
    };
    const [on, bare, open_, openBare] = [await shot(null), await shot({ bounce: null }), await shot({ shadow: null }), await shot({ shadow: null, bounce: null })];
    const grid = await h.hook<{ coverage: number[]; w: number; h: number }>("(() => { const s = __paint.stats(); return { ...__paint.sheetRegion(0, 0, innerWidth, innerHeight), w: s.sheetW, h: s.sheetH }; })()");
    const texel = (p: number) => Math.floor((Math.floor(p / on.w) * grid.h) / on.h) * grid.w + Math.floor(((p % on.w) * grid.w) / on.w);
    const sum = (f: { data: Uint8ClampedArray }, p: number) => f.data[p * 4]! + f.data[p * 4 + 1]! + f.data[p * 4 + 2]!;
    const lum = (f: { data: Uint8ClampedArray }, p: number) => 0.2126 * LIN8[f.data[p * 4]!]! + 0.7152 * LIN8[f.data[p * 4 + 1]!]! + 0.0722 * LIN8[f.data[p * 4 + 2]!]!;
    let inShadow = 0;
    let withShadow = 0;
    let shadowPx = 0;
    for (let p = 0; p < on.w * on.h; p++) {
      if (!(grid.coverage[texel(p)]! >= 0.999) || !(sum(openBare, p) > sum(bare, p))) continue;
      if ([on, bare, open_, openBare].some((f) => [0, 1, 2].some((k) => LIN8[f.data[p * 4 + k]!]! > SHOULDER_KNEE))) continue;
      shadowPx++;
      inShadow += lum(on, p) - lum(bare, p);
      withShadow += lum(open_, p) - lum(openBare, p);
    }
    const keep = withShadow > 0 ? inShadow / withShadow : Number.NaN;
    console.log(`${rel}?shadow=1 seed ${seed} ${scheme}: the bounce in the key's shadow (${shadowPx} px) keeps ${keep.toFixed(5)} of itself`);
    return { keep, shadowPx };
  } finally {
    await h.close();
  }
}

const HONEST =["test/pages/bounce", "test/pages/bounce-card"].flatMap((page) => [1, 2, 3].flatMap((seed) => (["light", "dark"] as const).map((scheme) => ({ page, seed, scheme }))));
const BOTH = ["light", "dark"] as const;

describe("the bounce law on the wall and the tipped card", () => {
  it.each(HONEST)("$page passes the bounce law: seed $seed $scheme", async ({ page, seed, scheme }) => {
    const part = await bounceOn(page, seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
    expect(lawStatus(part, "bounce")).toBe("pass");
  }, 120_000);

  it.each(["bounce-constant", "bounce-constant-card"].flatMap((f) => BOTH.map((scheme) => ({ f, scheme }))))("$f (no key level in the term) fails (a): seed 1 $scheme", async ({ f, scheme }) => {
    const part = await bounceOn(`test/faults/${f}`, 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the bounce stays with its key off/);
    expect(partsAt(part, "fail", "bc"), "its ground colour and its faces are honest").toEqual([]);
  }, 120_000);

  it.each(["bounce-white", "bounce-white-card"].flatMap((f) => BOTH.map((scheme) => ({ f, scheme }))))("$f (no ground colour in the term) fails (b): seed 1 $scheme", async ({ f, scheme }) => {
    const part = await bounceOn(`test/faults/${f}`, 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the bounce's colour does not follow the ground token/);
    expect(partsAt(part, "fail", "ac"), "it goes with its key and falls on the turned faces").toEqual([]);
  }, 120_000);

  it.each(BOTH)("bounce-even (every face gets half) fails (c): seed 1 %s", async (scheme) => {
    const part = await bounceOn("test/faults/bounce-even", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the bounce does not fall on faces turned from up/);
    expect(partsAt(part, "fail", "ab")).toEqual([]);
  }, 120_000);

  it.each([1, 2, 3].flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))("the key's shadow leaves its bounce (the wall's ?shadow=1): seed $seed $scheme", async ({ seed, scheme }) => {
    const r = await bounceInShadow("test/pages/bounce", seed, scheme);
    expect(r.shadowPx, "the card's shadow is on the wall").toBeGreaterThanOrEqual(MIN_SET_PX);
    expect(Math.abs(r.keep - 1), `the bounce in the shadow keeps ${r.keep} of itself`).toBeLessThan(SHADOW_KEEP_TOL);
  }, 120_000);

  it.each(BOTH)("bounce-shadowed (the key's shadow masks its bounce) fails that row: seed 1 %s", async (scheme) => {
    const r = await bounceInShadow("test/faults/bounce-shadowed", 1, scheme);
    expect(r.shadowPx).toBeGreaterThanOrEqual(MIN_SET_PX);
    expect(Math.abs(r.keep - 1)).toBeGreaterThanOrEqual(SHADOW_KEEP_TOL);
  }, 120_000);

  // The card held flat (`?tilt=0`) is not such a page: its ribs' faces turn 32 degrees from up, so they see the desk and
  // the bounce rightly shows there.
  it.each(BOTH)("a flat page with up at +z reads the law partial, never pass: seed 1 %s", async (scheme) => {
    const part = await bounceOn("test/pages/bounce", 1, scheme, "flat=1");
    expect(part.status, part.line).toBe("partial");
    expect(lawStatus(part, "bounce"), part.line).toBe("partial");
    expect(lawLine(part, "bounce")).toMatch(/\d+ px of the \d+ read have n\.up under 0\.9, under 400: every face looks along up \(up \[0,0,1\]\)/);
  }, 120_000);
});
