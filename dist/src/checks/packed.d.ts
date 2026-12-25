/** The key a packed array's marker carries. */
export declare const PACKED_KEY = "__pkPacked";
/** One packed array: its kind, its length, its tuple size (0 for a flat array) and its bytes in base64. */
export type PackedMarker = {
    [PACKED_KEY]: "u8" | "f32" | "f64";
    n: number;
    k: number;
    b: string;
};
/**
 * The page side. Self-contained (it is sent to the page as its source text), so it uses no name from this module.
 * `min` is the shortest array worth packing.
 */
export declare function packResult(v: unknown, min: number): unknown;
/** Node side: rebuilds each packed array in a (fresh) Playwright result as the plain array the page held. */
export declare function unpackResult<T>(v: unknown): T;
/** The shortest array `hookPacked` packs: shorter ones cost little either way. */
export declare const PACK_MIN = 1024;
/** The page expression `hookPacked` evaluates: `expr`, then its result (awaited when it is a promise) packed. */
export declare function packedExpr(expr: string, min?: number): string;
