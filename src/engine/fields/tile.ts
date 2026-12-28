// What the fields that repeat across a tile share: whole counts, numbers written into GLSL, and the seed's offsets.

/** `whole(name, x)` for one field: gives `x`, or throws naming the field when it is not a whole number, as a lattice count that must divide into the tile has to be. */
export const wholeFor = (field: string) => (name: string, x: number): number => {
  if (!Number.isInteger(x)) throw new RangeError(`${field}: ${name} must be a whole number so the field tiles, got ${x}`);
  return x;
};

/** A GLSL float literal: always has a decimal point (a whole value would otherwise read as an int), never an exponent. */
export function glFloat(x: number): string {
  if (!Number.isFinite(x)) throw new RangeError(`paint-kit: ${x} is not a GLSL float`);
  const s = String(x);
  if (/e/i.test(s)) return x.toFixed(10).replace(/0+$/, "").replace(/\.$/, ".0");
  return s.includes(".") ? s : `${s}.0`;
}

/** The first line of a tile field's body: `seed`, the offset its seeded noises take. */
export const TILE_SEED = "  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets";
