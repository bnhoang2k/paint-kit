// Depth absorption and the absorb law (Phase 4 Task 10), on test/pages/pool-depth (a still pool whose floor of one tone
// slopes from 0.1 to 1.0 short sides deep) and test/pages/pool-step (the same pool, a slab of the floor's own tone at
// 0.4 over a floor 1.0 deep). Each row is one page in one scheme at one seed, so each stays well under the page
// suite's 120 s:
//   1. both pages pass the absorb law at seeds 1 to 3, light and dark;
//   2. each planted fault fails (a), on both pages and in both schemes: test/faults/absorb-flat-tint(-step) (one path
//      at every point, so one tint at every depth) on the fit, and test/faults/absorb-grey(-step) (the mean coefficient
//      in every channel) on the order of the slopes;
//   3. a page with no absorbing water or a flat floor is partial: bars/05-pool-light.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/pool-depth/pool-depth.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawStatus, partText, partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The absorb law alone on `rel` in one scheme at one seed. */
async function absorbOn(rel: string, seed: number, scheme: "light" | "dark") {
  const part = await checkScheme(resolveTarget(path.join(ROOT, rel), {}, server.url), { seed }, scheme, ["absorb"]);
  console.log(`${rel} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

const BOTH = ["light", "dark"] as const;
const PAGES = ["pool-depth", "pool-step"] as const;

describe("the absorb law on the pool pages", () => {
  it.each(PAGES.flatMap((page) => [1, 2, 3].flatMap((seed) => BOTH.map((scheme) => ({ page, seed, scheme })))))(
    "$page passes the absorb law: seed $seed $scheme",
    async ({ page, seed, scheme }) => {
      const part = await absorbOn(`test/pages/${page}`, seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(partsAt(part, "pass", "ab"), part.line).toEqual(["a", "b"]);
      expect(lawStatus(part, "absorb")).toBe("pass");
    },
    120_000,
  );

  it.each([{ fault: "absorb-flat-tint" }, { fault: "absorb-flat-tint-step" }].flatMap((f) => BOTH.map((scheme) => ({ ...f, scheme }))))(
    "$fault (one tint at every depth) fails (a) on the fit: seed 1 $scheme",
    async ({ fault, scheme }) => {
      const part = await absorbOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "a", "fail")).toMatch(/^the channels do not fall with depth along a line/);
      expect(partsAt(part, "fail", "b"), "the deep end's tint shows at no depth").toEqual(["b"]);
    },
    120_000,
  );

  it.each([{ fault: "absorb-grey" }, { fault: "absorb-grey-step" }].flatMap((f) => BOTH.map((scheme) => ({ ...f, scheme }))))(
    "$fault (equal loss per channel) fails (a) on the order of the slopes: seed 1 $scheme",
    async ({ fault, scheme }) => {
      const part = await absorbOn(`test/faults/${fault}`, 1, scheme);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "a", "fail")).toMatch(/^red does not fall fastest/);
      expect(part.line, "the lines still fit").not.toMatch(/along a line/);
      expect(partsAt(part, "fail", "b"), "at no depth it keeps the floor's colour").toEqual([]);
    },
    120_000,
  );

  it("a page with no depth spread to read is partial: bars/05-pool-light, seed 1 light", async () => {
    const part = await absorbOn("bars/05-pool-light", 1, "light");
    expect(part.status, part.line).toBe("partial");
    expect(lawStatus(part, "absorb"), part.line).toBe("partial");
  }, 120_000);
});
