/** `f`, with every object it returns marked as made by the kit factory `name`. */
export declare function made<A extends unknown[], R extends object>(name: string, f: (...a: A) => R): (...a: A) => R;
/** The kit factory that made `part`, or null for a part the page wrote itself. */
export declare const madeBy: (part: object) => string | null;
/** Gives `to` the mark `from` has: a kit light rebuilt with other props (the hook's setLight) is still the kit's. */
export declare function sameMaker<T extends object>(from: object, to: T): T;
