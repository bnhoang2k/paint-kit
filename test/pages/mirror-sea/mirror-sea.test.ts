// The mirror law on a sea (src/checks/laws/mirror.ts; Phase 4 Task 2d, Decision 7). On a perspective page with an ocean
// field the expected share is Schlick's curve averaged over the sea's own normals (`__paint.waterProbe`), and the page's
// air is held at density 0 for the reading. Rows, each one page in one scheme at one seed:
//   bar 15 (bars/15-golden-sea) passes the law, (a), (b) and (c) all named, at seeds 1 to 3 light and seed 1 dark;
//   the planted fault test/faults/sea-fresnel-flat (the sea's Schlick from the plane's normal, not each wave's facet: a copy
//   of bar 15 with only the flag set) fails (a) at seeds 1 to 3 (the readings 0.668, 0.434 and 0.105 against 0.038, each over the floor 0.057);
//   test/pages/ocean-analytic.html (the same sea, the analytic page) passes at seed 1 in both schemes, and with
//   ?fault=sea-fresnel-flat fails (a) (0.361 against 0.038 in Task 2d, over the floor 0.057);
//   (c) reads the share of the expected reflection's colour change the reflection takes (owner item 2): about 1 on the
//   honest sea, 0 with fill-stale-palette, and about a third with surround-part-stale (every surround two thirds against
//   the first palette), (c)'s near miss: test/faults/sea-part-stale (a copy of bar 15) and the analytic page with
//   ?fault=surround-part-stale fail (c) alone (0.340 and 0.354 against 0.587; linear light over (a)'s factor).
// The floor MIRROR_FIT_FLOOR is relight.mirrorFit (0.038, re-measured after the revert of 8c154ce) times 1.5, the repo's owner margin.
// The limits are src/checks/thresholds.json's (relight.mirrorFit, mirrorGone, mirrorMove), re-set by the gap rule in Task 2d
// (mirrorMove again in owner item 2).
// Each row takes 35 to 40 s under SwiftShader. Run in slices, each under ~150 s:
//   npx vitest run -c vitest.pages.config.ts test/pages/mirror-sea/mirror-sea.test.ts -t "<row name part>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { partText, partsAt } from "../../verdict.ts";

/** The fault rows' floor for (a)'s fit: relight.mirrorFit (0.038) times 1.5, the owner margin; a fault must read over it. */
const MIRROR_FIT_FLOOR = 0.038 * 1.5;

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
  return query ? { ...t, url: `${t.url}${t.url.includes("?") ? "&" : "?"}${query}` } : t;
};

/** The mirror law alone on `rel` in one scheme at one seed. */
async function mirrorOn(rel: string, seed: number, scheme: "light" | "dark", query = "") {
  const part = await checkScheme(target(rel, query), { seed }, scheme, ["mirror"]);
  console.log(`${rel}${query ? `?${query}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

/** A part's (a) text and its worst |ln| number. */
const fitOf = (line: string) => Number(/the worst \|ln\(share \/ the sea's Schlick\)\| is ([0-9.]+)/.exec(line)?.[1]);
/** (c)'s move share in a part's line: "...: <share> of it". */
const moveOf = (line: string) => Number(/dither noise [0-9.]+\): (-?[0-9.]+) of it/.exec(line)?.[1]);
/**
 * The near miss's bounds (rule recorded before the fix round's readings, owner-item2-report.md): with d the largest
 * |move - 1| over every honest reading rounded up to two decimals (0.06090 on the analytic page, so 0.07), a part-stale
 * row reads within [(1/3)(1 - d) - 0.01, (1/3)(1 + d) + 0.01] = [0.300, 0.367].
 */
const PART_STALE_BOUNDS = [0.3, 0.367] as const;

describe("the mirror law on a sea", () => {
  it.each([
    { seed: 1, scheme: "light" },
    { seed: 2, scheme: "light" },
    { seed: 3, scheme: "light" },
    { seed: 1, scheme: "dark" },
  ] as const)("bar 15 passes, its expected curve Schlick over the sea's normals: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await mirrorOn("bars/15-golden-sea", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(part.line).toContain("Schlick averaged over the sea's normals at t 2.000");
    expect(part.line).toMatch(/\(b\) with the surround's mirror at 0 the frame differs from the frame with no surround by 0\.00000 /);
    expect(fitOf(part.line)).toBeLessThan(0.02);
    // (c): the sea's reflection takes about all of the expected colour change (1.009 to 1.019 measured).
    expect(Math.abs(moveOf(part.line) - 1), part.line).toBeLessThan(0.05);
  }, 120_000);

  it.each([1, 2, 3])("sea-fresnel-flat (Schlick from the plane's normal under the waves) fails (a) on bar 15's copy: seed %i light", async (seed) => {
    const part = await mirrorOn("test/faults/sea-fresnel-flat", seed, "light");
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the reflection does not follow Schlick's curve/);
    expect(partsAt(part, "fail", "bc"), "(b) and (c) hold").toEqual([]);
    expect(fitOf(part.line)).toBeGreaterThan(MIRROR_FIT_FLOOR);
  }, 120_000);

  it.each(["light", "dark"] as const)("the analytic page passes: seed 1 %s", async (scheme) => {
    const part = await mirrorOn("test/pages/ocean-analytic.html", 1, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(fitOf(part.line)).toBeLessThan(0.02);
  }, 120_000);

  // (c) on a sea at relight.mirrorMove 0.587 (owner item 2, fix round): fill-stale-palette (every surround resolved against the first
  // palette) leaves the swapped sky and its reflection as they were, so (c) reads exactly 0.0000 of the expected change (seed 1
  // light; (a) and (b) hold). surround-part-stale, the near miss, reads 0.354 (seed 1 light). Honest sea readings are 0.974
  // to 1.061, so 0.587 keeps a 1.66 margin on each side.
  it("the analytic page with the fault fill-stale-palette fails (c) alone: seed 1 light", async () => {
    const part = await mirrorOn("test/pages/ocean-analytic.html", 1, "light", "fault=fill-stale-palette");
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the reflection does not follow the sky's tokens: .*: 0\.0000 of it/);
    expect(partsAt(part, "fail", "ab"), "(a) and (b) hold").toEqual([]);
  }, 120_000);

  it("the analytic page with the fault surround-part-stale fails (c) alone: seed 1 light", async () => {
    const part = await mirrorOn("test/pages/ocean-analytic.html", 1, "light", "fault=surround-part-stale");
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the reflection does not follow the sky's tokens/);
    expect(partsAt(part, "fail", "ab"), "(a) and (b) hold").toEqual([]);
    expect(moveOf(part.line), part.line).toBeGreaterThanOrEqual(PART_STALE_BOUNDS[0]);
    expect(moveOf(part.line), part.line).toBeLessThanOrEqual(PART_STALE_BOUNDS[1]);
  }, 120_000);

  it("sea-part-stale (a copy of bar 15, surround-part-stale) fails (c) alone: seed 1 light", async () => {
    const part = await mirrorOn("test/faults/sea-part-stale", 1, "light");
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the reflection does not follow the sky's tokens/);
    expect(partsAt(part, "fail", "ab"), "(a) and (b) hold").toEqual([]);
    expect(moveOf(part.line), part.line).toBeGreaterThanOrEqual(PART_STALE_BOUNDS[0]);
    expect(moveOf(part.line), part.line).toBeLessThanOrEqual(PART_STALE_BOUNDS[1]);
  }, 120_000);

  it("the analytic page with the fault sea-fresnel-flat fails (a): seed 1 light", async () => {
    const part = await mirrorOn("test/pages/ocean-analytic.html", 1, "light", "fault=sea-fresnel-flat");
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the reflection does not follow Schlick's curve/);
    expect(fitOf(part.line)).toBeGreaterThan(MIRROR_FIT_FLOOR);
  }, 120_000);
});
