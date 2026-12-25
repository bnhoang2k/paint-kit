// The footprint law (src/checks/laws/footprint.ts; Phase 4 Task 28 part C, spec Behaviors 30 and 31) on its two pages,
// test/pages/footprint (water to the horizon, a sun path) and test/pages/footprint-cloth (paper and denim on a twill,
// no sun path), each row one page in one scheme at one seed:
//   both pages pass the law at seeds 1 to 3, light and dark;
//   the planted fault test/faults/footprint-none (pkDrawn returns 1) fails (a) on the water, footprint-unfiltered (the
//   sheet read at level 0 under the perspective camera) fails (a) on the cloth, and footprint-dropped (the water's slope
//   spread not returned) fails (b)'s mean on the water while its (a) passes, each in both schemes at seed 1;
//   bar 15's sea and the planted fault test/faults/sea-mask-pixel have no row (about 130 s a cell: see the note below);
//   (b) reads the far mean over 16 instants (the owner's item 1, 2026-12-02), so every line says "over 16 instants";
//   the sun path's width is printed on the water and never judged (the owner's decision); the cloth prints none;
//   under the ortho camera (the page's ?camera=ortho) the law reads partial and names the camera.
// The fault rows run at seed 1 only: scripts/measure.mjs (kind footprint) reads every fault at seeds 1 to 3 in both
// schemes, the cells relight.footprintShimmer and relight.footprintMean cite.
// Each row opens the page and its 4x reference (10 to 20 s under SwiftShader). Run in slices, each under ~150 s:
//   npx vitest run -c vitest.pages.config.ts test/pages/footprint/footprint.test.ts -t "<row name part>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { footprintSchemeReading } from "../../../src/checks/laws/footprint.ts";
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

const target = (rel: string, query = "") => {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  return query ? { ...t, url: `${t.url}?${query}` } : t;
};

/** The footprint law alone on `rel` in one scheme at one seed. */
async function footprintOn(rel: string, seed: number, scheme: "light" | "dark", query = "") {
  const part = await checkScheme(target(rel, query), { seed }, scheme, ["footprint"]);
  console.log(`${rel}${query ? `?${query}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}
const BOTH = ["light", "dark"] as const;
const CELLS = [1, 2, 3].flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme })));

describe("the footprint law", () => {
  it.each(CELLS)("water page passes, the width printed and not judged: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await footprintOn("test/pages/footprint", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(lawStatus(part, "footprint"), part.line).toBe("pass");
    expect(lawLine(part, "footprint")).toMatch(/\(a\) .* under 1\.212; \(b\) .* over 16 instants .* under 0\.012; the sun's path is .* \(reported, not judged\)\)$/);
  }, 120_000);

  it.each(CELLS)("cloth page passes, no width read: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await footprintOn("test/pages/footprint-cloth", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(lawStatus(part, "footprint"), part.line).toBe("pass");
    expect(lawLine(part, "footprint")).toMatch(/\(a\) .* under 1\.212; \(b\) .* over 16 instants .* under 0\.012\)$/);
    expect(part.line).not.toMatch(/sun's path/);
  }, 120_000);

  it.each(BOTH)("fault footprint-none (pkDrawn returns 1) fails (a): seed 1 %s", async (scheme) => {
    const part = await footprintOn("test/faults/footprint-none", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the far part shimmers/);
  }, 120_000);

  it.each(BOTH)("fault footprint-unfiltered (no mips) fails (a): seed 1 %s", async (scheme) => {
    const part = await footprintOn("test/faults/footprint-unfiltered", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the far part shimmers/);
  }, 120_000);

  it.each(BOTH)("fault footprint-dropped (the spread not returned) fails (b) alone: seed 1 %s", async (scheme) => {
    const part = await footprintOn("test/faults/footprint-dropped", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the far mean departs from the reference \(the mean luminance over 16 instants/);
    expect(partsAt(part, "fail", "a"), "(a) passes").toEqual([]);
  }, 120_000);

  // Bar 15's sea (must pass) and test/faults/sea-mask-pixel (must fail (b)) have no row here: under the 16-instant mean
  // one cell of either takes about 130 s alone (the 4x reference redraws the sea 16 times at 3840 x 2400), over the page
  // suite's 120 s cap, and a test must not raise its own timeout. Their readings are the scripts/measure.mjs cells that
  // relight.footprintMean's why records (bar 15 under the limit at all six cells and at detail 0; sea-mask-pixel over it at seeds 2 and 3, under it at seed 1, so the gate still fails it).
  // The time-stepping guard (fix round, 2026-12-02): (b) must read 16 instants, each stepped with setTime, not one instant
  // counted 16 times or one alone. The reading holds the 16 per-instant means of the page and of the reference. The floor
  // is fixed before any reading: the page's relative spread, (max - min) / mean, over a moving sea's instants must exceed
  // 1e-4. Reason: a loop that skipped the steps gives one value 16 times, spread exactly 0; the half-float rounding of a
  // mean over about 1e5 px is near 3e-6, well under 1e-4, so a real change of the water clears it and rounding cannot.
  it("(b) reads 16 instants, stepped in time: the water page, seed 1 light", async () => {
    const r = await footprintSchemeReading(target("test/pages/footprint"), { seed: 1 }, "light");
    if (!("mean" in r)) throw new Error(`footprint not read: ${JSON.stringify(r)}`);
    const { pageEach, refEach } = r.mean;
    const spread = (Math.max(...pageEach) - Math.min(...pageEach)) / (pageEach.reduce((a, b) => a + b, 0) / pageEach.length);
    console.log(`page each ${pageEach.map((v) => v.toFixed(6)).join(" ")}; ref each ${refEach.map((v) => v.toFixed(6)).join(" ")}; page spread ${spread.toExponential(3)}`);
    expect(pageEach).toHaveLength(16);
    expect(refEach).toHaveLength(16);
    expect(spread, "the page's per-instant means are not all equal").toBeGreaterThan(1e-4);
  }, 120_000);

  it("ortho camera reads partial and names the camera: ?camera=ortho, seed 1 light", async () => {
    const part = await footprintOn("test/pages/footprint", 1, "light", "camera=ortho");
    expect(part.status, part.line).toBe("partial");
    expect(part.line).toMatch(/ortho/);
  }, 120_000);
});
