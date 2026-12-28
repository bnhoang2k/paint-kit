// The halo law (src/checks/laws/halo.ts; Phase 4 Task 27, spec Behavior 29) on test/pages/halo (notes.md), each row one
// page in one scheme at one seed:
//   (a) to (d): the page passes the halo law at seeds 1 to 3, light and dark, (c) read on its bare ground strip (the
//   page that proves the half a page with no bare ground skips, Task 29);
//   the planted fault test/faults/halo-fixed (the halo round the declared bulb) fails (a), and
//   test/faults/scatter-march-no-jitter (an eight-step march in place of the closed form) fails (d), its worst run of
//   equal 8-bit values over relight.haloBand times a perfect ramp's run there, each in both schemes;
//   the lamp's falloff passes with the halo on the page: it reads with the halo off (src/checks/laws/ctx.ts `airRule` and `LAW_TERMS`, the
//   driver's ruling), in both schemes;
//   the direct path (src/checks/laws/ctx.ts `lawSchemeReading`, which every <law>SchemeReading takes) reads falloff with the halo off too, as the gate does (Task 29 ruling 0);
//   no haze under the ortho camera: the frame with the lamp's scatter null equals the frame with no air, in both schemes.
// The fault rows run at seed 1 only: scripts/measure.mjs (kind halo) reads both faults at seeds 1 to 3 in both schemes,
// the cells relight.haloCentre, relight.haloFit and relight.haloBand cite.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/halo/halo.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { open } from "../../../src/checks/frames.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme, READS } from "../../../src/checks/relight.ts";
import { lawSchemeReading } from "../../../src/checks/laws/ctx.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

// The halo-band limit, read from thresholds.json so these patterns follow a re-read of it.
const BAND = String(threshold("relight.haloBand", null)).replace(".", "\\.");
import { threshold } from "../../../src/checks/threshold.ts";
import { lawLine, lawStatus, partText } from "../../verdict.ts";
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

const target = (rel: string, query = "") => {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  return query ? { ...t, url: `${t.url}?${query}` } : t;
};

async function lawOn(rel: string, law: "halo" | "falloff", seed: number, scheme: "light" | "dark") {
  const part = await checkScheme(target(rel), { seed }, scheme, [law]);
  console.log(`${rel} ${law} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}
const BOTH = ["light", "dark"] as const;

describe("the halo law", () => {
  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "(a) to (d) the halo page passes the halo law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await lawOn("test/pages/halo", "halo", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(lawStatus(part, "halo"), part.line).toBe("pass");
      expect(lawLine(part, "halo")).toMatch(new RegExp(`\\(a\\) .*; \\(b\\) .*; \\(c\\) .*; \\(d\\) .*ratio [\\d.]+, at or under ${BAND}\\)$`));
      // (c)'s first half was read on the page's bare ground strip, not skipped (the skip is for a page with none: Task 29).
      expect(part.line).toMatch(/\(c\) over the bare ground \(\d+ px\) the halo alone is at least /);
      expect(part.line).not.toContain("none on this page");
    },
  );

  it.each(BOTH)("halo-fixed (the halo round the declared bulb) fails (a): seed 1 %s", async (scheme) => {
    const part = await lawOn("test/faults/halo-fixed", "halo", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "a", "fail")).toMatch(/^the halo is not centred on the lamp: .*at test position 1 .* 240(\.0+)? px from the bulb's foot/);
  });

  it.each(BOTH)("scatter-march-no-jitter (an eight-step march) fails (d): seed 1 %s", async (scheme) => {
    const part = await lawOn("test/faults/scatter-march-no-jitter", "halo", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    // (d) on the reading against a perfect ramp's run (relight.haloBand), not the longest run against banding.maxRun.
    expect(partText(part, "d", "fail")).toMatch(new RegExp(`^the halo bands: .* px against a perfect ramp's [\\d.]+ px there, ratio [\\d.]+, over ${BAND}$`));
  });

  it.each(BOTH)("the lamp's falloff passes with the halo on the page (it reads with the halo off): seed 1 %s", async (scheme) => {
    const part = await lawOn("test/pages/halo", "falloff", 1, scheme);
    expect(part.status, part.line).toBe("pass");
    expect(part.line).toMatch(/at 1\.5 x cone 0\.0000 from lamp off/);
  });

  // Task 29 ruling 0: the direct path takes the gate's air rule (ctx.ts `airRule`). With it removed this row read
  // 0.0156 (light) and 0.0699 (dark) outside the cone, Task 27's readings with the halo in the frames.
  it.each(BOTH)("the direct path reads falloff with the halo off, as the gate does: seed 1 %s", async (scheme) => {
    const r = await lawSchemeReading("falloff", target("test/pages/halo"), { seed: 1 }, scheme, READS.falloff);
    console.log(`test/pages/halo falloff (direct) seed 1 ${scheme}: ${r.line}`);
    expect(r.status, r.line).toBe("pass");
    expect(r.measured["falloff.outsideDiff"]).toBe(0);
  });

  it.each(BOTH)("no haze under the ortho camera: the frame with scatter null equals the frame with no air: seed 1 %s", async (scheme) => {
    const shot = async (query: string) => {
      const h = await open(target("test/pages/halo", query), { seed: 1 }, { t: 2, dark: scheme === "dark" });
      try {
        return await h.shot();
      } finally {
        await h.close();
      }
    };
    const a = await shot("scatter=none");
    const b = await shot("air=none");
    expect([a.w, a.h]).toEqual([b.w, b.h]);
    let differ = 0;
    for (let k = 0; k < a.data.length; k++) if (a.data[k] !== b.data[k]) differ++;
    expect(differ).toBe(0);
  });
});
