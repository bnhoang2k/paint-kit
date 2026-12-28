// The water's Fresnel mirror of the sky and the mirror law (Phase 4 Task 11), on test/pages/pool-mirror (a still pool
// of one floor tone under the sky and an ambient light, tilt drive none). Each row is one page in one scheme at one
// seed, so each stays well under the page suite's 120 s:
//   1. the page passes the mirror law at seeds 1 to 3, light and dark, at the field's ior 1.33 and in its ior15 view
//      (ior=1.5), so f0 follows the water's own index on the pixels;
//   2. each planted fault fails its part, in both schemes: test/faults/fresnel-constant (the share fixed at 0.5),
//      test/faults/fresnel-f0-fixed (f0 from a fixed index 1.5) and test/faults/fresnel-exponent (Schlick with exponent
//      3) fail (a), test/faults/fresnel-albedo (the sky painted into the water's colour by angle) fails (b), and
//      test/faults/mirror-stale-palette (the engine fault fill-stale-palette: the sky ignores a token swap) and
//      test/faults/mirror-part-stale (the engine fault surround-part-stale: the sky follows a token swap a third of the
//      way, (c)'s near miss) fail (c). (c) reads the share of the expected reflection's colour change the reflection
//      takes, in linear light over (a)'s factor (about 1 honest, 0.33333 for the near miss, 0 for the stale palette);
//   3. a page with a sky and no tilt option is partial: test/pages/rig.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/pool-mirror/pool-mirror.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allViews, resolveTarget, viewTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawLine, lawStatus, partsAt } from "../../verdict.ts";
import { seedsToRun } from "../seeds.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The mirror law alone on `rel` (in its view `view`, else the default) in one scheme at one seed. */
async function mirrorOn(rel: string, seed: number, scheme: "light" | "dark", view?: string) {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const v = view ? allViews(t).find((x) => x.name === view) : undefined;
  if (view) expect(v, `view ${view}`).toBeDefined();
  const part = await checkScheme(v ? viewTarget(t, v) : t, { seed }, scheme, ["mirror"]);
  console.log(`${rel}${view ? `@${view}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const BOTH = ["light", "dark"] as const;

/** (c)'s move share in a part's line: "...: <share> of it". */
const moveOf = (line: string) => Number(/dither noise [0-9.]+\): (-?[0-9.]+) of it/.exec(line)?.[1]);
/**
 * The near miss's bounds (rule recorded before the fix round's readings, owner-item2-report.md): with d the largest
 * |move - 1| over every honest reading rounded up to two decimals (0.06090 on the analytic page, so 0.07), a part-stale
 * row reads within [(1/3)(1 - d) - 0.01, (1/3)(1 + d) + 0.01] = [0.300, 0.367].
 */
const PART_STALE_BOUNDS = [0.3, 0.367] as const;

describe("the mirror law on the pool-mirror page", () => {
  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "pool-mirror passes the mirror law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await mirrorOn("test/pages/pool-mirror", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
      expect(lawStatus(part, "mirror")).toBe("pass");
      // (c), the share of the expected reflection's colour change: a still pool's reflection takes all of it.
      expect(Math.abs(moveOf(part.line) - 1), part.line).toBeLessThan(0.001);
    },
  );

  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "pool-mirror at ior 1.5 (the ior15 view) passes the mirror law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await mirrorOn("test/pages/pool-mirror", seed, scheme, "ior15");
      expect(part.status, part.line).toBe("pass");
      expect(part.line).toMatch(/f0 0\.0400 from ior 1\.500\)/);
    },
  );

  const FAULTS = [
    { fault: "fresnel-constant", what: "the share fixed at 0.5", part: "a", text: /\(a\) FAIL: the reflection does not follow Schlick's curve/ },
    { fault: "fresnel-f0-fixed", what: "f0 from a fixed index 1.5", part: "a", text: /\(a\) FAIL: the reflection does not follow Schlick's curve/ },
    { fault: "fresnel-exponent", what: "Schlick with exponent 3", part: "a", text: /\(a\) FAIL: the reflection does not follow Schlick's curve/ },
    { fault: "fresnel-albedo", what: "the sky painted into the water's colour", part: "b", text: /\(b\) FAIL: the reflection stays with the sky's mirror off/ },
    { fault: "mirror-stale-palette", what: "the sky ignores a token swap", part: "c", text: /\(c\) FAIL: the reflection does not follow the sky's tokens: .*: 0\.0000 of it/ },
    { fault: "mirror-part-stale", what: "the sky follows a token swap a third of the way", part: "c", text: /\(c\) FAIL: the reflection does not follow the sky's tokens/ },
  ];
  it.each(FAULTS.flatMap((f) => BOTH.map((scheme) => ({ ...f, scheme }))))(
    "$fault ($what) fails ($part) alone: seed 1 $scheme",
    async ({ fault, part: letter, text, scheme }) => {
      const part = await mirrorOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(part.line).toMatch(text);
      for (const other of ["a", "b", "c"].filter((l) => l !== letter)) expect(partsAt(part, "fail", other), part.line).toEqual([]);
      if (fault === "mirror-part-stale") {
        expect(moveOf(part.line), part.line).toBeGreaterThanOrEqual(PART_STALE_BOUNDS[0]);
        expect(moveOf(part.line), part.line).toBeLessThanOrEqual(PART_STALE_BOUNDS[1]);
      }
    },
  );

  it("a page with a sky and no tilt option is partial: test/pages/rig, seed 1 light", async () => {
    const part = await mirrorOn("test/pages/rig", 1, "light");
    expect(part.status, part.line).toBe("partial");
    expect(lawStatus(part, "mirror"), part.line).toBe("partial");
    expect(lawLine(part, "mirror")).toMatch(/the page has no tilt option/);
  });
});
