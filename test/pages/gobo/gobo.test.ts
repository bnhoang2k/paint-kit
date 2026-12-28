// The gobo and the gobo law (Phase 4 Task 8), on test/pages/gobo (flat paper under a warm key through a window gobo,
// with the sky's fill). Each row is one page in one scheme at one seed, so each stays well under the page suite's 120 s:
//   1. the page passes the gobo law at seeds 1 to 3, light and dark;
//   2. each planted fault fails its letter, in both schemes: test/faults/gobo-on-albedo (the pattern multiplies the
//      surface's colour) fails (b) and (c); test/faults/gobo-fixed (the pattern is read at the sheet point) fails (a);
//   3. relief on the gobo page measures the same with and without the gobo: the relief law's relief.diff on the page
//      and on `?gobo=none` (no gobo declared) are equal within one part in a thousand (the law reads with `gobo: null`);
//   4. the leaves pattern with sway (`?pattern=leaves&sway=1`) passes the flash check at seed 1;
//   5. the fill law reads the gobo's dark part as the key's shadow (Task 14a): the page passes it at seeds 1 to 3, light
//      and dark, and test/faults/fill-gobo-shadowed (the gobo masks the sky's fill too) fails (a) in both schemes.
//   6. a tall, turned window (`?window=tall`: 2 x 3 panes, aspect 1.6, tilt 8, frame 0.24) passes the gobo law at seeds
//      1 to 3, light and dark: the tilt turns the pattern, not its slide; test/faults/gobo-tilt-slide (the plane offset
//      is added after the turn, so the slide turns with a 10-degree tilt) fails (a) in both schemes.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/gobo/gobo.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, runEntry } from "../../../src/checks/gate.ts";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawStatus, partText, partsAt } from "../../verdict.ts";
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

/** `rel` as a target, its URL taking `query` in place of the bar's, if any. */
const targetOf = (rel: string, query = "") => {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  return query ? { ...t, url: `${t.url.split("?")[0]}?${query}` } : t;
};

/** One law alone on `rel` (with `query`, if any) in one scheme at one seed. */
async function lawOn(law: "gobo" | "relief" | "fill", rel: string, seed: number, scheme: "light" | "dark", query = "") {
  const part = await checkScheme(targetOf(rel, query), { seed }, scheme, [law]);
  console.log(`${rel}${query ? `?${query}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const BOTH = ["light", "dark"] as const;

describe("the gobo law on the window page", () => {
  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))("the gobo page passes the gobo law: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await lawOn("gobo", "test/pages/gobo", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
    expect(lawStatus(part, "gobo")).toBe("pass");
  });

  it.each(BOTH)("gobo-on-albedo (the pattern on the surface's colour) fails (b) and (c): seed 1 %s", async (scheme) => {
    const part = await lawOn("gobo", "test/faults/gobo-on-albedo", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the gobo masks the sky's fill too/);
    expect(partText(part, "c", "fail")).toMatch(/^the pattern shows with its light off/);
    expect(partsAt(part, "fail", "a"), "its pattern still slides with the light").toEqual([]);
  });

  it.each(BOTH)("gobo-fixed (the pattern does not move with the light) fails (a): seed 1 %s", async (scheme) => {
    const part = await lawOn("gobo", "test/faults/gobo-fixed", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the pattern does not slide as its height and the light's turn give/);
    expect(partsAt(part, "fail", "bc"), "it masks the key only").toEqual([]);
  });

  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))("the tall turned window passes the gobo law: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await lawOn("gobo", "test/pages/gobo", seed, scheme, "window=tall");
    expect(part.status, part.line).toBe("pass");
    expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
    expect(lawStatus(part, "gobo")).toBe("pass");
  });

  it.each(BOTH)("gobo-tilt-slide (the slide turns with the tilt) fails (a): seed 1 %s", async (scheme) => {
    const part = await lawOn("gobo", "test/faults/gobo-tilt-slide", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the pattern does not slide as its height and the light's turn give/);
    expect(partsAt(part, "fail", "bc"), "it masks the key only").toEqual([]);
  });

  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))("the gobo page passes the fill law in the gobo's shadow: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await lawOn("fill", "test/pages/gobo", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
    expect(lawStatus(part, "fill")).toBe("pass");
    expect(part.measured["fill.bDrop"], "a warm key and a cool sky: the shadow reads lower in OKLab b").toBeGreaterThan(0);
  });

  it.each(BOTH)("fill-gobo-shadowed (the gobo masks the sky's fill) fails the fill law's (a): seed 1 %s", async (scheme) => {
    const part = await lawOn("fill", "test/faults/fill-gobo-shadowed", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the key's shadow (does not move toward the sky light's colour|is black with the sky on)/);
  });

  it("relief on a gobo page measures the same with and without the gobo: seed 1 light", async () => {
    const withGobo = await lawOn("relief", "test/pages/gobo", 1, "light");
    const without = await lawOn("relief", "test/pages/gobo", 1, "light", "gobo=none");
    const a = withGobo.measured["relief.diff"]!;
    const b = without.measured["relief.diff"]!;
    expect(b, "the page without a gobo reads relief").toBeGreaterThan(0);
    expect(Math.abs(a - b) / b, `relief.diff ${a} with the gobo, ${b} without`).toBeLessThan(0.001);
  });

  it("the leaves pattern with sway passes flash: seed 1", async () => {
    const t = targetOf("test/pages/gobo", "pattern=leaves&sway=1");
    const r = await runEntry(CHECKS.find((c) => c.name === "flash")!, { ...t, bar: { ...t.bar!, seeds: [1] } }, {});
    console.log(`${t.url} seed 1: ${r.line}`);
    expect(r.status, r.line).toBe("pass");
  });
});
