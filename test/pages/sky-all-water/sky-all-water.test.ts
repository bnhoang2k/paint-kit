// The sky and mirror laws on an all-water perspective page (Phase 4 Task 2b, the owner's Decision 5), test/pages/sky-all-water:
// bar 15's camera, sea, sun and artist sky over fields.ocean, with no matte and no light but the sky and the sun.
//   - the sky law: the dome and the pool's reflection double with the sky; the matte patch and (b) are "not applicable" (they
//     leave the verdict as it was); (c) reads the disc alone, as no material declares the highlight law yet;
//   - the planted fault sky-mirror-unscaled (test/faults/sky-mirror-unscaled: the sky the water mirrors ignores the sky's level)
//     fails the pool patch's (a) (sky-albedo cannot be planted on an artist sky: a skipped row says why);
//   - the small-matte variant (`?stripe=1`: one matte box under MIN_SET_PX) reads the matte patch partial, never "not applicable".
// FINDING (1), read before any limit or page value was touched (task-2b-report.md has the numbers): (c) was partial on this
// page, because the sun's second test position (the declared direction swung 60 degrees about the view axis) lands far off
// bar 15's 24 degree frame. Phase 4 Task 7b closed it: the swing shrinks to keep the disc in view (25 degrees here, whole disc in frame). FINDING (2) is closed by Phase 4 Task 2d: the mirror law read FAIL on the open sea for three
// reasons, (a) the waves' roughness, (b) the page's air and (c) a swap that moves the law's own sky by 0.0020 at 86.8 degrees;
// the law now averages Schlick over the sea's own normals, holds the air off and takes the swap's reflection against the
// facets' own sky, and the page passes at seed 1 (0.0135, 0.00000, 0.0432).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/sky-all-water/sky-all-water.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/gate.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { threshold } from "../../../src/checks/threshold.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import type { Law } from "../../../src/engine/types.ts";
import { partText, partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** One law (or two) on the page in one scheme at one seed; `query` is the page's own options (`stripe=1`, `fault=<name>`). */
async function on(laws: Law[], query: string, seed: number, scheme: "light" | "dark") {
  const t = resolveTarget(path.join(ROOT, "test/pages/sky-all-water"), {}, server.url);
  const part = await checkScheme({ ...t, url: `${t.url}${query ? `?${query}` : ""}` }, { seed }, scheme, laws);
  console.log(`sky-all-water ${query || "honest"} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}
const BOTH = ["light", "dark"] as const;

describe("the sky law on an all-water page", () => {
  it.each(BOTH)("(a) the dome and the pool double with the sky; the matte and (b) are not applicable: seed 1 %s", async (scheme) => {
    const part = await on(["sky"], "", 1, scheme);
    expect(part.line).toMatch(/\(a\) doubling the sky's level .* moves the dome .* from double by [\d.]+ of it, under 0\.019/);
    expect(part.line).toMatch(/\(a\) doubling the sky's level .* moves the pool's reflection alone .* from double by [\d.]+ of it, under 0\.019/);
    expect(part.line).toContain("(a) matte: not applicable: the page has no material that mirrors nothing");
    expect(part.line).toContain("(b) not applicable: the page has no light but the sky and its suns that is on");
    expect(partsAt(part, "fail", "ab")).toEqual([]);
    expect(partsAt(part, "partial", "ab")).toEqual([]);
    // Task 7b: the swung sun is off bar 15's frame at 60 degrees, so the swing shrinks to keep it in view and (c) is judged:
    // the disc's place passes and the strip's highlight is not applicable (no material declares it), so the verdict is a pass.
    expect(part.status, part.line).toBe("pass");
    expect(part.line).toMatch(/key B: swung \d+(\.5)? degrees to keep the sun in view/);
    expect(partsAt(part, "pass", "c"), part.line).toEqual(["c"]);
    expect(part.measured["sky.matte"], "no matte reading").toBeUndefined();
    expect(part.measured["sky.others"], "no (b) reading").toBeUndefined();
  }, 120_000);

  // Task 7b fix round 1: a frozen disc fails at the shrunk swing. The reviewer measured 587.97 px off (limit 8) at
  // "swung 25.5" with the centre-only search; re-read after the whole-disc rule: 575.33 px off at "swung 25" (limit 8 then; relight.sunPlace now).
  it.each(BOTH)("sun-fixed (the disc stays at the declared place) fails (c) at the shrunk swing: seed 1 %s", async (scheme) => {
    const part = await on(["sky"], "fault=sun-fixed", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(new RegExp(`^the sun's disc is not where its light is: .* px off; key B: swung \\d+(\\.5)? degrees to keep the sun in view, not within ${threshold("relight.sunPlace", null)}`));
  }, 120_000);

  it.each(BOTH)("sky-mirror-unscaled (the sky the water mirrors ignores its level) fails the pool patch's (a): seed 1 %s", async (scheme) => {
    const t = resolveTarget(path.join(ROOT, "test/faults/sky-mirror-unscaled"), {}, server.url);
    const part = await checkScheme(t, { seed: 1 }, scheme, ["sky"]);
    console.log(`sky-mirror-unscaled seed 1 ${scheme}: ${part.line}`);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^pool does not scale with the sky/);
    expect(partText(part, "a", "fail"), "the dome holds").not.toMatch(/^dome|; dome/);
  }, 120_000);

  // sky-albedo cannot fail here: it lights the painted dome with the page's ambient lights, of which this page has none, so
  // the pool's reflection (the surround's own radiance) is untouched. (Its `pkSkyAmbient` is declared in lights/surround.ts
  // SURROUND_SEEN, so it now compiles on an artist sky; on bar 15 it reads sky PARTIAL, (a) dome unreadable and (b) not applicable.)
  // So no row runs sky-albedo here; sky-mirror-unscaled is the fault this page owes the pool patch's (a).

  it.each(BOTH)("the small-matte variant reads the matte patch partial, not not applicable: seed 1 %s", async (scheme) => {
    const part = await on(["sky"], "stripe=1", 1, scheme);
    expect(partText(part, "a", "partial")).toMatch(/^matte: \d+ px, under 400/);
    expect(part.line).not.toContain("(a) matte: not applicable");
    expect(part.status, part.line).not.toBe("pass");
  }, 120_000);
});

describe("the mirror law on an all-water page", () => {
  it("takes the sea's index (f0 from ior 1.33) and passes: the expected curve is Schlick over the sea's normals, the air held off (Task 2d)", async () => {
    const part = await on(["mirror"], "", 1, "light");
    expect(part.status, part.line).toBe("pass");
  }, 120_000);

  it("reads the water's index from the ocean field's report, so it reads the page and does not stop at no water field", async () => {
    const part = await on(["mirror"], "", 1, "light");
    expect(part.line).not.toMatch(/no water field/);
    expect(part.line).toMatch(/f0 0\.0201 from ior 1\.330/);
  }, 120_000);
});
