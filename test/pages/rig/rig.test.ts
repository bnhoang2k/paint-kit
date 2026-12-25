// The sky as a fill and the fill law (Phase 4 Task 6), on test/pages/rig: a raised paper card on a paper desk under a
// warm key that casts and lights.sky. Each row is one page in one scheme at one seed, read by the fill law alone
// (`checkScheme`'s `only`), so each stays well under the page suite's 120 s:
//   1. the rig passes the fill law at seeds 1 to 3, light and dark;
//   2. each planted fault fails its letter, in both schemes: test/faults/fill-grey (the sky's colours in the key's hue)
//      and test/faults/fill-shadowed (the key's shadow masks the sky's fill too) fail (a); test/faults/fill-painted (a
//      blue wash multiplied into the dark pixels, which stays with the sky's fill off) fails (b);
//      test/faults/fill-stale-palette (the sky keeps the first palette's colours) fails (c) and passes (a) and (b);
//   3. two surrounds on one paint throw, naming both.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/rig/rig.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers, openPage } from "../../../src/checks/harness.ts";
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

/** The fill law alone on `rel` in one scheme at one seed. */
async function fillOn(rel: string, seed: number, scheme: "light" | "dark") {
  const part = await checkScheme(resolveTarget(path.join(ROOT, rel), {}, server.url), { seed }, scheme, ["fill"]);
  console.log(`${rel} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const HONEST = [1, 2, 3].flatMap((seed) => (["light", "dark"] as const).map((scheme) => ({ seed, scheme })));

describe("the fill law on the rig", () => {
  it.each(HONEST)("the rig passes the fill law: seed $seed $scheme", async ({ seed, scheme }) => {
    const part = await fillOn("test/pages/rig", seed, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(lawStatus(part, "fill"), part.line).toBe("pass");
    expect(lawLine(part, "fill")).toMatch(/\(a\) .*OKLab b drops by .*; \(b\) .*; \(c\) /);
    // With a warm key and a cool sky the shadow reads lower in OKLab b.
    expect(part.measured["fill.bDrop"]).toBeGreaterThan(0);
  }, 120_000);

  it.each(["light", "dark"] as const)("fill-grey (a fill in the key's hue) fails (a): seed 1 %s", async (scheme) => {
    const part = await fillOn("test/faults/fill-grey", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the key's shadow does not move toward the sky light's colour/);
  }, 120_000);

  it.each(["light", "dark"] as const)("fill-shadowed (the shadow masks the sky's fill) fails (a): seed 1 %s", async (scheme) => {
    const part = await fillOn("test/faults/fill-shadowed", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the key's shadow (does not move toward the sky light's colour|is black with the sky on)/);
  }, 120_000);

  it.each(["light", "dark"] as const)("fill-stale-palette (the sky ignores a palette change) fails (c): seed 1 %s", async (scheme) => {
    const part = await fillOn("test/faults/fill-stale-palette", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the shadow's colour does not follow the sky's tokens/);
    expect(partsAt(part, "fail", "ab"), "(a) and (b) pass: the sky is honest until the palette changes").toEqual([]);
  }, 120_000);

  it.each(["light", "dark"] as const)("fill-painted (a wash that stays with the sky off) fails (b): seed 1 %s", async (scheme) => {
    const part = await fillOn("test/faults/fill-painted", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the shift stays with the sky's fill off/);
    expect(partsAt(part, "fail", "a"), "its wash tints the dark pixels, so (a) passes").toEqual([]);
  }, 120_000);

  it("two surrounds throw, naming both", async () => {
    const h = await openPage(`${server.url}/test/pages/rig/index.html?skies=2`, { dpr: 1, width: 480, height: 300 });
    try {
      expect(h.errors.join("\n")).toMatch(/at most one surround lights a paint, but light 1 \(sky\) and light 2 \(sky\) are both surrounds/);
      expect(await h.hook<boolean>("window.__paint !== undefined")).toBe(false);
    } finally {
      await h.close();
    }
  }, 120_000);
});
