// Which parts of a page came from the kit. Each public factory (`fields.*`, `materials.*`, `lights.*`, wrapped in
// index.ts) marks the object it returns with its own name, such as "materials.paper". A part the page wrote itself,
// or built by spreading a kit part into a new object, carries no mark: `__paint.parts()` reports it as custom, the
// gate prints it, and the relight check applies a custom material's laws to it. Not exported to pages.

const MADE = new WeakMap<object, string>();

/** `f`, with every object it returns marked as made by the kit factory `name`. */
export function made<A extends unknown[], R extends object>(name: string, f: (...a: A) => R): (...a: A) => R {
  return (...a: A) => {
    const part = f(...a);
    MADE.set(part, name);
    return part;
  };
}

/** The kit factory that made `part`, or null for a part the page wrote itself. */
export const madeBy = (part: object): string | null => MADE.get(part) ?? null;

/** Gives `to` the mark `from` has: a kit light rebuilt with other props (the hook's setLight) is still the kit's. */
export function sameMaker<T extends object>(from: object, to: T): T {
  const name = MADE.get(from);
  if (name !== undefined) MADE.set(to, name);
  return to;
}
