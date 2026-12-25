// The probe pass (Phase 4 Task 0): `__paint.surroundProbe` and `__paint.waterProbe` on test/pages/probe.html, a perspective sea
// under lights.sky. A probe reads the engine's own GLSL, so a law that reads it reads the engine and never a twin of it.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { meanAbsDiff } from "../../src/checks/image.ts";
import { tokenColours } from "../../src/checks/laws/ctx.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { buildRamp, type Vec3 } from "../../src/engine/palette.ts";
import { skyColours } from "../../src/engine/lights/sky.ts";
import { surroundOf, type SurroundInfo } from "../../src/engine/lights/surround-twin.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});
const open = (initScript?: string) => openPage(`${server.url}/test/pages/probe.html`, { dpr: 1, width: 480, height: 300, seed: 1, t: 2, ...(initScript ? { initScript } : {}) });

/** n unit vectors spread over the whole sphere (a golden-angle spiral), the lower half too: the sky is 0 there. */
const sphere = (n: number): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(a), r * Math.sin(a), z] as Vec3;
  });

type Probe = { radiance: Vec3[]; fill: Vec3[] };
type Page = { light: SurroundInfo; up: Vec3; ramp: ReturnType<typeof buildRamp> };

async function pageOf(h: PageHandle): Promise<Page> {
  const lights = await h.hook<{ id: string; props: Record<string, unknown>; surround?: true }[]>("__paint.lights()");
  const light = lights.find((l) => l.surround)!;
  const up = await h.hook<Vec3>("__paint.up()");
  const tok = await tokenColours({ h, target: { bar: null } } as Parameters<typeof tokenColours>[0]);
  if ("unset" in tok) throw new Error(`unset tokens: ${tok.unset.join(", ")}`);
  const c = tok.colours;
  return { light: { id: light.id, props: light.props }, up, ramp: buildRamp(c[0]!, c[1]!, c.slice(2)) };
}

/** The largest |a - b| over the larger of |b| and `floor`, over every channel. */
const worstRelative = (a: Vec3[], b: Vec3[], floor = 1e-3): number =>
  Math.max(...a.flatMap((v, i) => v.map((x, k) => Math.abs(x - b[i]![k]!) / Math.max(Math.abs(b[i]![k]!), floor))));

describe("the probe pass", () => {
  const dirs = sphere(64);
  // The normals differ from the directions, so a swapped row shows: straight up and straight down first (closed forms), then
  // the sphere's points in reverse order.
  const normals: Vec3[] = [[0, 0, 1], [0, 0, -1], ...sphere(62).reverse()];
  const probe = (h: PageHandle) => h.hook<Probe>(`__paint.surroundProbe(${JSON.stringify(dirs)}, ${JSON.stringify(normals)})`);

  it("surroundProbe's radiance at 64 directions equals the sky's twin (surroundOf) within 1e-5 relative", async () => {
    const h = await open();
    try {
      const p = await probe(h);
      const { light, up, ramp } = await pageOf(h);
      const twin = surroundOf(light, ramp, up);
      const want = dirs.map((d) => twin([0, 0, 0], d));
      expect(want.some((v) => v[0] > 0)).toBe(true);
      expect(want.some((v) => v[0] === 0)).toBe(true);
      expect(worstRelative(p.radiance, want)).toBeLessThan(1e-5);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("surroundProbe's fill is the sky's gather: up gives horizon + (zenith - horizon) 2/3, down gives 0", async () => {
    const h = await open();
    try {
      const p = await probe(h);
      const { light, ramp } = await pageOf(h);
      // lights/sky.ts header: E = H A + (Z - H) B, with A = 1 and B = 2/3 square to up, and A = B = 0 square to down.
      const z = skyColours({ level: Number(light.props["level"]), zenith: Number(light.props["zenith"]), horizon: Number(light.props["horizon"]) }, ramp);
      const up = z.horizon.map((v, k) => v + (z.zenith[k]! - v) * (2 / 3)) as Vec3;
      expect(worstRelative([p.fill[0]!], [up])).toBeLessThan(1e-5);
      // Down: 0 up to float rounding of a cancelling sum, over the sky's own size.
      expect(Math.max(...p.fill[1]!.map(Math.abs)) / Math.max(...z.zenith)).toBeLessThan(1e-5);
      expect(Math.max(...up)).toBeGreaterThan(0.01);
    } finally {
      await h.close();
    }
  });

  it("waterProbe at t 0 and t 1 returns finite values that differ between the two times", async () => {
    const h = await open();
    try {
      const points: [number, number][] = Array.from({ length: 16 }, (_, i) => [-0.4 + 0.05 * i, 0.1 + 0.03 * i]);
      const at = (t: number) => h.hook<{ h: number; slope: [number, number] }[]>(`__paint.waterProbe(${JSON.stringify(points)}, ${t}, [0.001, 0, 0, 0.001])`);
      const a = await at(0);
      const b = await at(1);
      for (const r of [...a, ...b]) expect([r.h, ...r.slope].every(Number.isFinite)).toBe(true);
      expect(a.some((r) => r.h !== 0)).toBe(true);
      expect(Math.max(...a.map((r, i) => Math.abs(r.h - b[i]!.h)))).toBeGreaterThan(1e-6);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("waterProbe leaves the paint's time and its visible frame as they were", async () => {
    const h = await open();
    try {
      const before = await h.shot();
      await h.hook("__paint.waterProbe([[0, 0.2]], 7.5, [0.001, 0, 0, 0.001])");
      // setInk(true) shades again from the textures as they now are, drawing no field: a frame at the paint's time only if
      // the probe put the textures back.
      await h.hook("__paint.setInk(true)");
      expect(meanAbsDiff(before, await h.shot())).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("a planted engine fault reaches the probe: under sky-fill-halved the probed fill is half the honest one", async () => {
    const honest = await open();
    const faulty = await open('globalThis.__PAINT_TEST_FAULT = "sky-fill-halved";');
    try {
      const a = await probe(honest);
      const b = await probe(faulty);
      expect(worstRelative(b.fill, a.fill.map((v) => v.map((x) => x * 0.5) as Vec3))).toBeLessThan(1e-5);
      expect(worstRelative(b.fill, a.fill)).toBeGreaterThan(0.4);
    } finally {
      await honest.close();
      await faulty.close();
    }
  });
});
