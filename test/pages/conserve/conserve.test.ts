// The conserve law (Phase 4 Task 3) on test/pages/conserve: bar 15's artist sky with `below: "bounce"`, read through the probe pass.
//   - the honest page passes (a), (b) and (c) at seeds 1 to 3, light and dark (the sky has no scheme values);
//   - each planted engine fault fails the part it owes: conserve-clamp (b)'s bound, conserve-zero (c)'s seam, conserve-mirror-one
//     (a)'s Fresnel fit (its ratio is 1, so the bound holds at equality and the fit alone must catch it).
// The limits are src/checks/thresholds.json's relight.conserveBound, conserveFresnel and conserveSeam; their readings are in each
// key's `why`. Run alone: npx vitest run -c vitest.pages.config.ts test/pages/conserve -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { threshold } from "../../../src/checks/threshold.ts";
import { partText } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const BOTH = ["light", "dark"] as const;

async function read(dir: string, seed: number, scheme: "light" | "dark") {
  const t = resolveTarget(path.join(ROOT, dir), {}, server.url);
  const part = await checkScheme(t, { seed }, scheme, ["conserve"]);
  console.log(`${dir} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}

describe("the conserve law on lights.artistSky with below: bounce", () => {
  for (const seed of [1, 2, 3])
    it.each(BOTH)(`the honest page passes all three parts: seed ${seed} %s`, async (scheme) => {
      const part = await read("test/pages/conserve", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(part.line).toMatch(/\(a\) on an even sky the sky below is at most .* it follows Fresnel to .* its fill is at most/);
      expect(part.line).toMatch(/\(b\) on the page's sky each direction below is at most .* it follows Fresnel/);
      expect(part.line).toMatch(/\(c\) at 0\.05 degrees either side of the horizon the sky differs by at most/);
      expect(part.measured["conserve.seam"]).toBeGreaterThan(0.004);
    }, 120_000);

  it("the page's own declared laws (no `only`) read conserve, from the light and bar.json both", async () => {
    const t = resolveTarget(path.join(ROOT, "test/pages/conserve"), {}, server.url);
    const part = await checkScheme(t, { seed: 1 }, "light");
    expect(part.line.match(/conserve (pass|FAIL)/g), part.line).toEqual(["conserve pass"]);
    // The page's matte and sheet also declare the relief law, which reads partial with no key to move, so the page's own status is
    // partial: this row holds only that conserve was declared (by the light and bar.json, once) and passed.
  }, 120_000);

  it.each(BOTH)("conserve-clamp (the low sky at full radiance) fails (b)'s bound: seed 1 %s", async (scheme) => {
    const part = await read("test/faults/conserve-clamp", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^on the page's sky a direction below is [\d.]+ of its mirror at [\d.]+ degrees below, azimuth \d+, over/);
  }, 120_000);

  it.each(BOTH)("conserve-zero (no sky below the horizon) fails (c)'s seam: seed 1 %s", async (scheme) => {
    const part = await read("test/faults/conserve-zero", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the sky does not meet itself at the horizon: at 0\.05 degrees either side it differs by 1\.0000/);
  }, 120_000);

  it.each(BOTH)("conserve-fill-double (the fill's gather counted twice) fails (a)'s fill bound alone: seed 1 %s", async (scheme) => {
    const part = await read("test/faults/conserve-fill-double", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^its fill is 2\.0\d* of the sky at tilt \d+, azimuth \d+, over/);
    expect(part.line, "the sky itself below the horizon is untouched").toMatch(/\(b\) on the page's sky each direction below is at most/);
    expect(part.line).toMatch(/\(c\) at 0\.05 degrees/);
  }, 120_000);

  it.each(BOTH)("conserve-mirror-one (Fresnel 1) fails (a)'s Fresnel fit, though its bound holds: seed 1 %s", async (scheme) => {
    const part = await read("test/faults/conserve-mirror-one", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^it does not follow Fresnel: ln of its ratio to F is 3\.66/);
    expect(part.line, "the bound holds at equality").not.toMatch(/gives more light than it mirrors/);
    expect(part.measured["conserve.furnaceBound"]).toBeLessThanOrEqual(threshold("relight.conserveBound", null));
  }, 120_000);
});
