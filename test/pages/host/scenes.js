// The host page's paint calls (Phase 4 Task 17), each a copy of a standalone page's call so a host frame can be laid
// beside that page's frame. Every colour comes from the host page's tokens through `fromPage`.
import { fields, materials, lights, fromPage } from "paint-kit";
import { cameraScene } from "/test/pages/camera/scene.js";

/** test/pages/timeline.html's call: a paper sheet and one stateless timeline field whose settle time is 1 s. */
export function timeline() {
  const SETTLE_TICKS = 60; // timeline.html's: 1 s, the bump has risen and holds
  const bump = fields.shape({
    writes: ["height"],
    glsl: /* glsl */ `
      vec4 field(vec2 uv, vec2 q) {
        float rise = smoothstep(0.0, 1.0, uTime) * (1.0 - smoothstep(1.5, 2.5, uTime));
        return vec4(0.05 * rise * exp(-dot(q, q) * 6.0), 1.0, 0.0, 0.0);
      }`,
  });
  const stateless = {
    ...bump,
    init(gl, ctx) {
      return { ...bump.init(gl, ctx), stateful: false, settleTicks: SETTLE_TICKS };
    },
  };
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.4 }), stateless],
    materials: [materials.matte()],
    lights: [lights.key({ dir: [-0.7, 0.6, 0.6], level: 0.85 }), lights.ambient(0.15)],
  };
}

/** test/pages/grown.html's call: a reaction-diffusion field (stateful: it keeps a plate it steps tick by tick). */
export function grown() {
  return {
    seed: 1,
    detail: 0.6,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.reactionDiffusion()],
    materials: [materials.paper()],
    lights: [lights.key({ dir: [-0.45, 0.55, 0.7], level: 0.85 }), lights.ambient(0.35)],
  };
}

/**
 * Every part of the shade pass that reads the pixel's position: test/pages/film-foil.html's call (a matte panel, a film
 * panel and a foil panel, with the film and the foil reading the grating and the film's lobe), plus the finish's grain
 * (its default, 0.04) and a halftone screen after light (islands.html `?screen=1`'s values: cell 8, angle 45, bed at
 * ramp 0.5). The display output adds the grain and the dither; both outputs run the screen.
 */
export function printed() {
  const PANEL = { x: 0.24, half: [0.18, 0.35], crown: 0.0615, fall: 0.0175 };
  const FOIL = { x: 0.62, half: [0.14, 0.35], corner: 0.02, lift: 0.004, bevel: 0.01 };
  const GROOVE = [90, 60];
  const rad = (d) => (d * Math.PI) / 180;
  const panels = fields.shape({
    writes: ["height", "coverage", "slot", "param", "direction"],
    uniforms: { uPanelX: PANEL.x, uHalf: PANEL.half, uCrown: PANEL.crown, uFall: PANEL.fall, uFoilX: FOIL.x, uFoilHalf: FOIL.half, uFoilCorner: FOIL.corner, uFoilLift: FOIL.lift, uFoilBevel: FOIL.bevel, uGrooveA: [Math.cos(rad(GROOVE[0])), Math.sin(rad(GROOVE[0]))], uGrooveB: [Math.cos(rad(GROOVE[1])), Math.sin(rad(GROOVE[1]))] },
    glsl: /* glsl */ `
uniform vec2 uHalf, uFoilHalf, uGrooveA, uGrooveB;
uniform float uPanelX, uCrown, uFall, uFoilX, uFoilCorner, uFoilLift, uFoilBevel;
float foilSd(vec2 q) {
  vec2 d = abs(q - vec2(uFoilX, 0.0)) - uFoilHalf + uFoilCorner;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - uFoilCorner;
}
vec2 panelAt(vec2 q) { return vec2(q.x - (q.x < 0.0 ? -uPanelX : uPanelX), q.y) / uHalf; }
bool inPanel(vec2 p) { return abs(p.x) <= 1.0 && abs(p.y) <= 1.0; }
vec4 field(vec2 uv, vec2 q) {
  float d = foilSd(q);
  if (d <= 0.0) {
    float rim = smoothstep(-uFoilBevel, 0.0, d);
    return vec4(uFoilLift * (1.0 - rim * rim), 1.0, 0.0, 2.0);
  }
  vec2 p = panelAt(q);
  if (!inPanel(p)) return vec4(0.0, 1.0, 0.0, 0.0);
  return vec4(uCrown * (1.0 - p.x * p.x) - uFall * p.y * p.y, 1.0, 0.0, 1.0);
}
vec2 fieldDir(vec2 uv, vec2 q) {
  if (foilSd(q) > 0.0) return vec2(0.0);
  return q.x < uFoilX ? uGrooveA : uGrooveB;
}
float fieldParam(vec2 uv, vec2 q) {
  vec2 p = panelAt(q);
  if (foilSd(q) <= 0.0 || !inPanel(p)) return 0.0;
  float up = clamp(0.5 + 0.5 * p.y, 0.0, 1.0);
  return q.x < 0.0 ? up : 1.0 - up;
}
`,
  });
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent", "--accent-b"] }),
    fields: [panels],
    materials: [
      materials.matte({ tone: 0 }),
      materials.film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" }),
      materials.foil({ spacing: 1.5, orders: 2, pull: 0.3, pullTarget: "nearest" }),
    ],
    lights: [lights.key({ dir: [0.55, 0.05, 0.83], level: 0.85 }), lights.ambient(0.25)],
    tilt: { max: 20, drive: "none" },
    finish: { grain: 0.04, halftone: { cell: 8, angle: 45, ground: 0.5 } },
  };
}

/**
 * A key light that follows the engine pointer (`follow`), with a slow pointer ease, on timeline.html's paper sheet, so
 * the frame depends on where the eased pointer is at t, and so on every tick of a pointer path (Task 17 fix round 1:
 * row (d) pointer path). Builder numbers, chosen before any reading: follow 0.8 swings the key well across the sheet;
 * ease 0.1 makes the pointer lag its path by many ticks, so a draw that skipped the path's ticks would land elsewhere.
 * Task 19's row (b) passes ease 1 (no lag), so a live standalone frame and a host draw both land on the pointer, and
 * warp 0, so the sheet's slow drift (its macro warp moves with time) is off and the frame depends on the pointer alone.
 */
export function pointed(ease = 0.1, warp = 0.4) {
  return {
    seed: 1,
    pointer: { ease },
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp })],
    materials: [materials.matte()],
    lights: [lights.key({ dir: [-0.7, 0.6, 0.6], level: 0.85, follow: 0.8 }), lights.ambient(0.15)],
  };
}

/**
 * test/pages/halftone.html's call (Task 18): a paper sheet and fields.halftone over a picture drawn from the palette.
 * The halftone's own pass turns blending on (equation MAX) and binds a vertex array of its own. The picture function is
 * that page's, copied.
 */
export function halftone() {
  function picture({ ground: a, ink: b, stops }) {
    const accent = stops[2];
    const lum = (colour) => {
      const p = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      p.fillStyle = colour;
      p.fillRect(0, 0, 1, 1);
      const [r, g, bl] = p.getImageData(0, 0, 1, 1).data;
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [ground, ink] = lum(a) >= lum(b) ? [a, b] : [b, a];
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 300;
    const g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, ground);
    sky.addColorStop(1, accent);
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 0.45;
    g.fillStyle = ink;
    g.fillRect(0, 205, c.width, 40);
    g.globalAlpha = 1;
    const ball = g.createRadialGradient(205, 120, 8, 240, 150, 105);
    ball.addColorStop(0, ground);
    ball.addColorStop(1, ink);
    g.fillStyle = ball;
    g.beginPath();
    g.arc(240, 150, 95, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.75;
    g.fillStyle = ink;
    g.beginPath();
    g.arc(395, 75, 30, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    return c;
  }
  return {
    seed: 1,
    detail: 0.6,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.45 }), fields.halftone({ source: picture, cell: 16, angle: 45, grow: 0.75 })],
    materials: [materials.paper()],
    lights: [lights.key({ dir: [-0.7, 0.6, 0.4], level: 0.85 }), lights.ambient(0.15)],
  };
}

/** test/pages/paper.html's paint call, shared by `text` and `boxedText`. */
const paperCall = () => {
  return {
    seed: 1,
    detail: 0.6,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.35 }), fields.text()],
    materials: [materials.paper()],
    lights: [
      lights.lamp({ at: [0.2, -0.05, 0.8], aim: [0.22, 0.3, 0], cone: 22, soft: 8, level: 1.15, kelvin: 2900 }),
      lights.ambient(0.3),
    ],
  };
};

/**
 * test/pages/paper.html's call (Task 18): a paper sheet and fields.text under a lamp. fields.text reads the page's
 * `[data-paint-ink]` elements, so this puts paper.html's two (a heading and a paragraph) on the host page first, once.
 * The text field uploads its 2D canvas with the upload flip on, so it reads the pixel store flags.
 */
export function text() {
  if (!document.getElementById("host-text")) {
    const main = document.createElement("main");
    main.id = "host-text";
    main.innerHTML = `<h1 data-paint-ink data-paint-text="always">Night shift notes</h1>
  <p data-paint-ink data-paint-text="lit">The lamp on the rail decides what you can read. Words inside its pool sit
    sharp and black in the paper's fibres; words outside it sink back into the dark sheet until the light
    slides over them again. Move the lamp and the page reads differently.</p>`;
    document.body.append(main);
  }
  return paperCall();
}

/** test/pages/islands.html's call (Task 18): domed discs on a 5 x 3 grid at pitch 0.2, radius 0.07, bare ground between. */
export function islands() {
  const discs = fields.shape({
    writes: ["height", "coverage", "slot"],
    uniforms: { uPitch: 0.2, uRadius: 0.07, uDome: 0.03 },
    glsl: /* glsl */ `
uniform float uPitch, uRadius, uDome;
vec4 field(vec2 uv, vec2 q) {
  vec2 grid = vec2(5.0, 3.0);
  vec2 p = q + 0.5 * grid * uPitch;
  vec2 id = floor(p / uPitch);
  if (any(lessThan(id, vec2(0.0))) || any(greaterThanEqual(id, grid))) return vec4(0.0, 0.0, 0.0, -1.0);
  vec2 local = p - (id + 0.5) * uPitch;
  float r = length(local) / uRadius;
  float aa = 1.0 / min(uRes.x, uRes.y);
  float cov = 1.0 - smoothstep(-aa, aa, length(local) - uRadius);
  if (cov <= 0.0) return vec4(0.0, 0.0, 0.0, -1.0);
  return vec4(uDome * (1.0 - min(r * r, 1.0)), cov, 0.0, 0.0);
}
`,
  });
  return {
    seed: 1,
    detail: 0.6,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [discs],
    materials: [materials.sheen({ roughness: 0.3 })],
    lights: [lights.key({ dir: [-0.45, 0.55, 0.7], level: 0.6 }), lights.ambient(0.3)],
  };
}

/**
 * test/pages/shadow.html `?bare=1&ground=1`'s call (Task 18): a raised card on bare ground under a key that casts with
 * `shadow.ground`. (test/pages/lights-shadow.html has no bare ground: its one field is a sheet, coverage 1 everywhere.)
 */
export function shadowGround() {
  const CARD = { centre: [-0.12, 0.06], half: [0.25, 0.15], corner: 0.03, lift: 0.03, bevel: 0.01 };
  const card = fields.shape({
    writes: ["height", "coverage", "slot"],
    uniforms: { uCentre: CARD.centre, uHalf: CARD.half, uCorner: CARD.corner, uLift: CARD.lift, uBevel: CARD.bevel },
    glsl: /* glsl */ `
uniform vec2 uCentre, uHalf;
uniform float uCorner, uLift, uBevel;
float boxSd(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
vec4 field(vec2 uv, vec2 q) {
  float d = boxSd(q - uCentre, uHalf, uCorner);
  if (d > 0.0) return vec4(0.0, 0.0, 0.0, -1.0);
  float rim = smoothstep(-uBevel, 0.0, d);
  return vec4(uLift * (1.0 - rim * rim), 1.0, 0.0, 1.0);
}
`,
  });
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [card],
    materials: [materials.matte({ tone: 0 }), materials.paper({ tone: 0.5 })],
    lights: [lights.key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), lights.ambient(0.2)],
  };
}

/**
 * Task 19, row (e): timeline.html's call with its key at level 4 (the plan's row: "a value above 1 under a key at
 * level 4"), so the lit side of the sheet reads above 1 in linear light.
 */
export function bright() {
  const scene = timeline();
  return { ...scene, lights: [lights.key({ dir: [-0.7, 0.6, 0.6], level: 4 }), lights.ambient(0.15)] };
}

/**
 * Task 19, row (a): paper.html's call (fields.text under a lamp), with paper.html's heading and paragraph laid out
 * inside a box at `box` (CSS px, absolutely placed), so the surface's box and the text overlap and the text does not
 * depend on anything else on the host page. Builder numbers, chosen before any reading: the type sizes fit both
 * blocks inside the box at 240 x 140. Added to the page once.
 */
export function boxedText(box) {
  if (!document.getElementById("boxed-text")) {
    const main = document.createElement("main");
    main.id = "boxed-text";
    main.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;margin:0;padding:10px 12px;box-sizing:border-box;overflow:hidden`;
    main.innerHTML = `<h1 data-paint-ink data-paint-text="always" style="margin:0 0 6px;font:600 22px/1.15 Georgia, 'Times New Roman', serif">Night shift notes</h1>
  <p data-paint-ink data-paint-text="lit" style="margin:0;font:400 12px/1.45 Georgia, 'Times New Roman', serif">The lamp on the rail decides what you can
    read. Words inside its pool sit sharp and black in the paper's fibres; words outside it sink back into the dark
    sheet until the light slides over them again.</p>`;
    document.body.append(main);
  }
  return paperCall();
}

/** The page's words over a field that keeps state (reaction-diffusion). */
export function grownText(box) {
  const call = grown();
  boxedText(box);
  return { ...call, fields: [...call.fields, fields.text()] };
}

/** A box on the page at `box` (CSS px, absolutely placed, above the rest): the standalone canvas, or the host's placeholder. */
export function placed(tag, box) {
  const el = document.createElement(tag);
  el.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;display:block;z-index:1`;
  document.body.append(el);
  return el;
}

/**
 * Task 20: gives the host page the tokens of the standalone page `name` copies (test/pages/host/copies.css, light and
 * dark), before a copy's paint call reads them through `fromPage`. Links the sheet once and waits for it.
 */
export async function useTokens(name) {
  let link = document.getElementById("host-copies");
  if (!link) {
    link = document.createElement("link");
    link.id = "host-copies";
    link.rel = "stylesheet";
    link.href = "/test/pages/host/copies.css";
    const loaded = new Promise((ok, fail) => {
      link.onload = ok;
      link.onerror = () => fail(new Error("test host: copies.css did not load"));
    });
    document.head.append(link);
    await loaded;
  }
  document.documentElement.dataset.copy = name;
}

/** Task 20: test/pages/lights-shadow.html's call (a lamp that casts, a glow, ambient, on a sheet with warp 0.5). Its tokens: `useTokens("lights-shadow")`. */
export function lightsShadow() {
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.5 })],
    materials: [materials.matte()],
    lights: [
      lights.lamp({ at: [0.4, 0.1, 0.9], aim: [0.42, 0.45, 0], cone: 20, soft: 6, level: 1.1, kelvin: 3000, shadow: { soft: 0.8 } }),
      lights.glow({ at: [0.15, 0.8], radius: 0.2, level: 0.9, hues: "accents" }),
      lights.ambient(0.12),
    ],
  };
}

/**
 * Task 20: test/pages/water.html's call with no test switch (the plain floor): a pool over the whole surface with a card
 * on its floor, a key through the water and ambient. `w` x `h` is the floor picture's size (the page draws it at the
 * window's size; the host passes its rect's). The picture function is that page's, copied. Its tokens: `useTokens("water")`.
 */
export function water(w, h) {
  const WATER = { waves: 6, speed: 1, depth: 0.6 };
  const FLOOR = 1.0;
  function underPicture(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    const img = g.createImageData(w, h);
    const side = Math.min(w, h);
    const tile = side / 7;
    const edge = (d) => Math.min(1, Math.max(0, 0.5 - d));
    const card = { cx: w * 0.5, cy: h * 0.5, hw: side * 0.42, hh: side * 0.27, r: side * 0.04 };
    const roundBox = (x, y, b) => {
      const qx = Math.abs(x - b.cx) - (b.hw - b.r);
      const qy = Math.abs(y - b.cy) - (b.hh - b.r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - b.r;
    };
    const bars = [0, 1, 2].map((k) => ({ cx: card.cx - side * 0.08 + (k === 2 ? -side * 0.06 : 0), cy: card.cy - side * 0.1 + k * side * 0.08, hw: k === 2 ? side * 0.16 : side * 0.22, hh: side * 0.016, r: side * 0.016 }));
    const disc = { x: card.cx + side * 0.27, y: card.cy - side * 0.02, r: side * 0.08 };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const jx = Math.abs(((x + tile / 2) % tile) - tile / 2);
        const jy = Math.abs(((y + tile / 2) % tile) - tile / 2);
        let tone = 0.5 + 0.12 * edge(Math.min(jx, jy) - 1.5);
        tone += (0.05 - tone) * edge(roundBox(x, y, card));
        for (const b of bars) tone += (0.82 - tone) * edge(roundBox(x, y, b));
        tone += (0.62 - tone) * edge(Math.hypot(x - disc.x, y - disc.y) - disc.r);
        const o = (y * w + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(tone * 255);
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  return {
    seed: 1,
    detail: 0.5,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.water({ ...WATER, floor: FLOOR })],
    materials: [materials.water({ under: underPicture(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))) })],
    lights: [lights.throughWater(lights.key({ dir: [-0.35, 0.45, 0.82], level: 0.85 })), lights.ambient(0.3)],
  };
}

/**
 * Task 22 part B: test/pages/camera/index.html's call with no camera (the host passes one with each draw), built by the
 * one scene module both use (test/pages/camera/scene.js): a raised paper card with a sheen strip on bare ground, a key
 * from behind it and ambient. `plane`: that page's `?plane=1` sheet in place of the card, flat, covering the whole sheet,
 * its shade chunk defining PK_FIELD_UNBOUNDED, so its coverage runs to the horizon.
 */
export function camera(plane = false) {
  return cameraScene({ fields, materials, lights, fromPage }, { plane });
}

/** prepare.test.ts: every part that builds programs of its own under a camera (the twill's direction image, denim's derived image, slope moments). */
export function cloth() {
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.35 }), fields.twill({ wales: 48, angle: 63, scale: 0.35 })],
    materials: [{ ...materials.denim({ dye: "accent0", wear: 0.5 }), moments: true }],
    lights: [lights.key({ dir: [-0.45, 0.55, 0.7], level: 0.9 }), lights.ambient(0.3)],
  };
}

/** prepare.test.ts: a burn over a warped sheet, with the scorched paper's derived image under a camera. */
export function burn() {
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [fields.sheet({ warp: 0.5 }), fields.burn({ from: [0.2, 0.3], speed: 0.4, rag: 0.6, scorch: 0.5, startAt: 0 })],
    materials: [materials.paper({ scorch: true })],
    lights: [lights.key({ dir: [-0.45, 0.55, 0.7], level: 0.9 }), lights.ambient(0.3)],
  };
}

/** prepare.test.ts: a page's own shape whose GLSL does not compile. */
export function broken() {
  return { ...timeline(), fields: [fields.shape({ writes: ["height"], glsl: "vec4 field(vec2 uv, vec2 q) { return nothing; }" })] };
}
