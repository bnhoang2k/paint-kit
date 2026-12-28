/** The key a packed array's marker carries. */
export declare const PACKED_KEY = "__pkPacked";
/** Numbers as bytes in base64, and the typed array the bytes are. */
export type PackedNumbers = {
    kind: "u8" | "f16" | "f32" | "f64";
    b: string;
};
/** One packed array: its kind, its length, its tuple size (0 for a flat array) and its bytes in base64. */
export type PackedMarker = {
    [PACKED_KEY]: PackedNumbers["kind"];
    n: number;
    k: number;
    b: string;
};
/** The page side for one typed array: its bytes in the narrowest kind that holds every value. Self-contained, as `packResult` is. */
export declare function packNumbers(a: Uint8Array | Uint8ClampedArray | Float32Array | Float64Array): PackedNumbers;
/** Node side: the typed array `packNumbers` packed. */
export declare function unpackNumbers({ kind, b }: PackedNumbers): Uint8Array | Float16Array | Float32Array | Float64Array;
/**
 * The page side. Self-contained (it is sent to the page as its source text), so it uses no name from this module.
 * `min` is the shortest array worth packing; `numbers` is `packNumbers`, which the page is given beside it.
 */
export declare function packResult(v: unknown, min: number, numbers?: typeof packNumbers): unknown;
/** Node side: rebuilds each packed array in a (fresh) Playwright result as the plain array the page held. */
export declare function unpackResult<T>(v: unknown): T;
/** The shortest array `hookPacked` packs: shorter ones cost little either way. */
export declare const PACK_MIN = 1024;
/** The page expression `hookPacked` evaluates: `expr`, then its result (awaited when it is a promise) packed. */
export declare function packedExpr(expr: string, min?: number): string;
