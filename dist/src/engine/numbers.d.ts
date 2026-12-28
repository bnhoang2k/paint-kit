import type { Uniforms } from "./types.ts";
type Part = {
    id: string;
    props?: Record<string, unknown>;
    uniforms?: Uniforms;
};
/**
 * Throws on an option that is NaN, and on a uniform that is not finite (an option left out or misspelt becomes one). GLSL
 * leaves such a number undefined: each GPU draws something else, and nothing reports it.
 */
export declare function checkNumbers(kind: "material" | "light" | "field", { id, props, uniforms }: Part): void;
export {};
