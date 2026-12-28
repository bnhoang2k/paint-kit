// The graphics chip run (`pnpm test:chip`, scripts/chip-run.mjs): which page tests it runs on the machine's own GPU, and
// which it must never run. It is a look, never a pass: every limit was measured on SwiftShader, and SwiftShader's run
// (`pnpm test:pages`) is the pass. It is here to show what SwiftShader cannot, as the open sea's black specks in 0.2.0.
// Names are vitest's full names (every describe, then the test). The runner fails when a name on either list matches no test.

/** The laws, read on the chip with SwiftShader's own limits: the sea, water, glass and one page per material. All of them passed there (2026-12-25, an M2 Max). */
export const CHIP_TESTS: Record<string, string[]> = {
  "test/pages/mirror-sea/mirror-sea.test.ts": [
    "the mirror law on a sea bar 15 passes, its expected curve Schlick over the sea's normals: seed 1 light",
    "the mirror law on a sea sea-fresnel-flat (Schlick from the plane's normal under the waves) fails (a) on bar 15's copy: seed 1 light",
    "the mirror law on a sea the analytic page with the fault sea-fresnel-flat fails (a): seed 1 light",
  ],
  "test/pages/haze/haze.test.ts": [
    "the haze law bar 15 passes the haze law in light, every part read: seed 1",
  ],
  "test/pages/water.test.ts": [
    "water page water passes relight (caustic), read in both schemes",
  ],
  "test/pages/glass.test.ts": [
    "backlit glass glass page passes every check: lit mainly from behind, the glow moves with the light, the ground stays unlit (relight)",
  ],
  "test/pages/foil.test.ts": [
    "iridescence: the law passes foil foil.html passes the iridescence law: light seed 1",
  ],
  "test/pages/film-law.test.ts": [
    "iridescence: the law passes film film.html passes the iridescence law: light seed 1",
  ],
  "test/pages/paper-back/paper-back.test.ts": [
    "the transmit law's paper branch test/pages/paper-back passes transmit by the paper branch: seed 1 light",
  ],
  "test/pages/burn.test.ts": [
    "burn page burn law: burn.html passes at seed 1, light and dark",
  ],
  "test/pages/cloth.test.ts": [
    "cloth page cloth passes relight (relief, highlight), detail and palette",
  ],
  "test/pages/swatches.test.ts": [
    "swatches/wood passes detail at seed 1",
  ],
};

/** The pages the pixel test draws (test/chip/pixels.chip.ts), with the materials each is made of. Every material in src/engine/materials is on one (test/unit/chip-list.test.ts).
 * `seeds`: 1 alone for a page that sets its own seed. `pure`: why a sound pixel of the page can have one colour channel at 0,
 * so only a pixel with no light in any channel is broken there. SwiftShader reads such pixels on those pages too. */
export const CHIP_PAGES: { page: string; shows: string[]; seeds: number[]; pure?: string }[] = [
  { page: "bars/15-golden-sea/index.html", shows: ["the open sea"], seeds: [1, 2, 3] },
  { page: "test/pages/ocean-analytic.html", shows: ["water"], seeds: [1, 2, 3] },
  { page: "test/pages/water.html", shows: ["water"], seeds: [1] },
  { page: "test/pages/glass.html", shows: ["glass"], seeds: [1, 2, 3] },
  { page: "test/pages/cloth.html", shows: ["denim", "sheen"], seeds: [1] },
  { page: "test/pages/film.html", shows: ["film", "matte"], seeds: [1, 2, 3] },
  { page: "test/pages/foil.html", shows: ["foil", "matte"], seeds: [1, 2, 3], pure: "the grating gives colours so pure that red falls to 0" },
  { page: "test/pages/paper.html", shows: ["paper"], seeds: [1] },
  { page: "test/pages/burn.html", shows: ["paper"], seeds: [1, 2, 3], pure: "the ember and the char beside it give almost no blue" },
  { page: "test/pages/picture.html", shows: ["picture"], seeds: [1] },
];

/**
 * The 26 tests that stay on SwiftShader. On the chip each gave another answer (2026-12-25, an M2 Max, with the sea fix
 * in), by far more than rounding, or missed its planted fault. Nothing here is a wrong limit: do not change one so that a test
 * passes on the chip. Take a test off this list only when the cause is known.
 */
export const SWIFTSHADER_ONLY: { file: string; why: string; tests: string[] }[] = [
  {
    file: "test/pages/ocean-law.test.ts",
    why: "The chip draws a few of the 64 waves with another length or heading than the law's own list, because `expSeaHash` (src/engine/glsl/ocean.ts) rounds differently there, so sound waves read as running against their heading or at the wrong speed. Read with the chip's own list, every wave is right (REFERENCE.md, the ocean law's named limits).",
    tests: [
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 1 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 1 dark detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 2 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 2 dark detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 3 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 3 dark detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 1 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 2 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 5 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 6 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 6 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 22 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 22 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 171 light detail 0",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 30 light detail 0.5",
      "the ocean law on the analytic sea the analytic sea passes the ocean law: seed 6 light detail 1",
      "the ocean law on the analytic sea ocean-analytic-against (every wave reversed) fails the wind clause of (c), the sea as a whole and each wave alone: seeds 1 to 3 at detail 0.5, and seed 22 at detail 0 (its cut 0.61 m wave named)",
    ],
  },
  {
    file: "test/pages/swatches.test.ts",
    why: "The export's worst tenth reads 3.226, limit 1.65. Cause unknown.",
    tests: [
      "swatches/wool_plaid passes export at seed 1",
    ],
  },
  {
    file: "test/pages/ocean-analytic.test.ts",
    why: "The same small waves: the chip's heights are up to 0.0035 off the twin in TypeScript, where the limit is 0.00013.",
    tests: [
      "fields.ocean waterProbe with a footprint far under every wave agrees with analyticWaves in TS at 16 points and two times (the gap-rule bounds)",
      "fields.ocean the footprint filter: a large footprint filters every wave out (height and slope 0), and an anisotropic one matches the twin with each wave's drawn weight",
      "fields.ocean draws waves under 1 m at the detail dial's share: the probe's move from detail 0 to 1 is the twin's within a tenth of it",
      "fields.ocean Painter.set({ seed: 2 }) changes the probe's heights, to the twin's seed 2, with no recompile",
      "fields.ocean waterProbe's spread, rest point and footprint agree with the twin, the point and the footprint given (and can fail)",
    ],
  },
  {
    file: "test/pages/water.test.ts",
    why: "A planted fault that must fail passes on the chip: its caustic lines should stand still, and there they move. Cause unknown.",
    tests: [
      "water page static caustics fail relight",
    ],
  },
  {
    file: "test/pages/glass-white.test.ts",
    why: "84% of the bare ground's pixels differ between the glass page and the opaque page, limit 1%. Cause unknown.",
    tests: [
      "bare ground on a glass page (light) has the grain of the same ground on an opaque page",
    ],
  },
  {
    file: "test/pages/host/quality.test.ts",
    why: "102,246 pixels of the water differ from the standalone frame, by up to 24 of 255, where none may. Cause unknown.",
    tests: [
      "host mode: the quality scalar (a2) a host painter at quality 1 draws the standalone frame, pixel for pixel (water)",
    ],
  },
];
