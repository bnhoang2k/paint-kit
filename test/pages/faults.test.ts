// Task 20 step 2 to 4: the planted faults on kept bars, and the kept bars themselves.
// Phase 2 Task 25 adds the planted faults of the shadow, iridescence, film and burn laws on bars 07, 10, 11 and 12 (relight).
// (a) Each folder under test/faults/<check>-<bar>/ is a kept bar with one planted fault (a fault.json: the live page with an
//     engine switch on, src/checks/fault-page.ts; else a copy of the page with one edit), and must fail its
//     named check at EVERY seed in its bar.json (not just in the combined verdict). At least two different bars per check.
//     The one exception is `parts`: a folder test/faults/parts-<name>/ is a copy of the kit-only test page
//     (test/pages/kit-only), since only a bar that sets `kitOnly` can fail it and none is kept yet; its bar.json must set
//     `kitOnly: true`. The exception ends when Task 43 adds a bar 15 copy and `FAULT_BARS` gains `15-golden-sea`.
//     A folder test/faults/<check>-dark-<bar>/ plants its fault under prefers-color-scheme: dark only, and its line
//     must name dark first (Phase 2 Task 2: relight and detail read both schemes). At least two different bars per check too.
// (b) Each kept bar passing all its checks is asserted by its own bars/<bar>/gate.test.ts, at every seed in its
//     bar.json, not again here.
// (c) The control reports `control: quiet`.
// Engine-level faults set __PAINT_TEST_FAULT, which the hygiene check fails on every page that sets it; that is
// expected and is not asserted here. A threshold is never loosened to make a row pass.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, resolveTarget, runEntry, seedsOf } from "../../src/checks/gate.ts";
import { gate, viewTarget, allViews } from "../../src/checks/gate.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import type { Law } from "../../src/engine/types.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { faultSwitch } from "../../src/checks/fault-page.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { SCHEMES, type Scheme } from "../../src/checks/types.ts";
import { lawLine, lawStatus } from "../verdict.ts";
import { threshold, type ThresholdName } from "../../src/checks/threshold.ts";
import { expectMudFault } from "./mud-fault.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

type Check = "render" | "palette" | "banding-grain" | "still" | "hygiene" | "relight" | "detail" | "text-contrast" | "flash" | "parts" | "export";

// [folder, named check, and for relight the law that must fail]. The folder name is <check>-<bar>. A relight row reads that
// law alone: another law's red cannot pass it, and the row does not pay for the page's other laws.
const FAULTS: ([folder: string, check: Exclude<Check, "relight">] | [folder: string, check: "relight", law: Law])[] = [
  ["render-04-paper-shred", "render"],
  ["render-06-glimmer", "render"],
  ["palette-03-halftone-resolve", "palette"],
  ["palette-06-glimmer", "palette"],
  ["banding-grain-04-paper-shred", "banding-grain"],
  ["banding-grain-01-lamp-on-paper", "banding-grain"],
  ["still-04-paper-shred", "still"],
  ["still-01-lamp-on-paper", "still"],
  ["hygiene-04-paper-shred", "hygiene"],
  ["hygiene-06-glimmer", "hygiene"],
  ["relight-01-lamp-on-paper", "relight", "relief"],
  ["relight-02-denim-zip", "relight", "highlight"],
  // Phase 2 Task 2d: bar 01's lamp leaks a quarter of its light outside its cone; falloff's "adds nothing outside its
  // cone" half must fail (it read only the exponent faults before).
  ["relight-01-lamp-on-paper-cone-leak", "relight", "falloff"],
  // Phase 4: the same leak with the bulb at z 0.35 (bar 01's new height): the 1.5 x cone ring falls past the page, so
  // the outside probe must read a tighter ring and still fail there.
  ["relight-01-lamp-on-paper-high-cone-leak", "relight", "falloff"],
  ["detail-03-halftone-resolve", "detail"],
  // Phase 5 Task 7 fix round 5 and the kit-fix unit: the colour-led swatch (swatches/wood, `materials.matte({ colourLed })`), read at the
  // close view on its unlit colour picture (src/checks/detail.ts header). A colour-led page whose field ignores the dial must fail
  // detail, and so must the honest wood with only its colour detail frozen (detail-wood-colour-flat): the lit pores' relief no
  // longer hides it, because the close view counts the colour only.
  ["detail-wood-colour-flat", "detail"],
  // Task 9 fix round 1: a colour-led swatch with tile.metres and no tile.detailScaleMm fails detail on that reason.
  ["detail-wood-colour-flat-no-scale", "detail"],
  ["detail-wood-dial-dead", "detail"],
  // `materials.matte({ plain })` is the one declared way out of the relief law, for a swatch: a page that claims it and has slope must
  // fail on that claim, there and on the export check's picture-slope floor. A plain page that draws nothing must still fail some check
  // (no light: palette; no field: detail; no paint call: render, partial, pinned apart below).
  ["relight-wood-claims-plain", "relight", "relief"],
  ["export-wood-claims-plain", "export"],
  ["palette-trim_paint-plain-no-light", "palette"],
  ["detail-trim_paint-plain-no-field", "detail"],
  // Phase 5 Task 9: the swatch-scale limits (render.blankStdSwatch, relight.reliefDiffSwatch). Plaster with its height zeroed must fail the
  // relief law, and plaster lit by nothing must fail the blank-frame floor, each at its own swatch limit.
  ["relight-plaster-flat", "relight", "relief"],
  ["render-plaster-blank", "render"],
  ["detail-04-paper-shred", "detail"],
  ["relight-dark-01-lamp-on-paper", "relight", "relief"],
  ["relight-dark-02-denim-zip", "relight", "relief"],
  // Phase 2 Task 4: a spread caustic beside a bright clipped layer (the dark card) must still fail the caustic law.
  ["relight-dark-05-pool-light", "relight", "caustic"],
  ["detail-dark-01-lamp-on-paper", "detail"],
  ["detail-dark-04-paper-shred", "detail"],
  ["text-contrast-01-lamp-on-paper", "text-contrast"],
  ["text-contrast-04-paper-shred", "text-contrast"],
  ["flash-03-halftone-resolve", "flash"],
  ["flash-06-glimmer", "flash"],
  // Phase 2 Task 25: each planted fault of a new law (shadow, iridescence, film, burn) must also fail on a kept bar, not only
  // on its test page: a copy of bars 07, 10, 11 and 12 with the same fault applied (and, for burn faults, the same page edit).
  ["relight-07-light-stamp-shadow-baked", "relight", "shadow"],
  ["relight-07-light-stamp-shadow-reads-ink", "relight", "shadow"],
  ["relight-07-light-stamp-shadow-same-side", "relight", "shadow"],
  ["relight-07-light-stamp-shadow-spec-only", "relight", "shadow"],
  ["relight-10-foil-card-iridescence-clock", "relight", "iridescence"],
  ["relight-10-foil-card-iridescence-fixed-light", "relight", "iridescence"],
  ["relight-10-foil-card-iridescence-fixed-surface", "relight", "iridescence"],
  ["relight-10-foil-card-iridescence-no-groove", "relight", "iridescence"],
  ["relight-10-foil-card-iridescence-pointer-x", "relight", "iridescence"],
  ["relight-10-foil-card-iridescence-white", "relight", "iridescence"],
  ["relight-11-heat-tint-film-clock", "relight", "iridescence"],
  ["relight-11-heat-tint-film-fixed-light", "relight", "iridescence"],
  ["relight-11-heat-tint-film-no-angle", "relight", "iridescence"],
  ["relight-11-heat-tint-film-view-normal", "relight", "iridescence"],
  ["relight-12-burn-card-burn-clean-wipe", "relight", "burn"],
  ["relight-12-burn-card-burn-glow-dark", "relight", "burn"],
  ["relight-12-burn-card-burn-glow-flat", "relight", "burn"],
  // Phase 4 Task 40: the parts check's faults, copies of test/pages/kit-only (a bar.json with kitOnly) with one custom
  // part each: a material the page writes, and the kit key spread into a new object.
  ["parts-custom-material", "parts"],
  ["parts-spread-light", "parts"],
  // Phase 4 Task 43: the same two faults on bar 15, the kept bar that sets kitOnly (a material and a light spread into
  // new objects, so each loses the kit mark).
  ["parts-15-golden-sea-parts-custom-material", "parts"],
  ["parts-15-golden-sea-parts-spread-light", "parts"],
  // Phase 5 Task 6: the export check's five faults, copies of swatches/00-plain: the colour picture holds the light, the
  // normal picture is flat, the roughness is inverted, and the field does not tile (plain fbm for pkTileFbm, tiles: true kept).
  // Each must fail at every seed. A second swatch's copies join with the wood swatch (Task 7).
  ["export-00-plain-baked-light", "export"],
  ["export-00-plain-flat-normal", "export"],
  ["export-00-plain-rough-inverted", "export"],
  ["export-00-plain-seam", "export"],
  // The whole edge mismatched (a period of 3.5 cells): the shifted picture is not the rolled one along every column.
  ["export-00-plain-seam-edge", "export"],
  // Phase 5 Task 7: the same four faults on the wood swatch, whose colour and roughness pictures vary. The seam fault's blotch and
  // streak are plain fbm and snoise (tiles: true kept). The wood pages are generated from swatches/wood (the field copies from woodGlsl()).
  ["export-wood-baked-light", "export"],
  ["export-wood-flat-normal", "export"],
  ["export-wood-rough-inverted", "export"],
  ["export-wood-seam", "export"],
  // A page-written copy of the wood field whose boards climb a whole number of rings plus a quarter per tile along the grain, so a
  // quarter ring is out of step at the wrap (the kit field rounds the climb to a whole number).
  ["export-wood-seam-partial", "export"],
  // Yarn-dyed cloth: a page-written copy of the wool plaid's weave field whose colour sett repeats every 50 threads on a 48-thread tile, read
  // by the thread index along the tile, so the plaid does not close on the tile edge (the kit field refuses such a sett and wraps the id).
  ["export-wool_plaid-seam-sett", "export"],
  // The wool plaid without its declared colour quality: the kit's 0.92 JPEG smears its yarn-colour edges, so the relit colour is off.
  ["export-wool_plaid-jpeg-default", "export"],
];

// Phase 5 Task 6 fix round 1: each export fault must fail for its own reason, as the cone-leak row pins falloff's. A fixture
// whose named measure is disabled must go red even while another measure still fails it.
/** A limit as the line prints it, for a pattern: a test that copies the number goes stale when the limit moves. */
const escaped = (name: ThresholdName) => String(threshold(name, null)).replaceAll(".", "\\.");
const EXPORT_REASON: Record<string, RegExp> = {
  "export-00-plain-baked-light": /the colour picture follows the light: it differs by \d+ levels between the key's two positions/,
  "export-00-plain-flat-normal": /the relit swatch lost its relief: relief FAIL \(the picture's normal is flat: rms slope/,
  "export-00-plain-rough-inverted": /(the relit swatch is off the live one: mean OKLab distance x100|the worst tenth of its pixels is off: )/,
  "export-00-plain-seam": /the normal picture has a seam: drawn shifted by half a tile/,
  "export-00-plain-seam-edge": /the normal picture has a seam: drawn shifted by half a tile/,
  "export-wood-baked-light": /the colour picture follows the light: it differs by \d+ levels between the key's two positions/,
  "export-wood-flat-normal": /the relit swatch lost its relief: relief FAIL \(the picture's normal is flat: rms slope [0-9.]+, at or under [0-9.]+/,
  "export-wood-rough-inverted": /(the relit swatch is off the live one: mean OKLab distance x100|the worst tenth of its pixels is off: )/,
  "export-wood-seam": /the color picture has a seam: drawn shifted by half a tile/,
  "export-wood-seam-partial": /the color picture has a seam: drawn shifted by half a tile/,
  "export-wool_plaid-seam-sett": /the color picture has a seam: drawn shifted by half a tile/,
  "export-wool_plaid-jpeg-default": /(the relit swatch is off the live one: mean OKLab distance x100|the worst tenth of its pixels is off: )/,
  "export-wood-claims-plain": /the relit swatch lost its relief: relief FAIL \(the swatch claims plain but has structure: its picture's rms slope [0-9.]+ reaches the picture-slope floor 0\.01;/,
};

// Phase 4 Task 43: a new law's planted fault on a second page (spec 44), failing that law's own part. A row reads the one law
// (`checkScheme`, as test/pages/ocean-law.test.ts does), since a whole relight on bar 15 takes over 120 s. A copy of a
// kept bar is test/faults/relight-<bar>-<fault>; of a test page, test/faults/<fault>-<page>. [folder, law, view, scheme, seed].
// The faults the table names that cannot fail on their second page are listed, with the gate line, in the Task 43 report
// (.planning/sdd/2026-12-01-phase-4-bar15-water/task-43-report.md) and are not copied here.
const SECOND_PAGE_FAULTS: [string, Law, string, "light" | "dark", number][] = [
  ["relight-01-lamp-on-paper-gobo-on-albedo", "gobo", "day", "light", 1],
  ["relight-01-lamp-on-paper-gobo-fixed", "gobo", "day", "light", 1],
  ["relight-01-lamp-on-paper-halo-fixed", "halo", "default", "light", 1],
  ["relight-01-lamp-on-paper-scatter-march-no-jitter", "halo", "default", "light", 1],
  ["fresnel-constant-studio", "mirror", "default", "light", 1],
  ["fresnel-albedo-studio", "mirror", "default", "light", 1],
  ["relight-15-golden-sea-fresnel-constant", "mirror", "default", "light", 1],
  ["relight-15-golden-sea-fresnel-albedo", "mirror", "default", "light", 1],
  ["relight-15-golden-sea-sun-fixed", "sky", "default", "light", 1],
  ["relight-15-golden-sea-fog-constant-grey", "haze", "default", "light", 1],
  ["relight-15-golden-sea-haze-screen-gradient", "haze", "default", "light", 1],
  // Phase 5 Task 4: a picture material whose normal picture is flat, on a flat sheet, must fail the relief law's picture branch.
  ["picture-flat-normal-picture", "relief", "default", "light", 1],
];

const BARS = ["01-lamp-on-paper", "02-denim-zip", "03-halftone-resolve", "04-paper-shred", "05-pool-light", "06-glimmer"];
// The bars a fault folder may copy: the six above plus Phase 2's bars 07, 10, 11 and 12. Every one of them passes
// its own checks in bars/<bar>/gate.test.ts. Phase 4 Task 43 adds bar 15.
const FAULT_BARS = [...BARS, "07-light-stamp", "10-foil-card", "11-heat-tint", "12-burn-card", "15-golden-sea", "00-plain", "wood", "trim_paint", "plaster", "letter_blank", "wool_plaid"];
// The page the parts faults copy first: the kit-only test page (bar 15 is the kept bar that sets kitOnly, and has its own copies).
const KIT_ONLY_PAGE = "kit-only";
/** Whether a fault folder's bar.json sets `kitOnly: true`: the only way a `parts-*` folder counts as a kit-only copy. */
const setsKitOnly = (folder: string): boolean => {
  try {
    return JSON.parse(readFileSync(path.join(ROOT, "test/faults", folder, "bar.json"), "utf8")).kitOnly === true;
  } catch {
    return false;
  }
};

describe("faults: planted faults on kept bars", () => {
  it("covers all eleven checks with at least two different bars each and relight and detail in dark with at least two more", () => {
    const by = new Map<string, Set<string>>();
    for (const [folder, check] of FAULTS) {
      expect(folder.startsWith(`${check}-`)).toBe(true);
      const rest = folder.slice(check.length + 1);
      const key = rest.startsWith("dark-") ? `${check} dark` : check;
      // A folder may add a suffix after the bar's name (relight-01-lamp-on-paper-cone-leak); it counts as that bar.
      // A parts fault whose name holds no kept bar is a copy of the kit-only test page.
      const bar = FAULT_BARS.find((b) => rest.replace(/^dark-/, "").startsWith(b)) ?? (check === "parts" && setsKitOnly(folder) ? KIT_ONLY_PAGE : undefined);
      expect(bar, folder).toBeDefined();
      by.set(key, (by.get(key) ?? new Set()).add(bar!));
    }
    expect([...by.keys()].filter((k) => !k.endsWith(" dark")).sort()).toEqual(CHECKS.map((c) => c.name).sort());
    expect([...by.keys()].filter((k) => k.endsWith(" dark")).sort()).toEqual(["detail dark", "relight dark"]);
    // parts has two pages too: the kit-only test page and bar 15 (Task 43).
    // export has two swatches (00-plain and wood), two bars each.
    for (const [k, bars] of by) expect(bars.size, k).toBeGreaterThanOrEqual(2);
  });

  // One test per fault folder and seed (Task 2e split): each runs alone in under 120 s. Each asserts at its own seed
  // what the old row asserted at every seed.
  const FAULT_SEEDS = FAULTS.flatMap(([folder, named, law]) => [1, 2, 3].map((seed) => [folder, named, law ?? "whole check", seed] as [string, Check, Law | "whole check", number]));
  it.each(FAULT_SEEDS)("%s fails %s (%s) at seed %i", async (folder, named, law, seed) => {
    const dir = path.join(ROOT, "test/faults", folder);
    expect(seedsOf(resolveTarget(dir, {}, server.url))).toEqual([1, 2, 3]);
    const t = resolveTarget(dir, { seeds: [seed] }, server.url);
    const entry = CHECKS.find((c) => c.name === named)!;
    {
      const r = await entry.run(t, law === "whole check" ? { seed } : { seed, laws: [law] });
      console.log(`${folder} seed ${seed}: ${r.status} | ${r.line.slice(0, 1500)} | ${JSON.stringify(r.measured)}`);
      expect(r.status, `${folder} seed ${seed}: ${r.line}`).toBe("fail");
      if (law !== "whole check") {
        const schemes: Scheme[] = folder.startsWith("relight-dark-") ? ["dark"] : folder === "relight-01-lamp-on-paper-high-cone-leak" ? ["light"] : ["light", "dark"];
        for (const scheme of schemes) expect(lawStatus(r, law, { scheme }), `${folder} seed ${seed} ${scheme}: ${r.line}`).toBe("fail");
      }
      if (named === "export") expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(EXPORT_REASON[folder] ?? /^$/);
      // The dead-dial colour-led fault is read the colour-led way (picture ink on, at the close view) in both schemes, and fails on its
      // own reason in each: its colour picture's shares do not rise (strictly, or by under the 0.02 limit: the shares differ by under 0.001, so which one reads is the noise's) at the close view; honest wood rises by far more.
      if (folder === "detail-wood-dial-dead" || folder === "detail-wood-colour-flat") {
        expect(r.line.match(/picture ink on: every material is colour-led/g)?.length, `${folder} seed ${seed}: ${r.line}`).toBe(2);
        expect(r.line.match(/at the close view: 0\.07324 mm per px, the centre 640 x 640 of 8192 x 8192/g)?.length, `${folder} seed ${seed}: ${r.line}`).toBe(2);
        // A blank albedo view would also fail the rise; this bound guards against it. Rule: the kit's zero-side convention, from thresholds.json
        // relight.reliefDiffSwatch ("when the planted faults read 0 the threshold is half the weakest honest swatch reading"), here half the lowest fault
        // share. Blank side: the wood page with no field read at this view (0.07324 mm per px, 8192 x 8192) reads a share of exactly 0 at detail 0, light
        // and dark (a flat albedo: the dial has added nothing; at detail 0.5 and 1 the matte's own colour variation reads 0.006 to 0.011, so the blank
        // reading used is the detail 0 one). Lowest fault share: 0.0011 (detail-wood-colour-flat, seed 2, light). Bound 0.0011 / 2 = 0.00055, a margin
        // of 2 x over the lowest fault reading; the blank side reads 0. No hook was added.
        for (const scheme of ["light", "dark"])
          for (const k of ["share.0", "share.0.5", "share.1"]) expect(r.measured[`${k}.${scheme}`], `${folder} seed ${seed} ${k}.${scheme}`).toBeGreaterThan(0.00055);
        for (const scheme of ["light", "dark"])
          expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(new RegExp(`${scheme}: the high-frequency share does not rise (strictly with the dial|enough)[: ]`));
      }
      // The plain misuse guard: a page with structure that claims plain fails on that claim.
      // The not-drawn plain pages fail for their own reasons: no light moves no pixel when the tokens are swapped; no field leaves the dial's share flat.
      if (folder === "palette-trim_paint-plain-no-light") expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(/the frame ignores the page's tokens: 0\.0% of its pixels moved visibly when every token was swapped, under [0-9.]+%/);
      if (folder === "detail-trim_paint-plain-no-field") expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(/light: the high-frequency share does not rise strictly with the dial \(.*relative rise 0\.0000 \(minimum 0\.02\)/);
      if (folder === "detail-wood-colour-flat-no-scale") expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(/colour-led swatch declares no detail scale/);
      if (folder === "render-plaster-blank") expect(r.line, `${folder} seed ${seed}: ${r.line}`).toMatch(new RegExp(`the frame is blank: luminance std 0\\.000\\d+ is under ${escaped("render.blankStdSwatch")} `));
      if (folder === "relight-plaster-flat")
        for (const scheme of SCHEMES)
          expect(lawLine(r, "relief", { scheme }), `${folder} seed ${seed}: ${r.line}`).toMatch(new RegExp(`^relief FAIL \\(the surface is flat: rms slope 0\\.00000, at or under ${escaped("relight.minSwatchSlope")}; moving the light changes the frame by 0\\.0000, at or under ${escaped("relight.reliefDiffSwatch")} `));
      if (folder === "relight-wood-claims-plain") for (const scheme of SCHEMES) expect(lawLine(r, "relief", { scheme })).toMatch(/the page claims plain but has structure: the surface's rms slope [0-9.]+, over /);
      if (folder.startsWith(`${named}-dark-`)) expect(r.line.startsWith(`${named}: dark: `), `${folder} seed ${seed}: ${r.line}`).toBe(true);
      // The cone leak must fail for its own reason in both schemes: the lamp still adds light at 1.5 x its cone
      // angle (falloff's outside half), as relight.test.ts pins the other falloff faults; a blank page cannot do that.
      // The high cone leak fails the same way, on a ring under 1.5 (its 1.5 ring is off the page), in the light scheme.
      // In the dark scheme its quarter leak reads under relight.ambientBand at that ring (0.0045 at seed 1, ring 1.4):
      // dark paper reflects about 1/41 of light paper, and the ring is farther from a high bulb, so the leak sits in the
      // band's rounding allowance. The 1.5 ring, if it landed, is farther still. Recorded, not tuned (the leak stays 0.25).
      const high = folder === "relight-01-lamp-on-paper-high-cone-leak";
      if (folder === "relight-01-lamp-on-paper-cone-leak" || high)
        for (const scheme of (high ? ["light"] : ["light", "dark"]) as Scheme[]) {
          expect(lawLine(r, "falloff", { scheme }), `${folder} seed ${seed}: ${r.line}`).toMatch(
            high
              ? /falloff FAIL \(at 1\.\d+ x the cone angle \(ring azimuth \d+ degrees\) the lamp still adds /
              : /falloff FAIL \(at 1\.5 x the cone angle \(ring azimuth \d+ degrees\) the lamp still adds /,
          );
          expect(r.measured[`falloff.outsideDiff.${scheme}`], `${folder} seed ${seed} ${scheme}`).toBeGreaterThan(threshold("relight.ambientBand", null));
          if (high) expect(r.measured[`falloff.outsideRing.${scheme}`], `${folder} seed ${seed} ${scheme}`).toBeLessThan(1.5);
        }
    }
    // A mud fault must also meet the mud rule: its lower scheme reading is at most 0.75 of the floor.
    if (folder.startsWith("text-contrast-")) expectMudFault(await runEntry(entry, t, {}), [seed]);
  });
});

describe("faults: a new law's planted faults on a second page", () => {
  it.each(SECOND_PAGE_FAULTS)("%s fails the %s law (view %s, %s, seed %i)", async (folder, law, view, scheme, seed) => {
    const t0 = resolveTarget(path.join(ROOT, "test/faults", folder), { seeds: [seed] }, server.url);
    const t = viewTarget(t0, allViews(t0).find((v) => v.name === view)!);
    const part = await checkScheme(t, { seed }, scheme, [law]);
    console.log(`${folder} ${law} view ${view} ${scheme} seed ${seed}: ${part.status} | ${part.line.slice(0, 300)}`);
    expect(part.status, part.line).toBe("fail");
    expect(lawStatus(part, law), part.line).toBe("fail");
  });
});

// Phase 5 Task 8: a plain page that never calls paint draws nothing; the plain skip lives in checks that need the hook, so render reads it as
// PARTIAL (no window.__paint hook), which the gate never counts as a pass. Pinned apart: the row table above wants status "fail".
describe("faults: a plain page that never paints", () => {
  it.each([1, 2, 3])("render-trim_paint-plain-no-paint does not pass render at seed %i", async (seed) => {
    const dir = path.join(ROOT, "test/faults/render-trim_paint-plain-no-paint");
    const r = await CHECKS.find((c) => c.name === "render")!.run(resolveTarget(dir, { seeds: [seed] }, server.url), { seed });
    console.log(`render-trim_paint-plain-no-paint seed ${seed}: ${r.status} | ${r.line}`);
    expect(r.status, r.line).toBe("partial");
    expect(r.line).toMatch(/the page has no window\.__paint hook/);
  });
});

describe("faults: the control", () => {
  it("controls/spectral-drape reports control: quiet", async () => {
    const r = await gate(path.join(ROOT, "controls/spectral-drape"), { baseUrl: server.url, control: true });
    console.log(r.lines.join("\n"));
    expect(r.lines).toContain("control: quiet");
    expect(r.verdict).toBe("passed");
  });
});

// The control of every row above that turns a switch on: the same law on the same live page with the switch off passes, so
// the red is the switch's and not the page's. One reading per page, law, view and scheme, whatever number of faults share it.
describe("faults: the live page passes the law with the switch off", () => {
  const CONTROLS = new Map<string, [string, Law, string, Scheme]>();
  for (const [folder, law, view, schemes] of [
    ...FAULTS.flatMap((f) => (f[1] === "relight" ? [[f[0], f[2], "default", SCHEMES] as const] : [])),
    ...SECOND_PAGE_FAULTS.map(([folder, law, view, scheme]) => [folder, law, view, [scheme]] as const),
  ]) {
    const page = faultSwitch(path.join(ROOT, "test/faults", folder))?.page;
    if (page) for (const scheme of schemes) CONTROLS.set([page, law, view, scheme].join(" "), [page, law, view, scheme]);
  }
  it.each([...CONTROLS.values()])("%s passes %s (view %s, %s)", async (page, law, view, scheme) => {
    const t0 = resolveTarget(path.join(ROOT, page), {}, server.url);
    const part = await checkScheme(viewTarget(t0, allViews(t0).find((v) => v.name === view)!), { seed: 1 }, scheme, [law]);
    expect(lawStatus(part, law), part.line).toBe("pass");
  });
});
