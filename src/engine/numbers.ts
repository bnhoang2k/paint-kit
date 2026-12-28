// The numbers a page passes, checked in one place: the options every part of a paint was made with (`props`) and what it
// hands the shader (`uniforms`), so a part a page writes itself is held to the same rule as the kit's.
import type { Uniforms } from "./types.ts";

type Part = { id: string; props?: Record<string, unknown>; uniforms?: Uniforms };

/** The path of the first number in `o` that is not one, or null. Walks lists and plain objects: a picture or a function has none. */
function firstNaN(o: unknown, at = ""): string | null {
  if (typeof o === "number") return Number.isNaN(o) ? at : null;
  if (!Array.isArray(o) && !(o && Object.getPrototypeOf(o) === Object.prototype)) return null;
  for (const [k, v] of Object.entries(o)) {
    const bad = firstNaN(v, at ? `${at}.${k}` : k);
    if (bad !== null) return bad;
  }
  return null;
}

/** A uniform's numbers: one, a list, or the typed array a page's own material may hand over (GL takes it as a list). Null for anything else. */
const numbersOf = (v: unknown): ArrayLike<unknown> | null =>
  typeof v === "number" ? [v] : Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView)) ? (v as ArrayLike<unknown>) : null;

/**
 * Throws on an option that is NaN, and on a uniform that is not finite (an option left out or misspelt becomes one). GLSL
 * leaves such a number undefined: each GPU draws something else, and nothing reports it.
 */
export function checkNumbers(kind: "material" | "light" | "field", { id, props = {}, uniforms = {} }: Part): void {
  const option = firstNaN(props);
  if (option !== null) throw new RangeError(`paint-kit: the ${id} ${kind}'s ${option} is NaN, not a number`);
  for (const [name, v] of Object.entries(uniforms)) {
    const numbers = numbersOf(v);
    if (numbers && Array.from(numbers).every((n) => Number.isFinite(n))) continue;
    throw new RangeError(`paint-kit: the ${id} ${kind}'s "${name}" is ${String(v)}: one of its options is missing or is not a number. It was given ${Object.keys(props).join(", ") || "no options"}`);
  }
}
