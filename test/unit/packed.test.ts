// `hookPacked`'s transfer (src/checks/packed.ts), run in Node: what the page packs, Node unpacks to the same plain
// arrays, every value equal by Object.is. The page test test/pages/hook-packed.test.ts proves the same against plain
// `page.evaluate` on a real sheet grid.
import { describe, expect, it } from "vitest";
import { PACKED_KEY, packResult, unpackResult } from "../../src/checks/packed.ts";

/** The result after the trip: packed, cloned as Playwright carries a plain value (keeping -0 and NaN), and unpacked. */
const trip = <T>(v: T, min = 8): T => unpackResult<T>(structuredClone(packResult(v, min)));

/** Deep equality with Object.is at every number, and plain arrays where the input had them. */
function same(a: unknown, b: unknown, at = "$"): void {
  if (typeof a === "number") {
    if (!Object.is(a, b)) throw new Error(`${at}: ${String(a)} != ${String(b)}`);
    return;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || Object.getPrototypeOf(b) !== Array.prototype) throw new Error(`${at}: not a plain array`);
    if (a.length !== b.length) throw new Error(`${at}: length ${a.length} != ${b.length}`);
    for (let i = 0; i < a.length; i++) same(a[i], b[i], `${at}[${i}]`);
    return;
  }
  if (a !== null && typeof a === "object") {
    expect(Object.keys(b as object)).toEqual(Object.keys(a));
    for (const k of Object.keys(a)) same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
    return;
  }
  expect(b).toBe(a);
}

const ramp = <T = number>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

describe("hookPacked transfer", () => {
  it("keeps every value of each kind: 8-bit integers, float32 values and float64 values, with -0, NaN and the infinities", () => {
    const v = {
      slot: ramp(64, (i) => i % 7),
      negSlot: ramp(64, (i) => (i % 7) - 1),
      height: ramp(64, (i) => Math.fround(i * 0.37)),
      param: ramp(64, (i) => i / 3),
      odd: ramp(64, (i) => [-0, NaN, Infinity, -Infinity, 0, 1e-310, Number.MAX_VALUE, 0.1][i % 8]!),
      zeroes: ramp(64, (i) => (i % 2 ? 0 : -0)),
      w: 8,
      label: "grid",
    };
    same(v, trip(v));
  });

  it("packs each long all-number array into its narrowest exact kind", () => {
    const p = packResult({ a: ramp(64, (i) => i), b: ramp(64, (i) => i - 1), c: ramp(64, (i) => i / 3), d: ramp(64, () => -0), e: ramp(64, (i) => Math.fround(i / 3)) }, 8) as Record<string, Record<string, unknown>>;
    expect(["a", "b", "c", "d", "e"].map((k) => p[k]![PACKED_KEY])).toEqual(["u8", "f16", "f64", "f16", "f32"]);
  });

  it("packs arrays of equal-length number tuples (dir's pairs) and gives back plain tuples", () => {
    const dir = ramp<[number, number]>(40, (i) => [i % 3 ? -0 : i / 7, i % 5 ? NaN : -i]);
    const p = packResult({ dir }, 8) as { dir: Record<string, unknown> };
    expect(p.dir[PACKED_KEY]).toBe("f64");
    expect(p.dir.k).toBe(2);
    same({ dir }, trip({ dir }));
  });

  it("leaves short, mixed and holey arrays, nested objects and non-plain values as Playwright would send them", () => {
    const v = {
      short: [1, -0, NaN],
      mixed: ramp<number | string>(20, (i) => (i === 7 ? "x" : i)),
      ragged: ramp<number[]>(20, (i) => (i === 3 ? [1] : [1, 2])),
      nested: [{ a: ramp(20, (i) => i * 0.5) }, [ramp(20, (i) => -i)]],
      text: "t",
      flag: true,
      none: null,
    };
    const p = packResult(v, 8) as Record<string, unknown>;
    expect(p.short).toEqual([1, -0, NaN]);
    expect(Array.isArray(p.mixed)).toBe(true);
    expect(Array.isArray(p.ragged)).toBe(true);
    same(v, trip(v));
  });

  it("packs a bare top-level array, and keeps the input it walked untouched", () => {
    const a = ramp(32, (i) => i / 9);
    const copy = a.slice();
    same(a, trip(a));
    same(copy, a);
  });

  it("fails the comparison when a packed array loses a value (the planted fault: float32 kept for a float64 value)", () => {
    const v = { c: ramp(64, (i) => i / 3) };
    const p = packResult(v, 8) as { c: Record<string, unknown> };
    const narrowed = Float32Array.from(v.c);
    const bad = unpackResult<typeof v>({ c: { ...p.c, [PACKED_KEY]: "f32", b: Buffer.from(narrowed.buffer).toString("base64") } });
    expect(() => same(v, bad)).toThrow();
  });
});
