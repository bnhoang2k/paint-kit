import type { Deferred } from "./gl.ts";
/** Runs `step` in a task of its own when every step before it is done. */
export declare function inTurn<T>(step: () => T | Promise<T>): Promise<T>;
/** Has the worker build `d`, unless it did before. Resolves in any case: with no worker, the page's own build does all of it. */
export declare function buildBeside(d: Deferred): Promise<void>;
