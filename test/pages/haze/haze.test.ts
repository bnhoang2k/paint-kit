// The haze law (src/checks/laws/haze.ts; Phase 4 Task 26, spec Behavior 28) on test/pages/haze (notes.md), each row one
// page in one scheme at one seed:
//   (a), (b) and (c): the page passes the haze law at seeds 1 to 3, light and dark;
//   the planted fault test/faults/fog-constant-grey (a fixed grey in place of the sky's light) fails (b1), the haze not
//   following the sky's tokens, and test/faults/haze-screen-gradient (the haze reads distance through the camera it was
//   painted with, not the camera in force) passes (a) and (b) and fails (c) alone, its fit against distance breaking
//   after the camera tips, each in both schemes;
//   under the ortho camera (the page's ?camera=ortho) the law reads partial and names the camera;
//   paint() refuses an air whose density is negative or not finite, with its named error (Task 26 part A's open item).
// The fault rows run at seed 1 only: nothing on the page takes a seed at detail 0, and scripts/measure.mjs (kind haze)
// reads both faults at seeds 1 to 3 in both schemes, the cells relight.hazeFit and relight.hazeMove cite.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/haze/haze.test.ts -t "<row name>"
// The whole file runs past the ~150 s command budget under SwiftShader (194 s at Task 28 part D1). Run it in two slices,
// timed at Task 28 fix round 1 (SwiftShader): -t "haze page passes" 6 rows, 99 s; -t "fails|ortho|refuses" 8 rows, 100 s.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { open } from "../../../src/checks/frames.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { once } from "../../once.ts";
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

const target = (rel: string, query = "") => {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  return query ? { ...t, url: `${t.url}?${query}` } : t;
};

/** The haze law alone on `rel` in one scheme at one seed. */
async function hazeOn(rel: string, seed: number, scheme: "light" | "dark", query = "") {
  const part = await checkScheme(target(rel, query), { seed }, scheme, ["haze"]);
  console.log(`${rel}${query ? `?${query}` : ""} seed ${seed} ${scheme}: ${part.line}`);
  return part;
}
/** The healthy wavy sea, read once for its three faults. */
const honestSea = once(() => hazeOn("test/pages/ocean-analytic.html", 1, "light"));
const BOTH = ["light", "dark"] as const;

describe("the haze law", () => {
  it.each(seedsToRun().flatMap((seed) => BOTH.map((scheme) => ({ seed, scheme }))))(
    "(a), (b) and (c) the haze page passes the haze law: seed $seed $scheme",
    async ({ seed, scheme }) => {
      const part = await hazeOn("test/pages/haze", seed, scheme);
      expect(part.status, part.line).toBe("pass");
      expect(partsAt(part, "pass", "abc"), part.line).toEqual(["a", "b", "c"]);
      expect(lawStatus(part, "haze")).toBe("pass");
    },
  );

  it.each(BOTH)("fog-constant-grey (a fixed grey in place of the sky's light) fails (b): seed 1 %s", async (scheme) => {
    const part = await hazeOn("test/faults/fog-constant-grey", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "b", "fail")).toMatch(/^the haze does not follow the sky's tokens: .* moves 0(\.0+)? of the sky's own change/);
  });

  it.each(BOTH)("haze-screen-gradient (the haze reads the painted camera's distance) fails (c) alone: seed 1 %s", async (scheme) => {
    const part = await hazeOn("test/faults/haze-screen-gradient", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    expect(partText(part, "c", "fail")).toMatch(/^the haze does not move with the distance when the camera tips: .*the fit against distance does not hold for slot 0, 1, 2, 3/);
    // Under the camera it was painted with, the fault is the honest haze: (a) and both halves of (b) pass.
    expect(partsAt(part, "fail", "ab"), "only (c) fails").toEqual([]);
    expect(partsAt(part, "partial", "ab"), "(a) and (b) pass, not partial").toEqual([]);
  });

  it.each(BOTH)("haze-screen-row (the haze reads the screen row, not the distance) fails (c) on its row half: seed 1 %s", async (scheme) => {
    const part = await hazeOn("test/faults/haze-screen-row", 1, scheme);
    expect(part.status, part.line).toBe("fail");
    // (c)'s row half: the haze keeps its place on the screen when the camera tips, so the fit against the row holds.
    expect(partText(part, "c", "fail")).toMatch(/^.*the fit against the screen row holds/);
    // It reads the row, not the distance, so (a) fails too.
    expect(partsAt(part, "fail", "a")).toEqual(["a"]);
  });

  it("under the ortho camera the haze law reads partial and names the camera: ?camera=ortho, seed 1 light", async () => {
    const part = await hazeOn("test/pages/haze", 1, "light", "camera=ortho");
    expect(part.status, part.line).toBe("partial");
    expect(lawStatus(part, "haze"), part.line).toBe("partial");
    expect(lawLine(part, "haze")).toMatch(/the page draws through the ortho camera .*; this law needs rays whose distance to the plane differs/);
  });

  it("paint() refuses an air whose density is negative or not finite, with its named error", async () => {
    const h = await open(target("test/pages/haze"), { seed: 1 }, {});
    try {
      const out = await h.hook<string[]>(
        `(async () => { const { paint, materials } = await import("paint-kit"); const out = []; for (const density of [-1, NaN, Infinity]) { try { paint(document.createElement("canvas"), { materials: [materials.matte()], air: { density, metres: 400 } }); out.push("no throw"); } catch (e) { out.push(e.name + ": " + e.message); } } return out; })()`,
      );
      expect(out).toEqual([
        "RangeError: paint-kit: air's density must be a finite number at or above 0, got -1",
        "RangeError: paint-kit: air's density must be a finite number at or above 0, got NaN",
        "RangeError: paint-kit: air's density must be a finite number at or above 0, got Infinity",
      ]);
    } finally {
      await h.close();
    }
  });

  // Task 2c: `__paint.setAir` sets uAir with no recompile; the haze law reads the page beside itself with density 0.
  it("__paint.setAir({ density: 0 }) draws the air-off frame, null puts the page's air back; a page with no air and the fallback return false", async () => {
    const h = await open(target("test/pages/haze"), { seed: 1 }, {});
    try {
      const r = await h.hook<{ on: number[]; off: number[]; back: number[]; set: boolean[]; air: unknown; noAir: boolean }>(
        `(() => {
          const px = () => { const l = __paint.linear(0, 0, innerWidth, innerHeight); const o = []; for (const k of [0.3, 0.5, 0.8]) { const i = 4 * (Math.floor(innerHeight * k) * innerWidth + Math.floor(innerWidth / 2)); o.push(l.data[i], l.data[i + 1], l.data[i + 2]); } return o; };
          const on = px();
          const air = __paint.air();
          const a = __paint.setAir({ density: 0, metres: air.metres });
          const off = px();
          const b = __paint.setAir(null);
          const back = px();
          return { on, off, back, set: [a, b], air: __paint.air(), noAir: false };
        })()`,
      );
      expect(r.set).toEqual([true, true]);
      expect(r.back).toEqual(r.on);
      expect(r.off).not.toEqual(r.on);
      expect(r.air).toMatchObject({ density: expect.any(Number) });
    } finally {
      await h.close();
    }
  });

  it("__paint.setAir returns false on a paint with no air and changes nothing", async () => {
    const h = await open(target("test/pages/haze", "camera=ortho"), { seed: 1 }, {});
    try {
      const out = await h.hook<{ r: boolean; air: unknown }>(
        `(async () => { const { paint, materials, fromPage } = await import("paint-kit"); const c = document.createElement("canvas"); paint(c, { palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }), materials: [materials.matte()], lights: [], fields: [] }); return { r: __paint.setAir({ density: 0, metres: 1 }), air: __paint.air() }; })()`,
      );
      expect(out).toEqual({ r: false, air: null });
    } finally {
      await h.close();
    }
  });

  it("the fallback (no WebGL) returns false from setAir and unbounded", async () => {
    const h = await open(target("test/pages/haze"), { seed: 1 }, { webgl: false });
    try {
      expect(await h.hook<string>("document.documentElement.dataset.paint")).toBe("fallback");
      expect(await h.hook<boolean[]>("[__paint.setAir({ density: 0, metres: 1 }), __paint.unbounded()]")).toEqual([false, false]);
    } finally {
      await h.close();
    }
  });

  it("__paint.unbounded() is true on a page whose field runs past the sheet (the haze page's ground, the sea) and false on one that does not", async () => {
    const h = await open(target("test/pages/haze"), { seed: 1 }, {});
    try {
      expect(await h.hook<boolean>("__paint.unbounded()")).toBe(true);
    } finally {
      await h.close();
    }
    const flat = await open(target("test/pages/artist-sky.html"), { seed: 1 }, {});
    try {
      expect(await flat.hook<boolean>("__paint.unbounded()")).toBe(false);
    } finally {
      await flat.close();
    }
  });

  // The wavy page (test/pages/ocean-analytic.html, bar 15's sea) and bar 15 itself: the law reads every pixel the sea covers
  // (the field runs to the horizon, so past the sheet too), at the page's own air except (c), which reads its tipped view at a test density
  // where the page's air spans too little there. Honest, every part passes; each of the three faults fails on the wavy copy.
  it("bar 15 passes the haze law in light, every part read: seed 1", async () => {
    const part = await hazeOn("bars/15-golden-sea", 1, "light");
    expect(part.status, part.line).toBe("pass");
    expect(lawStatus(part, "haze"), part.line).toBe("pass");
    expect(lawLine(part, "haze")).toMatch(/\(a\) .*; \(b\) .*; \(b\) .*; \(c\) .*test air density/);
    expect(part.measured["haze.fit"]).toBeLessThan(0.033);
    expect(part.measured["haze.darkFit"]).toBeLessThan(0.033);
  });

  it.each([
    { fault: "fog-constant-grey", want: /\(a\) FAIL.*\(b\) FAIL: the haze does not follow/ },
    { fault: "haze-screen-gradient", want: /\(c\) FAIL/ },
    { fault: "haze-screen-row", want: /\(a\) FAIL.*\(c\) FAIL/ },
  ])("the wavy sea page: $fault fails; honest it passes (a), (b) and (c): seed 1 light", async ({ fault, want }) => {
    const honest = await honestSea();
    expect(honest.status, honest.line).toBe("pass");
    const f = await hazeOn("test/pages/ocean-analytic.html", 1, "light", `fault=${fault}`);
    expect(f.status, f.line).toBe("fail");
    expect(f.line).toMatch(want);
  });
});
