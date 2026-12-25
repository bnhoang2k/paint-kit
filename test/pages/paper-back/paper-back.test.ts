// Light through the back of paper and the transmit law's paper branch (Phase 4 Task 9), on test/pages/paper-back (a
// printed card, a key behind it) and test/pages/paper-back-lamp (a printed poster, a lamp behind it), each with a dim key
// in front. Each row is one page in one scheme at one seed, so each stays well under the page suite's 120 s:
//   1. both pages pass the transmit law at seeds 1 to 3, light and dark, by the paper branch;
//   2. each planted fault fails its letter, in both schemes, on both pages: test/faults/backlight-through-ink (ink passes
//      the light as bare paper does) fails (b); test/faults/backlight-painted (the share added to the paper's colour,
//      nothing from behind) fails (c), and (a) too; test/faults/backlight-untoned (the pass without the paper's colour)
//      fails (a) by its tone; test/faults/backlight-ground-spill (the light behind on the bare ground; paper-back only)
//      fails (d);
//   3. paper with no light behind declares no transmit: `__paint.laws()` on test/pages/paper.html, and its paper does
//      not report `transmit` in `__paint.materials()`.
// The verdict's own rows are test/unit/transmit-paper.test.ts.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/paper-back/paper-back.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { open } from "../../../src/checks/frames.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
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

const targetOf = (rel: string) => resolveTarget(path.join(ROOT, rel), {}, server.url);

/** The transmit law alone on `rel` in one scheme at one seed. */
async function transmitOn(rel: string, seed: number, scheme: "light" | "dark") {
  const part = await checkScheme(targetOf(rel), { seed }, scheme, ["transmit"]);
  console.log(`${rel} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const BOTH = ["light", "dark"] as const;
const PAGES = [
  { page: "test/pages/paper-back", suffix: "" },
  { page: "test/pages/paper-back-lamp", suffix: "-lamp" },
];

describe("the transmit law's paper branch", () => {
  it.each(PAGES.flatMap(({ page }) => [1, 2, 3].flatMap((seed) => BOTH.map((scheme) => ({ page, seed, scheme })))))(
    "$page passes transmit by the paper branch: seed $seed $scheme",
    async ({ page, seed, scheme }) => {
      const part = await transmitOn(page, seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(lawStatus(part, "transmit"), part.line).toBe("pass");
      expect(lawLine(part, "transmit")).toMatch(/paper, read at .*: \(a\) .*; \(b\) .*; \(c\) .*; \(d\) .*\)$/);
    },
    120_000,
  );

  it.each(PAGES.flatMap(({ suffix }) => BOTH.map((scheme) => ({ fault: `backlight-through-ink${suffix}`, scheme }))))(
    "$fault (ink passes light as bare paper does) fails (b): seed 1 $scheme",
    async ({ fault, scheme }) => {
      const part = await transmitOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "b", "fail")).toMatch(/^printed ink passes the light as bare paper does/);
      expect(partsAt(part, "fail", "acd"), "bare paper still passes the light behind, and only it").toEqual([]);
    },
    120_000,
  );

  it.each(PAGES.flatMap(({ suffix }) => BOTH.map((scheme) => ({ fault: `backlight-painted${suffix}`, scheme }))))(
    "$fault (the gain baked into the paper's colour) fails (c): seed 1 $scheme",
    async ({ fault, scheme }) => {
      const part = await transmitOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toMatch(/^the gain does not follow the light behind's level/);
      expect(partText(part, "a", "fail")).toMatch(/^the paper does not brighten with the light behind/);
      expect(partsAt(part, "fail", "d"), "the ground stays unlit").toEqual([]);
    },
    120_000,
  );

  it.each(PAGES.flatMap(({ suffix }) => BOTH.map((scheme) => ({ fault: `backlight-untoned${suffix}`, scheme }))))(
    "$fault (the light comes through without the paper's colour) fails (a) by its tone: seed 1 $scheme",
    async ({ fault, scheme }) => {
      const part = await transmitOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "a", "fail")).toMatch(/^the light behind does not come through in the paper's tone/);
      expect(partsAt(part, "fail", "bcd"), "it still brightens, ink still blocks it, the ground stays unlit").toEqual([]);
    },
    120_000,
  );

  // On paper-back only: the lamp's cone on paper-back-lamp does not reach its ground, so a spill there adds nothing.
  it.each(BOTH)("backlight-ground-spill (the light behind on the bare ground) fails (d): seed 1 %s", async (scheme) => {
    const part = await transmitOn("test/faults/backlight-ground-spill", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "d", "fail")).toMatch(/^the light behind lights the bare ground/);
    expect(partsAt(part, "fail", "abc"), "the paper itself is honest").toEqual([]);
  }, 120_000);

  it("paper with no light behind declares no transmit: test/pages/paper.html", async () => {
    const h = await open(targetOf("test/pages/paper.html"), {}, { t: 2, dark: false });
    try {
      const laws = await h.hook<string[]>("__paint.laws()");
      const mats = await h.hook<{ id: string; transmit?: true }[]>("__paint.materials()");
      console.log(`test/pages/paper.html laws ${JSON.stringify(laws)}, materials ${JSON.stringify(mats)}`);
      expect(laws).not.toContain("transmit");
      expect(mats.some((m) => m.transmit === true)).toBe(false);
    } finally {
      await h.close();
    }
  }, 120_000);
});
