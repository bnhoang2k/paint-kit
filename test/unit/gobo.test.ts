// The gobo (Phase 4 Task 8, engine side): `lights.key`'s `gobo` option (its checks, its uniforms, its law), the shade
// pass's PK_GOBO switch, the pattern on the key's own light and nowhere else (not the bounce, not the sky, not the
// albedo outside the planted fault), and the slide oracle `goboShift`.
import { describe, expect, it } from "vitest";
import { GOBO_MIN_Z, GOBO_WINDOW, goboOffset, goboShift } from "../../src/engine/glsl/gobo.ts";
import { goboVerdict, type GoboReading } from "../../src/checks/laws/gobo.ts";
import { peakShift } from "../../src/checks/laws/ctx.ts";
import { goboOf, key, type GoboOptions } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import { partText, partsAt } from "../verdict.ts";

const WINDOW: GoboOptions = { pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 };
const DIR: [number, number, number] = [-0.6, 0.55, 0.65];
/** `d` swung `deg` degrees about the view axis, as the key's second test position. */
const swing = (d: number[], deg: number) => {
  const a = (deg * Math.PI) / 180;
  return [d[0]! * Math.cos(a) - d[1]! * Math.sin(a), d[0]! * Math.sin(a) + d[1]! * Math.cos(a), d[2]!];
};
/** A unit direction at `el` degrees above the sheet, toward azimuth `az` degrees. */
const at = (el: number, az: number) => {
  const e = (el * Math.PI) / 180;
  const z = (az * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(z), Math.cos(e) * Math.sin(z), Math.sin(e)];
};
/** The body of the GLSL function that starts with `head`, up to its closing brace at the start of a line. */
const body = (src: string, head: string) => {
  const from = src.indexOf(head);
  expect(from).toBeGreaterThanOrEqual(0);
  // A one-line function ends on its own line.
  const line = src.slice(from, src.indexOf("\n", from));
  if (line.trimEnd().endsWith("}")) return line;
  return src.slice(from, src.indexOf("\n}", from) + 2);
};

/**
 * `src` less the sky's block for the test fault 'fill-gobo-shadowed' (lights/sky.ts), which multiplies the sky's fill by
 * the key's gobo only when that fault is on and the page has a gobo (`src` as it is on a page with no sky). The test
 * fault's own rows read it.
 */
const withoutFillGoboFault = (src: string) => {
  const head = "#if defined(PK_FAULT_FILL_GOBO_SHADOWED) && defined(PK_GOBO)\n";
  const from = src.indexOf(head);
  if (from < 0) return src;
  const to = src.indexOf("#endif\n", from) + "#endif\n".length;
  expect(src.indexOf(head, to), "one such block").toBe(-1);
  return src.slice(0, from) + src.slice(to);
};

describe("goboShift, the slide oracle", () => {
  it("slides against the light's move by height x the change of l.xy / l.z", () => {
    // Overhead to 45 degrees toward +x: l.xy / l.z goes from (0, 0) to (1, 0), so the pattern slides by -height in x.
    const [x, y] = goboShift(0.2, [0, 0, 1], [1, 0, 1]);
    expect(x).toBeCloseTo(-0.2, 12);
    expect(y).toBeCloseTo(0, 12);
    // Toward +y: it slides down.
    expect(goboShift(0.5, [0, 0, 1], [0, 2, 1])[1]).toBeCloseTo(-1, 12);
    // Back again is the opposite slide, and no move is no slide.
    const there = goboShift(0.3, DIR, swing(DIR, 60));
    const back = goboShift(0.3, swing(DIR, 60), DIR);
    expect(back[0]).toBeCloseTo(-there[0], 12);
    expect(back[1]).toBeCloseTo(-there[1], 12);
    expect(goboShift(0.3, DIR, DIR)).toEqual([-0, -0]);
  });

  it("takes a direction of any length, and grows in proportion to the height", () => {
    const a = goboShift(0.3, DIR, swing(DIR, 60));
    const b = goboShift(0.3, DIR.map((v) => v * 7), swing(DIR, 60).map((v) => v * 0.1));
    expect(b[0]).toBeCloseTo(a[0], 12);
    expect(b[1]).toBeCloseTo(a[1], 12);
    const c = goboShift(0.6, DIR, swing(DIR, 60));
    expect(c[0]).toBeCloseTo(2 * a[0], 12);
    expect(c[1]).toBeCloseTo(2 * a[1], 12);
  });

  it("stretches under a low light: the same turn throws the pattern 1 / tan(elevation) as far", () => {
    // A 60-degree swing about the view axis moves l.xy / l.z by a chord of 2 sin(30) x cot(el) = cot(el).
    for (const el of [60, 40, 20, 10]) {
      const s = goboShift(0.25, at(el, 30), at(el, 90));
      expect(Math.hypot(s[0], s[1])).toBeCloseTo(0.25 / Math.tan((el * Math.PI) / 180), 10);
    }
    const low = goboShift(0.25, at(20, 30), at(20, 90));
    const high = goboShift(0.25, at(60, 30), at(60, 90));
    expect(Math.hypot(...low) / Math.hypot(...high)).toBeCloseTo(Math.tan(Math.PI / 3) / Math.tan(Math.PI / 9), 10);
    // The plane offset itself lengthens the same way: height / tan(elevation) from the light's foot.
    expect(Math.hypot(...goboOffset(1, at(20, 0)))).toBeCloseTo(1 / Math.tan(Math.PI / 9), 10);
  });

  it("clamps a light at or under the horizon to l.z = GOBO_MIN_Z, as the GLSL does", () => {
    const [x, y] = goboOffset(1, [1, 0, 0]);
    expect(x).toBeCloseTo(1 / GOBO_MIN_Z, 10);
    expect(y).toBe(0);
    expect(Number.isFinite(goboOffset(1, [0, 1, -1])[1])).toBe(true);
    expect(() => goboOffset(1, [0, 0, 0])).toThrow(RangeError);
  });
});

describe("lights.key's gobo", () => {
  it("checks its options, naming the field", () => {
    expect(goboOf(undefined, DIR)).toBeNull();
    expect(goboOf(null, DIR)).toBeNull();
    const bad: [Partial<GoboOptions>, RegExp][] = [
      [{ pattern: "bars" as "window" }, /gobo\.pattern must be "window" or "leaves"/],
      [{ height: 0 }, /gobo\.height must be a number over 0/],
      [{ scale: -1 }, /gobo\.scale must be a number over 0/],
      [{ soft: -0.1 }, /gobo\.soft must be a number at or above 0/],
      [{ sway: Number.NaN }, /gobo\.sway must be a number at or above 0/],
    ];
    for (const [p, msg] of bad) expect(() => key({ dir: DIR, level: 1, gobo: { ...WINDOW, ...p } })).toThrow(msg);
  });

  it("checks the window's own options, naming each field", () => {
    const bad: [Partial<GoboOptions>, RegExp][] = [
      [{ panes: [0, 3] }, /gobo\.panes must be \[cols, rows\], two whole numbers at or above 1/],
      [{ panes: [2.5, 3] }, /gobo\.panes must be/],
      [{ panes: [3] as unknown as [number, number] }, /gobo\.panes must be/],
      [{ panes: [3, Number.NaN] }, /gobo\.panes must be/],
      [{ aspect: 0 }, /gobo\.aspect must be a number over 0/],
      [{ aspect: Number.POSITIVE_INFINITY }, /gobo\.aspect must be a number over 0/],
      [{ tilt: Number.NaN }, /gobo\.tilt must be a finite number of degrees/],
      [{ tilt: Number.POSITIVE_INFINITY }, /gobo\.tilt must be a finite number of degrees/],
      [{ frame: -0.01 }, /gobo\.frame must be a number at or above 0\.12/],
      // A frame under a mullion's width shows nothing: the mullion term already darkens the outer edge by bar / 2.
      [{ frame: 0 }, /gobo\.frame must be a number at or above 0\.12/],
      [{ frame: 0.05 }, /gobo\.frame must be a number at or above 0\.12/],
    ];
    for (const [p, msg] of bad) expect(() => key({ dir: DIR, level: 1, gobo: { ...WINDOW, ...p } }), JSON.stringify(p)).toThrow(msg);
    // The leaves take none of them: each one set is a RangeError that names it.
    const leaves: GoboOptions = { pattern: "leaves", height: 0.3, scale: 0.12, soft: 0.3 };
    for (const k of ["panes", "aspect", "tilt", "frame"] as const) {
      const v = k === "panes" ? [3, 3] : 1;
      expect(() => key({ dir: DIR, level: 1, gobo: { ...leaves, [k]: v } })).toThrow(new RegExp(`gobo\\.${k} is for pattern "window" only, not "leaves"`));
    }
    expect(() => goboOf({ ...leaves, tilt: 0, frame: 0.2 }, DIR)).toThrow(/gobo\.tilt, gobo\.frame are for pattern "window" only/);
    expect(() => goboOf({ ...WINDOW, panes: [1, 1], aspect: 2.5, tilt: -370, frame: 0.12 }, DIR)).not.toThrow();
  });

  it("with the window's options unset, its uniforms are the 3 x 3 square window's of before, and each option is a uniform", () => {
    // The uniforms a window gobo carried before the options, plus the options at their defaults: 3 x 3 panes, aspect 1,
    // no turn (cos 1, sin 0), and a frame as wide as a mullion.
    const before = { goboPattern: 0, goboHeight: 0.3, goboScale: 0.2, goboSoft: 0.3, goboSway: 0, goboOrigin: goboOffset(0.3, DIR) };
    expect(goboOf(WINDOW, DIR)).toEqual({ ...before, goboPanes: [3, 3], goboAspect: 1, goboTilt: [1, 0], goboFrame: GOBO_WINDOW.bar });
    expect(GOBO_WINDOW.bar).toBe(0.12);
    const u = goboOf({ ...WINDOW, panes: [2, 4], aspect: 1.6, tilt: 30, frame: 0.24 }, DIR)!;
    expect(u).toMatchObject({ ...before, goboPanes: [2, 4], goboAspect: 1.6, goboFrame: 0.24 });
    const [c, sn] = u["goboTilt"] as number[];
    expect(c).toBeCloseTo(Math.sqrt(3) / 2, 12);
    expect(sn).toBeCloseTo(0.5, 12);
    // Not structural: the key's GLSL is the same whatever the window's options.
    expect(key({ dir: DIR, level: 1, gobo: { ...WINDOW, panes: [2, 4], aspect: 1.6, tilt: 30, frame: 0.24 } }).glsl).toBe(key({ dir: DIR, level: 1, gobo: WINDOW }).glsl);
    // A leaves gobo carries the defaults, which its pattern never reads.
    expect(goboOf({ ...WINDOW, pattern: "leaves" }, DIR)).toMatchObject({ goboPanes: [3, 3], goboAspect: 1, goboTilt: [1, 0], goboFrame: 0.12 });
  });

  it("the key passes the window's options to pkGobo, which turns the pattern only, after the offset is in", () => {
    const src = shadeSource([matte()], [key({ dir: DIR, level: 1, gobo: WINDOW })]);
    expect(body(src, "float gobo_key_0(Surf s)")).toMatch(/u_key_0_goboOrigin, u_key_0_goboPanes, u_key_0_goboAspect, u_key_0_goboTilt, u_key_0_goboFrame\);/);
    for (const u of ["vec2 u_key_0_goboPanes", "float u_key_0_goboAspect", "vec2 u_key_0_goboTilt", "float u_key_0_goboFrame"]) expect(src).toContain(`uniform ${u};`);
    const gobo = body(src, "float pkGobo(");
    // Honest: the plane point p (q plus the offset, less origin) less the jitter is what turns.
    expect(gobo).toMatch(/#ifdef PK_FAULT_GOBO_TILT_SLIDE\n {4}vec2 v = q - jit;\n#else\n {4}vec2 v = p - jit;\n#endif/);
    expect(gobo).toMatch(/v = vec2\(tilt\.x \* v\.x \+ tilt\.y \* v\.y, tilt\.x \* v\.y - tilt\.y \* v\.x\);/);
    // The fault adds the offset after the turn.
    expect(gobo).toMatch(/#ifdef PK_FAULT_GOBO_TILT_SLIDE\n {4}v \+= height \* l\.xy \/ max\(l\.z, GOBO_MIN_Z\) - origin;\n#endif/);
    expect(gobo).toMatch(/pkGoboAxis\(c\.x, w \/ scale, panes\.x, 1\.0, frame\) \* pkGoboAxis\(c\.y, w \/ scale, panes\.y, aspect, frame\)/);
  });

  it("a key with a gobo declares the gobo law, carries the flag and its uniforms, placed by the declared direction", () => {
    const k = key({ dir: DIR, level: 0.8, gobo: { ...WINDOW, pattern: "leaves", sway: 1 } });
    expect(k.gobo).toBe(true);
    expect(k.laws).toEqual(["relief", "gobo"]);
    expect(key({ dir: DIR, level: 0.8, shadow: { soft: 0.5 }, gobo: WINDOW }).laws).toEqual(["relief", "shadow", "gobo"]);
    expect(k.uniforms).toMatchObject({ goboPattern: 1, goboHeight: 0.3, goboScale: 0.2, goboSoft: 0.3, goboSway: 1, goboOrigin: goboOffset(0.3, DIR) });
    // A moved key keeps the declared placing, so the pattern slides from it.
    const moved = k.with!(k.testPositions!(1));
    expect(moved.uniforms["goboOrigin"]).toEqual(goboOffset(0.3, DIR));
    expect(moved.uniforms["dir"]).not.toEqual(DIR);
  });

  it("gobo: null takes it off: the key as before, and its law with it", () => {
    const plain = key({ dir: DIR, level: 0.8 });
    const off = key({ dir: DIR, level: 0.8, gobo: WINDOW }).with!({ gobo: null });
    for (const k of [plain, off]) {
      expect(k.gobo).toBeUndefined();
      expect(k.laws).toEqual(["relief"]);
      expect(k.glsl).not.toMatch(/gobo/i);
      expect(Object.keys(k.uniforms).some((u) => u.startsWith("gobo"))).toBe(false);
    }
    expect(off.glsl).toBe(plain.glsl);
  });

  it("the shade pass defines PK_GOBO and stitches pkGobo in only on a page with a gobo", () => {
    for (const ls of [[key({ dir: DIR, level: 1 })], [key({ dir: DIR, level: 1, bounce: { level: 1 }, shadow: { soft: 0.5 } }), sky({ level: 1, zenith: 1, horizon: 0.5 })]]) {
      const src = shadeSource([matte()], ls);
      // The sky's block for the test fault 'fill-gobo-shadowed' names PK_GOBO and pkGoboVis, behind its own fault switch
      // and PK_GOBO, so it compiles out on a page with no gobo; it is left out of the reading.
      expect(withoutFillGoboFault(src)).not.toMatch(/PK_GOBO\b|pkGobo|gobo_/);
    }
    const src = shadeSource([matte()], [key({ dir: DIR, level: 1, gobo: WINDOW })]);
    expect(src).toMatch(/#define PK_GOBO\n/);
    const head = src.indexOf("float pkGobo(");
    expect(head).toBeGreaterThan(src.lastIndexOf("#ifdef PK_GOBO", head));
    // After the finish's uniforms (it reads uSeed), before the key that calls it.
    expect(head).toBeGreaterThan(src.indexOf("uniform float uSeed;"));
    expect(head).toBeLessThan(src.indexOf("float gobo_key_0(Surf s)"));
  });

  it("masks the key's own diffuse and highlight, and nothing else: not its bounce, not the sky", () => {
    const src = shadeSource([matte()], [key({ dir: DIR, level: 1, gobo: WINDOW, bounce: { level: 1 }, shadow: { soft: 0.5 } }), sky({ level: 1, zenith: 1, horizon: 0.5 })]);
    const light = body(src, "LightSum light_key_0(Surf s, MatOut m) {");
    expect(light).toMatch(/#ifndef PK_FAULT_GOBO_ON_ALBEDO\n {2}float g = gobo_key_0\(s\);\n {2}r\.diffuse \*= g;\n {2}r\.spec \*= g;\n#ifdef PK_FAULT_FILL_GOBO_SHADOWED\n {2}pkGoboVis = g;\n#endif\n#endif/);
    // The gobo reads the key's direction as drawn, so it slides when the key moves.
    expect(body(src, "float gobo_key_0(Surf s)")).toMatch(/pkGobo\(s\.q, normalize\(u_key_0_dir\)/);
    expect(body(src, "vec3 bounce_key_0(Surf s, MatOut m)")).not.toMatch(/gobo/i);
    expect(body(src, "vec3 pkBounce(")).not.toMatch(/gobo/i);
    expect(withoutFillGoboFault(body(src, "LightSum light_sky_1(Surf s, MatOut m) {"))).not.toMatch(/gobo/i);
    // Every call of gobo_key_0 outside its own definition: the key's light, and the albedo only under the fault.
    const calls = [...src.matchAll(/gobo_key_0\(s\)/g)].map((m) => m.index!);
    const def = src.indexOf("float gobo_key_0(Surf s)");
    const fault = src.indexOf("#ifdef PK_FAULT_GOBO_ON_ALBEDO\n  m.albedo *= gobo_key_0(s);\n#endif");
    expect(fault).toBeGreaterThan(0);
    const inLight = src.indexOf(light);
    for (const c of calls.filter((c) => c !== def + "float ".length))
      expect((c > inLight && c < inLight + light.length) || (c > fault && c < fault + 70)).toBe(true);
    // The bounce is added outside the key's light (after it, not inside light_$), so the mask never reaches it.
    expect(src).toMatch(/L\.spec \+= k\.spec \* v;[\s\S]*L\.diffuse \+= bounce_key_0\(s, m\);/);
  });

  it("registers the three engine faults, each with its switch in the GLSL", () => {
    expect(TEST_FAULTS).toContain("gobo-on-albedo");
    expect(TEST_FAULTS).toContain("gobo-fixed");
    expect(TEST_FAULTS).toContain("gobo-tilt-slide");
    const src = shadeSource([matte()], [key({ dir: DIR, level: 1, gobo: WINDOW })]);
    expect(body(src, "float pkGobo(")).toMatch(/#ifdef PK_FAULT_GOBO_FIXED\n {2}vec2 p = q;\n#else\n {2}vec2 p = q \+ height \* l\.xy \/ max\(l\.z, GOBO_MIN_Z\) - origin;\n#endif/);
  });
});

describe("the window's turn moves the pattern, not its slide (a twin of pkGobo's order)", () => {
  /** Rotates `v` by `deg` degrees counter-clockwise. */
  const rot = (v: [number, number], deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [Math.cos(a) * v[0] - Math.sin(a) * v[1], Math.sin(a) * v[0] + Math.cos(a) * v[1]];
  };
  /**
   * Where on the sheet the window's centre lands for plane offset `off` (origin 0, no jitter): the q whose read point is
   * (0, 0). Honest: R(-t)(q + off) = 0, so q = -off. Fault: R(-t) q + off = 0, so q = -R(t) off.
   */
  const centre = (off: [number, number], tilt: number, fault: boolean): [number, number] => (fault ? rot([-off[0], -off[1]], tilt) : [-off[0], -off[1]]);

  it("slides by goboShift at any tilt, and the fault's slide turns by the tilt", () => {
    const a = goboOffset(0.3, DIR);
    const b = goboOffset(0.3, swing(DIR, 60));
    const oracle = goboShift(0.3, DIR, swing(DIR, 60));
    for (const tilt of [0, 8, 10, -45]) {
      const [h0, h1] = [centre(a, tilt, false), centre(b, tilt, false)];
      expect(h1[0] - h0[0]).toBeCloseTo(oracle[0], 12);
      expect(h1[1] - h0[1]).toBeCloseTo(oracle[1], 12);
      const [f0, f1] = [centre(a, tilt, true), centre(b, tilt, true)];
      const turned = rot(oracle, tilt);
      expect(f1[0] - f0[0]).toBeCloseTo(turned[0], 12);
      expect(f1[1] - f0[1]).toBeCloseTo(turned[1], 12);
    }
    // At the fault fixture's 10 degrees the fault misses the oracle by 2 x |slide| x sin 5 degrees, about 0.0655
    // short-side units: past the gobo law's (a) limit (0.008).
    const miss = Math.hypot(rot(oracle, 10)[0] - oracle[0], rot(oracle, 10)[1] - oracle[1]);
    expect(miss).toBeCloseTo(2 * Math.hypot(...oracle) * Math.sin((5 * Math.PI) / 180), 12);
    expect(miss).toBeGreaterThan(0.05);
  });
});

// The gobo law's verdict (src/checks/laws/gobo.ts, part B) on hand-built readings, and its slide reader `peakShift` on
// synthetic maps. The limits are the thresholds' values (src/checks/thresholds.json).
const LIM = { shift: 0.008, fill: 0.199, gone: 0.5 };
/** An honest reading: the oracle's slide (48.8, -220) px on a 600 px short side, measured to a tenth of a pixel. */
const HONEST: Exclude<GoboReading, { notRead: string }> = {
  light: 0,
  height: 0.3,
  short: 600,
  dirA: [-0.6, 0.55, 0.65],
  dirB: [-0.776, -0.245, 0.65],
  expected: [48.8, -220],
  measured: [48.85, -219.9],
  px: 576000,
  darkPx: 485000,
  litPx: 91000,
  fill: { shadowed: 9000, open: 9001, px: 485000 },
  spreadOff: 0,
  spreadOn: 0.22,
};

describe("goboVerdict", () => {
  it("passes an honest reading, naming (a), (b) and (c), and writes its measured keys", () => {
    const v = goboVerdict(HONEST, LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/^gobo pass \(\(a\) the pattern slid \(48\.9, -219\.9\) px .*; \(b\) .*keep 0\.9999 of the sky's unshadowed fill, over 0\.199; \(c\) .*, under 0\.5\)$/);
    expect(v.measured["gobo.shift"]).toBeCloseTo(Math.hypot(0.05, 0.1) / 600, 12);
    expect(v.measured["gobo.slide"]).toBeCloseTo(Math.hypot(48.8, 220) / 600, 12);
    expect(v.measured["gobo.fill"]).toBeCloseTo(9000 / 9001, 12);
    expect(v.measured["gobo.gone"]).toBe(0);
  });

  it("fails (a) alone when the pattern does not slide (gobo-fixed's reading)", () => {
    const v = goboVerdict({ ...HONEST, measured: [0.1, -0.2] }, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toMatch(/^the pattern does not slide as its height and the light's turn give/);
    expect(partsAt(v, "fail", "bc")).toEqual([]);
  });

  it("fails (a) when the pattern slides the wrong way (with the light, not against it)", () => {
    expect(partsAt(goboVerdict({ ...HONEST, measured: [-48.8, 220] }, LIM), "fail", "a")).toEqual(["a"]);
  });

  it("fails (b) and (c) when the pattern masks the fill and shows with the light off (gobo-on-albedo's reading)", () => {
    const v = goboVerdict({ ...HONEST, fill: { shadowed: 354, open: 9001, px: 485000 }, spreadOff: 0.22 }, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "b", "fail")).toMatch(/^the gobo masks the sky's fill too/);
    expect(partText(v, "c", "fail")).toMatch(/^the pattern shows with its light off/);
    expect(partsAt(v, "fail", "a")).toEqual([]);
  });

  it("is partial when it cannot read, when (b) has no sky, and when the oracle's slide is too small to tell from none", () => {
    expect(goboVerdict({ notRead: "no light with a gobo is on" }, LIM)).toEqual({ status: "partial", line: "gobo PARTIAL (no light with a gobo is on)", measured: {} });
    const noSky = goboVerdict({ ...HONEST, fill: { notRead: "no sky light (a surround) is on" } }, LIM);
    expect(noSky.status).toBe("partial");
    expect(partText(noSky, "b", "partial")).toMatch(/^no sky light/);
    expect(noSky.measured["gobo.fill"]).toBeUndefined();
    const tiny = goboVerdict({ ...HONEST, expected: [3, 0], measured: [3, 0] }, LIM);
    expect(tiny.status).toBe("partial");
    expect(partText(tiny, "a", "partial")).toMatch(/^the oracle's slide is 0\.0050 short-side units, not over 0\.008/);
    // A fail outranks a partial.
    expect(goboVerdict({ ...HONEST, fill: { notRead: "x" }, spreadOff: 0.22 }, LIM).status).toBe("fail");
  });
});

describe("peakShift", () => {
  /** A zero-mean w x h map of a soft-edged 3 x 3 window centred at (cx, cy), panes `pane` px, on a flat wall. */
  const pane3 = (w: number, h: number, cx: number, cy: number, pane: number) => {
    const m = new Float32Array(w * h);
    const axis = (c: number) => {
      const u = c / pane;
      const d = Math.min(Math.abs(u - Math.floor(u) - 0.5), 1.5 - Math.abs(u)) - 0.06;
      return Math.max(0, Math.min(1, 0.5 + (d * pane) / 6));
    };
    let sum = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum += m[y * w + x] = axis(x - cx + pane / 2) * axis(y - cy + pane / 2);
    for (let i = 0; i < m.length; i++) m[i]! -= sum / m.length;
    return m;
  };

  it("finds a whole-pixel and a fractional slide, a large one past the frame's edge included, to a tenth of a pixel", () => {
    const [w, h] = [240, 150];
    const a = pane3(w, h, 120, 75, 30);
    for (const [dx, dy] of [[0, 0], [13, -7], [-40.5, 30.25], [100, -60]] as const) {
      const [mx, my] = peakShift(a, pane3(w, h, 120 + dx, 75 + dy, 30), w, h, w / 2, h / 2);
      expect(Math.abs(mx - dx), `dx ${dx}: read ${mx}`).toBeLessThan(0.1);
      expect(Math.abs(my - dy), `dy ${dy}: read ${my}`).toBeLessThan(0.1);
    }
  });
});
