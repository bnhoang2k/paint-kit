// The export check's pure parts (src/checks/export.ts): the seam measure, the frame distance, the key drift and the verdict.
import { describe, expect, it } from "vitest";
import { checkPictureSize, exportVerdict, frameDistance, maxAbsDiff, periodicityOf, worstTenth, type ExportReading } from "../../src/checks/export.ts";

const LIM = { meanDE: 1, worstTenthDE: 2, keyDrift: 2, seam: { color: 4, normal: 1, rough: 1 } };

describe("periodicityOf", () => {
  // `a` is a picture, `b` the same picture drawn with its domain shifted by half a tile: b[x, y] = a[(x + n/2) % n, (y + n/2) % n].
  const n = 64;
  const grid = (f: (x: number, y: number) => number) => {
    const g = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.fill(f(x, y), (y * n + x) * 3, (y * n + x) * 3 + 3);
    return g;
  };
  const shifted = (f: (x: number, y: number) => number) => grid((x, y) => f((x + n / 2) % n, (y + n / 2) % n));
  // Sharp rings (a hard drop every 8 px) wobbling along y: high contrast, edges everywhere, whole periods per tile.
  const ring = (x: number, y: number) => ((x + Math.round(3 * Math.sin((2 * Math.PI * y) / n))) % 8 + 8) % 8 * 30;
  it("a periodic stripe reads 0, at any contrast", () => {
    for (const k of [1, 20]) {
      const f = (x: number) => k * ((x % 8) * 3);
      expect(periodicityOf(grid(f), shifted(f), n).level).toBe(0);
    }
    expect(periodicityOf(grid(ring), shifted(ring), n).level).toBe(0);
  });
  it("a stripe a quarter period off at the wrap reads well over 1 level", () => {
    // The shifted picture's pattern runs a quarter period (2 px of 8) ahead: what a ring count that is not whole does.
    const r = periodicityOf(grid(ring), grid((x, y) => ring(x + n / 2 + 2, y + n / 2)), n);
    expect(r.level).toBeGreaterThan(20);
  });
  it("a single bad edge column is caught, and named", () => {
    const f = (x: number) => (x % 8) * 3;
    const bad = shifted(f);
    for (let y = 0; y < n; y++) bad.fill(250, (y * n + 5) * 3, (y * n + 5) * 3 + 3); // column 5 of the shifted picture is wrong
    const r = periodicityOf(grid(f), bad, n);
    expect(r.axis).toBe("x");
    expect(r.at).toBe(5);
    expect(r.level).toBeGreaterThan(100);
    expect(r.level).toBeGreaterThan(LIM.seam.color);
  });
  it("a bad row is caught on the y axis", () => {
    const f = (x: number) => (x % 8) * 3;
    const bad = shifted(f);
    for (let x = 0; x < n; x++) bad.fill(250, (7 * n + x) * 3, (7 * n + x) * 3 + 3);
    const r = periodicityOf(grid(f), bad, n);
    expect(r.axis).toBe("y");
    expect(r.at).toBe(7);
  });
  it("a picture that does not repeat (a ramp) reads far over the limits", () => {
    // Drawn with the domain shifted, a ramp just continues past the tile's edge; it does not wrap.
    const f = (x: number) => (x / (n - 1)) * 250;
    expect(periodicityOf(grid(f), grid((x) => f(x + n / 2)), n).level).toBeGreaterThan(100);
  });
});

describe("frameDistance", () => {
  const frame = (v: number) => ({ w: 4, h: 4, data: new Uint8ClampedArray(Array.from({ length: 16 }, () => [v, v, v, 255]).flat()) });
  it("equal frames are 0 apart", () => expect(frameDistance(frame(100), frame(100)).mean).toBe(0));
  it("a frame is farther from a darker one than from a slightly darker one", () => {
    expect(frameDistance(frame(100), frame(40)).mean).toBeGreaterThan(frameDistance(frame(100), frame(95)).mean);
  });
  it("a border leaves out its pixels", () => expect(frameDistance(frame(100), frame(100), 1).px).toBe(4));
  it("frames of two sizes are refused", () => expect(() => frameDistance(frame(1), { w: 2, h: 2, data: new Uint8ClampedArray(16) })).toThrow(/differ in size/));
});

describe("maxAbsDiff and worstTenth", () => {
  it("reads the largest channel difference and ignores alpha", () => expect(maxAbsDiff([1, 2, 3, 0, 9, 9, 9, 255], [1, 4, 3, 255, 9, 9, 9, 0])).toBe(2));
  it("the worst tenth of ten values is the largest, of twenty the mean of the largest two", () => {
    expect(worstTenth([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(10);
    expect(worstTenth(Array.from({ length: 20 }, (_, i) => i + 1))).toBe(19.5);
  });
});

describe("exportVerdict", () => {
  const honest: ExportReading = {
    meanDE: 0.3, worstTenthDE: 0.6, keyDrift: 0, size: 64, border: 0, px: 4096, positions: 2,
    seams: [
      { name: "color", reading: { level: 1.5, axis: "x", at: 3 } },
      { name: "normal", reading: { level: 0.01, axis: "y", at: 9 } },
    ],
    relief: { status: "pass", line: "relief pass (x)", measured: {} },
    plain: null,
  };
  it("passes an honest reading", () => expect(exportVerdict(honest, LIM).status).toBe("pass"));
  it("is partial when the swatch has no key light to move: nothing showed that the colour picture holds no light", () => {
    const r = exportVerdict({ ...honest, keyDrift: null, positions: 1 }, LIM);
    expect(r.status).toBe("partial");
    expect(r.line).toContain("keyDrift not read (no key light to move)");
    expect(r.measured).not.toHaveProperty("keyDrift");
  });
  it.each<[string, Partial<ExportReading>]>([
    ["the relit swatch is off the live one", { meanDE: 1.5 }],
    ["the worst tenth of its pixels is off", { worstTenthDE: 3 }],
    ["the colour picture follows the light", { keyDrift: 20 }],
    ["the color picture has a seam: drawn shifted by half a tile it differs from itself rolled by half a tile by 40.000 levels (summed over R, G, B, the mean along y 12), over 4", { seams: [{ name: "color", reading: { level: 40, axis: "y", at: 12 } }] }],
    ["the normal picture has a seam: drawn shifted by half a tile it differs from itself rolled by half a tile by 30.000 levels", { seams: [{ name: "normal", reading: { level: 30, axis: "x", at: 5 } }] }],
    ["the relit swatch lost its relief", { relief: { status: "fail", line: "relief FAIL (flat)", measured: {} } }],
  ])("fails when %s", (why, change) => {
    const r = exportVerdict({ ...honest, ...change }, LIM);
    expect(r.status).toBe("fail");
    expect(r.line).toContain(why);
  });
  it("skips the seam when the tile does not repeat", () => {
    const none = exportVerdict({ ...honest, seams: null }, LIM);
    expect(none.status).toBe("pass");
    expect(none.line).toContain("seams not read");
  });
});

describe("checkPictureSize", () => {
  it("a square view up to 1024 px is read 1:1, and a larger one is scaled down with a border", () => {
    expect(checkPictureSize({ width: 640, height: 640 })).toMatchObject({ size: 640, dims: { width: 640, height: 640 }, border: 0 });
    expect(checkPictureSize({ width: 2000, height: 2000 })).toMatchObject({ size: 1024, border: 2 });
  });
  it("a tall view keeps its aspect: the pictures are the view's own width x height", () => {
    expect(checkPictureSize({ width: 500, height: 647 })).toMatchObject({ size: 500, dims: { width: 500, height: 647 }, border: 0 });
  });
  it("the cap is on the short side, as --size counts it: a letter at its shipped 1024 px short side is read 1:1", () => {
    // 1024 x 1325 is a US letter at the export's default --size; the long side passes 1024 and is still read 1:1.
    expect(checkPictureSize({ width: 1024, height: 1325 })).toMatchObject({ size: 1024, dims: { width: 1024, height: 1325 }, border: 0 });
    expect(checkPictureSize({ width: 1000, height: 1294 })).toMatchObject({ size: 1000, dims: { width: 1000, height: 1294 }, border: 0 });
    // A short side over the cap is scaled to it at the view's aspect, with a border.
    const big = checkPictureSize({ width: 1100, height: 1423 });
    expect(big.size).toBe(1024);
    expect(big.dims.width).toBe(1024);
    expect(big.dims.width / big.dims.height).toBeCloseTo(1100 / 1423, 3);
    expect(big.border).toBe(2);
  });
});
