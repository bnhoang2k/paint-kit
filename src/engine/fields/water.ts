// `water`: a pool's surface. It writes height only: travelling waves from the shared chunk GLSL_WATER
// (../glsl/water.ts), swell at every detail level (macro relief) and ripples by the detail dial (micro relief).
// With `rain` it adds raindrop rings to that surface (GLSL_WATER_RAIN), and with `touch` the rings a page places
// (GLSL_WATER_TOUCH), everywhere the surface is read.
// The field is a timeline: height = f(x, y, t, seed), with no state, so `setTime(t)` draws exactly t and reduced
// motion rests on one draw at the settle time.
// It also shares the surface with the shade pass (`Field.shade`): `Water waterAt(vec2 q, float t)` and the optics
// chunk, so `materials.water` and `lights.throughWater` read the same water, analytic, at the refracted points they
// need. One water field per paint: its shade uniforms are global names.
//
// The field owns the pool's whole geometry, the one source of truth for the material and the light: the floor's
// depth (`floor`), the index of refraction (`ior`), the floor pictures' offset (`shift`) and an optional per-pixel
// rise of the floor (`rise`: a card lying on the floor that comes up through the water while the tiles around it
// stay deep). The shade chunk gives `waterFloorUv(x)` (where the floor pictures are read at floor point x),
// `waterBed(x)` (the floor's depth there) and `waterSeen(q, g)` (the floor point the eye meets through surface
// point q), so the picture the material draws and the caustic the light draws bend at the same depth.
//
// A lifted layer (`layer`): a picture of its own, flat, lying `rise` above the floor (a card that has come up off the
// floor). The eye meets it at its own depth, the floor less its rise, so it bends as little as that depth bends it,
// while the floor around it keeps its full depth. Where the layer covers, the material draws the layer and the light
// its caustic at the layer's depth (its own focus); elsewhere the floor. The chunk gives `waterLayerDepth()`,
// `waterLayerSeen(q, g)` (the layer point the eye meets), `waterLayerAt(x)` (tone in x, coverage in y there) and
// `waterLayerOver(ly, seen)` (the same, hidden where a rise map lifts the floor above the layer).
// Unlike `rise`, which raises the floor picture itself, the layer's outline is read at the layer's depth, not the
// floor's, so its edge ripples by its own depth (the floor's ray beside a raised footprint lands inside it at full
// depth and drew the card there: bar 05's 7% outline).
//
// Under a perspective camera (Phase 4 Task 28) the chunk also gives `Water waterAt(vec2 q, float t, mat2 foot)`, the
// surface with its detail sized to the pixel's footprint (glsl/water.ts; `materials.water` reads it with
// `pkFootprint()`), whose `v` is the slope spread of the waves it did not draw. With `horizon` the chunk defines
// PK_FIELD_UNBOUNDED there, so the water runs to the horizon past the sheet's edges. That define is page-wide (shade.ts
// main()'s coverage rule): every slot on the page, not only the water's, then reads to the horizon, each where the
// sheet's reads clamp to its edge. Under the ortho camera none of it compiles.
import { GLSL_WATER, GLSL_WATER_OPTICS, GLSL_WATER_RAIN, GLSL_WATER_RING, GLSL_WATER_TOUCH, WATER_RING_LIFE, WATER_TOUCHES } from "../glsl/water.ts";
import type { Field, PerFrame, Uniforms } from "../types.ts";
import { shape } from "./shape.ts";
import { pictureRed, pictureRG } from "./picture-read.ts";

/** One ring a page places on the water (`WaterOptions.touch`). */
export type WaterTouch = {
  /**
   * Where, on the sheet: short-side units about its centre, x right, y up. `canvasToSheet` gives it for a canvas point, and
   * null for a point on the sky: a touch with null draws nothing.
   */
  at: readonly [number, number] | null;
  /**
   * When, in the paint's seconds: the t a `touch` function is given, or in host mode the t passed to `painter.draw`. It lives
   * 1.1 s, and draws nothing before or after.
   */
  start: number;
  /** 0 to 1 (default), 1 the strongest raindrop's. */
  strength?: number;
  /** The ring's reach, short-side units, default 0.24 (a raindrop's widest is `rain.size`, 0.16). */
  size?: number;
};

export type WaterOptions = {
  /** Wave crests per short side of the canvas, for the base wavelength; the swell runs 0.67 to 1.8 times this. */
  waves: number;
  /** Rate: at 1 a base wave's period is 2 s; 0 holds the waves still (rain keeps its own time). */
  speed: number;
  /** Wave height, 0 (a still pool) to 1: it scales every wave's slope. */
  depth: number;
  /**
   * Where the surface holds under reduced motion, in seconds (default 1). The engine rests on `setTime` there; the
   * field never reads the media query itself.
   */
  settle?: number;
  /**
   * Depth of the floor under the surface, short-side units, or a function of t (a floor that comes up); default 1.
   * It sets the focus: the caustic lines are sharpest near the waves' focal depth (1.0 at waves 6, depth 0.6; at 0.6
   * the same waves give soft pools of light).
   */
  floor?: PerFrame<number>;
  /** The water's refractive index (default 1.33, water). */
  ior?: number;
  /**
   * The floor pictures' offset on the floor (the material's `under` and the rise map together), short-side units
   * [x right, y up], or a function of t; default [0, 0].
   */
  shift?: PerFrame<[number, number]>;
  /**
   * Per-pixel floor height. `map`'s red channel (0..1, drawn at the canvas's aspect like `under`, rows top down) times
   * `height` (short-side units, or a function of t) is how far that point sits above the floor: the floor's depth
   * there is `floor - height x red`, never under 0. Red 0 (or no `rise`) is the plain floor. The map uploads once;
   * a card rises by `height`, per frame, through a uniform.
   */
  rise?: { map: TexImageSource; height: PerFrame<number> };
  /**
   * A lifted layer, seen through the water at its own depth: `picture` holds its tone in red (a ramp position, as
   * `under`) and its coverage in green (0 floor, 1 layer), drawn at the canvas's aspect, rows top down, uploaded
   * once. `rise` (short-side units, or a function of t) is how far it lies above the floor: its depth is
   * `floor - rise`, never under 0. A negative rise is read as 0 (the layer lies on the floor), not thrown: it is
   * read per frame, and an easing that overshoots must not stop the page. Where a `rise` map lifts the floor above
   * the layer, the floor hides the layer there. `shift` moves it on its own (short-side units [x right, y up], or a
   * function of t); default the field's `shift`. The material and the light draw it with no option of their own.
   */
  layer?: { picture: TexImageSource; rise: PerFrame<number>; shift?: PerFrame<[number, number]> };
  /**
   * How many metres one short side of the canvas is, above 0. The field's depths are in short-side units; a water
   * material that absorbs (`materials.water({ absorb })`) reads its path in metres through this, and `paint()` throws
   * a RangeError when such a material is on the paint and the field has no `metres`. Unset: no scale, which only an
   * absorbing material needs.
   */
  metres?: number;
  /**
   * Under a perspective camera, the water runs to the horizon (default false): its shade chunk defines
   * PK_FIELD_UNBOUNDED, so coverage holds past the sheet's edges. Page-wide: every slot on the page then reads to the
   * horizon, each where the sheet's reads clamp to its edge. Without it the plane past the sheet is bare ground. Under
   * the ortho camera it changes nothing.
   */
  horizon?: boolean;
  /**
   * Raindrop rings (glsl/water.ts GLSL_WATER_RAIN): `amount` in (0, 1], the chance a patch of water takes a drop each 1.1 s,
   * and `size` above 0, the reach of the widest ring, short-side units (default 0.16). They bend what the water mirrors,
   * what lies under it and its caustic. They keep their own time: `speed` and `depth` do not touch them. null or unset: none,
   * and the page compiles none of it.
   */
  rain?: { amount: number; size?: number } | null;
  /**
   * Rings the page places (a press, a drag), the rain's own ring, with or without `rain`: a list, or a function of t that
   * gives one, read at every draw, so a page may push to the list it passed. A new touch recompiles nothing. The newest 8
   * alive are drawn: a ninth cuts the oldest off at once, with no fade. Like the rain they keep their own time. null or
   * unset: none, and the page compiles none of it.
   */
  touch?: PerFrame<readonly WaterTouch[]> | null;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const TICK = 1 / 60;
const at = <T>(v: PerFrame<T>, t: number): T => (typeof v === "function" ? (v as (t: number) => T)(t) : v);

/** The rings' chunks for the parts that are set, the ring's shape once. */
const ringChunks = (rain: boolean, touch: boolean) => (rain || touch ? GLSL_WATER_RING : "") + (rain ? GLSL_WATER_RAIN : "") + (touch ? GLSL_WATER_TOUCH : "");

/** `waterAt`, the surface the shade pass reads: the waves, and the rings of `rain` and `touch` where they are set. */
function surfaceGlsl(rain: boolean, touch: boolean): string {
  const waves = "waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail";
  if (!rain && !touch)
    return /* glsl */ `Water waterAt(vec2 q, float t) { return ${waves}); }
#ifdef PK_CAMERA
// The surface sized to a footprint (pkFootprint()): waves too fine for it are not drawn, their slope kept in Water.v.
Water waterAt(vec2 q, float t, mat2 foot) { return ${waves}, foot); }
#endif`;
  const rings = (foot: string) => (rain ? `  waterRain(w, q, t, uSeed, uWaterRain.x, uWaterRain.y${foot && `, ${foot}`});\n` : "") + (touch ? `  waterTouch(w, q${foot && `, ${foot}`});\n` : "");
  return /* glsl */ `${rain ? "uniform vec2 uWaterRain;\n" : ""}${ringChunks(rain, touch)}
Water waterAt(vec2 q, float t) {
  Water w = ${waves});
#ifdef PK_CAMERA
${rings("mat2(0.0)")}#else
${rings("")}#endif
  return w;
}
#ifdef PK_CAMERA
// The surface sized to a footprint (pkFootprint()): waves and rings too fine for it are not drawn.
Water waterAt(vec2 q, float t, mat2 foot) {
  Water w = ${waves}, foot);
${rings("foot")}  return w;
}
#endif`;
}

/**
 * The touches alive at `t` as the chunk's uniforms: the newest WATER_TOUCHES that have started and not ended, whatever the
 * list's order. A touch with no place (a press on the sky), a number that is not finite, or no strength or size draws
 * nothing, and no list is an empty one: it is read per frame, and one bad event must not stop the page.
 */
export function touchUniforms(touch: PerFrame<readonly WaterTouch[]>, t: number): Uniforms {
  const live = (at(touch, t) ?? [])
    .map((o) => [o?.at?.[0] ?? NaN, o?.at?.[1] ?? NaN, (t - o?.start) / WATER_RING_LIFE, Math.min(1, o?.strength ?? 1), o?.size ?? 0.24] as const)
    .filter((v) => v.every(Number.isFinite) && v[2] >= 0 && v[2] < 1 && v[3] > 0 && v[4] > 0)
    .sort((a, b) => a[2] - b[2])
    .slice(0, WATER_TOUCHES);
  const flat = live.flat();
  return { uWaterTouches: live.length, uWaterTouch: [...flat, ...Array<number>(WATER_TOUCHES * 5 - flat.length).fill(0)] };
}

export function water(opts: WaterOptions): Field {
  const waves = Math.max(0.01, opts.waves);
  const speed = opts.speed;
  const depth = clamp01(opts.depth);
  if (opts.metres !== undefined && !(Number.isFinite(opts.metres) && opts.metres > 0)) throw new RangeError(`paint-kit: fields.water metres is the metres per short side, above 0, got ${String(opts.metres)}`);
  const rain = opts.rain ?? null;
  if (rain !== null) {
    if (typeof rain !== "object") throw new RangeError(`paint-kit: fields.water rain is { amount, size? } or null, got ${JSON.stringify(rain)}`);
    if (!(Number.isFinite(rain.amount) && rain.amount > 0 && rain.amount <= 1)) throw new RangeError(`paint-kit: fields.water rain.amount is a chance in (0, 1], got ${String(rain.amount)}`);
    if (rain.size !== undefined && !(Number.isFinite(rain.size) && rain.size > 0)) throw new RangeError(`paint-kit: fields.water rain.size is a reach in short-side units, above 0, got ${String(rain.size)}`);
  }
  const rainNow: [number, number] = [rain?.amount ?? 0, rain?.size ?? 0.16];
  const touch = opts.touch ?? null;
  if (touch !== null && !Array.isArray(touch) && typeof touch !== "function") throw new RangeError(`paint-kit: fields.water touch is a list of { at, start, strength?, size? }, a function of t that gives one, or null, got ${JSON.stringify(touch)}`);
  const base = shape({
    writes: ["height"],
    ...(touch ? { frame: (t: number) => touchUniforms(touch, t) } : {}),
    uniforms: { uWaves: waves, uSpeed: speed, uDepth: depth, ...(rain ? { uRain: rainNow } : {}) },
    glsl: /* glsl */ `
uniform float uWaves, uSpeed, uDepth;
${GLSL_WATER}${rain ? "uniform vec2 uRain;\n" : ""}${ringChunks(!!rain, !!touch)}
vec4 field(vec2 uv, vec2 q) {
${
  rain || touch
    ? `  Water w = waterSurface(q, uTime, uSeed, uWaves, uSpeed, uDepth, uDetail);
${rain ? "  waterRain(w, q, uTime, uSeed, uRain.x, uRain.y);\n" : ""}${touch ? "  waterTouch(w, q);\n" : ""}  return vec4(w.h, 1.0, 0.0, 0.0);`
    : `  return vec4(waterSurface(q, uTime, uSeed, uWaves, uSpeed, uDepth, uDetail).h, 1.0, 0.0, 0.0);`
}
}
`,
  });
  const settleTicks = Math.max(1, Math.round((opts.settle ?? 1) / TICK));
  const floor = opts.floor ?? 1;
  const shift = opts.shift ?? [0, 0];
  const rise = opts.rise;
  const layer = opts.layer;
  const layerShift = layer?.shift ?? shift;
  const geometry = (t: number): Uniforms => ({
    ...(touch ? touchUniforms(touch, t) : {}),
    uWaterFloor: at(floor, t),
    uWaterShift: [...at(shift, t)],
    uWaterRise: rise ? at(rise.height, t) : 0,
    ...(layer ? { uWaterLayerRise: at(layer.rise, t), uWaterLayerShift: [...at(layerShift, t)] } : {}),
  });
  const moves = !!touch || typeof floor === "function" || typeof shift === "function" || typeof rise?.height === "function" || typeof layer?.rise === "function" || typeof layerShift === "function";
  const textures: Record<string, TexImageSource> = { ...(rise ? { uWaterRiseMap: rise.map } : {}), ...(layer ? { uWaterLayer: layer.picture } : {}) };
  return {
    ...base,
    // The page's own list, which it goes on pushing to, is reported as it is at the time asked for. A touch in it that no ring
    // can be drawn for is passed over at each draw (`touchUniforms`), so it is no fault of the options.
    props: { ...opts, ...(Array.isArray(touch) ? { touch: () => touch } : {}) },
    with: (p) => water({ ...opts, ...p } as WaterOptions),
    init(gl, ctx) {
      return { ...base.init(gl, ctx), settleTicks, stateful: false };
    },
    report(t, grid, sheet) {
      const g = geometry(t);
      const floorNow = g["uWaterFloor"] as number;
      const riseNow = g["uWaterRise"] as number;
      const side = Math.min(sheet.w, sheet.h);
      const aspect: [number, number] = [sheet.w / side, sheet.h / side];
      const [sx, sy] = at(shift, t);
      const [lx, ly] = at(layerShift, t);
      const layerDepth = layer ? Math.max(floorNow - Math.max(at(layer.rise, t), 0), 0) : 0;
      const riseRed = rise && grid > 0 ? pictureRed(rise.map) : null;
      const layerRG = layer && grid > 0 ? pictureRG(layer.picture) : null;
      const depths: number[] = [];
      // The points __paint.sheet() samples: grid cell (i, j), j from the bottom row up, reads sheet texel
      // floor((i + 0.5) / grid x w), whose centre is the shade pass's s.q (short-side units, centred, y up).
      for (let j = 0; j < grid; j++)
        for (let i = 0; i < grid; i++) {
          const tx = Math.floor(((i + 0.5) / grid) * sheet.w);
          const ty = Math.floor(((j + 0.5) / grid) * sheet.h);
          const qx = (tx + 0.5) / side - aspect[0] / 2;
          const qy = (ty + 0.5) / side - aspect[1] / 2;
          // waterBed straight down: the floor less the rise map's height there (uv y up; the picture's rows top down).
          const r = riseRed ? riseRed((qx - sx) / aspect[0] + 0.5, (qy - sy) / aspect[1] + 0.5) : 0;
          const bed = Math.max(floorNow - riseNow * r, 0);
          // The layer where it covers and lies above the floor there (waterLayerOver), as the material draws it.
          let d = bed;
          if (layerRG && bed >= layerDepth) {
            const u = (qx - lx) / aspect[0] + 0.5;
            const v = (qy - ly) / aspect[1] + 0.5;
            if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && layerRG(u, v)[1] >= 0.5) d = layerDepth;
          }
          depths.push(d);
        }
      return { kind: "water", floor: floorNow, ior: opts.ior ?? 1.33, metres: opts.metres ?? null, depths };
    },
    shade: {
      uniforms: { uWaterWaves: waves, uWaterSpeed: speed, uWaterDepth: depth, uWaterIor: opts.ior ?? 1.33, uWaterHasRise: rise ? 1 : 0, uWaterHasLayer: layer ? 1 : 0, ...(rain ? { uWaterRain: rainNow } : {}), ...(opts.metres !== undefined ? { uWaterMetres: opts.metres } : {}), ...geometry(0) },
      ...(moves ? { frame: geometry } : {}),
      ...(Object.keys(textures).length ? { textures } : {}),
      glsl: /* glsl */ `${opts.horizon ? "\n#ifdef PK_CAMERA\n#define PK_FIELD_UNBOUNDED\n#endif" : ""}
uniform float uWaterWaves, uWaterSpeed, uWaterDepth, uWaterIor, uWaterFloor, uWaterRise, uWaterHasRise;
uniform vec2 uWaterShift;
uniform sampler2D uWaterRiseMap;
${GLSL_WATER}
${surfaceGlsl(!!rain, !!touch)}
${GLSL_WATER_OPTICS}
// Where the floor pictures (the material's under, the rise map) are read at floor point x (short-side units,
// centred): drawn at the canvas's aspect, stretched over it, moved by the shift.
vec2 waterFloorUv(vec2 x) { return (x - uWaterShift) / (uSheetSize / min(uSheetSize.x, uSheetSize.y)) + 0.5; }
// The floor's depth under floor point x: the floor, less the rise map's height there.
float waterBed(vec2 x) {
  float r = uWaterHasRise > 0.5 ? texture(uWaterRiseMap, waterFloorUv(x)).r : 0.0;
  return max(uWaterFloor - uWaterRise * r, 0.0);
}
// The floor point the eye, looking straight down, meets through surface point q of slope g. The offset is linear in
// the depth (waterView), and the depth is read where the ray lands, so two fixed-point steps from the plain floor:
// exact on a plain floor, and on a card's face; at the card's edge the ray lands on one side or the other.
vec2 waterSeen(vec2 q, vec2 g) {
  vec2 d = waterView(g, uWaterIor, 1.0);
  vec2 x = q + d * uWaterFloor;
  x = q + d * waterBed(x);
  return q + d * waterBed(x);
}
uniform float uWaterHasLayer, uWaterLayerRise;
uniform vec2 uWaterLayerShift;
uniform sampler2D uWaterLayer;
// The lifted layer's rise, never under 0: a negative rise (an easing that overshoots) lies on the floor, never under
// it, where the floor would hide it.
float waterLayerRise() { return max(uWaterLayerRise, 0.0); }
// The lifted layer's depth: the floor less its rise. It is flat, so the eye meets it at one depth, exactly.
float waterLayerDepth() {
#ifdef PK_FAULT_LAYER_AT_FLOOR
  // The test fault: the layer read where the eye meets the floor, at the floor's full depth.
  return uWaterFloor;
#else
  return max(uWaterFloor - waterLayerRise(), 0.0);
#endif
}
vec2 waterLayerSeen(vec2 q, vec2 g) { return q + waterView(g, uWaterIor, waterLayerDepth()); }
// The layer at layer point x: tone (a ramp position) in x, coverage in y; none off the picture.
vec2 waterLayerAt(vec2 x) {
  vec2 uv = (x - uWaterLayerShift) / (uSheetSize / min(uSheetSize.x, uSheetSize.y)) + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec2(0.0);
  return texture(uWaterLayer, uv).rg;
}
// The layer as the eye sees it at layer point ly, with seen the floor point the same ray meets: none where the ray
// meets the floor first (a rise map lifts the floor there above the layer).
vec2 waterLayerOver(vec2 ly, vec2 seen) { return waterBed(seen) < waterLayerDepth() ? vec2(0.0) : waterLayerAt(ly); }
#ifdef PK_ABSORB
uniform float uWaterMetres;
// The metres of water the light from point x (at depth bed) crosses to reach the eye over surface point q: the
// refracted view path from q down to x, plus the light's path down to x, taken straight down (builder: the material
// sees no light's direction, and an overhead light's path is the shortest).
float waterPathMetres(vec2 q, vec2 x, float bed) {
#ifdef PK_FAULT_ABSORB_FLAT_TINT
  // The test fault absorb-flat-tint: one path at every point, the plain floor's straight down and back.
  return 2.0 * uWaterFloor * uWaterMetres;
#else
  return (length(vec3(x - q, bed)) + bed) * uWaterMetres; // not-colour: the view path's offset and depth
#endif
}
#endif
`,
    },
  };
}
