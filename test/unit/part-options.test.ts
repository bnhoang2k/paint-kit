// What a material or a light does with an option no GPU could draw: it says so, by name, before anything is drawn.
import { describe, expect, it } from "vitest";
import { fields, lights, materials } from "../../src/engine/index.ts";
import { checkNumbers } from "../../src/engine/numbers.ts";
import type { Light, Material } from "../../src/engine/types.ts";

type Options = Record<string, unknown>;
const tone = (token: string) => ({ token, strength: 0.4 });
const PARTS: [string, "material" | "light", (o: any) => Material | Light, Options][] = [
  ["matte", "material", materials.matte, { tone: 0.5 }],
  ["paper", "material", materials.paper, { tone: 0.5, fibre: 1, translucency: 0.3, transmit: 0.4, varnish: 0.4 }],
  ["denim", "material", materials.denim, { tone: 0.5, wear: 0.4 }],
  ["sheen", "material", materials.sheen, { tone: 0.5, roughness: 0.3, anisotropy: 0.4 }],
  ["glass", "material", materials.glass, { tone: 0.5, frost: 0.02, transmit: 0.9, rim: 0.6, rimWidth: 0.008, gloss: 0.3, etch: 0.15 }],
  ["foil", "material", materials.foil, { tone: 0.5, spacing: 1.5, pull: 0.3, pullTarget: "nearest" }],
  ["film", "material", materials.film, { tone: 0.5, range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" }],
  ["water", "material", materials.water, { body: 0.9, soft: 0.1 }],
  ["ambient", "light", (o) => lights.ambient(o.level), { level: 0.4 }],
  ["key", "light", lights.key, { dir: [0.3, 0.5, 1], level: 0.9, kelvin: 5000, tint: 0.2, specular: 0.5, shadow: { soft: 0.5 }, bounce: { level: 0.5 }, gobo: { pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 } }],
  ["sun", "light", lights.sun, { dir: [0.3, 0.5, 1], level: 0.9, kelvin: 5000, tint: 0.2, disc: 0.5 }],
  ["lamp", "light", lights.lamp, { at: [0.3, 0.2, 0.8], aim: [0.5, 0.5, 0], cone: 30, soft: 8, level: 1, kelvin: 3000, tint: 0.2, scatter: 0.4 }],
  ["glow", "light", lights.glow, { at: [0.4, 0.4], radius: 0.3, level: 0.6, tint: 0.5, hues: [0.5] }],
  ["sky", "light", lights.sky, { level: 1, zenith: 1, horizon: 0.5, fill: 0.5, mirror: 0.5 }],
  ["studio", "light", lights.studio, { level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] }],
  ["artistSky", "light", lights.artistSky, { zenith: tone("a"), haze: tone("b"), warm: tone("c"), sol: tone("d"), sun: [0.1, 0.9, 0.2], shape: { uB: 0.035, uW: 0.078, q: 143, gc: 0.02 }, below: "bounce", level: 1, fill: 0.5, mirror: 0.5 }],
];

/** Every number in the options, as a path, and the options with that one number replaced. */
function* numbersIn(o: unknown, at: string[] = []): Generator<string[]> {
  if (typeof o === "number") yield at;
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) yield* numbersIn(v, [...at, k]);
}
const put = (o: unknown, [k, ...rest]: string[], v: unknown): unknown => {
  if (k === undefined) return v;
  const copy = Array.isArray(o) ? [...o] : { ...(o as Options) };
  (copy as Options)[k] = put((o as Options)[k], rest, v);
  return copy;
};

describe("a number that is not a number is refused, wherever it sits", () => {
  for (const [name, kind, make, options] of PARTS)
    it(name, () => {
      const made = (o: unknown) => checkNumbers(kind, make(o));
      made(options); // the options are good as they stand
      for (const at of numbersIn(options)) expect(() => made(put(options, at, NaN)), `${name} with ${at.join(".")} NaN`).toThrow(/paint-kit/);
    });

  it("a halftone's cell and grow have their own rule: not a number is the smallest one", () => {
    const dots = (o: Options) => {
      const { kind, props } = fields.halftone({ source: {} as HTMLCanvasElement, cell: 8, angle: 45, grow: 0.5, ...o });
      checkNumbers("field", { id: kind, props: props! });
      return props;
    };
    expect(dots({ cell: NaN, grow: NaN })).toMatchObject({ cell: 1, grow: 0 });
    expect(() => dots({ angle: NaN })).toThrow("the points field's angle is NaN");
  });

  it("a touch on the water that no ring can be drawn for is passed over, now or when the page pushes it later", () => {
    const touch = [{ at: [NaN, 0.5] as [number, number], start: 0 }];
    const f = fields.water({ depth: 0.2, speed: 0.4, touch } as never);
    const check = () => checkNumbers("field", { id: f.kind, props: f.props! });
    expect(check).not.toThrow();
    touch.push({ at: [0.5, 0.5], start: NaN });
    expect(check).not.toThrow();
    expect((f.props!.touch as () => unknown)()).toBe(touch);
  });

  it("a typed array is read as a list", () => {
    const page = (v: Float32Array) => checkNumbers("material", { id: "mine", uniforms: { tint: v as unknown as number[] } });
    expect(() => page(Float32Array.of(0.1, 0.2))).not.toThrow();
    expect(() => page(Float32Array.of(0.1, NaN))).toThrow(`the mine material's "tint"`);
  });

  it("a uniform that holds no numbers is named too", () => {
    const page = (v: unknown) => () => checkNumbers("material", { id: "mine", uniforms: { tint: v as number } });
    for (const v of [undefined, null, true, "red", { x: NaN }, [0.1, undefined]]) expect(page(v)).toThrow(`the mine material's "tint" is `);
  });

  it("an option left out is named with what was given", () => {
    expect(() => checkNumbers("material", materials.sheen({ anisotropy: 0.4 } as never))).toThrow(`the sheen material's "rough" is NaN: one of its options is missing or is not a number. It was given anisotropy`);
  });
});

describe("a direction that points nowhere is refused", () => {
  it("a key's, a sun's and a lamp's", () => {
    expect(() => lights.key({ dir: [0, 0, 0], level: 1 })).toThrow("lights.key's dir must point somewhere");
    expect(() => lights.sun({ dir: [0, 0, 0], level: 1 })).toThrow("lights.sun's dir");
    expect(() => lights.lamp({ at: [0.5, 0.5, 0.5], aim: [0.5, 0.5, 0.5], cone: 30, soft: 8, level: 1, kelvin: 3000 })).toThrow("aim must be a point away from the bulb");
  });
});

describe("lights.throughWater", () => {
  const KEY = { dir: [0.3, 0.5, 1] as [number, number, number], level: 0.9 };
  const LAMP = { at: [0.3, 0.2, 0.8] as [number, number, number], aim: [0.5, 0.5, 0] as [number, number, number], cone: 30, soft: 8, level: 1, kelvin: 3000 };
  const REFUSED: [string, Light, string][] = [
    ["a shadow", lights.key({ ...KEY, shadow: { soft: 0.5 } }), "casts a shadow"],
    ["a gobo", lights.key({ ...KEY, gobo: { pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 } }), "a light with a gobo"],
    ["a bounce", lights.key({ ...KEY, bounce: { level: 0.5 } }), "a light with a bounce"],
    ["a place behind the sheet", lights.key({ dir: [0, 0, -1], level: 1, behind: true }), "behind the sheet"],
    ["scatter", lights.lamp({ ...LAMP, scatter: 0.4 }), "a lamp with scatter"],
    ["a whole sky", lights.sky({ level: 1, zenith: 1, horizon: 0.5 }), "a sky or a studio"],
  ];
  for (const [what, light, says] of REFUSED)
    it(`refuses a light with ${what}, which it cannot carry`, () => {
      expect(() => lights.throughWater(light)).toThrow(says);
    });

  it("carries a plain key, a plain lamp, and a sun without its disc", () => {
    expect(lights.throughWater(lights.sun(KEY))).not.toHaveProperty("dome");
    for (const l of [lights.key(KEY), lights.lamp(LAMP), lights.sun(KEY)]) expect(lights.throughWater(l).glsl).toContain("light_$_in");
  });

  it("moves the caustic with a key that follows the pointer", () => {
    const l = lights.throughWater(lights.key({ ...KEY, follow: 2 }));
    const { in_dir, ldir } = l.frame!(0, [0.9, 0.2]) as { in_dir: number[]; ldir: number[] };
    const size = Math.hypot(...in_dir);
    expect(in_dir[0]).toBeCloseTo(1.1, 6);
    expect(ldir).toEqual(in_dir.map((v) => v / size));
  });
});
