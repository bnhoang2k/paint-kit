// The linear read (`__paint.linear`, Phase 4 Task 16 part A) and the alpha rule of linear output (spec behaviour 7).
// Every page opens at 960 x 600 CSS px, dpr 1, frozen, so a CSS px is a drawing-buffer px and the short side is 600 px.
// A sheet point q (short-side units, centred, y up) sits at CSS (480 + 600 q.x, 300 - 600 q.y). Every sample point
// below is placed from the page's own geometry (its field's shape), before any reading.
//   (d0) a linear read leaves the canvas and the next display frame as they were (islands.html, frozen; the next display
//        frame is forced by setGrain, away from the page's grain before the read and back after it);
//   (d1) islands.html: rgb 0 and a 0 on bare ground, a 1 on a disc (with rgb above 0, so an all-zero read fails);
//   (d2) burn.html (torn, specks, no rim): over the burned hole (sheet coverage 0) every pixel has a 0, and some have rgb
//        above 0 (the specks); with `&nospecks=1` every hole pixel has rgb 0 (so a read that is never 0 fails);
//   (d3) shadow.html?bare=1&ground=1 (a card on bare ground, the key's shadow on the ground): the linear frame laid over
//        the ground token on the CPU (premultiplied over: rgb + (1 - a) ground) and put through the CPU finish with grain 0
//        (shoulder, then sRGB encode) equals the display frame within one 8-bit level (the dither's half level plus the
//        8-bit rounding's half level) plus the half-float target's rounding, light and dark;
//   (d4) islands.html?screen=1 (the halftone screen after light): at the discs' anti-aliased rims (0 < a < 1) rgb stays
//        within a times the screened colour, and bare ground stays rgb 0;
//   (e)  an incomplete float target throws "paint-kit: the linear read's float render target is incomplete";
//   (e)  `?nofloat=1`, and the 2D fallback: `linear()` throws "paint-kit: the linear read needs float render targets".
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/linear/linear.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { parseCssColor } from "../../../src/engine/palette.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const W = 960;
const H = 600;
const SIDE = Math.min(W, H);
const FROZEN: OpenOpts = { dpr: 1, width: W, height: H, t: 2, seed: 1 };
const NEEDS_FLOAT = "paint-kit: the linear read needs float render targets";
const TARGET_INCOMPLETE = "paint-kit: the linear read's float render target is incomplete";
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(rel: string, opts: OpenOpts, fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, opts);
  try {
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

/** The largest channel difference between two shots. */
const maxDiff = (a: Rgba, b: Rgba) => {
  let d = 0;
  for (let k = 0; k < a.data.length; k++) d = Math.max(d, Math.abs(a.data[k]! - b.data[k]!));
  return d;
};
/** A sheet point (short-side units, centred, y up) as a CSS px of the 960 x 600 frame. */
const cssAt = (q: [number, number]): [number, number] => [Math.round(W / 2 + q[0] * SIDE), Math.round(H / 2 - q[1] * SIDE)];
/** The linear read of an n x n patch centred on a sheet point: [r, g, b, a] per pixel. */
const patch = async (h: PageHandle, q: [number, number], n = 3) => {
  const [x, y] = cssAt(q);
  const r = await h.linear(x - (n >> 1), y - (n >> 1), n, n);
  expect([r.w, r.h]).toEqual([n, n]);
  return Array.from({ length: n * n }, (_, p) => Array.from(r.data.subarray(p * 4, p * 4 + 4)));
};

describe("linear read: alpha on bare ground and on a surface", () => {
  // islands.html: discs of radius 0.07 on a 5 x 3 grid at pitch 0.2, centred on the frame, so one disc's centre is
  // q (0, 0). q (0.1, 0) is half way between two discs (0.03 from either rim); q (0.65, 0) is past the grid's right edge
  // (0.5). Both are bare ground.
  const DISC: [number, number] = [0, 0];
  const GAP: [number, number] = [0.1, 0];
  const PAST: [number, number] = [0.65, 0];

  it("(d0) a linear read leaves the canvas and the next display frame as they were", async () => {
    await withPage("test/pages/islands.html", FROZEN, async (h) => {
      // A frozen clock never ticks, so the next display frame is forced: the grain goes to 0 before the read and back
      // after it, and each setGrain draws one display frame. If that draw went wrong after the read (state left behind,
      // drawn elsewhere), the canvas would keep the grain-0 frame, which differs from the first frame.
      const grain = await h.hook<number>("__paint.grain()");
      const before = await h.shot();
      await h.hook("__paint.setGrain(0)");
      const flat = await h.shot();
      const [x, y] = cssAt(DISC);
      await h.linear(x - 32, y - 32, 64, 64);
      const still = await h.shot();
      await h.hook(`__paint.setGrain(${grain})`);
      const after = await h.shot();
      const toggle = maxDiff(before, flat);
      const onCanvas = maxDiff(flat, still);
      const next = maxDiff(before, after);
      console.log(`LINEAR d0: grain ${grain}; grain 0 changes the frame by ${toggle}; the read changes the canvas by ${onCanvas}; the next display frame differs from the first by ${next}`);
      expect(toggle, "grain 0 does not change the frame, so the forced draw proves nothing").toBeGreaterThan(0);
      expect(onCanvas, "the linear read lands on the canvas").toBe(0);
      expect(next, "the display frame after a linear read differs from the one before it").toBe(0);
    });
  });

  it("(d1) islands: rgb 0 and a 0 on bare ground, a 1 on a disc", async () => {
    await withPage("test/pages/islands.html", FROZEN, async (h) => {
      const disc = await patch(h, DISC);
      const bare = [...(await patch(h, GAP)), ...(await patch(h, PAST))];
      console.log(`LINEAR d1: disc ${JSON.stringify(disc[4]!.map((v) => +v.toFixed(4)))}, bare ${JSON.stringify(bare[4]!)}`);
      for (const px of bare) expect(px, "bare ground is transparent: rgb 0 and a 0").toEqual([0, 0, 0, 0]);
      for (const px of disc) {
        expect(px[3], "a disc is opaque: a 1").toBeCloseTo(1, 3);
        expect(Math.max(px[0]!, px[1]!, px[2]!), "a lit disc has light").toBeGreaterThan(0);
      }
    });
  });
});

describe("linear read: light over bare ground adds without alpha", () => {
  // burn.html with the torn burn's specks (the speck test's conditions in burn.test.ts: card, torn, no rim, t 4.5,
  // dark). The card is 0.53 x 0.9 short-side units about the centre; the specks live inside that box, so the read is the
  // card's box. The hole is where the sheet's coverage is 0 at the pixel's texel and its eight neighbours (the shade
  // pass samples the sheet bilinearly).
  const BOX = { x: Math.round(W / 2 - 0.265 * SIDE), y: Math.round(H / 2 - 0.45 * SIDE), w: Math.round(0.53 * SIDE), h: Math.round(0.9 * SIDE) };
  const hole = async (query: string) =>
    withPage(`test/pages/burn.html${query}`, { ...FROZEN, t: 4.5, dark: true }, async (h) => {
      const lin = await h.linear(BOX.x, BOX.y, BOX.w, BOX.h);
      const s = await h.hook<{ w: number; h: number; coverage: number[] }>(
        `(() => { const s = __paint.stats(); return { w: s.sheetW, h: s.sheetH, coverage: Array.from(__paint.sheetRegion(0, 0, innerWidth, innerHeight).coverage) }; })()`,
      );
      const cov = (tx: number, ty: number) => s.coverage[Math.min(s.h - 1, Math.max(0, ty)) * s.w + Math.min(s.w - 1, Math.max(0, tx))]!;
      let n = 0;
      let lit = 0;
      let alphaMax = 0;
      let rgbMax = 0;
      for (let y = 0; y < BOX.h; y++)
        for (let x = 0; x < BOX.w; x++) {
          const tx = Math.floor(((BOX.x + x + 0.5) * s.w) / W);
          const ty = Math.floor(((BOX.y + y + 0.5) * s.h) / H);
          let bare = true;
          for (let dy = -1; dy <= 1 && bare; dy++) for (let dx = -1; dx <= 1 && bare; dx++) bare = cov(tx + dx, ty + dy) === 0;
          if (!bare) continue;
          const p = (y * BOX.w + x) * 4;
          const rgb = Math.max(lin.data[p]!, lin.data[p + 1]!, lin.data[p + 2]!);
          n++;
          if (rgb > 0) lit++;
          rgbMax = Math.max(rgbMax, rgb);
          alphaMax = Math.max(alphaMax, lin.data[p + 3]!);
        }
      return { n, lit, alphaMax, rgbMax };
    });

  it("(d2) burn: an ember speck over the hole has rgb above 0 and a 0", async () => {
    const on = await hole("?card=1&torn=1&norim=1");
    const off = await hole("?card=1&torn=1&norim=1&nospecks=1");
    console.log(`LINEAR d2: hole ${on.n} px, ${on.lit} with light (largest ${on.rgbMax.toFixed(3)}), largest a ${on.alphaMax}; no specks: hole ${off.n} px, largest rgb ${off.rgbMax}, largest a ${off.alphaMax}`);
    expect(on.n, "the burn has a hole at t 4.5").toBeGreaterThan(1000);
    expect(on.lit, "no speck lights the hole").toBeGreaterThan(0);
    expect(on.alphaMax, "a speck over the hole adds alpha").toBe(0);
    expect(off.n).toBeGreaterThan(1000);
    expect(off.rgbMax, "with no specks the hole has light").toBe(0);
    expect(off.alphaMax).toBe(0);
  });
});

/** sRGB encode and the finish's shoulder (src/engine/finish.ts `srgbEncode`, `_shoulder`), on the CPU. */
const encode = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const KNEE = 0.8;
const shoulder = (c: number) => Math.min(c, KNEE) + (1 - KNEE) * (1 - Math.exp(-Math.max(c - KNEE, 0) / (1 - KNEE)));
/** RGBA16F keeps 11 significant bits: a value's rounding is at most 2^-11 of it. Its largest effect in 8-bit levels after the encode. */
const halfLevels = (c: number) => 255 * Math.abs(encode(shoulder(c * (1 + 2 ** -11))) - encode(shoulder(c)));

describe("linear read: a ground shadow composites to the display frame", () => {
  // shadow.html?bare=1&ground=1: a card 0.5 x 0.3 short-side units centred at q (-0.12, 0.06), raised 0.03, on bare
  // ground, under a key from the upper left (dir [-0.6, 0.55, 0.65]) that casts with `shadow.ground`. Its shadow falls
  // to the right of and below the card, about 0.03 * |dir.xy| / dir.z = 0.038 short-side units wide. Patches (5 x 5):
  // the card's centre; the ground 0.01 past the card's right edge (x 0.13) at its mid-height; the ground 0.01 below
  // its bottom edge (y -0.09) at its mid-width; the ground up and left of the card, on the light's side (no shadow);
  // the ground far to the lower right, past any shadow.
  const PATCHES: Record<string, [number, number]> = {
    card: [-0.12, 0.06],
    "shadow right": [0.14, 0.06],
    "shadow below": [-0.12, -0.1],
    "ground lit side": [-0.45, 0.3],
    "ground far": [0.6, -0.35],
  };
  const N = 5;

  it.each([false, true])("(d3) shadow.ground: the linear frame over the ground equals the display frame (dark=%s)", async (dark) => {
    await withPage("test/pages/shadow.html?bare=1&ground=1", { ...FROZEN, dark }, async (h) => {
      await h.hook("__paint.setGrain(0)");
      const shot: Rgba = await h.shot();
      const ground = parseCssColor(await h.hook<string>("getComputedStyle(document.body).backgroundColor"));
      let worst = 0;
      const alpha: Record<string, [number, number]> = {};
      const lines: string[] = [];
      for (const [name, q] of Object.entries(PATCHES)) {
        const px = await patch(h, q, N);
        const [cx, cy] = cssAt(q);
        let patchWorst = 0;
        let bare = 0;
        let above = false;
        px.forEach(([r, g, b, a], i) => {
          const x = cx - (N >> 1) + (i % N);
          const y = cy - (N >> 1) + Math.floor(i / N);
          const [lo, hi] = alpha[name] ?? [Infinity, -Infinity];
          alpha[name] = [Math.min(lo, a!), Math.max(hi, a!)];
          [r!, g!, b!].forEach((c, k) => {
            const over = c + (1 - a!) * ground[k]!;
            if (over > KNEE) above = true;
            const v = shot.data[(y * shot.w + x) * 4 + k]!;
            patchWorst = Math.max(patchWorst, Math.abs(255 * encode(shoulder(over)) - v) - halfLevels(over));
            // Reported only: the same comparison with no shoulder (the display frame's linear value by the inverse
            // encode alone), which is unfair above the knee.
            bare = Math.max(bare, Math.abs(255 * encode(Math.min(over, 1)) - v));
          });
        });
        worst = Math.max(worst, patchWorst);
        lines.push(`${name} ${patchWorst.toFixed(3)}${above ? ` (above the knee; ${bare.toFixed(2)} with no shoulder)` : ""}`);
      }
      console.log(`LINEAR d3 dark=${dark}: worst |display - finish(over)| in 8-bit levels, less the half-float rounding: ${lines.join(", ")}; a (least, largest) ${JSON.stringify(Object.fromEntries(Object.entries(alpha).map(([k, v]) => [k, v.map((x) => +x.toFixed(3))])))}`);
      // Each patch's alpha by where it sits: the card is opaque; both shadow patches lie inside the shadow, so every
      // pixel there takes light (a above 0); the ground on the light's side and far away keeps all of it (kept equals
      // whole, so a is exactly 0).
      expect(alpha.card![0], "the card is opaque").toBeCloseTo(1, 3);
      for (const name of ["shadow right", "shadow below"]) expect(alpha[name]![0], `the key casts no shadow at "${name}"`).toBeGreaterThan(0);
      for (const name of ["ground lit side", "ground far"]) expect(alpha[name]![1], `"${name}" has alpha`).toBe(0);
      expect(worst).toBeLessThanOrEqual(1);
    });
  });
});

describe("linear read: the halftone screen keeps alpha premultiplied", () => {
  // islands.html?screen=1: the discs under the finish's halftone screen (bed at ramp 0.5). Each disc's rim is
  // anti-aliased, so coverage runs between 0 and 1 there. The same page is read twice, screen on and screen off
  // (setScreen), so per pixel the screen-off read is a * lit (the lit colour times coverage). The screen prints each
  // cell as a dot of the lit colour on the bed, so premultiplied by coverage a screened pixel is at most
  // max(a * bed, a * lit) per channel. The bed's colour is not read directly: it shows between the dots on the
  // fully covered pixels (a 1), so the largest channel there is at least the bed's. The bound per channel is
  // max(a * full, screen-off). Its slack is the RGBA16F rounding only (11 significant bits on each of the two reads and
  // on a: under 2^-9 of the value). Bare ground (a 0) has rgb 0 (no light is emitted on this page).
  const SLACK = 2 ** -9;
  it("(d4) islands with the halftone screen: rgb within a times the screened colour at the discs' edges", async () => {
    await withPage("test/pages/islands.html?screen=1", FROZEN, async (h) => {
      expect(await h.hook<boolean>("__paint.screen()"), "the page draws its screen").toBe(true);
      const on = await h.linear(0, 0, W, H);
      await h.hook("__paint.setScreen(false)");
      const off = await h.linear(0, 0, W, H);
      const full = [0, 0, 0];
      for (let p = 0; p < on.data.length; p += 4) if (on.data[p + 3]! >= 1) for (let k = 0; k < 3; k++) full[k] = Math.max(full[k]!, on.data[p + k]!);
      let edge = 0;
      let bare = 0;
      let over = 0;
      let worst = 0;
      let bareRgb = 0;
      for (let p = 0; p < on.data.length; p += 4) {
        const a = on.data[p + 3]!;
        if (a <= 0) {
          bare++;
          bareRgb = Math.max(bareRgb, on.data[p]!, on.data[p + 1]!, on.data[p + 2]!);
          continue;
        }
        if (a >= 1) continue;
        edge++;
        let bad = false;
        for (let k = 0; k < 3; k++) {
          const bound = Math.max(a * full[k]!, off.data[p + k]!) * (1 + SLACK);
          worst = Math.max(worst, on.data[p + k]! / Math.max(bound, 1e-9));
          if (on.data[p + k]! > bound) bad = true;
        }
        if (bad) over++;
      }
      console.log(`LINEAR d4: ${edge} edge px (0 < a < 1), ${over} over the bound (largest rgb / bound ${worst.toFixed(3)}); ${bare} bare px, largest rgb ${bareRgb}; full-coverage largest ${JSON.stringify(full.map((v) => +v.toFixed(4)))}`);
      expect(edge, "the discs have coverage edges").toBeGreaterThan(100);
      expect(bare, "the page has bare ground").toBeGreaterThan(1000);
      expect(Math.max(...full), "the discs are lit").toBeGreaterThan(0);
      expect(over, "edge pixels whose rgb is over a times the screened colour").toBe(0);
      expect(bareRgb, "bare ground with no light emitted has rgb 0").toBe(0);
    });
  });
});

describe("linear read: no float render targets", () => {
  it("(e) with ?nofloat=1 the linear read throws its named error", async () => {
    await withPage("test/pages/islands.html?nofloat=1", FROZEN, async (h) => {
      await expect(h.linear(0, 0, 4, 4)).rejects.toThrow(NEEDS_FLOAT);
      h.warnings.length = 0;
    });
  });

  it("(e) an incomplete float target throws its named error, and the next read works", async () => {
    await withPage("test/pages/islands.html", FROZEN, async (h) => {
      // The float target cannot be made incomplete from a page, so the status the engine checks is replaced for one
      // read: WebGL2's checkFramebufferStatus answers FRAMEBUFFER_INCOMPLETE_ATTACHMENT, then is put back.
      await h.hook(
        `(() => { const p = WebGL2RenderingContext.prototype; window.__cfs = p.checkFramebufferStatus; p.checkFramebufferStatus = function () { return this.FRAMEBUFFER_INCOMPLETE_ATTACHMENT; }; })()`,
      );
      await expect(h.linear(0, 0, 4, 4)).rejects.toThrow(TARGET_INCOMPLETE);
      await h.hook(`WebGL2RenderingContext.prototype.checkFramebufferStatus = window.__cfs`);
      const disc = await patch(h, [0, 0]);
      for (const px of disc) expect(px[3], "after the refused read a disc reads opaque again").toBeCloseTo(1, 3);
    });
  });

  it("(e) the 2D fallback's linear read throws the same error", async () => {
    await withPage("test/pages/islands.html", { ...FROZEN, webgl: false }, async (h) => {
      expect(await h.hook<boolean>("__paint.stats().webgl")).toBe(false);
      await expect(h.linear(0, 0, 4, 4)).rejects.toThrow(NEEDS_FLOAT);
    });
  });
});
