// Packed transfer of big hook results (`PageHandle.hookPacked`).
//
// Playwright returns a `page.evaluate` result value by value: a full-view `__paint.sheetRegion` grid (five arrays of
// 576,000 to 1.3 million numbers) took 11 to 50 s that way, against about 25 ms of work in the page. `packResult`
// runs in the page: it walks the result through plain arrays and plain objects and swaps each long all-number array
// (or array of equal-length number tuples, such as `dir`'s [x, y] pairs) for a marker holding its bytes in base64.
// `unpackResult` runs in Node and puts each marker back as the same plain array. The bytes are the narrowest typed
// array that holds every value exactly (Uint8 for 0..255 integers, then Float16, Float32 and Float64), so each value comes
// back the same by `Object.is`: -0, NaN and the infinities included. Everything else (short arrays, mixed arrays,
// typed arrays, class instances, strings) is left for Playwright's own transport, as `hook` sends it.
//
// Sending is what a big read costs, so the narrowest kind and the browser's own base64 matter: a 960 x 600 linear frame
// (2.3 million numbers, every one a half float, as its target stores them) took 0.52 s to encode as Float32 with `btoa` and
// send, and takes 0.15 s as Float16 with `toBase64`.
/** The key a packed array's marker carries. */
export const PACKED_KEY = "__pkPacked";
/** The page side for one typed array: its bytes in the narrowest kind that holds every value. Self-contained, as `packResult` is. */
export function packNumbers(a) {
    // `toBase64` is newer than the TypeScript library the kit builds against; the kit's Chromium has it.
    const b64 = (t) => new Uint8Array(t.buffer, t.byteOffset, t.byteLength).toBase64();
    if (!(a instanceof Float32Array || a instanceof Float64Array))
        return { kind: "u8", b: b64(a) };
    let u8 = true;
    for (let i = 0; i < a.length && u8; i++) {
        const x = a[i];
        u8 = x >= 0 && x <= 255 && Math.floor(x) === x && !Object.is(x, -0);
    }
    if (u8)
        return { kind: "u8", b: b64(Uint8Array.from(a)) };
    const holds = (t) => {
        for (let i = 0; i < a.length; i++)
            if (!Object.is(t[i], a[i]))
                return false;
        return true;
    };
    const f16 = new Float16Array(a);
    if (holds(f16))
        return { kind: "f16", b: b64(f16) };
    if (a instanceof Float32Array)
        return { kind: "f32", b: b64(a) };
    const f32 = new Float32Array(a);
    return holds(f32) ? { kind: "f32", b: b64(f32) } : { kind: "f64", b: b64(a) };
}
/** Node side: the typed array `packNumbers` packed. */
export function unpackNumbers({ kind, b }) {
    // A copy with a buffer of its own: a pooled Buffer may start at any byte, and a Float32Array may not.
    const bytes = new Uint8Array(Buffer.from(b, "base64"));
    if (kind === "u8")
        return bytes;
    return new { f16: Float16Array, f32: Float32Array, f64: Float64Array }[kind](bytes.buffer);
}
/**
 * The page side. Self-contained (it is sent to the page as its source text), so it uses no name from this module.
 * `min` is the shortest array worth packing; `numbers` is `packNumbers`, which the page is given beside it.
 */
export function packResult(v, min, numbers = packNumbers) {
    const KEY = "__pkPacked";
    const plainObject = (o) => {
        const p = Object.getPrototypeOf(o);
        return p === Object.prototype || p === null;
    };
    const plainArray = (a) => Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype;
    // The tuple size when every element is a plain array of the same length (1 to 4) of numbers; 0 when every element
    // is a number; -1 otherwise.
    const shape = (a) => {
        if (typeof a[0] === "number") {
            for (let i = 0; i < a.length; i++)
                if (typeof a[i] !== "number")
                    return -1;
            return 0;
        }
        if (!plainArray(a[0]))
            return -1;
        const k = a[0].length;
        if (k < 1 || k > 4)
            return -1;
        for (let i = 0; i < a.length; i++) {
            const t = a[i];
            if (!plainArray(t) || t.length !== k)
                return -1;
            for (let j = 0; j < k; j++)
                if (typeof t[j] !== "number")
                    return -1;
        }
        return k;
    };
    const pack = (a, k) => {
        const n = a.length;
        const flat = new Float64Array(k === 0 ? n : n * k);
        if (k === 0)
            for (let i = 0; i < n; i++)
                flat[i] = a[i];
        else
            for (let i = 0; i < n; i++)
                for (let j = 0; j < k; j++)
                    flat[i * k + j] = a[i][j];
        const { kind, b } = numbers(flat);
        return { [KEY]: kind, n, k, b };
    };
    const seen = new Set();
    const walk = (x) => {
        if (plainArray(x)) {
            if (x.length >= min) {
                const k = shape(x);
                if (k >= 0)
                    return pack(x, k);
            }
            if (seen.has(x))
                return x;
            seen.add(x);
            const out = new Array(x.length);
            for (let i = 0; i < x.length; i++)
                out[i] = walk(x[i]);
            return out;
        }
        if (x !== null && typeof x === "object" && plainObject(x)) {
            if (seen.has(x))
                return x;
            seen.add(x);
            const out = {};
            for (const key of Object.keys(x))
                out[key] = walk(x[key]);
            return out;
        }
        return x;
    };
    return walk(v);
}
const isMarker = (o) => PACKED_KEY in o && typeof o.b === "string";
/** Node side: rebuilds each packed array in a (fresh) Playwright result as the plain array the page held. */
export function unpackResult(v) {
    const walk = (x) => {
        if (Array.isArray(x)) {
            for (let i = 0; i < x.length; i++)
                x[i] = walk(x[i]);
            return x;
        }
        if (x !== null && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
            if (isMarker(x))
                return unpackArray(x);
            const o = x;
            for (const key of Object.keys(o))
                o[key] = walk(o[key]);
            return o;
        }
        return x;
    };
    return walk(v);
}
function unpackArray(m) {
    const flat = unpackNumbers({ kind: m[PACKED_KEY], b: m.b });
    if (m.k === 0)
        return Array.from(flat);
    const out = new Array(m.n);
    for (let i = 0; i < m.n; i++) {
        const t = new Array(m.k);
        for (let j = 0; j < m.k; j++)
            t[j] = flat[i * m.k + j];
        out[i] = t;
    }
    return out;
}
/** The shortest array `hookPacked` packs: shorter ones cost little either way. */
export const PACK_MIN = 1024;
/** The page expression `hookPacked` evaluates: `expr`, then its result (awaited when it is a promise) packed. */
export function packedExpr(expr, min = PACK_MIN) {
    return `(() => { const pk = (v) => (${packResult.toString()})(v, ${min}, ${packNumbers.toString()}); const v = (${expr}); return v !== null && typeof v === "object" && typeof v.then === "function" ? v.then(pk) : pk(v); })()`;
}
