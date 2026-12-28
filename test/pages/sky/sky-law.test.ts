// The sky law (src/checks/laws/sky.ts; Phase 4 Task 24, spec behaviours 25 and 38) on test/pages/sky (notes.md), each row
// one page in one scheme at one seed:
//   (a) and (b) the page passes the sky law at seeds 1 to 3, light and dark: doubling the sky's level doubles the dome,
//       the matte's fill and the pool's reflection within relight.skyScale, and the key's and the ambient's levels
//       leave the dome as it was within relight.skyOthers;
//   the planted fault test/faults/sky-albedo (the sky drawn as a surface colour under the ambient light) fails (b) and
//   holds (a), and test/faults/sky-fill-unscaled (the sky's fill divided by its zenith's luminance, so it does not follow
//   the sky's level) fails (a) in the matte's fill and holds (b), each in both schemes;
//   under the ortho camera (test/pages/rig) the law reads partial and names the camera.
// The fault rows run at seed 1 only. The page draws the same at every seed: its one seeded field is the water, at wave
// height 0 and rate 0, and the box and the floor take no seed. scripts/measure.mjs (kind sky) reads both
// faults at seeds 1 to 3 in both schemes, the cells relight.skyScale and relight.skyOthers cite.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/sky/sky-law.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawLine, lawStatus, partText, partsAt } from "../../verdict.ts";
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

/** The sky law alone on `rel` in one scheme at one seed. */
async function skyOn(rel: string, seed: number, scheme: "light" | "dark") {
  const part = await checkScheme(resolveTarget(path.join(ROOT, rel), {}, server.url), { seed }, scheme, ["sky"]);
  console.log(`${rel} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}
const BOTH = ["light", "dark"] as const;

describe("the sky law", () => {
  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "(a) and (b) the sky page passes the sky law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await skyOn("test/pages/sky", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(lawStatus(part, "sky"), part.line).toBe("pass");
      expect(lawLine(part, "sky")).toMatch(/\(a\) .*dome.*; \(a\) .*matte.*; \(a\) .*pool.*; \(b\) .*\)$/);
    },
  );

  it.each(BOTH)("sky-albedo (the sky drawn as a surface colour under the ambient light) fails (b) alone: seed 1 %s", async (scheme) => {
    const part = await skyOn("test/faults/sky-albedo", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the visible sky follows the page's other lights/);
    expect(partsAt(part, "fail", "a"), "(a) holds").toEqual([]);
  });

  it.each(BOTH)("sky-fill-unscaled (the sky's fill does not follow its level) fails (a) in the matte's fill alone: seed 1 %s", async (scheme) => {
    const part = await skyOn("test/faults/sky-fill-unscaled", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^matte does not scale with the sky/);
    expect(partText(part, "a", "fail"), "the dome holds").not.toMatch(/^dome|; dome/);
    expect(partText(part, "a", "fail"), "the pool holds").not.toMatch(/^pool|; pool/);
    expect(partsAt(part, "fail", "b"), "(b) holds").toEqual([]);
  });

  it("under the ortho camera the sky law reads partial and names the camera: test/pages/rig, seed 1 light", async () => {
    const part = await skyOn("test/pages/rig", 1, "light");
    expect(part.status, part.line).toBe("partial");
    expect(lawStatus(part, "sky"), part.line).toBe("partial");
    expect(lawLine(part, "sky")).toMatch(/the page draws through the ortho camera .*; this law needs rays that miss the sheet's plane/);
  });
});
