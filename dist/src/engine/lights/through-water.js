const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** The wrapped light's uniforms under `in_`, as its GLSL is renamed from `$` to `$_in`. */
const lift = (u) => Object.fromEntries(Object.entries(u).map(([k, v]) => [`in_${k}`, v]));
/** The light's direction toward it, when it has one (a key); else straight down from above. */
const dirOf = (light) => unitOf(light.props.dir);
function unitOf(d) {
    if (!Array.isArray(d) || d.length !== 3 || !d.every((v) => typeof v === "number"))
        return [0, 0, 1];
    const l = Math.hypot(...d) || 1;
    return d.map((v) => v / l);
}
/** The flags of a light the wrapped light would lose (types.ts `Light`), and what each is on the page. */
const NOT_CARRIED = {
    surround: "a sky or a studio; add it beside the wrapped light",
    emits: "a light that glows by itself (an ember)",
    gobo: "a light with a gobo; drop the light's gobo option",
    bounce: "a light with a bounce; drop the light's bounce option",
    behind: "a light behind the sheet; the water is lit from the front",
    inAir: "a lamp with scatter; set the lamp's scatter to null",
};
export function throughWater(light, opts = {}) {
    // Its shadow would be dropped without a word: the shadow march does not follow the light through the water. Nor does any
    // other term the shade pass adds beside a light: it would be lost, or its GLSL left with nothing to call.
    if (light.shadow)
        throw new Error("paint-kit: lights.throughWater cannot wrap a light that casts a shadow; drop the light's shadow option");
    // A sun's light is a key's, and it is carried; its disc is in the sky (`dome`), where no water is, and it is left out.
    for (const [flag, what] of Object.entries(NOT_CARRIED))
        if (light[flag] && !(flag === "emits" && light.dome))
            throw new Error(`paint-kit: lights.throughWater cannot wrap ${what}`);
    const caustic = clamp01(opts.caustic ?? 1);
    const own = () => ({ caustic, ldir: dirOf(light) });
    return {
        id: "throughWater",
        laws: ["caustic"],
        props: { ...light.props, caustic },
        uniforms: { ...lift(light.uniforms), ...own() },
        resolve: (ramp) => ({ ...lift(light.resolve ? light.resolve(ramp) : light.uniforms), ...own() }),
        with(p) {
            const { caustic: k, ...rest } = p;
            const inner = light.with ? light.with(rest) : { ...light, props: { ...light.props, ...rest } };
            return throughWater(inner, { caustic: typeof k === "number" ? k : caustic });
        },
        ...(light.testPositions ? { testPositions: (step, swing) => light.testPositions(step, swing) } : {}),
        ...(light.frame ? { frame: (t, p) => {
                const u = light.frame(t, p);
                return { ...lift(u), ...(u.dir ? { ldir: unitOf(u.dir) } : {}) }; // the caustic follows a key that follows the pointer
            } } : {}),
        glsl: light.glsl.replaceAll("$", "$_in") +
            /* glsl */ `
uniform float u_$_caustic;
uniform vec3 u_$_ldir;
LightSum light_$(Surf s, MatOut m) {
  // The floor is flat: the wrapped light's diffuse is read at its normal, with no highlight.
  Surf f = s;
  f.n = vec3(0.0, 0.0, 1.0); // not-colour: the flat floor's normal
  f.height = 0.0;
  MatOut mf = m;
  mf.n = f.n;
  mf.spec = 0.0;
  LightSum lf = light_$_in(f, mf);
  LightSum ls = light_$_in(s, m);
  // The surface's slope here, once: the floor and the layer are met by the same refracted ray.
  vec2 g = waterAt(s.q, uTime).g;
  vec2 seen = waterSeen(s.q, g);
  float tc = uTime;
#ifdef PK_FAULT_STATIC_CAUSTICS
  // The test fault: a caustic baked once (t = 0) and laid over the picture where it is drawn, not where the eye
  // sees the floor through the water.
  seen = s.q;
  tc = 0.0;
#endif
  float px = 1.0 / min(uView.x, uView.y);
  // The field's lifted layer: where it covers, its caustic at its own depth (its own focus). Under full cover the
  // floor's caustic is hidden, so it is not computed (each caustic sums the waves 8 times).
  float cover = 0.0;
  vec2 ly = s.q;
  if (uWaterHasLayer > 0.5) {
    ly = waterLayerSeen(s.q, g);
#ifdef PK_FAULT_STATIC_CAUSTICS
    ly = s.q;
#endif
    cover = waterLayerOver(ly, seen).y;
  }
  float c = 1.0;
  if (cover < 1.0) c = waterCaustic(seen, tc, u_$_ldir, uWaterIor, waterBed(seen), px);
  if (cover > 0.0) {
    float cl = waterCaustic(ly, tc, u_$_ldir, uWaterIor, waterLayerDepth(), px);
    c = cover < 1.0 ? mix(c, cl, cover) : cl;
  }
  LightSum r;
  r.diffuse = lf.diffuse * mix(1.0, c, u_$_caustic);
  r.spec = ls.spec;
  return r;
}
`,
    };
}
