// `ambient` and `key` lights. A light's colour is computed (kelvin), then tinted toward the palette's ground
// hue by a declared amount, keeping the light's own lightness. The engine never invents a hue.
import { kelvinToLinear, linearToOklch, oklchToLinear, tintToward } from "../palette.js";
import { GOBO_PATTERNS, GOBO_WINDOW, goboOffset } from "../glsl/gobo.js";
import { scale } from "../vec.js";
export const D65 = 6504;
/** The tint a key's colour takes toward the palette's ground by default (`KeyOptions.tint`); the studio's kelvin panels use it too. */
export const KEY_DEFAULT_TINT = 0.15;
/** `kelvin` light tinted by `tint` 0..1 toward the ground's hue and chroma, at the light's own lightness. */
export function paletteLight(kelvin, tint, ramp) {
    const c = kelvinToLinear(kelvin);
    const [L] = linearToOklch(c);
    const [, C, h] = linearToOklch(ramp.ground);
    return tintToward(c, oklchToLinear(L, C, h), tint);
}
/** A light's `specular` prop as its uniform: 0..1, default 1. */
export const specularOf = (v) => Math.min(1, Math.max(0, v ?? 1));
export function ambient(level) {
    const props = { level };
    return {
        id: "ambient",
        laws: [],
        props,
        uniforms: { colour: scale(kelvinToLinear(D65), level) },
        resolve: (ramp) => ({ colour: scale(paletteLight(D65, 0.3, ramp), level) }),
        with: (p) => ambient(Number(p.level ?? level)),
        glsl: /* glsl */ `
uniform vec3 u_$_colour;
LightSum light_$(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = u_$_colour;
  r.spec = vec3(0.0); // not-colour: no highlight
  return r;
}
`,
    };
}
/**
 * A light behind the sheet, checked: a RangeError when its direction (or bulb) is not behind, or when it carries a
 * front-only term. `z` is the key's `dir` z, or the lamp's `at` z; `front` names the front-only options it was given.
 */
export function behindOf(light, behind, z, zName, front) {
    if (!behind)
        return false;
    if (!(Number.isFinite(z) && z < 0))
        throw new RangeError(`paint-kit: a ${light} behind the sheet needs ${zName} below 0 (behind the sheet), got ${z}`);
    if (front.length)
        throw new RangeError(`paint-kit: a ${light} behind the sheet takes no ${front.join(" or ")}: the back path reads none of it`);
    return true;
}
/**
 * The lambert lines of a key or a lamp: `lit` on the surface point's normal, and `ref` the reference a flat sheet
 * gets, for direction `l` (toward the light) and the reference direction's z `refZ` (an expression). On the front it is
 * the normal `s.n` and the front's +z; behind the sheet, the back's normal -s.n and its -z.
 */
export const lambert = (behind, refZ, refLine) => behind
    ? `  // Behind the sheet (Light.behind): the light falls on the sheet's back, whose normal is -s.n (a flat back faces -z).
  float lit = max((dot(-s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
${refLine(`-${refZ}`)}`
    : `  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
${refLine(refZ)}`;
/** A light behind gives no highlight: the back path reads only its diffuse term. */
export const NO_SPEC = `  r.spec = vec3(0.0); // not-colour: a light behind gives no highlight
`;
/** The window's own options (`GoboOptions`), which the leaves take none of. */
const WINDOW_ONLY = ["panes", "aspect", "tilt", "frame"];
/**
 * A gobo's uniforms, checked (a RangeError naming the field), or null when the key has no gobo. `goboOrigin` is the
 * plane offset of the declared direction `dir`, so the pattern's centre lands on the sheet's centre under it.
 * `goboPanes`, `goboAspect`, `goboTilt` (the tilt's cos and sin) and `goboFrame` are the window's; a leaves gobo
 * carries their defaults, which it never reads.
 */
export function goboOf(g, dir) {
    if (!g)
        return null;
    const pattern = GOBO_PATTERNS[g.pattern];
    if (pattern === undefined)
        throw new RangeError(`paint-kit: a key's gobo.pattern must be "window" or "leaves", got ${JSON.stringify(g.pattern)}`);
    const num = (name, v, ok, want) => {
        const x = Number(v);
        if (!(Number.isFinite(x) && ok(x)))
            throw new RangeError(`paint-kit: a key's gobo.${name} must be ${want}, got ${String(v)}`);
        return x;
    };
    const height = num("height", g.height, (x) => x > 0, "a number over 0");
    const scale = num("scale", g.scale, (x) => x > 0, "a number over 0");
    const soft = num("soft", g.soft, (x) => x >= 0, "a number at or above 0");
    const sway = num("sway", g.sway ?? 0, (x) => x >= 0, "a number at or above 0");
    if (pattern !== GOBO_PATTERNS.window) {
        const given = WINDOW_ONLY.filter((k) => g[k] != null);
        if (given.length)
            throw new RangeError(`paint-kit: a key's gobo.${given.join(", gobo.")} ${given.length === 1 ? "is" : "are"} for pattern "window" only, not "${g.pattern}"`);
    }
    const panes = g.panes ?? GOBO_WINDOW.panes;
    if (!(Array.isArray(panes) && panes.length === 2 && panes.every((n) => Number.isInteger(n) && n >= 1)))
        throw new RangeError(`paint-kit: a key's gobo.panes must be [cols, rows], two whole numbers at or above 1, got ${Array.isArray(g.panes) ? `[${g.panes.map(String).join(", ")}]` : String(g.panes)}`);
    const aspect = num("aspect", g.aspect ?? GOBO_WINDOW.aspect, (x) => x > 0, "a number over 0");
    const tilt = num("tilt", g.tilt ?? 0, () => true, "a finite number of degrees");
    // A frame under the mullions' width would show nothing: the mullion term already darkens the window's outer edge by
    // bar / 2 (glsl/gobo.ts pkGoboAxis), so the frame term only shows when it is wider. Rejected rather than ignored.
    const frame = num("frame", g.frame ?? GOBO_WINDOW.bar, (x) => x >= GOBO_WINDOW.bar, `a number at or above ${GOBO_WINDOW.bar} (the mullions' width)`);
    const turn = (tilt * Math.PI) / 180;
    return {
        goboPattern: pattern,
        goboHeight: height,
        goboScale: scale,
        goboSoft: soft,
        goboSway: sway,
        goboOrigin: goboOffset(height, dir),
        goboPanes: [panes[0], panes[1]],
        goboAspect: aspect,
        goboTilt: [Math.cos(turn), Math.sin(turn)],
        goboFrame: frame,
    };
}
/** A bounce's level, checked: a number 0..1, else a RangeError naming it. Null when the key has no bounce. */
export function bounceOf(b) {
    if (!b)
        return null;
    const level = Number(b.level);
    if (!(Number.isFinite(level) && level >= 0 && level <= 1))
        throw new RangeError(`paint-kit: a key's bounce.level must be a number from 0 to 1, got ${b.level}`);
    return level;
}
/** The structural shadow flag (`Light.shadow`) and the uniforms of a light's `shadow` option, or nothing without one. */
export function shadowOf(sh) {
    if (!sh)
        return {};
    const soft = Number(sh.soft);
    if (!Number.isFinite(soft) || soft < 0)
        throw new RangeError(`paint-kit: a light's shadow.soft must be a number at or above 0, got ${sh.soft}`);
    return { shadow: { ground: sh.ground === true }, soft };
}
/** Rotates `d` about the view axis (z) by `deg` degrees. */
export const swing = (d, deg) => {
    const a = (deg * Math.PI) / 180;
    return [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a), d[2]];
};
/**
 * A directional light. `dir` points from the surface toward the light (x right, y up, z toward the viewer).
 * `level` is how bright a flat sheet is under it: slopes facing the light get more, slopes facing away less.
 * Test positions: the declared `dir`, and that `dir` swung 60 degrees about the view axis (or the swing the sky law
 * asks for, to keep the sun's disc in the frame).
 */
export function key(opts, declared = opts) {
    return directional(opts, declared, null);
}
/** The key's light, or the sun's when `extra` says so: one GLSL path, so the key's own source does not change. */
export function directional(opts, declared, extra) {
    if (Math.hypot(...opts.dir) === 0)
        throw new RangeError(`paint-kit: lights.${extra?.id ?? "key"}'s dir must point somewhere, got [0, 0, 0]`);
    const kelvin = opts.kelvin ?? D65;
    const tint = opts.tint ?? KEY_DEFAULT_TINT;
    const front = ["shadow", "bounce", "gobo"].filter((k) => opts[k]);
    const behind = behindOf("key", opts.behind, opts.dir[2], "dir z", [...front]);
    const { shadow, soft } = shadowOf(opts.shadow);
    const bounce = bounceOf(opts.bounce);
    // The gobo's uniforms, placed by the declared direction (`declared.dir`), so a moved key slides the pattern from there.
    const gobo = goboOf(opts.gobo, declared.dir);
    const mask = () => gobo ?? {};
    // `bounce`: the bounce's level, a uniform only on a key with a bounce.
    const lift = () => (bounce === null ? {} : { bounce });
    // `rayDir` is the direction the shadow march runs: always `dir`, except under the "shadow-baked" test fault.
    const ray = (d) => (shadow ? { rayDir: d, soft: soft } : {});
    const own = extra?.uniforms ?? {};
    const head = extra?.head ?? "";
    const laws = behind ? ["transmit"] : ["relief", ...(shadow ? ["shadow"] : []), ...(gobo ? ["gobo"] : [])];
    return {
        id: extra?.id ?? "key",
        laws: extra ? [...laws, ...extra.laws] : laws,
        props: { ...opts },
        ...(extra?.flags ?? {}),
        ...(behind ? { behind: true } : {}),
        ...(shadow ? { shadow } : {}),
        ...(bounce === null ? {} : { bounce: true }),
        ...(gobo ? { gobo: true } : {}),
        // `specDir` is the direction the specular lobe uses: always `dir`, except under the "spec-fixed-light" test fault.
        uniforms: { dir: [...opts.dir], specDir: [...opts.dir], colour: scale(kelvinToLinear(kelvin), opts.level), specular: specularOf(opts.specular), ...ray([...opts.dir]), ...lift(), ...mask(), ...own },
        resolve: (ramp) => ({ dir: [...opts.dir], specDir: [...opts.dir], colour: extra?.colour ? extra.colour(ramp) : scale(paletteLight(kelvin, tint, ramp), opts.level), specular: specularOf(opts.specular), ...ray([...opts.dir]), ...lift(), ...mask(), ...own }),
        with: extra ? extra.with : (p) => key({ ...opts, ...p }, declared),
        ...(opts.follow
            ? {
                frame: (_t, [px, py]) => {
                    const d = [opts.dir[0] + opts.follow * (px - 0.5), opts.dir[1] + opts.follow * (0.5 - py), opts.dir[2]];
                    return { dir: d, specDir: d, ...ray(d) };
                },
            }
            : {}),
        testPositions: (step, deg = 60) => ({ dir: step === 0 ? [...declared.dir] : swing(declared.dir, deg) }),
        glsl: /* glsl */ `
uniform vec3 u_$_dir;
uniform vec3 u_$_specDir;
uniform vec3 u_$_colour;
uniform float u_$_specular;
` + (extra?.decls ?? "") + (gobo ? KEY_GOBO : "") + /* glsl */ `LightSum light_$(Surf s, MatOut m) {
` + head + /* glsl */ `  vec3 l = normalize(u_$_dir);
` + lambert(behind, "l.z", (z) => `  float ref = max((${z} + m.wrap) / (1.0 + m.wrap), 0.2);\n`) + /* glsl */ `  LightSum r;
  r.diffuse = u_$_colour * (lit / ref);
` + (behind ? NO_SPEC : /* glsl */ `  r.spec = u_$_colour * specColour(m, s.n, normalize(u_$_specDir), s.view, u_$_specular);
`) + (gobo ? KEY_GOBO_MASK : "") + (extra?.gate ?? "") + /* glsl */ `  return r;
}
` + (shadow ? keyRay(head) : "") + (bounce === null ? "" : keyBounce(head)) + (extra?.tail ?? ""),
    };
}
/**
 * A key's gobo (`Light.gobo`): its uniforms and `float gobo_$(Surf s)`, the share of the key's light the gobo passes at
 * the point, read along the key's direction as drawn (`u_$_dir`, so a moved or pointer-tilted key slides the pattern).
 */
const KEY_GOBO = /* glsl */ `uniform float u_$_goboPattern;
uniform float u_$_goboHeight;
uniform float u_$_goboScale;
uniform float u_$_goboSoft;
uniform float u_$_goboSway;
uniform vec2 u_$_goboOrigin;
uniform vec2 u_$_goboPanes;
uniform float u_$_goboAspect;
uniform vec2 u_$_goboTilt;
uniform float u_$_goboFrame;
float gobo_$(Surf s) { return pkGobo(s.q, normalize(u_$_dir), u_$_goboPattern, u_$_goboHeight, u_$_goboScale, u_$_goboSoft, u_$_goboSway, u_$_goboOrigin, u_$_goboPanes, u_$_goboAspect, u_$_goboTilt, u_$_goboFrame); }
`;
/**
 * The gobo on the key's own light: its diffuse and its highlight, and nothing else the key adds (its bounce is its own
 * `bounce_$`). Under the test fault `gobo-on-albedo` the key leaves its light whole and the shade pass multiplies the
 * surface's albedo by `gobo_$` instead (shade.ts `shadeSource`).
 */
const KEY_GOBO_MASK = /* glsl */ `#ifndef PK_FAULT_GOBO_ON_ALBEDO
  float g = gobo_$(s);
  r.diffuse *= g;
  r.spec *= g;
#ifdef PK_FAULT_FILL_GOBO_SHADOWED
  pkGoboVis = g;
#endif
#endif
`;
/** A casting key's ray: toward the light everywhere, with no end to its run. `head`: DirectionalExtra's (a key's is empty). */
const keyRay = (head) => /* glsl */ `uniform vec3 u_$_rayDir;
uniform float u_$_soft;
vec4 ray_$(Surf s) {${head ? "\n" + head : ""} return vec4(normalize(u_$_rayDir), 1e3); }
`;
/**
 * A key's bounce (`Light.bounce`): its own function, which the shade pass adds to the diffuse sum after the key's light,
 * outside what masks the key's own light (the cast's visibility, `pkShadowLost`), since the bounce reaches a face from
 * the ground and not along the key.
 */
const keyBounce = (head) => /* glsl */ `uniform float u_$_bounce;
vec3 bounce_$(Surf s, MatOut m) {${head ? "\n" + head : ""} return pkBounce(u_$_colour, u_$_bounce, normalize(u_$_dir), s.n); }
`;
