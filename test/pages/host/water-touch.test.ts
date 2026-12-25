// fields.water's touch in host mode, where the host owns the clock and the camera: a touch handed over between two draws
// rings the water round the pressed point of the rect, at the host's time, with no new program. The press is taken to the
// sheet by canvasToSheet with the draw's own HostDraw.camera, the surface moved in the world.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { cameraMatrices } from "../../../src/engine/camera.ts";
import { WATER_RING_LIFE } from "../../../src/engine/glsl/water.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const [W, H] = [480, 300];
const PRESS = [400, 66] as const;
// The ring's outer edge 0.4 s after a press of size 0.3: its radius then, and 3 W (WATER_RING_WIDTH).
const EDGE = 0.3 * (0.4 / WATER_RING_LIFE) + 3 * 0.15 * 0.3;
let server: { url: string; close(): Promise<void> };
let h: PageHandle;

beforeAll(async () => {
  server = await serveRoot(ROOT);
  h = await openPage(`${server.url}/test/pages/host/index.html`, { dpr: 1, width: W, height: H });
  // Loaded by a script tag: an import() inside page.evaluate is rewritten by vitest and does not run in the page.
  await h.page.addScriptTag({ type: "module", content: 'import * as kit from "paint-kit"; import * as host from "/test/pages/host/host.js"; window.K = { kit, host };' });
  await h.page.waitForFunction("window.K !== undefined");
}, 120_000);
afterAll(async () => {
  await h?.close();
  await server?.close();
  await closeBrowsers();
});

// The surface stands 0.4 to the right of the world's origin and 0.2 up; the camera is given in the world.
const MOVE = [0.4, 0, 0.2] as const;
const CAMERA = {
  ...(() => {
    const m = cameraMatrices({ kind: "perspective", eye: [MOVE[0], -0.75, 0.95 + MOVE[2]], target: [MOVE[0], 0.02, MOVE[2]], up: [0, 0, 1], fovY: 44 }, W / H);
    return { eye: m.eye, invViewProj: m.invViewProj };
  })(),
  model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...MOVE, 1],
};

/** Draws at host time 100, then hands a press made at 100 over and draws at `t`, against the same draw with no press. */
const press = (t: number, through: "camera" | "none") =>
  h.page.evaluate(
    ({ W, H, PRESS, CAMERA, t, through }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { kit, host } = (window as any).K;
      const { gl } = host.createContext(W, H);
      let linked = 0;
      const link = gl.linkProgram.bind(gl);
      gl.linkProgram = (p: WebGLProgram) => (linked++, link(p));
      const target = host.createTarget(gl, W, H, false);
      const touches: unknown[] = [];
      const painter = kit.paint(host.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), {
        seed: 1,
        palette: kit.fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
        fields: [kit.fields.water({ waves: 16, speed: 0.8, depth: 0.2, horizon: true, touch: touches })],
        materials: [kit.materials.water({ body: 0.9 })],
        lights: [kit.lights.studio({ level: 1, walls: 0.5, distance: 2.2, panels: [{ dir: [0.6, 1, 0.9], size: [60, 40], kelvin: 2500, level: 6 }] })],
      });
      const shot = (at: number) => (painter.draw(at, { camera: CAMERA }), target.read() as Uint8Array);
      shot(100);
      const plain = shot(t);
      const made = linked;
      shot(100);
      touches.push({ at: kit.canvasToSheet(through === "camera" ? CAMERA : null, PRESS, { w: W, h: H }), start: 100, size: 0.3 });
      const rung = shot(t);
      // The changed pixels, each taken back to the water: how far the farthest lies from the press's place there.
      const centre = kit.canvasToSheet(CAMERA, PRESS, { w: W, h: H }) as [number, number];
      let [n, far] = [0, 0];
      for (let i = 0; i < plain.length; i += 4)
        if (Math.abs(plain[i]! - rung[i]!) > 1) {
          // The read's rows run from the bottom up.
          const q = kit.canvasToSheet(CAMERA, [((i / 4) % W) + 0.5, H - Math.floor(i / 4 / W) - 0.5], { w: W, h: H }) as [number, number];
          n++;
          far = Math.max(far, Math.hypot(q[0] - centre[0], q[1] - centre[1]));
        }
      painter.dispose();
      return { n, far, compiled: linked - made };
    },
    { W, H, PRESS: [...PRESS] as [number, number], CAMERA, t, through },
  );

describe("a touch in host mode", () => {
  it("rings the water round the press on the host's clock and camera, and links no program", async () => {
    const r = await press(100.4, "camera");
    console.log(`host touch: ${JSON.stringify(r)}`);
    expect(r.n).toBeGreaterThan(300);
    expect(r.far).toBeLessThan(EDGE);
    expect(r.compiled).toBe(0);
    expect(h.errors).toEqual([]);
  }, 60_000);
  it("lands elsewhere when the press leaves the host's camera out (the planted fault)", async () => {
    const r = await press(100.4, "none");
    console.log(`host touch, no camera: ${JSON.stringify(r)}`);
    expect(r.far).toBeGreaterThan(1.2 * EDGE);
  }, 60_000);
  it("is gone after its life on the host's clock", async () => {
    expect((await press(101.2, "camera")).n).toBe(0);
  }, 60_000);
});
