// Packed transfer of big hook results (`PageHandle.hookPacked`).
//
// Playwright returns a `page.evaluate` result value by value: a full-view `__paint.sheetRegion` grid (five arrays of
// 576,000 to 1.3 million numbers) took 11 to 50 s that way, against about 25 ms of work in the page. `packResult`
// runs in the page: it walks the result through plain arrays and plain objects and swaps each long all-number array
// (or array of equal-length number tuples, such as `dir`'s [x, y] pairs) for a marker holding its bytes in base64.
// `unpackResult` runs in Node and puts each marker back as the same plain array. The bytes are the narrowest typed
// array that holds every value exactly (Uint8 for 0..255 integers, then Float32, then Float64), so each value comes
// back the same by `Object.is`: -0, NaN and the infinities included. Everything else (short arrays, mixed arrays,
// typed arrays, class instances, strings) is left for Playwright's own transport, as `hook` sends it.

/** The key a packed array's marker carries. */
export const PACKED_KEY = "__pkPacked";

/** One packed array: its kind, its length, its tuple size (0 for a flat array) and its bytes in base64. */
export type PackedMarker = { [PACKED_KEY]: "u8" | "f32" | "f64"; n: number; k: number; b: string };

/**
 * The page side. Self-contained (it is sent to the page as its source text), so it uses no name from this module.
 * `min` is the shortest array worth packing.
 */
export function packResult(v: unknown, min: number): unknown {
  const KEY = "__pkPacked";
  const plainObject = (o: object) => {
    const p = Object.getPrototypeOf(o);
    return p === Object.prototype || p === null;
  };
  const plainArray = (a: unknown): a is unknown[] => Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype;
  // The tuple size when every element is a plain array of the same length (1 to 4) of numbers; 0 when every element
  // is a number; -1 otherwise.
  const shape = (a: unknown[]): number => {
    if (typeof a[0] === "number") {
      for (let i = 0; i < a.length; i++) if (typeof a[i] !== "number") return -1;
      return 0;
    }
    if (!plainArray(a[0])) return -1;
    const k = a[0].length;
    if (k < 1 || k > 4) return -1;
    for (let i = 0; i < a.length; i++) {
      const t = a[i];
      if (!plainArray(t) || t.length !== k) return -1;
      for (let j = 0; j < k; j++) if (typeof t[j] !== "number") return -1;
    }
    return k;
  };
  const b64 = (u8: Uint8Array) => {
    let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const pack = (a: unknown[], k: number) => {
    const n = a.length;
    const flat = new Float64Array(k === 0 ? n : n * k);
    if (k === 0) for (let i = 0; i < n; i++) flat[i] = a[i] as number;
    else for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) flat[i * k + j] = (a[i] as number[])[j]!;
    let u8 = true;
    let f32 = true;
    for (let i = 0; i < flat.length && (u8 || f32); i++) {
      const x = flat[i]!;
      if (u8 && !(x >= 0 && x <= 255 && Math.floor(x) === x && !Object.is(x, -0))) u8 = false;
      if (f32 && !(Object.is(Math.fround(x), x) || x !== x)) f32 = false;
    }
    const kind = u8 ? "u8" : f32 ? "f32" : "f64";
    const bytes = u8 ? Uint8Array.from(flat) : f32 ? new Uint8Array(Float32Array.from(flat).buffer) : new Uint8Array(flat.buffer);
    return { [KEY]: kind, n, k, b: b64(bytes) };
  };
  const seen = new Set<object>();
  const walk = (x: unknown): unknown => {
    if (plainArray(x)) {
      if (x.length >= min) {
        const k = shape(x);
        if (k >= 0) return pack(x, k);
      }
      if (seen.has(x)) return x;
      seen.add(x);
      const out: unknown[] = new Array(x.length);
      for (let i = 0; i < x.length; i++) out[i] = walk(x[i]);
      return out;
    }
    if (x !== null && typeof x === "object" && plainObject(x)) {
      if (seen.has(x)) return x;
      seen.add(x);
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(x)) out[key] = walk((x as Record<string, unknown>)[key]);
      return out;
    }
    return x;
  };
  return walk(v);
}

const isMarker = (o: object): o is PackedMarker => PACKED_KEY in o && typeof (o as PackedMarker).b === "string";

/** Node side: rebuilds each packed array in a (fresh) Playwright result as the plain array the page held. */
export function unpackResult<T>(v: unknown): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) x[i] = walk(x[i]);
      return x;
    }
    if (x !== null && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
      if (isMarker(x)) return unpackArray(x);
      const o = x as Record<string, unknown>;
      for (const key of Object.keys(o)) o[key] = walk(o[key]);
      return o;
    }
    return x;
  };
  return walk(v) as T;
}

function unpackArray(m: PackedMarker): number[] | number[][] {
  const buf = Buffer.from(m.b, "base64");
  const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const flat = m[PACKED_KEY] === "u8" ? new Uint8Array(bytes) : m[PACKED_KEY] === "f32" ? new Float32Array(bytes) : new Float64Array(bytes);
  if (m.k === 0) return Array.from(flat);
  const out: number[][] = new Array(m.n);
  for (let i = 0; i < m.n; i++) {
    const t: number[] = new Array(m.k);
    for (let j = 0; j < m.k; j++) t[j] = flat[i * m.k + j]!;
    out[i] = t;
  }
  return out;
}

/** The shortest array `hookPacked` packs: shorter ones cost little either way. */
export const PACK_MIN = 1024;

/** The page expression `hookPacked` evaluates: `expr`, then its result (awaited when it is a promise) packed. */
export function packedExpr(expr: string, min = PACK_MIN): string {
  return `(() => { const pk = (v) => (${packResult.toString()})(v, ${min}); const v = (${expr}); return v !== null && typeof v === "object" && typeof v.then === "function" ? v.then(pk) : pk(v); })()`;
}
