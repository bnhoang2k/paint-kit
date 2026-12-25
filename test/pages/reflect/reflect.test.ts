// The reflect law (Phase 4 Task 32 part B), on test/pages/reflect (three flat sheen strips of rising roughness and a
// grooved foil patch under a studio with one wide bright panel, tilt drive none). Each row is one page in one scheme at
// one seed, so each stays well under the page suite's 120 s:
//   1. the page passes the reflect law at seeds 1 to 3, light and dark;
//   2. each planted fault fails its part alone, in both schemes: test/faults/reflect-fixed (the untilted normal) and
//      test/faults/reflect-with-tilt (the ray's sideways part flipped) and test/faults/reflect-half-tilt (a normal turned half as far, on the shift limit) fail (a), test/faults/reflect-painted (the panel
//      painted into the albedo) fails (c), test/faults/reflect-unkept (the closed blur's Gaussian normalisation dropped)
//      fails (d);
//   3. the iridescence law reads no fail on the foil patch with the studio on (driver's ruling 11; partial, since the
//      patch's grooves run one way, so its (d) and (e) cannot read);
//   4. a page whose surround is a sky (test/pages/pool-mirror) is partial: the law places a studio panel's image.
// (b), still with the clock, has no engine switch: its planted fault was a temporary clock term (the task-32b report).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/reflect/reflect.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import type { Law } from "../../../src/engine/types.ts";
import { lawLine, lawStatus, partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** One law alone on `rel` in one scheme at one seed. */
async function lawOn(law: Law, rel: string, seed: number, scheme: "light" | "dark") {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const part = await checkScheme(t, { seed }, scheme, [law]);
  console.log(`${rel} ${law} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const BOTH = ["light", "dark"] as const;

describe("the reflect law on the reflect page", () => {
  it.each([1, 2, 3].flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "reflect passes the reflect law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await lawOn("reflect", "test/pages/reflect", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      // The foil patch, grooved whole, is read in (a) by its zeroth order (part C ruling 6).
      expect(lawStatus(part, "reflect"), part.line).toBe("pass");
      expect(lawLine(part, "reflect")).toMatch(/\(a\) .*foil \(slot 3, roughness 0\.300\).*; \(b\) .*; \(c\) .*; \(d\) .*\)$/);
      expect(part.line).not.toContain("left out");
      // Every strip and the patch fit (reflect.ts header, "Where (a) reads"): a slot that stops fitting is named
      // "not measurable on ..." and drops out of (a), so this row goes red (Task 33 fix 1).
      console.log(`fit gaps seed ${seed} ${scheme}: ${Object.entries(part.measured).filter(([k]) => k.startsWith("reflect.fitGap")).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", ")}`);
      expect(part.line).not.toContain("not measurable");
    },
    120_000,
  );

  const FAULTS = [
    { fault: "reflect-fixed", what: "the untilted normal", part: "a", text: /\(a\) FAIL: the reflection does not move the mirror's way/ },
    // Moves the right way by about half: it passes the direction test and fails (a) on the shift limit (the only fault that does).
    { fault: "reflect-half-tilt", what: "a normal turned half as far as the tilt", part: "a", text: /\(a\) FAIL: the reflection does not move as a mirror's: .*not within 6\.535/ },
    { fault: "reflect-with-tilt", what: "the ray's sideways part flipped", part: "a", text: /\(a\) FAIL: the reflection does not move the mirror's way/ },
    { fault: "reflect-painted", what: "the panel painted into the albedo", part: "c", text: /\(c\) FAIL: the reflection stays with the mirror off/ },
    { fault: "reflect-unkept", what: "the blur's Gaussian not normalised", part: "d", text: /\(d\) FAIL: the blur does not keep the reflected light/ },
  ];
  it.each(FAULTS.flatMap((f) => BOTH.map((scheme) => ({ ...f, scheme }))))(
    "$fault ($what) fails ($part) alone: seed 1 $scheme",
    async ({ fault, part: letter, text, scheme }) => {
      const part = await lawOn("reflect", `test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(part.line).toMatch(text);
      for (const other of ["a", "b", "c", "d"].filter((l) => l !== letter)) expect(partsAt(part, "fail", other), part.line).toEqual([]);
    },
    120_000,
  );

  // The patch's grooves all run one way (notes.md), so the law's (d) (two groove groups 30 degrees apart) and (e) (a
  // groove spanning 0.02 in u) cannot read, and it is partial; every part it reads passes with the studio on. The
  // page was not changed after a reading (the task-32b report's concern for the driver).
  it.each(BOTH)(
    "the foil patch holds the iridescence law with the studio on: seed 1 %s",
    async (scheme) => {
      const part = await lawOn("iridescence", "test/pages/reflect", 1, scheme);
      expect(part.status, part.line).toBe("partial");
      expect(part.status, part.line).not.toBe("fail");
      expect(part.line).toContain("time 0.0000");
    },
    120_000,
  );

  it(
    "a page whose surround is a sky is partial (pool-mirror)",
    async () => {
      const part = await lawOn("reflect", "test/pages/pool-mirror", 1, "light");
      expect(part.status, part.line).toBe("partial");
      expect(part.line).toContain("the surround is sky, which has no panel");
    },
    120_000,
  );
});
