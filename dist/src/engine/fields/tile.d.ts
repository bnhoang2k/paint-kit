/** `whole(name, x)` for one field: gives `x`, or throws naming the field when it is not a whole number, as a lattice count that must divide into the tile has to be. */
export declare const wholeFor: (field: string) => (name: string, x: number) => number;
/** A GLSL float literal: always has a decimal point (a whole value would otherwise read as an int), never an exponent. */
export declare function glFloat(x: number): string;
/** The first line of a tile field's body: `seed`, the offset its seeded noises take. */
export declare const TILE_SEED = "  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets";
