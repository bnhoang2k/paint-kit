// `studio`: the second surround (Phase 4 Task 31; spec, Wave 4, "A studio": "a few bright panels on dark walls, placed
// by the page. Panel colours are a temperature or ramp positions"). Like the sky it lights every surface as a fill and
// is what a mirror surface reflects (the shared terms, lights/surround.ts); it defines only its radiance and its fill.
// At most one surround is on a paint (`assertOneSurround`, shade.ts).
//
// The room (the owner's call, 2026-11-29: the panels sit at a set distance). Under the ortho camera every pixel's view
// is +z (shade.ts), so a panel infinitely far away would light a flat card everywhere at once or nowhere. A panel at a
// distance shows at one spot of a flat mirror, and the spot slides as the card tips, like a window in a phone screen.
// - The room is centred on the sheet's centre; lengths are short-side units, as s.q. Panel k's centre is
//   C = distance d (d its unit `dir`); its face points at the sheet's centre (normal -d). Its edges: width along
//   ew = normalize(up x d), height along eh = d x ew (up projected onto the face); a panel straight overhead (up x d = 0)
//   takes the sheet's x axis, projected onto the face, for width.
// - `size` is the panel's angular width and height seen from the sheet's centre, degrees, so its half-extents on the
//   face are (hw, hh) = distance tan(size / 2).
// - The studio's `level` scales the whole room, so `setLight(i, { level: 0 })` switches it off like any light (the kit's
//   contract, checks/relight.ts): the walls' radiance W = rampAt(walls) x level, toward every direction above the
//   horizon about up, 0 below (the ground is the bounce's, as for the sky); each panel's P_k = its colour x its own
//   `level` x the studio's `level`, so a panel's `level` is relative to the studio's.
// - A ray from sheet point p (s.q on the plane z = 0) along unit w meets panel k's plane at t = dot(C - p, d) / dot(w, d)
//   (a hit needs dot(w, d) > 0 and t > 0); at x = p + t w the panel's mask is
//   m = (1 - smoothstep(hw - e/2, hw + e/2, |a|)) (1 - smoothstep(hh - e/2, hh + e/2, |b|)), a = dot(x - C, ew),
//   b = dot(x - C, eh): 1 inside, faded to 0 over the soft edge e. The radiance is mix(L, P_k, m) panel by panel from
//   L = the wall's: a panel overrides the wall where it is hit and never adds to it. P_k = the panel's colour x its
//   levels (above). Each smoothstep is symmetric about its middle, so along a line the mask integrates to the hard edge's 2 hw.
// - The soft edge e (builder): distance x tan(STUDIO_EDGE_DEG), one degree seen from the sheet's centre. Why: a hard
//   edge in a mirror steps from pixel to pixel; at the studio page's distance one degree is about 0.0175 short sides,
//   about 10 px of a 600 px short side, wide enough that the edge never stairs, and about a seventh of the
//   smallest panel half-extent on that page (tan 7 deg = 0.123, the 14-degree height), so the panel still reads as a panel.
// - The blurred room (Phase 4 Task 32 part C; lights/surround.ts, header): `pkSurroundBlurAt(p, r0, g1, g2)` reads the
//   room over a Gaussian ray in closed form. The walls take Phi(mu / sigma_u), the chance the ray is above the horizon.
//   Each panel adds (P_k - W) x its cover: the ray's Gaussian carried onto the face, each axis's variance plus the soft
//   edge's, and the cover the product of two differences of Phi. The soft edge is folded in as an added variance, not
//   changed: the smoothstep over [hw - e/2, hw + e/2] is the hard edge convolved with a Beta(2, 2) bump of width e, whose
//   variance is e^2 / 20 (STUDIO_EDGE_VAR x edge^2), and the blur reads it as a Gaussian of that variance. The sharp
//   reflection (pkSurroundAt: water, the studio page's rows) keeps the smoothstep edge unchanged.
// - pkSurroundAt(p, w) is that radiance; pkSurround(w) is pkSurroundAt(0, w), the room from the sheet's centre, which
//   the haze, the fill and the visible studio read. An even wall has no parallax, so only the panels move with p.
//
// The fill on a face with unit normal n (c = dot(n, up)) reads the room from the sheet's centre: the walls' closed form
// (lights/sky.ts's with Z = H: an even sky's E = H (1 + c) / 2), plus each panel's change to it,
//   E(n) = W (1 + c) / 2 + sum_k (P_k - W_k) Omega_k max(dot(n, d_k), 0) / pi,
// where W_k is the wall's radiance toward d_k (W: every panel sits above the horizon) and Omega_k the rectangle's solid
// angle from its two half-angles alpha = size_w / 2, beta = size_h / 2: Omega = 4 asin(sin alpha sin beta) (the solid
// angle of a rectangle centred on its axis, exact). The panel term is (P - W) because a panel replaces the wall it
// covers. The point-panel cosine (max(dot(n, d), 0) at the centre, for the panel's mean cosine) is the one
// approximation: for a panel wholly in front of the face it reads the panel term high by Omega / |V| - 1, where V is
// the panel's vector solid angle (the cosine-weighted integral over the panel is dot(n, V), exactly linear in n). That
// is under 1% for a panel up to 22 x 16 degrees (19 degrees square): 0.76% at 20 x 14, 0.65% at 16 x 16, 0.06% at 5 x 5,
// 1.6% at 30 x 20. A panel that straddles the face's horizon adds a clipping error the centre's cosine cannot see, up to
// the panel term times the sine of its half diagonal. test/unit/studio.test.ts holds both bounds against a brute-force
// sphere integral of the same radiance at nine tilts, for the sizes the pages use.
//
// Colours come from the page's tokens through the ramp: `walls` and a panel's `hue` are ramp positions (`rampAt`); a
// panel's `kelvin` is a temperature tinted toward the palette's ground by the key's default tint (`paletteLight`, as
// lights.key resolves). Before the palette is read, D65 for every colour, as the sky does. `resolve(ramp)` rebuilds
// every colour, so a token change reaches the walls and the panels within one frame.
//
// Uniforms: one program for 0 to 4 panels. Each of the 4 slots holds its centre, half-extents, colour x levels and
// solid angle; an unused slot has level 0 and half-extents -1, and `pkStudioPanel` returns 0 for a slot with a negative
// half-extent at any distance (its mask is 0 everywhere), so adding, moving or recolouring a panel never recompiles.
//
// The studio's brightest direction (Phase 4 Task 32, ruling 4; lights/surround.ts `pkSurroundBright`, read only by
// foil's grating share, under PK_GRATING): the panel with the most radiance x solid angle (P_k's Rec. 709 luminance x
// Omega_k; the first on a tie), its centre's direction seen from the sheet's centre (normalize(C_k), whatever the pixel:
// under the ortho camera too), and P_k Omega_k as its light, the irradiance it gives a face square to it. Read from the
// slots' uniforms, so a token change, a panel's level and the fault 'studio-panel-baked' reach it as they reach the
// panel. A studio with no lit panel has none: the light is 0 (an even room sends no one direction; its walls reach foil
// through the plain share's reflection).
//
// It emits as the sky does: under a perspective camera a ray that misses the plane sees pkSurround(-view), the room from
// the sheet's centre (an approximation: the eye is not at the centre, so the panels' places in the visible room are
// read from the centre's, not the eye's). Under the ortho camera none of it compiles.
import { kelvinToLinear, rampAt, type Ramp, type Vec3 } from "../palette.ts";
import type { Light, Uniforms } from "../types.ts";
import { KEY_DEFAULT_TINT, paletteLight } from "./basic.ts";
import { SURROUND_DIFFUSE, blurUp, phi, surroundGlsl, type BlurRay } from "./surround.ts";

export type StudioPanel = {
  /** Toward the panel's centre from the sheet's centre (any length above 0), above the horizon about up. */
  dir: Vec3;
  /** The panel's angular width and height seen from the sheet's centre, degrees, each in (0, 180). */
  size: [number, number];
  /** Its colour as a temperature (K), tinted toward the palette like lights.key's. Exactly one of kelvin and hue. */
  kelvin?: number;
  /** Its colour as a ramp position, 0 the ground to 1 the ink. Exactly one of kelvin and hue. */
  hue?: number;
  /** How bright the panel is, relative to the studio's `level`: its radiance is its colour times this times the studio's `level`. At least 0. */
  level: number;
};

export type StudioOptions = {
  /** How bright the room is: the walls' radiance is the walls' colour times this, and every panel's radiance is scaled by it too (0 switches the studio off). At least 0. */
  level: number;
  /** The walls' colour: a ramp position. */
  walls: number;
  /** How far the panels sit from the sheet's centre, short-side units; above 0. */
  distance: number;
  /** At most 4 panels (STUDIO_PANELS). */
  panels: StudioPanel[];
  /** 0..1, default 1: how much of its fill (the diffuse term) the studio gives. */
  fill?: number;
  /** 0..1, default 1: how much of its reflection (the spec term) the studio gives. */
  mirror?: number;
};

/** The most panels a studio takes: the uniform slots (header). */
export const STUDIO_PANELS = 4;
/** The soft edge (builder, header): one degree seen from the sheet's centre. */
export const STUDIO_EDGE_DEG = 1;
/** The uniform names of the four panel colours, which the test fault 'studio-panel-baked' holds (paint.ts). */
export const STUDIO_PANEL_COLOURS = ["col0", "col1", "col2", "col3"] as const;

const D65 = 6504;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const share = (v: number | undefined): number => clamp01(v ?? 1);
const rad = (deg: number) => (deg * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** A rectangle's solid angle from its angular width and height (degrees), seen on its axis: 4 asin(sin a sin b). */
export function panelSolidAngle(size: [number, number]): number {
  return 4 * Math.asin(Math.sin(rad(size[0] / 2)) * Math.sin(rad(size[1] / 2)));
}

/** A panel's frame (header): its unit direction, centre, width and height axes and half-extents. The twin of `pkStudioAxes`. */
export function panelFrame(panel: Pick<StudioPanel, "dir" | "size">, distance: number, up: Vec3): { d: Vec3; c: Vec3; ew: Vec3; eh: Vec3; half: [number, number] } {
  const d = unit(panel.dir);
  let w = cross(up, d);
  if (dot(w, w) < 1e-8) w = sub([1, 0, 0], scale(d, d[0]));
  const ew = unit(w);
  return { d, c: scale(d, distance), ew, eh: cross(d, ew), half: [distance * Math.tan(rad(panel.size[0] / 2)), distance * Math.tan(rad(panel.size[1] / 2))] };
}

/** The studio resolved against a ramp: the walls' radiance and each panel's colour times its level. */
export type StudioRoom = { walls: Vec3; panels: Vec3[]; opts: StudioOptions };

/** Each colour resolved (header): the walls' ramp position times the level, each panel's colour times its own level and the studio's. */
export function studioColours(opts: StudioOptions, ramp: Ramp | null): StudioRoom {
  const d65 = kelvinToLinear(D65);
  const walls = scale(ramp ? rampAt(ramp, opts.walls) : d65, opts.level);
  const panels = opts.panels.map((p) => scale(!ramp ? d65 : p.hue !== undefined ? rampAt(ramp, p.hue) : paletteLight(p.kelvin!, KEY_DEFAULT_TINT, ramp), p.level * opts.level));
  return { walls, panels, opts };
}

/**
 * The room's radiance from sheet point `p` along `dir` (header): the twin of GLSL `pkSurroundAt`. With `cone` > 0 (radians),
 * the reference taps' filtered read (lights/surround.ts, part A's `surroundBlur`, TS only since part C): each panel's soft
 * edge widens to the cone's width where the ray meets the panel, at most to the panel's own half-extent on each axis.
 */
export function studioRadiance(room: StudioRoom, up: Vec3, p: Vec3, dir: Vec3, cone = 0): Vec3 {
  const w = unit(dir);
  let L: Vec3 = dot(w, up) > 0 ? [...room.walls] : [0, 0, 0];
  const e = room.opts.distance * Math.tan(rad(STUDIO_EDGE_DEG)) * 0.5;
  room.opts.panels.forEach((panel, k) => {
    const f = panelFrame(panel, room.opts.distance, up);
    const den = dot(w, f.d);
    if (!(den > 1e-6)) return;
    const t = dot(sub(f.c, p), f.d) / den;
    if (!(t > 0)) return;
    const x = sub([p[0] + t * w[0], p[1] + t * w[1], p[2] + t * w[2]], f.c);
    const ex = cone > 0 ? Math.min(Math.max(e, 0.5 * t * cone), f.half[0]) : e;
    const ey = cone > 0 ? Math.min(Math.max(e, 0.5 * t * cone), f.half[1]) : e;
    const m = (1 - smoothstep(f.half[0] - ex, f.half[0] + ex, Math.abs(dot(x, f.ew)))) * (1 - smoothstep(f.half[1] - ey, f.half[1] + ey, Math.abs(dot(x, f.eh))));
    const P = room.panels[k]!;
    L = [L[0] + (P[0] - L[0]) * m, L[1] + (P[1] - L[1]) * m, L[2] + (P[2] - L[2]) * m];
  });
  return L;
}

/**
 * The soft edge's variance over the uniform edge width squared (header): the smoothstep over [-e, e], e = edge / 2, is the
 * hard edge convolved with a Beta(2, 2) bump on [-e, e], whose variance is (2e)^2 / 20 = edge^2 / 20.
 */
export const STUDIO_EDGE_VAR = 1 / 20;

/**
 * The room over a blurred ray from sheet point `p` (header): the walls by the chance the ray is above the horizon, plus
 * each panel's (P_k - W) times its closed-form cover. The twin of GLSL `pkSurroundBlurAt`.
 */
export function studioBlur(room: StudioRoom, up: Vec3, p: Vec3, r: BlurRay): Vec3 {
  const u = blurUp(r, up);
  const pa = phi(u.mu / u.su);
  const L: Vec3 = [room.walls[0] * pa, room.walls[1] * pa, room.walls[2] * pa];
  const edge = room.opts.distance * Math.tan(rad(STUDIO_EDGE_DEG));
  room.opts.panels.forEach((panel, k) => {
    const f = panelFrame(panel, room.opts.distance, up);
    const den = dot(r.r0, f.d);
    if (!(den > 1e-6)) return;
    const t = dot(sub(f.c, p), f.d) / den;
    if (!(t > 0)) return;
    const x = sub([p[0] + t * r.r0[0], p[1] + t * r.r0[1], p[2] + t * r.r0[2]], f.c);
    const J = (g: Vec3): Vec3 => sub(scale(g, t), scale(r.r0, (t * dot(f.d, g)) / den));
    const j1 = J(r.g1);
    const j2 = J(r.g2);
    const ev = STUDIO_EDGE_VAR * edge * edge;
    const sa = Math.sqrt(dot(j1, f.ew) ** 2 + dot(j2, f.ew) ** 2 + ev);
    const sb = Math.sqrt(dot(j1, f.eh) ** 2 + dot(j2, f.eh) ** 2 + ev);
    const a0 = dot(x, f.ew);
    const b0 = dot(x, f.eh);
    const cover = (phi((f.half[0] - a0) / sa) - phi((-f.half[0] - a0) / sa)) * (phi((f.half[1] - b0) / sb) - phi((-f.half[1] - b0) / sb));
    const P = room.panels[k]!;
    for (let j = 0; j < 3; j++) L[j] = L[j]! + (P[j]! - room.walls[j]!) * cover;
  });
  return L;
}

/** The studio's brightest direction and its light (header): the panel with the most luminance x solid angle. The twin of GLSL `pkSurroundBright`. */
export function studioBright(room: StudioRoom, up: Vec3): { dir: Vec3; light: Vec3 } {
  let best = 0;
  let out: { dir: Vec3; light: Vec3 } = { dir: [...up] as Vec3, light: [0, 0, 0] };
  room.opts.panels.forEach((panel, k) => {
    const P = room.panels[k]!;
    const om = panelSolidAngle(panel.size);
    const e = (0.2126 * P[0] + 0.7152 * P[1] + 0.0722 * P[2]) * om;
    if (e > best) {
      best = e;
      out = { dir: unit(panel.dir), light: scale(P, om) };
    }
  });
  return out;
}

/** The room's light on a face with unit normal `n` (header: the walls' closed form plus each panel's change): the twin of GLSL `pkSurroundFill`. */
export function studioGather(room: StudioRoom, up: Vec3, n: Vec3): Vec3 {
  const c = Math.min(1, Math.max(-1, dot(n, up)));
  const E = scale(room.walls, 0.5 * (1 + c));
  room.opts.panels.forEach((panel, k) => {
    const d = unit(panel.dir);
    const W = dot(d, up) > 0 ? room.walls : [0, 0, 0];
    const g = (panelSolidAngle(panel.size) * Math.max(dot(n, d), 0)) / Math.PI;
    for (let j = 0; j < 3; j++) E[j] = E[j]! + (room.panels[k]![j]! - W[j]!) * g;
  });
  return E;
}

/**
 * Where a panel's centre shows in a flat mirror (driver's ruling 3), closed form: the mirror ray r = reflect(-view,
 * normal); the sheet point p on the plane z = 0 with p + t r = C (C = distance x the panel's unit dir), so t = C.z / r.z
 * and p = C - t r; then p (short-side units, centred) to a frame pixel of a `w` x `h` frame (x from the left edge, y from
 * the top, continuous: pixel i covers [i, i + 1)). Null when r.z <= 0, when the panel is behind the ray (t <= 0), or
 * when p falls off the sheet.
 */
export function panelPixel(panel: Pick<StudioPanel, "dir">, normal: Vec3, view: Vec3, sheet: { distance: number; w: number; h: number }): [number, number] | null {
  const n = unit(normal);
  const v = unit(view);
  const k = 2 * dot(v, n);
  const r: Vec3 = [k * n[0] - v[0], k * n[1] - v[1], k * n[2] - v[2]];
  if (!(r[2] > 0)) return null;
  const C = scale(unit(panel.dir), sheet.distance);
  const t = C[2] / r[2];
  if (!(t > 0)) return null;
  const side = Math.min(sheet.w, sheet.h);
  const x = sheet.w / 2 + (C[0] - t * r[0]) * side;
  const y = sheet.h / 2 - (C[1] - t * r[1]) * side;
  return x >= 0 && x <= sheet.w && y >= 0 && y <= sheet.h ? [x, y] : null;
}

function check(opts: StudioOptions): void {
  const what = "paint-kit: lights.studio's";
  if (!(Number.isFinite(opts.level) && opts.level >= 0)) throw new RangeError(`${what} level must be a number at or above 0, got ${opts.level}`);
  if (!Number.isFinite(opts.walls)) throw new RangeError(`${what} walls must be a ramp position 0..1, got ${opts.walls}`);
  if (!(Number.isFinite(opts.distance) && opts.distance > 0)) throw new RangeError(`${what} distance must be a number above 0 (short-side units), got ${opts.distance}`);
  if (!Array.isArray(opts.panels)) throw new RangeError(`${what} panels must be an array of at most ${STUDIO_PANELS} panels`);
  if (opts.panels.length > STUDIO_PANELS) throw new RangeError(`${what} panels hold at most ${STUDIO_PANELS}, got ${opts.panels.length}`);
  opts.panels.forEach((p, i) => {
    const at = `${what} panel ${i}`;
    if ((p.kelvin === undefined) === (p.hue === undefined)) throw new RangeError(`${at} needs exactly one of kelvin and hue, got ${p.kelvin === undefined ? "neither" : "both"}`);
    if (p.kelvin !== undefined && !(Number.isFinite(p.kelvin) && p.kelvin > 0)) throw new RangeError(`${at}'s kelvin must be a temperature above 0, got ${p.kelvin}`);
    if (p.hue !== undefined && !Number.isFinite(p.hue)) throw new RangeError(`${at}'s hue must be a ramp position 0..1, got ${p.hue}`);
    if (!(Number.isFinite(p.level) && p.level >= 0)) throw new RangeError(`${at}'s level must be a number at or above 0, got ${p.level}`);
    if (!(Array.isArray(p.size) && p.size.length === 2 && p.size.every((s) => Number.isFinite(s) && s > 0 && s < 180)))
      throw new RangeError(`${at}'s size must be [width, height] in degrees, each above 0 and under 180, got ${JSON.stringify(p.size)}`);
    if (!(Array.isArray(p.dir) && p.dir.length === 3 && p.dir.every(Number.isFinite) && Math.hypot(...p.dir) > 0)) throw new RangeError(`${at}'s dir must be a direction of length above 0, got ${JSON.stringify(p.dir)}`);
  });
}

/**
 * A studio's panels sit above the horizon about the paint's up (no floor lights: the ground is the bounce's). The light
 * cannot know up, so paint() checks it when it resolves its options (paint.ts `resolve`): throws a RangeError naming
 * the first panel at or below the horizon.
 */
export function checkStudioUp(lights: readonly Pick<Light, "id" | "props">[], up: Vec3): void {
  for (const l of lights) {
    if (l.id !== "studio") continue;
    (l.props["panels"] as StudioPanel[]).forEach((p, i) => {
      const u = dot(unit(p.dir), up);
      if (!(u > 0)) throw new RangeError(`paint-kit: lights.studio's panel ${i} is at or below the horizon about up (its dir dotted with up is ${u}): no floor lights, the ground is the bounce's`);
    });
  }
}

/** The uniforms of a resolved room: the walls, the shares, the soft edge and the four slots (header). */
function uniformsOf(room: StudioRoom, terms: { fill: number; mirror: number }): Uniforms {
  const o = room.opts;
  const u: Uniforms = { walls: [...room.walls], ...terms, edge: o.distance * Math.tan(rad(STUDIO_EDGE_DEG)) };
  for (let k = 0; k < STUDIO_PANELS; k++) {
    const p = o.panels[k];
    // The centre needs no up: the axes are built in the shader from uUp (pkStudioAxes).
    u[`c${k}`] = p ? scale(unit(p.dir), o.distance) : [0, 0, 1];
    u[`s${k}`] = p ? [o.distance * Math.tan(rad(p.size[0] / 2)), o.distance * Math.tan(rad(p.size[1] / 2))] : [-1, -1];
    u[`col${k}`] = p ? [...room.panels[k]!] : [0, 0, 0];
    u[`om${k}`] = p ? panelSolidAngle(p.size) : 0;
  }
  return u;
}

const SLOTS = [0, 1, 2, 3];

/**
 * The studio: a surround of panels on even walls (header). `walls` and each panel's `hue` are ramp positions, a panel's
 * `kelvin` a temperature; `level` scales the whole room, each panel's `level` the panel within it; `distance` places the panels;
 * `fill` and `mirror` (0..1, default 1) scale its two terms. No law of its own.
 */
export function studio(opts: StudioOptions): Light {
  check(opts);
  const terms = { fill: share(opts.fill), mirror: share(opts.mirror) };
  return {
    id: "studio",
    laws: [],
    props: { ...opts, panels: opts.panels.map((p) => ({ ...p, dir: [...p.dir] as Vec3, size: [...p.size] as [number, number] })) },
    surround: true,
    // The visible studio: under a perspective camera a ray that misses the plane sees the room from the sheet's centre
    // (pkSkySeen, lights/surround.ts). Under the ortho camera no ray misses, so none of it compiles there.
    emits: true,
    uniforms: uniformsOf(studioColours(opts, null), terms),
    resolve: (ramp): Uniforms => uniformsOf(studioColours(opts, ramp), terms),
    with: (p) => studio({ ...opts, ...p } as StudioOptions),
    glsl: surroundGlsl({
      decls: /* glsl */ `uniform vec3 u_$_walls;
uniform float u_$_fill, u_$_mirror, u_$_edge;
uniform vec3 u_$_c0, u_$_c1, u_$_c2, u_$_c3; // not-colour: the panels' centres, short-side units
uniform vec2 u_$_s0, u_$_s1, u_$_s2, u_$_s3;
uniform vec3 u_$_col0, u_$_col1, u_$_col2, u_$_col3;
uniform float u_$_om0, u_$_om1, u_$_om2, u_$_om3;
// A panel's width and height axes on its face (lights/studio.ts, header): width along up x d, height d x width; straight
// overhead the sheet's x axis on the face.
void pkStudioAxes(vec3 d, out vec3 ew, out vec3 eh) {
  vec3 w = cross(uUp, d); // not-colour: an axis
  if (dot(w, w) < 1e-8) w = vec3(1.0, 0.0, 0.0) - d * d.x; // not-colour: the sheet's x axis on the face
  ew = normalize(w);
  eh = cross(d, ew);
}
// How much of panel (centre c, half-extents hs) the ray from p along unit w hits: 1 inside, 0 outside, over the soft edge.
float pkStudioPanel(vec3 p, vec3 w, vec3 c, vec2 hs) {
  if (hs.x < 0.0) return 0.0; // an unused slot (half-extent -1) is out at any distance
  vec3 d = normalize(c); // not-colour: the panel's direction
  float den = dot(w, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh; // not-colour: the panel's width and height axes
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * w - c; // not-colour: the hit on the face, from its centre
  float e = 0.5 * u_$_edge;
  return (1.0 - smoothstep(hs.x - e, hs.x + e, abs(dot(x, ew)))) * (1.0 - smoothstep(hs.y - e, hs.y + e, abs(dot(x, eh))));
}
#ifdef PK_SURROUND_BLUR
// How much of panel (centre c, half-extents hs) the blurred ray from p covers, in closed form (lights/studio.ts,
// header): the ray's Gaussian carried onto the panel's face, each axis's variance plus the soft edge's, and the product
// of two differences of Phi.
float pkStudioCover(vec3 p, vec3 r0, vec3 g1, vec3 g2, vec3 c, vec2 hs) { // not-colour: points and directions
  if (hs.x < 0.0) return 0.0; // an unused slot
  vec3 d = normalize(c); // not-colour: the panel's direction
  float den = dot(r0, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh; // not-colour: the panel's width and height axes
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * r0 - c; // not-colour: the mean hit on the face, from its centre
  vec3 j1 = t * (g1 - r0 * (dot(d, g1) / den)); // not-colour: the hit's move per unit Gaussian coordinate
  vec3 j2 = t * (g2 - r0 * (dot(d, g2) / den)); // not-colour: the hit's move per unit Gaussian coordinate
  vec2 a = vec2(dot(j1, ew), dot(j1, eh));
  vec2 b = vec2(dot(j2, ew), dot(j2, eh));
  vec2 sd = sqrt(a * a + b * b + ${STUDIO_EDGE_VAR.toFixed(6)} * u_$_edge * u_$_edge);
  vec2 x0 = vec2(dot(x, ew), dot(x, eh));
  vec4 f = pkPhi(vec4((hs - x0) / sd, (-hs - x0) / sd)); // not-colour: Phi at the four edges
  return (f.x - f.z) * (f.y - f.w);
}
#endif`,
      radiance: /* glsl */ `  return pkSurroundAt(vec3(0.0), dir); // not-colour: the sheet's centre`,
      radianceAt: /* glsl */ `  // The even wall above the horizon, each panel over it where hit.
  vec3 w = normalize(dir); // not-colour: a direction
  vec3 L = dot(w, uUp) > 0.0 ? u_$_walls : vec3(0.0); // not-colour: no wall below the horizon
${SLOTS.map((k) => `  L = mix(L, u_$_col${k}, pkStudioPanel(p, w, u_$_c${k}, u_$_s${k}));`).join("\n")}
  return L;`,
      blurAt: /* glsl */ `  // The walls by the chance the ray is above the horizon, each panel's change to the wall by its cover (header).
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  vec3 L = u_$_walls * pkPhi(mu / su);
${SLOTS.map((k) => `  L += (u_$_col${k} - u_$_walls) * pkStudioCover(p, r0, g1, g2, u_$_c${k}, u_$_s${k});`).join("\n")}
  return L;`,
      fill: /* glsl */ `  // Header: E = W (1 + c) / 2 plus each panel's (P - W) Omega max(dot(n, d), 0) / pi; every panel sits above the horizon.
  vec3 E = u_$_walls * (0.5 * (1.0 + clamp(dot(n, uUp), -1.0, 1.0)));
${SLOTS.map((k) => `  E += (u_$_col${k} - u_$_walls) * (u_$_om${k} * max(dot(n, normalize(u_$_c${k})), 0.0) / 3.14159265);`).join("\n")}
  return E;`,
      bright: /* glsl */ `  // The panel with the most luminance x solid angle, from the sheet's centre, its radiance x solid angle as the light; none lit, up and 0.
  vec3 y = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  float best = 0.0;
  vec3 light = vec3(0.0); // not-colour: no panel yet
  dir = uUp;
${SLOTS.map((k) => `  if (u_$_s${k}.x >= 0.0 && dot(u_$_col${k}, y) * u_$_om${k} > best) { best = dot(u_$_col${k}, y) * u_$_om${k}; dir = normalize(u_$_c${k}); light = u_$_col${k} * u_$_om${k}; }`).join("\n")}
  return light;`,
      diffuse: SURROUND_DIFFUSE,
      fillPainted: null,
    }),
  };
}
