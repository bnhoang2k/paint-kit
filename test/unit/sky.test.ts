// The sky law's verdict and its pure helpers (src/checks/laws/sky.ts `skyVerdict`, `skyMeasured`, `departure`, `change`)
// and its camera rule (relight.ts CAMERA_MAPS `{ needs }`, view.ts `needsVerdict`). Readings here are made up to sit on
// each side of the limits; the page's own readings are test/pages/sky/sky.test.ts's.
import { describe, expect, it } from "vitest";
import { CAMERA_MAPS, LAWS } from "../../src/checks/relight.ts";
import { change, departure, swingInView, discInFrame, DOME_HALO, highlightFromSky, noStrip, sunBelowHorizon, outsideSuns, skyMeasured, skyRoles, skyVerdict, type SkyReading, type SunPart } from "../../src/checks/laws/sky.ts";
import type { LightInfo } from "../../src/checks/laws/ctx.ts";
import { lamp } from "../../src/engine/lights/lamp.ts";
import { needsVerdict } from "../../src/checks/laws/view.ts";
import { sunDiscPixel } from "../../src/engine/camera.ts";
import { sun } from "../../src/engine/lights/sun.ts";
import { ambient, key, swing as swingDir } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { TEST_FAULTS } from "../../src/engine/paint.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import type { Camera, Light } from "../../src/engine/types.ts";
import { MILD } from "../pages/camera/scene.js";
import { partText, partsAt } from "../verdict.ts";

const LIM = { scale: 0.019, others: 0.001, place: 4, shift: 3, bright: 9 };
const HOST = { kind: "host" as const, why: "paint-kit: camera() in host mode: ..." };

/** A reading that passes, with its numbers overridable. */
const good = (o: { dome?: number; matte?: number; pool?: number; doubled?: number; off?: number; sun?: SunPart } = {}): SkyReading => ({
  sky: 2,
  level: 0.95,
  patches: {
    dome: { px: 142080, at1: 100, departure: o.dome ?? 0 },
    matte: { px: 210720, at1: 50, departure: o.matte ?? 0.0005 },
    pool: { px: 134880, at1: 20, departure: o.pool ?? 0.0007 },
  },
  others: { lights: [0, 1], doubled: o.doubled ?? 0, off: o.off ?? 0 },
  sun: o.sun ?? { notJudged: "no light on the page emits into the dome (lights.sun)" },
});

/** A sun part (c) that passes: the disc on sunDiscPixel at both positions, and a highlight that moves 300 px along the glint's motion (leftward). */
const sunGood = (o: { off0?: number; off1?: number; move?: number; bright?: number } = {}): SunPart => {
  const glint = [[600, -300], [300, -300]];
  const at = (x: number, y: number, off = 0) => ({ at: [x, y] as [number, number], centroid: [x + off, y] as [number, number], off, px: 36 });
  const m = o.move ?? 300;
  const b = o.bright ?? m;
  const slot = { name: "the strip (sheen slot 2)", slot: 2, specular: [[600, 300], [600 - m, 300]] as [[number, number], [number, number]], bright: [[600, 300], [600 - b, 300]] as [[number, number], [number, number]] };
  return {
    light: 0,
    places: [at(799, 79, o.off0 ?? 0.1), at(161, 79, o.off1 ?? 0.2)],
    highlight: { specular: slot.specular, bright: slot.bright, read: 20000, dir: glint as [number[], number[]], dull: [], offFrame: [], slots: [slot] },
  };
};

describe("skyVerdict", () => {
  it("passes when every patch doubles and the dome ignores the other lights", () => {
    const v = skyVerdict(good(), LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toMatch(/^sky pass \(\(a\) .*dome.*; \(a\) .*matte.*; \(a\) .*pool.*; \(b\) with lights 0, 1 at twice their levels .*under 0\.001; \(c\) not judged: no light on the page emits into the dome \(lights\.sun\)\)$/);
    expect(v.measured).toEqual({ "sky.dome": 0, "sky.domePx": 142080, "sky.matte": 0.0005, "sky.mattePx": 210720, "sky.pool": 0.0007, "sky.poolPx": 134880, "sky.scale": 0.0007, "sky.others": 0 });
  });

  it.each(["dome", "matte", "pool"] as const)("fails (a) on the %s alone when it does not double", (n) => {
    const v = skyVerdict(good({ [n]: 0.5 }), LIM);
    expect(v.status).toBe("fail");
    expect(v.line).toContain(`(a) FAIL: ${n} does not scale with the sky`);
    expect(v.line.match(/\(a\) FAIL/g)).toHaveLength(1);
    expect(partsAt(v, "fail", "b")).toEqual([]);
    expect(v.measured["sky.scale"]).toBe(0.5);
  });

  it("a departure at the limit fails (a): the limit is strict", () => {
    expect(skyVerdict(good({ matte: 0.019 }), LIM).status).toBe("fail");
  });

  it.each([
    ["doubled", { doubled: 1, off: 0 }],
    ["off", { doubled: 0, off: 0.002 }],
  ] as const)("fails (b) when the dome follows the other lights (%s)", (_, o) => {
    const v = skyVerdict(good(o), LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "b", "fail")).toMatch(/^the visible sky follows the page's other lights/);
    expect(partsAt(v, "fail", "a")).toEqual([]);
    expect(v.measured["sky.others"]).toBe(Math.max(o.doubled, o.off));
  });

  it("is partial when nothing is read, and fails when the linear read breaks", () => {
    expect(skyVerdict({ notRead: "no sky light (a surround) is on" }, LIM)).toEqual({ status: "partial", line: "sky PARTIAL (no sky light (a surround) is on)", measured: {} });
    const b = skyVerdict({ broken: "paint-kit: oops" }, LIM);
    expect(b.status).toBe("fail");
    expect(b.line).toBe("sky FAIL (the linear read throws: paint-kit: oops)");
  });

  it("is partial on a patch it cannot read, and still judges the rest", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const partial = { ...r, patches: { ...r.patches, pool: { notRead: "12 px, under 400" } } };
    const v = skyVerdict(partial, LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "a", "partial")).toContain("pool: 12 px, under 400");
    expect(v.measured["sky.pool"]).toBeUndefined();
    expect(v.measured["sky.scale"]).toBe(0.0005);
    // A fail in a read patch outranks the partial.
    expect(skyVerdict({ ...partial, patches: { ...partial.patches, matte: { px: 1000, at1: 1, departure: 0.3 } } }, LIM).status).toBe("fail");
  });

  it("(b) is not applicable when no other light can be changed: it leaves the verdict as it was", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const v = skyVerdict({ ...r, others: { notApplicable: "the page has no light but the sky that is on, so no other light can be changed" } }, LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toContain("(b) not applicable: the page has no light but the sky");
    expect(partsAt(v, "partial", "b")).toEqual([]);
    expect(v.measured["sky.others"]).toBeUndefined();
    // Not applicable never hides a fail elsewhere.
    expect(skyVerdict({ ...r, patches: { ...r.patches, dome: { px: 9000, at1: 1, departure: 0.3 } }, others: { notApplicable: "x" } }, LIM).status).toBe("fail");
    expect(skyMeasured({ notRead: "x" })).toEqual({});
  });

  it("(b) not read (the dome holds too few px) is still partial", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const v = skyVerdict({ ...r, others: { notRead: "the dome holds 12 px outside the suns' discs and glows, under 400" } }, LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "b", "partial")).toContain("the dome holds 12 px");
  });

  it("the matte patch is not applicable when the page has no matte, and stays partial when its slot exists but is small", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const none = skyVerdict({ ...r, patches: { ...r.patches, matte: { notApplicable: "the page has no material that mirrors nothing" } } }, LIM);
    expect(none.status).toBe("pass");
    expect(none.line).toContain("(a) matte: not applicable: the page has no material that mirrors nothing");
    expect(none.measured["sky.matte"]).toBeUndefined();
    expect(none.measured["sky.scale"]).toBe(0.0007);
    const small = skyVerdict({ ...r, patches: { ...r.patches, matte: { notRead: "12 px, under 400 (fully covered sheet with no ink on a slot that mirrors nothing)" } } }, LIM);
    expect(small.status).toBe("partial");
    expect(partText(small, "a", "partial")).toContain("matte: 12 px, under 400");
  });

  it("a fail in a patch outranks every not-applicable part", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const v = skyVerdict({ ...r, patches: { ...r.patches, matte: { notApplicable: "x" }, pool: { px: 9000, at1: 1, departure: 0.2 } }, others: { notApplicable: "y" } }, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toContain("pool does not scale with the sky");
  });
});

describe("the sky law with a lamp's halo (Task 27 part A round 2)", () => {
  // A light as `__paint.lights()` reports it (hook.ts): its flags from the engine's own Light.
  const info = (l: Light): LightInfo => ({ id: l.id, laws: [...l.laws], props: l.props, ...(l.dome ? { dome: true as const } : {}), ...(l.inAir ? { inAir: true as const } : {}) });
  const HALO_LAMP = { at: [0.4, 0.1, 0.9] as [number, number, number], aim: [0.42, 0.45, 0] as [number, number, number], cone: 20, soft: 6, level: 1.1, kelvin: 3000, scatter: 0.5 };
  const page = [key({ dir: [-0.6, 0.55, 0.65], level: 0.5 }), ambient(0.15), sky({ level: 0.95, zenith: 1, horizon: 0.5 }), sun({ dir: [0.4924, 0.85287, 0.17365], level: 0.85 }), lamp(HALO_LAMP)];

  it("(b) changes no light that puts light into the dome: not the sky, not a sun (dome), not a halo lamp (inAir)", () => {
    const roles = skyRoles(page.map(info), 2);
    expect(roles).toEqual({ others: [0, 1], suns: [3], halos: [4] });
    // The halo lamp is inAir, not dome: the sun alone is read as a sun.
    expect(info(page[4]!).dome).toBeUndefined();
    // A lamp with no scatter is an ordinary other light; a halo lamp at level 0 is off and makes no halo.
    expect(skyRoles([...page.slice(0, 4), lamp({ ...HALO_LAMP, scatter: null })].map(info), 2)).toEqual({ others: [0, 1, 4], suns: [3], halos: [] });
    expect(skyRoles([...page.slice(0, 4), lamp({ ...HALO_LAMP, level: 0 })].map(info), 2).halos).toEqual([]);
  });

  it("reads the dome as partial while a halo is on, says why, and still judges (b) and the other patches", () => {
    const r = good() as Extract<SkyReading, { patches: unknown }>;
    const v = skyVerdict({ ...r, patches: { ...r.patches, dome: { notRead: `${DOME_HALO} (light 4), and no page yet tests the sky with a halo` } } }, LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "a", "partial")).toContain("dome: a lamp's halo lights the dome (light 4)");
    expect(v.line).toContain("(b) with lights 0, 1 at twice their levels");
    expect(v.measured["sky.dome"]).toBeUndefined();
    expect(v.measured["sky.scale"]).toBe(0.0007);
    // A fail in a read patch outranks the halo's partial.
    expect(skyVerdict({ ...r, patches: { ...r.patches, dome: { notRead: DOME_HALO }, matte: { px: 1000, at1: 1, departure: 0.3 } } }, LIM).status).toBe("fail");
  });
});

describe("skyVerdict, part (c): the sun's disc and highlight", () => {
  it("is not judged on a page with no sun: (c) names why and the status stands on (a) and (b)", () => {
    const v = skyVerdict(good(), LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toMatch(/; \(c\) not judged: no light on the page emits into the dome \(lights\.sun\)\)$/);
    expect(v.measured["sky.sunPlace"]).toBeUndefined();
  });

  it("passes when the disc sits on sunDiscPixel at both positions and the strip's highlight follows the glint", () => {
    const v = skyVerdict(good({ sun: sunGood() }), LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/\(c\) light 0's disc sits at \(799\.1, 79\.0\) over 36 px against sunDiscPixel \(799\.0, 79\.0\) at test position 0 .* at worst 0\.20 px off, within 4; \(c\) on the strip, toward the glint the mirrored direction places: highlight pass/);
    expect(v.measured["sky.sunPlace"]).toBe(0.2);
    expect(v.measured["sky.sunPx"]).toBe(36);
    expect(v.measured["sky.sunShift"]).toBe(300);
    expect(v.measured["sky.sunBright"]).toBe(300);
  });

  it.each([
    ["the declared position", { off0: 4.5 }],
    ["the swung position", { off1: 640 }],
  ] as const)("fails (c) when the disc is off sunDiscPixel at %s, and (a) and (b) hold", (_, o: { off0?: number; off1?: number }) => {
    const v = skyVerdict(good({ sun: sunGood(o) }), LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "c", "fail")).toContain("the sun's disc is not where its light is");
    expect(partsAt(v, "fail", "ab")).toEqual([]);
    expect(v.measured["sky.sunPlace"]).toBe(Math.max(o.off0 ?? 0.1, o.off1 ?? 0.2));
  });

  it("a disc at the limit passes (c): within is inclusive", () => {
    expect(skyVerdict(good({ sun: sunGood({ off1: 4 }) }), LIM).status).toBe("pass");
  });

  it.each([
    ["stays put", { move: 0 }],
    ["moves against the glint", { move: -50 }],
    ["moves but its brightest part stays put", { bright: 0 }],
  ] as const)("fails (c) by highlightVerdict when the strip's highlight %s", (_, o) => {
    const v = skyVerdict(good({ sun: sunGood(o) }), LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "c", "fail")).toMatch(/^on the strip, toward the glint the mirrored direction places: highlight FAIL/);
    expect(v.line, "the disc holds").not.toContain("the sun's disc is not where its light is");
  });

  it("is partial on (c) when it cannot read the sun, and a fail elsewhere outranks it", () => {
    const sunPart = { notRead: "at test position 1 the sun's disc centre (sunDiscPixel) is behind the eye" };
    const v = skyVerdict(good({ sun: sunPart }), LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "c", "partial")).toContain("at test position 1");
    expect(skyVerdict(good({ sun: sunPart, matte: 0.5 }), LIM).status).toBe("fail");
  });
});

describe("skyVerdict, part (c) on a page with no glossy material", () => {
  it("noStrip names why when no material declares the highlight law, and is null when one does", () => {
    expect(noStrip([{ id: "water", laws: [] }])).toMatch(/^no material on the page declares the highlight law/);
    expect(noStrip([{ id: "water", laws: ["highlight"] }])).toBeNull();
  });

  it("judges the disc's place and calls the strip's highlight not applicable: the status stands on the place", () => {
    const sg = sunGood() as Extract<SunPart, { places: unknown }>;
    const v = skyVerdict(good({ sun: { light: 0, places: sg.places, highlight: { notApplicable: "no material on the page declares the highlight law" } } }), LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/\(c\) light 0's disc sits at .*within 4; \(c\) on the strip: not applicable: no material on the page declares the highlight law\)$/);
    expect(v.measured["sky.sunPlace"]).toBe(0.2);
    expect(v.measured["sky.sunShift"]).toBeUndefined();
    // A disc off its place still fails (c).
    const bad = sunGood({ off0: 40 }) as Extract<SunPart, { places: unknown }>;
    expect(skyVerdict(good({ sun: { light: 0, places: bad.places, highlight: { notApplicable: "x" } } }), LIM).status).toBe("fail");
  });
});

describe("highlightFromSky: the highlight law under a perspective camera takes the sky law's part (c)", () => {
  const skyOf = (sun: SunPart) => skyVerdict(good({ sun }), LIM);
  it("passes when (c) passes, naming the sky law", () => {
    const v = highlightFromSky(skyOf(sunGood()))!;
    expect(v.status).toBe("pass");
    expect(v.line).toMatch(/^highlight pass \(judged by sky \(c\): light 0's disc sits at .*; on the strip, toward the glint the mirrored direction places: highlight pass/);
  });
  it("fails when the strip's highlight fails, and when the disc is off", () => {
    const f = highlightFromSky(skyOf(sunGood({ move: 0 })))!;
    expect(f.status).toBe("fail");
    expect(f.line).toMatch(/^highlight FAIL \(judged by sky \(c\): .*FAIL: on the strip/);
    expect(highlightFromSky(skyOf(sunGood({ off0: 40 })))!.status).toBe("fail");
  });
  it("is partial when (c) is partial (the sun could not be read)", () => {
    const p = highlightFromSky(skyOf({ notRead: "at test position 1 the sun's disc centre (sunDiscPixel) is behind the eye" }))!;
    expect(p.status).toBe("partial");
    expect(p.line).toMatch(/^highlight PARTIAL \(judged by sky \(c\): PARTIAL: at test position 1/);
  });
  it("is partial, never a pass, when no material declares the highlight law: the disc's place is not a highlight", () => {
    const sg = sunGood() as Extract<SunPart, { places: unknown }>;
    const strip = { notApplicable: "no material on the page declares the highlight law, so the sun's highlight has no strip to be read on" };
    const v = highlightFromSky(skyOf({ light: 0, places: sg.places, highlight: strip }))!;
    expect(v.status).toBe("partial");
    expect(v.line).toMatch(/^highlight PARTIAL \(judged by sky \(c\): .*within 4; PARTIAL: on the strip: not applicable: no material on the page declares the highlight law/);
    // A disc off its place is still a fail.
    const off = sunGood({ off0: 40 }) as Extract<SunPart, { places: unknown }>;
    expect(highlightFromSky(skyOf({ light: 0, places: off.places, highlight: strip }))!.status).toBe("fail");
  });
  it("defers to nothing when the sky law was not read, judged no sun (no dome light), or read nothing: the highlight stays partial", () => {
    expect(highlightFromSky(undefined)).toBeNull();
    expect(highlightFromSky(skyOf({ notJudged: "no light on the page emits into the dome (lights.sun)" }))).toBeNull();
    expect(highlightFromSky({ status: "partial", line: "sky PARTIAL (the page draws through ...)", measured: {} })).toBeNull();
  });
});

describe("LAWS.highlight under a perspective camera", () => {
  const ctx = (done: object | undefined) => ({ h: { hook: async () => ({ camera: PERSPECTIVE }) }, target: {}, lights: [], th: () => 0, done }) as never;
  const PERSPECTIVE = { kind: "perspective", eye: [0, -0.7, 0.13], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 };
  it("is judged by the sky law's (c) from the same run", async () => {
    expect(CAMERA_MAPS.highlight).toMatchObject({ deferTo: "sky" });
    const r = await LAWS.highlight(ctx({ sky: skyVerdict(good({ sun: sunGood() }), LIM) }));
    expect(r.status).toBe("pass");
    expect(r.line).toMatch(/^highlight pass \(judged by sky \(c\)/);
    const f = await LAWS.highlight(ctx({ sky: skyVerdict(good({ sun: sunGood({ move: 0 }) }), LIM) }));
    expect(f.status).toBe("fail");
  });
  it("stays partial, naming the camera, with no sky law in the run or no dome light", async () => {
    for (const done of [undefined, {}, { sky: skyVerdict(good(), LIM) }]) {
      const r = await LAWS.highlight(ctx(done));
      expect(r.status).toBe("partial");
      expect(r.line).toMatch(/^highlight PARTIAL \(the page draws through a perspective camera/);
    }
  });
});

describe("the sky law's (c) with the sun under the horizon", () => {
  it("names a sun at or below up's horizon as not read, so (c) is partial and not a fail", () => {
    expect(sunBelowHorizon([0, 0.5, 0.8], [0, 0, 1], 0)).toBeNull();
    const swung = sunBelowHorizon([0, 0.5, 0.8], [0, -1, 0], 1); // a non-+z up that puts the sun under
    expect(swung).toContain("at test position 1 the sun is at or below the horizon");
    expect(sunBelowHorizon([1, 0, 0], [0, 0, 1], 0), "on the horizon").not.toBeNull();
    const v = skyVerdict(good({ sun: { notRead: swung! } }), LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "c", "partial")).toContain("at test position 1 the sun is at or below the horizon");
    expect(partsAt(v, "fail", "c")).toEqual([]);
  });
});

describe("the sky law's swing search (Decision 7)", () => {
  const view = { w: 960, h: 540 };
  // Looks level along +y at height 0.5: the horizon sits mid-frame, a low sun ahead shows, one behind the eye does not.
  const cam: Camera = { kind: "perspective", eye: [0, -1, 0.5], target: [0, 0, 0.5], up: [0, 0, 1], fovY: 40 };
  const DISC = 0.27;
  it("keeps 60 degrees when the swung disc is in view, and shrinks to the largest 0.5 step that keeps the whole disc otherwise", () => {
    // A low sun 30 degrees from +x: swung 60 degrees about z it lands straight ahead, so the full swing stays.
    expect(swingInView(cam, [0.86, 0.5, 0.087], DISC, view)).toBe(60);
    // A low sun straight ahead: its 60-degree swing leaves the frame sideways, so the search steps down in 0.5s.
    const dir: [number, number, number] = [0, 0.9, 0.3];
    const found = swingInView(cam, dir, DISC, view);
    expect(found).not.toBeNull();
    expect(found!).toBeLessThan(60);
    expect(found! * 2).toBe(Math.round(found! * 2));
    expect(discInFrame(cam, swingDir(dir, found!), DISC, view)).toBe(true);
    expect(discInFrame(cam, swingDir(dir, found! + 0.5), DISC, view), "the next step up is not whole in frame").toBe(false);
  });
  it("rejects an angle whose centre is in frame but whose disc is clipped by an edge", () => {
    const dir: [number, number, number] = [0, 0.99, 0.087];
    // A 10 degree disc makes the clip obvious: a centre-only search would stop sooner.
    let centreOnly = 0;
    for (let deg = 60; deg > 0 && !centreOnly; deg -= 0.5) {
      const at = sunDiscPixel(cam, swingDir(dir, deg), view);
      if (at && at[0] >= 0 && at[0] <= view.w && at[1] >= 0 && at[1] <= view.h) centreOnly = deg;
    }
    const whole = swingInView(cam, dir, 10, view)!;
    expect(whole).toBeLessThan(centreOnly);
    expect(discInFrame(cam, swingDir(dir, centreOnly), 10, view)).toBe(false);
    expect(discInFrame(cam, swingDir(dir, whole), 10, view)).toBe(true);
  });
  it("is null when no swing above 0 keeps the disc in view", () => {
    expect(swingInView(cam, [0, -0.9, 0.3], DISC, view)).toBeNull();
  });
  it("is named in part (c) when it shrank, and not when it stayed 60", () => {
    const s = sunGood();
    if (!("places" in s)) throw new Error("sunGood has places");
    expect(skyVerdict(good({ sun: { ...s, swing: 42.5 } }), LIM).line).toContain("key B: swung 42.5 degrees to keep the sun in view");
    expect(skyVerdict(good({ sun: s }), LIM).line).not.toContain("swung");
  });
  it("hands the swing to the light's test position", () => {
    expect(key({ dir: [0.6, 0, 0.8], level: 1 }).testPositions!(1, 30)["dir"]).toEqual(swingDir([0.6, 0, 0.8], 30));
    expect(key({ dir: [0.6, 0, 0.8], level: 1 }).testPositions!(1)["dir"]).toEqual(swingDir([0.6, 0, 0.8], 60));
  });
});

describe("the sky law's (b) dome under a sun", () => {
  // test/pages/sun's camera and sun (notes.md): the disc lands in frame, at column 799, row 79.
  const v = { camera: { kind: "perspective", eye: [0, -0.64941, 0.13222], target: [0, 0, 0], up: [0, 0, 1], fovY: 60 } as Camera, w: 960, h: 600 };
  const dir: [number, number, number] = [0.4924, 0.85287, 0.17365];
  it("leaves out the pixels whose ray is within the glow's radius of the sun, round sunDiscPixel, and keeps the rest", () => {
    const at = sunDiscPixel(v.camera, dir, v)!;
    const centre = Math.floor(at[1]) * v.w + Math.floor(at[0]);
    const far = 5 * v.w + 5;
    const set = Int32Array.from([centre, far]);
    expect(outsideSuns(v, set, [])).toBe(set);
    expect([...outsideSuns(v, set, [{ dir, radius: 10 }])]).toEqual([far]);
    // A radius of 0.27 degrees (the disc alone) keeps a pixel 20 px from the centre; 10 degrees leaves it out.
    const near = Math.floor(at[1]) * v.w + Math.floor(at[0]) + 20;
    expect([...outsideSuns(v, Int32Array.from([near]), [{ dir, radius: 0.27 }])]).toEqual([near]);
    expect([...outsideSuns(v, Int32Array.from([near]), [{ dir, radius: 10 }])]).toEqual([]);
  });
});

describe("the sky law's sums", () => {
  const set = Int32Array.from([0, 1, 2]);
  it("departure: 0 for an exact doubling, |X2 - 2 X1| over 2 X1 per pixel otherwise, of a difference of two frames", () => {
    expect(departure(set, [1, 2, 3], [2, 4, 6])).toEqual({ at1: 6, departure: 0 });
    // A rise on one pixel and a fall on another do not cancel: (1 + 1) / 12.
    expect(departure(set, [1, 2, 3], [3, 3, 6])!.departure).toBeCloseTo(2 / 12, 12);
    // X = a - b: a fill of 1 per pixel that stays 1 at 2L departs by half.
    expect(departure(set, [2, 2, 2], [3, 3, 3], [1, 1, 1], [2, 2, 2])!.departure).toBeCloseTo(0.5, 12);
    expect(departure(set, [1, 1, 1], [2, 2, 2], [1, 1, 1], [2, 2, 2])).toBeNull();
  });

  it("change: sum |Y' - Y| over sum Y, infinite on a black dome", () => {
    expect(change(set, [1, 2, 3], [1, 2, 3])).toBe(0);
    expect(change(set, [1, 2, 3], [2, 4, 6])).toBe(1);
    expect(change(set, [1, 2, 3], [0, 0, 0])).toBe(1);
    expect(change(set, [0, 0, 0], [1, 0, 0])).toBe(Infinity);
  });
});

describe("the sky law's camera rule", () => {
  it("needs a perspective camera: null under one, partial naming the ortho or host camera otherwise", () => {
    expect(CAMERA_MAPS.sky).toEqual({ needs: "rays that miss the sheet's plane (the visible sky above the horizon)" });
    expect(needsVerdict("sky", "x", MILD as Camera)).toBeNull();
    const o = needsVerdict("sky", "rays that miss", { kind: "ortho" })!;
    expect(o.status).toBe("partial");
    expect(o.line).toBe("sky PARTIAL (the page draws through the ortho camera (PaintOptions.camera unset or ortho), where every ray runs straight down and meets the sheet's plane; this law needs rays that miss, which only a perspective camera draws, so it is not read)");
    expect(needsVerdict("sky", "x", HOST)!.line).toMatch(/^sky PARTIAL \(the host draws through its own camera \(HostDraw\.camera\)/);
  });

  it("LAWS.sky reads partial under the ortho camera without reading the page", async () => {
    const calls: string[] = [];
    const h = { hook: async (src: string) => (calls.push(src), { camera: { kind: "ortho" } }) };
    const r = await LAWS.sky({ h, target: {}, lights: [], th: () => 0 } as never);
    expect(r.status).toBe("partial");
    expect(r.line).toMatch(/^sky PARTIAL \(the page draws through the ortho camera/);
    expect(calls.length).toBe(1);
  });
});

describe("the planted fault sky-albedo", () => {
  it("is a test fault whose ambient sum compiles only where the sky is seen", () => {
    expect(TEST_FAULTS).toContain("sky-albedo");
    const l = [key({ dir: [-0.6, 0.55, 0.65], level: 0.5 }), ambient(0.15), sky({ level: 0.95, zenith: 1, horizon: 0.5 })];
    const src = (camera: Camera["kind"]) => shadeSource([matte()], l, { defines: "#define PK_FAULT_SKY_ALBEDO\n", camera });
    // One ambient light: its light joins the painted sky's sum once, and the sky's block reads it.
    expect(src("perspective").match(/pkSkyAmbient \+= k\.diffuse;/g)).toHaveLength(1);
    expect(src("perspective")).toContain("L.diffuse = pkSkyAmbient;");
    // Under the ortho camera the sky is never seen, so the sum is not added.
    expect(src("ortho")).not.toContain("pkSkyAmbient +=");
  });
});

describe("the planted fault sky-fill-unscaled", () => {
  it("is a test fault whose branch is the sky's fill over its zenith's luminance, behind its own define", () => {
    expect(TEST_FAULTS).toContain("sky-fill-unscaled");
    const glsl = sky({ level: 0.95, zenith: 1, horizon: 0.5 }).glsl;
    const branch = glsl.slice(glsl.indexOf("#elif defined(PK_FAULT_SKY_FILL_UNSCALED)"));
    expect(branch.length).toBeLessThan(glsl.length);
    // The fault's fill: the honest fill divided by the zenith's luminance, and the honest fill after its #else.
    expect(branch).toMatch(/^#elif defined\(PK_FAULT_SKY_FILL_UNSCALED\)[\s\S]*r\.diffuse = u_\$_fill \* pkSurroundFill\(s\.n\) \/ max\(dot\(u_\$_zenith, w709\), 1e-6\);\n#else\n  r\.diffuse = u_\$_fill \* pkSurroundFill\(s\.n\);\n#endif/);
  });
});

describe("the planted fault sun-fixed", () => {
  it("is a test fault whose disc reads the declared direction, baked, behind its own define", () => {
    expect(TEST_FAULTS).toContain("sun-fixed");
    const glsl = sun({ dir: [0.4924, 0.85287, 0.17365], level: 0.85 }).glsl;
    expect(glsl).toMatch(/#ifdef PK_FAULT_SUN_FIXED\n  vec3 l = normalize\(vec3\(0\.492400, 0\.852870, 0\.173650\)\); \/\/ not-colour: [^\n]*\n#else\n  vec3 l = normalize\(u_\$_dir\);\n#endif/);
    // A moved sun keeps the declared direction baked (with() rebuilds from the declared options).
    const moved = sun({ dir: [0.4924, 0.85287, 0.17365], level: 0.85 }).with!({ dir: [-0.4924, 0.85287, 0.17365] }).glsl;
    expect(moved).toContain("vec3 l = normalize(vec3(0.492400, 0.852870, 0.173650));");
  });
});

describe("the planted fault sun-sheet-fixed (Task 25 part B round 2)", () => {
  it("is a test fault whose light on the sheet reads the declared direction in every function that lights it, and not the dome's", () => {
    expect(TEST_FAULTS).toContain("sun-sheet-fixed");
    const head = /#ifdef PK_FAULT_SUN_SHEET_FIXED\n  vec3 u_\$_dir = vec3\(0\.492400, 0\.852870, 0\.173650\); \/\/ not-colour: [^\n]*\n  vec3 u_\$_specDir = u_\$_dir; \/\/ not-colour: [^\n]*\n  vec3 u_\$_rayDir = u_\$_dir; \/\/ not-colour: [^\n]*\n#endif\n/;
    const glsl = sun({ dir: [0.4924, 0.85287, 0.17365], level: 0.85, shadow: { soft: 0.5 }, bounce: { level: 0.2 } }).with!({ dir: [-0.4924, 0.85287, 0.17365] }).glsl;
    // The head opens light_$, ray_$ and bounce_$, so each reads the baked direction; dome_$ has none.
    for (const fn of ["LightSum light_$(Surf s, MatOut m) {\n", "vec4 ray_$(Surf s) {\n", "vec3 bounce_$(Surf s, MatOut m) {\n"]) {
      const at = glsl.indexOf(fn);
      expect(at, fn).toBeGreaterThan(-1);
      expect(glsl.slice(at + fn.length), fn).toMatch(new RegExp("^" + head.source));
    }
    const dome = glsl.slice(glsl.indexOf("vec3 dome_$(Surf s) {"));
    expect(dome).not.toContain("PK_FAULT_SUN_SHEET_FIXED");
  });

  it("leaves the key's own source as it was: a key has no head", () => {
    const k = key({ dir: [0.4924, 0.85287, 0.17365], level: 0.85, shadow: { soft: 0.5 }, bounce: { level: 0.2 } }).glsl;
    expect(k).not.toContain("PK_FAULT_SUN_SHEET_FIXED");
    expect(k).toContain("LightSum light_$(Surf s, MatOut m) {\n  vec3 l = normalize(u_$_dir);");
    expect(k).toContain("vec4 ray_$(Surf s) { return vec4(normalize(u_$_rayDir), 1e3); }");
    expect(k).toContain("vec3 bounce_$(Surf s, MatOut m) { return pkBounce(u_$_colour, u_$_bounce, normalize(u_$_dir), s.n); }");
  });
});

describe("the planted fault sun-in-sky (Task 25 part B round 2)", () => {
  it("is a test fault that adds the glow's light, spread over the upper half sphere, outside the sun's cap in dome_$", () => {
    expect(TEST_FAULTS).toContain("sun-in-sky");
    const glsl = sun({ dir: [0.4924, 0.85287, 0.17365], level: 0.85 }).glsl;
    expect(glsl).toMatch(/#ifdef PK_FAULT_SUN_IN_SKY\n[^#]*  if \(c <= u_\$_glowCos\) k \+= 0\.050000;\n#endif\n  return u_\$_colour \/ max\(l\.z, 0\.2\) \* k;/);
  });
});
