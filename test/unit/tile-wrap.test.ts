// A lattice index is wrapped by `pkWrap` (glsl/noise.ts), never by a bare `mod`: a driver that works out x / y as
// x * (1 / y) gives n, not 0, from `mod(n, n)` for some whole n, and the first thread, pore or leaf of a repeat then
// takes the last one's number. The parity `mod(id, 2.0)` is safe, as 1 / 2 is exact.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../src/checks/root.ts";
import { WEAVE_LOOK, weaveGlsl } from "../../src/engine/fields/weave.ts";

const FIELDS = path.join(REPO_ROOT, "src/engine/fields");
/** The `mod(` calls of a text that are neither the parity nor `pkWrap`'s own. */
const bareMods = (text: string) => text.match(/\bmod\((?!\w+, 2\.0\))/g) ?? [];

describe("a tile field's lattice index", () => {
  it("is wrapped by pkWrap in every field", () => {
    for (const f of readdirSync(FIELDS).filter((n) => n.endsWith(".ts"))) expect(bareMods(readFileSync(path.join(FIELDS, f), "utf8")), f).toEqual([]);
  });
  it("a bare mod is caught (planted fault), the parity is not", () => {
    expect(bareMods("  float k = mod(id, 47.0);")).toHaveLength(1);
    expect(bareMods("  float sgn = mod(id, 2.0) * 2.0 - 1.0;")).toEqual([]);
    expect(bareMods("  float sgn = mod(id, 2.0) * 2.0 - mod(ia, n);")).toHaveLength(1);
  });
});

describe("the fine yarn at another thread count", () => {
  const numbers = (threads: number) => {
    const g = weaveGlsl({ threads });
    const at = (re: RegExp) => Number(re.exec(g)![1]);
    return { height: at(/float h = ([\d.]+) \* max\(warp/), tilt: at(/\* f \+ ([\d.]+) \* b \+ r/), slubs: at(/pkTileNoise\(vec2\(b \* ([\d.]+)/), ridge: at(/uDetail \* ([\d.]+) \* prof/) };
  };
  it("is WEAVE_LOOK's own at 64 threads", () => {
    expect(numbers(64)).toEqual({ height: WEAVE_LOOK.threadHeight, tilt: WEAVE_LOOK.striationTilt, slubs: WEAVE_LOOK.slubCells, ridge: WEAVE_LOOK.striationHeight / WEAVE_LOOK.threadHeight });
  });
  it("keeps its shape: height, twist and slubs follow the thread's width", () => {
    const [a, b] = [numbers(64), numbers(128)];
    expect(b.height).toBeCloseTo(a.height / 2, 12);
    expect(b.tilt).toBe(a.tilt * 2);
    expect(b.slubs).toBe(a.slubs * 2);
    expect(b.ridge).toBeCloseTo(a.ridge, 12);
  });
});
