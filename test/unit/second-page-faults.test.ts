// Phase 4 Task 43, step 2: every planted fault the plan's table names has a folder on its test page and one on a second page
// (spec 44). A folder that turns a switch on (fault.json) holds that switch's fault. A folder with a page of its own holds the
// fault it is named for: the fault's name, or the name with a dash and a page after it (bounce-constant-card) or before it
// (parts-15-golden-sea-parts-custom-material). The faults in GAPS cannot fail on the second page the table names, so none
// exists; each says why. A gap that gets a second page must leave GAPS (the last row fails until it does), so the list
// cannot go stale. The foam law's and the FFT ocean's faults left the table on 2026-12-03 with the code they edited.
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { faultSwitch } from "../../src/checks/fault-page.ts";

const FAULT_DIR = path.resolve(import.meta.dirname, "../../test/faults");

// The table's faults, by law.
const TABLE: Record<string, string[]> = {
  fill: ["fill-grey", "fill-painted"],
  bounce: ["bounce-constant", "bounce-white"],
  gobo: ["gobo-on-albedo", "gobo-fixed"],
  transmit: ["backlight-through-ink", "backlight-painted"],
  absorb: ["absorb-flat-tint", "absorb-grey"],
  mirror: ["fresnel-constant", "fresnel-albedo"],
  headroom: ["linear-clamped", "linear-shouldered", "linear-encoded"],
  sky: ["sky-albedo", "sun-fixed"],
  haze: ["fog-constant-grey", "haze-screen-gradient"],
  halo: ["halo-fixed", "scatter-march-no-jitter"],
  footprint: ["footprint-none", "footprint-dropped"],
  reflect: ["reflect-painted", "reflect-fixed", "reflect-with-tilt"],
  parts: ["parts-custom-material", "parts-spread-light"],
};

// Faults with one page only, each with why.
const GAPS: Record<string, string> = {
  "fill-grey": "bar 01's day view does not list fill; bar 05 (lights.sky) reads fill PARTIAL on the honest page and on both copies (no key light is on: the key is behind the water)",
  "fill-painted": "bar 01's day view does not list fill and the fault fails gobo (b) there; bar 05 reads fill PARTIAL (no key light is on)",
  "reflect-painted": "bar 10's reflect law reads partial on the honest page (no glossy slot holds the panel's image along the move)",
  "reflect-fixed": "bar 10's reflect law reads partial on the honest page",
  "reflect-with-tilt": "bar 10's reflect law reads partial on the honest page",
  "sky-albedo": "it compiles on bar 15 now, but bar 15 has no ambient light: the law reads sky PARTIAL ((a) dome unreadable, (b) not applicable), no fail",
  "footprint-none": "the analytic sea and the ocean page do not draw through the footprint branch the fault edits; the law reads the honest values",
  "footprint-dropped": "the analytic sea and the ocean page do not call waterUndrawn; the law reads the honest values",
};

const folders = readdirSync(FAULT_DIR);
const named = (folder: string, fault: string) => folder === fault || folder.startsWith(`${fault}-`) || folder.endsWith(`-${fault}`);
/**
 * The pages a fault is planted on. A folder with a switch (fault.json) counts for the switch it turns on, whatever it is
 * called, once for each live page; a folder with a page of its own counts by its name.
 */
const pagesOf = (fault: string): string[] => [
  ...new Set(
    folders.flatMap((f) => {
      const s = faultSwitch(path.join(FAULT_DIR, f));
      return s ? (s.switch === fault ? [`${s.page}${s.query ? `?${s.query}` : ""}`] : []) : named(f, fault) ? [f] : [];
    }),
  ),
];

describe("every planted fault of a new law has two pages", () => {
  const all = Object.values(TABLE).flat();

  it.each(all.filter((f) => !(f in GAPS)))("%s has at least two folders under test/faults", (fault) => {
    expect(pagesOf(fault), fault).not.toHaveLength(1);
    expect(pagesOf(fault).length, fault).toBeGreaterThanOrEqual(2);
  });

  it.each(Object.keys(GAPS))("the gap %s still has one page (move it out of GAPS when it gets a second)", (fault) => {
    expect(all, fault).toContain(fault);
    expect(pagesOf(fault).length, fault).toBe(1);
  });

  it("lists exactly these faults with fewer than two pages", () => {
    expect(all.filter((f) => pagesOf(f).length < 2).sort()).toEqual(Object.keys(GAPS).sort());
  });
});
