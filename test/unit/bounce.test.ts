// The bounce (Phase 4 Task 7): `lights.key`'s `bounce` option (its checks, its uniform, its call into `pkBounce`), the
// shade pass's PK_BOUNCE switch, and the bounce law's pure parts: the verdict (`bounceVerdict`) on readings for each
// outcome, the face measure (`upAway`), the line fit (`fitLine`) and the tint (`tintOf`).
import { describe, expect, it } from "vitest";
import { threshold } from "../../src/checks/threshold.ts";
import { bounceVerdict, tintOf, upAway, type BounceReading } from "../../src/checks/laws/bounce.ts";
import { fitLine, turnOfTilt } from "../../src/checks/laws/ctx.ts";
import type { Rgba } from "../../src/checks/harness.ts";
import { bounceOf, key } from "../../src/engine/lights/basic.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import { partText, partsAt } from "../verdict.ts";

describe("lights.key's bounce", () => {
  it("checks its level: 0 to 1, else a RangeError naming it", () => {
    expect(bounceOf(undefined)).toBeNull();
    expect(bounceOf(null)).toBeNull();
    expect(bounceOf({ level: 0 })).toBe(0);
    expect(bounceOf({ level: 1 })).toBe(1);
    for (const bad of [-0.1, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => key({ dir: [0, 1, 1], level: 1, bounce: { level: bad } })).toThrow(/bounce\.level must be a number from 0 to 1/);
  });

  it("a key with a bounce carries the flag, the uniform and the call; it declares no new law", () => {
    const k = key({ dir: [0, 1, 1], level: 0.8, bounce: { level: 0.6 } });
    expect(k.bounce).toBe(true);
    expect(k.laws).toEqual(["relief"]);
    expect(k.uniforms["bounce"]).toBe(0.6);
    expect(k.glsl).toMatch(/uniform float u_\$_bounce;/);
    expect(k.glsl).toMatch(/vec3 bounce_\$\(Surf s, MatOut m\) \{ return pkBounce\(u_\$_colour, u_\$_bounce, normalize\(u_\$_dir\), s\.n\); \}/);
    // The key's own light does not carry it: the shade pass adds it apart (next rows).
    expect(k.glsl.slice(k.glsl.indexOf("LightSum light_$"), k.glsl.indexOf("return r;"))).not.toMatch(/bounce/i);
  });

  it("the shade pass adds a casting key's bounce outside its shadow: not times the visibility, not in pkShadowLost", () => {
    const src = shadeSource([matte()], [key({ dir: [0, 1, 1], level: 1, shadow: { soft: 0.5 }, bounce: { level: 1 } })]);
    const block = src.slice(src.indexOf("{ LightSum k = light_key_0(s, m);"), src.indexOf("vec3 col = m.albedo"));
    expect(block).toMatch(/L\.diffuse \+= k\.diffuse \* v; pkShadowLost \+= k\.diffuse \* \(1\.0 - v\);/);
    // Outside the planted fault, the bounce is added as it is, after the cast.
    expect(block.replace(/#ifdef PK_FAULT_BOUNCE_SHADOWED[\s\S]*?#else/, "")).toMatch(/L\.spec \+= k\.spec \* v;[\s\S]*L\.diffuse \+= bounce_key_0\(s, m\);\n#endif/);
    expect(block).not.toMatch(/pkShadowLost[^;]*bounce/);
    const plain = shadeSource([matte()], [key({ dir: [0, 1, 1], level: 1, bounce: { level: 1 } })]);
    expect(plain).toMatch(/\{ LightSum k = light_key_0\(s, m\); L\.diffuse \+= k\.diffuse; L\.spec \+= k\.spec; L\.diffuse \+= bounce_key_0\(s, m\); \}/);
  });

  it("a key without one is the key as before, and bounce: null takes it off", () => {
    const plain = key({ dir: [0, 1, 1], level: 0.8 });
    const off = key({ dir: [0, 1, 1], level: 0.8, bounce: { level: 0.6 } }).with!({ bounce: null });
    for (const k of [plain, off]) {
      expect(k.bounce).toBeUndefined();
      expect(k.glsl).not.toMatch(/bounce/i);
      expect(k.uniforms["bounce"]).toBeUndefined();
    }
    expect(off.glsl).toBe(plain.glsl);
  });

  it("the shade pass defines PK_BOUNCE only on a page with a bounce, and pkBounce only under it", () => {
    const none = shadeSource([matte()], [key({ dir: [0, 1, 1], level: 1 })]);
    expect(none).not.toMatch(/#define PK_BOUNCE/);
    const src = shadeSource([matte()], [key({ dir: [0, 1, 1], level: 1, bounce: { level: 1 } })]);
    expect(src).toMatch(/#define PK_BOUNCE\n/);
    const at = src.indexOf("vec3 pkBounce(");
    expect(at).toBeGreaterThan(src.lastIndexOf("#ifdef PK_BOUNCE", at));
    // The term reads the ground token's colour (uGround, from the ramp) and the world's up.
    expect(src.slice(at, src.indexOf("#endif", src.indexOf("return colour", at)))).toMatch(/vec3 ground = uGround;[\s\S]*0\.5 \* \(1\.0 - dot\(n, uUp\)\)[\s\S]*max\(dot\(l, uUp\), 0\.0\)/);
    expect(src.indexOf("vec3 pkBounce(")).toBeLessThan(src.indexOf("LightSum light_key_0("));
  });
});

describe("upAway", () => {
  // A 9 x 9 sheet whose height rises toward the top rows at slope 1 short-side unit per unit (rows run top down).
  const side = 9;
  const ramp = { w: side, h: side, height: Array.from({ length: side * side }, (_, i) => (side - 1 - Math.floor(i / side)) / side) };
  it("gives 1 - n.up from the height's slope, as the shade pass's normal", () => {
    // Slope along y is 1, so n = (0, -1, 1) / sqrt 2: with up +y, x = 1 + 1/sqrt 2; with up +z, 1 - 1/sqrt 2.
    const centre = 4 * side + 4;
    const I = turnOfTilt([0, 0]);
    expect(upAway(ramp, [0, 1, 0], I)[centre]).toBeCloseTo(1 + Math.SQRT1_2, 9);
    expect(upAway(ramp, [0, 0, 1], I)[centre]).toBeCloseTo(1 - Math.SQRT1_2, 9);
    const flat = { w: side, h: side, height: new Array(side * side).fill(0) };
    expect(upAway(flat, [0, 0, 1], I)[centre]).toBeCloseTo(0, 12);
    expect(upAway(flat, [0, 1, 0], I)[centre]).toBeCloseTo(1, 12);
  });

  it("turns the normal by the page's tilt: a flat card tipped 45 degrees, top away, under up +z", () => {
    const flat = { w: side, h: side, height: new Array(side * side).fill(0) };
    expect(upAway(flat, [0, 0, 1], turnOfTilt([0, 45]))[40]).toBeCloseTo(1 - Math.SQRT1_2, 9);
  });
});

describe("fitLine and tintOf", () => {
  it("fits y = a + b x by least squares and reports the means and spread", () => {
    const x = [0, 0.5, 1, 1.5];
    const L = fitLine(x, x.map((v) => 0.02 + 0.3 * v));
    expect(L.a).toBeCloseTo(0.02, 12);
    expect(L.b).toBeCloseTo(0.3, 12);
    expect(L.meanX).toBeCloseTo(0.75, 12);
    expect(L.spread).toBeCloseTo(Math.sqrt(0.3125), 12);
  });

  it("reads the bounce's gain over the key's light, so the albedo and the key's colour drop out", () => {
    // Two pixels of different albedo: the bounce adds the same share of each pixel's own light in each channel's
    // ground ratio, so the tint is the ground's gain whatever the albedo.
    const enc = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    const ground = [0.6, 0.45, 0.3];
    const albedo = [
      [0.3, 0.35, 0.4],
      [0.5, 0.4, 0.2],
    ];
    const frame = (gain: number[]): Rgba => ({ w: 2, h: 1, data: Uint8ClampedArray.from(albedo.flatMap((a) => [...a.map((v, k) => enc(v * (1 + gain[k]!))), 255])) });
    const without = frame([0, 0, 0]);
    const withB = frame(ground.map((g) => 0.4 * g));
    const t = tintOf(withB, without, Int32Array.from([0, 1]))!;
    const grey = tintOf(frame([0.2, 0.2, 0.2]), without, Int32Array.from([0, 1]))!;
    // The ground's own colour reads warm (b over L positive); a grey gain reads near 0.
    expect(t[1]).toBeGreaterThan(0.05);
    expect(Math.hypot(grey[0], grey[1])).toBeLessThan(0.02);
  });
});

const BASE = {
  light: 0,
  level: 1,
  lUp: 0.55,
  px: 400000,
  turnedPx: 400000,
  xSpread: 0.3,
  on: 0.07,
  off: 0,
  tint: [0.02, 0.1] as [number, number] | null,
  ground: [0.02, 0.1] as [number, number],
  swap: { tint: [-0.05, -0.04] as [number, number] | null, ground: [-0.05, -0.04] as [number, number], with: "--accent" },
  line: { a: 0, b: 0.07, meanX: 1, meanY: 0.07 },
};
const LIM = { gone: threshold("relight.bounceGone", null), hue: threshold("relight.bounceHue", null), slope: threshold("relight.bounceSlope", null) };
const reading = (p: Partial<typeof BASE> = {}): BounceReading => ({ ...BASE, ...p }) as BounceReading;

describe("bounceVerdict", () => {
  it("passes when the bounce goes with its key, follows the ground, and rises with the face's turn", () => {
    const r = bounceVerdict(reading(), LIM);
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/^bounce pass \(\(a\) .*; \(b\) .*moves 1\.000 of the ground's change, over [\d.]+; \(c\) .*by 1\.000 of its mean, over [\d.]+\)$/);
    expect([...r.line.matchAll(/(?:change|mean), over ([\d.]+)/g)].map((m) => Number(m[1])), "the limits it names").toEqual([LIM.hue, LIM.slope]);
    expect(r.measured).toMatchObject({ "bounce.gone": 0, "bounce.hue": 1, "bounce.slope": 1, "bounce.on": 0.07 });
  });

  it("fails (a) alone when the bounce stays with its key off", () => {
    const r = bounceVerdict(reading({ off: 0.07 }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the bounce stays with its key off: .*keeps 1\.0000 of its light/);
    expect(partsAt(r, "fail", "bc")).toEqual([]);
  });

  it("fails (b) alone when the tint does not move with the ground", () => {
    const r = bounceVerdict(reading({ swap: { tint: [0.02, 0.1], ground: [-0.05, -0.04], with: "--accent" } }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "b", "fail")).toMatch(/^the bounce's colour does not follow the ground token: .*moves 0\.000 of the ground's change/);
    expect(partsAt(r, "fail", "ac")).toEqual([]);
  });

  it("(b) is partial when the swap cannot move the ground's colour", () => {
    const r = bounceVerdict(reading({ swap: { notRead: "--ground and --accent have one hue" } as never }), LIM);
    expect(r.status).toBe("partial");
    expect(partText(r, "b", "partial")).toMatch(/^--ground and --accent have one hue/);
  });

  it("fails (c) alone when a face along up gets as much as a face turned from it", () => {
    const r = bounceVerdict(reading({ line: { a: 0.07, b: 0, meanX: 1, meanY: 0.07 } }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "c", "fail")).toMatch(/^the bounce does not fall on faces turned from up: .*by 0\.000 of its mean/);
    expect(partsAt(r, "fail", "ab")).toEqual([]);
  });

  it("fails every letter when the bounce adds no light with its key on", () => {
    const r = bounceVerdict(reading({ on: 0, line: { a: 0, b: 0, meanX: 1, meanY: 0 } }), LIM);
    expect(r.status).toBe("fail");
    for (const tag of ["a", "b", "c"]) expect(r.line).toMatch(new RegExp(`\\(${tag}\\) FAIL: the bounce adds no light`));
  });

  it("is partial, never a pass, when no face is turned from up", () => {
    const r = bounceVerdict({ notRead: "0 px of the 576000 read have n.up under 0.9, under 400" }, LIM);
    expect(r.status).toBe("partial");
    expect(r.line).toBe("bounce PARTIAL (0 px of the 576000 read have n.up under 0.9, under 400)");
  });
});
