// The plain fallback, for a browser without WebGL2 or a context the browser took back. The canvas goes, the
// canvas's parent shows the ground token, and the page's own HTML text shows in the ink token. The hook stays,
// so checks can still read the page: it reports `webgl: false` and a still page.
import { checkCamera, checkCameraUse } from "./camera.ts";
import { linearToSrgb } from "./colour.ts";
import { EXPORT_NEEDS_FLOAT } from "./export.ts";
import { LINEAR_NEEDS_FLOAT, fieldReport, installHook, propsNow } from "./hook.ts";
import type { PaletteSource, Vec3 } from "./palette.ts";
import { lightOn, type AirOptions, type Camera, type Field, type Law, type Light, type Material, type TiltOptions } from "./types.ts";

export type FallbackInput = {
  palette: PaletteSource;
  fields: Field[];
  materials: Material[];
  lights: Light[];
  /** The world's up as resolved (`PaintOptions.up`), for `__paint.up()`. */
  up: Vec3;
  /** The air as resolved (`PaintOptions.air`), for `__paint.air()`. */
  air: AirOptions | null;
  /** The camera as resolved (`PaintOptions.camera`), for `__paint.camera()`, and the tilt, for `setCamera`'s check. */
  camera: Camera;
  tilt: TiltOptions | null;
  /** The pixel ratio the engine would have used, for `stats().dpr`. */
  dpr: number;
};

export type Fallback = { dispose(): void };

/** The laws the page's materials and lights declare now. A light whose `level` prop, as drawn at time `t`, is exactly 0 declares none. */
export const lawsOf = (materials: Material[], lights: Light[], t = 0): Law[] => [
  ...new Set<Law>([...materials.flatMap((m) => m.laws), ...lights.filter((l) => lightOn({ props: propsNow(l.props, t) })).flatMap((l) => l.laws)]),
];

const encode = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return Math.round(255 * linearToSrgb(c));
};

/** The ground as a CSS colour. Linear sRGB channels, so no conversion is lost on the way. */
const cssColour = (c: Vec3) => `color(srgb-linear ${c.map((v) => v.toFixed(5)).join(" ")})`;

/** The look a fallback puts on an element more than one of them may share: what the page had comes back when the last one goes. */
function sharedLook() {
  const held = new Map<HTMLElement, { by: number; undo: () => void }>();
  /** `take` reads what the page has and returns how to put it back. */
  return (el: HTMLElement, take: () => () => void): (() => void) => {
    const h = held.get(el) ?? { by: 0, undo: take() };
    held.set(el, h);
    h.by++;
    let gone = false;
    return () => {
      if (gone || ((gone = true), --h.by > 0)) return;
      held.delete(el);
      h.undo();
    };
  };
}
const holdRoot = sharedLook();
const holdParent = sharedLook();

export function enterFallback(canvas: HTMLCanvasElement, input: FallbackInput): Fallback {
  const root = document.documentElement;
  const parent = canvas.parentElement;
  // What the page had, for `dispose`: a page that swaps views keeps its root element and may keep the parent.
  const display = canvas.style.display;
  const letRootGo = holdRoot(root, () => {
    const had = root.dataset.paint;
    return () => {
      if (had === undefined) delete root.dataset.paint;
      else root.dataset.paint = had;
    };
  });
  const letParentGo = parent && holdParent(parent, () => {
    const had = parent.style.backgroundColor;
    return () => void (parent.style.backgroundColor = had);
  });
  canvas.style.display = "none";
  root.dataset.paint = "fallback";
  // The text field shows its own elements again when it is disposed (the engine disposes fields before this on
  // context loss); without WebGL at the start no field ran, so no text was hidden.

  let ground: Vec3 | null = null;
  const paintGround = () => {
    try {
      ground = input.palette.read().ground;
    } catch (e) {
      console.error(e);
      return;
    }
    if (parent) parent.style.backgroundColor = cssColour(ground);
  };
  paintGround();
  const unwatch = input.palette.watch(paintGround);

  // The fallback draws the flat ground under any camera, but keeps the hook's camera checks and its read-back.
  let camera = input.camera;
  const hook = installHook({
    setTime() {},
    // Nothing the page sets changes the flat ground, so there is nothing to hold or to put off.
    hold() {},
    defer() {},
    flush() {},
    closeUp() {},
    time: () => 0,
    setPointerPath() {},
    // The fallback draws the flat ground: nothing to tip.
    setTilt() {},
    tilt: () => [0, 0],
    tiltOptions: () => null,
    up: () => input.up,
    air: () => input.air,
    // The fallback draws the flat ground: no air to change.
    setAir: () => false,
    unbounded: () => false,
    camera: () => camera,
    // The fallback draws the flat ground: no sky and no sun to publish.
    sky: () => null,
    setCamera(c) {
      const next = c === null ? input.camera : checkCamera(c);
      checkCameraUse(next, input.fields, input.lights, input.tilt);
      camera = next;
    },
    lights: () => input.lights,
    setLights() {},
    setDetail() {},
    // The fallback draws no fine structure: its dial reads 0.
    detail: () => 0,
    setInk() {},
    // The fallback draws the ground only: no finish, so no grain.
    grain: () => 0,
    setGrain() {},
    // No finish, so no screen.
    screen: () => false,
    setScreen() {},
    paletteChanged: paintGround,
    tokens: () => input.palette.tokens ?? null,
    // What shows where the canvas was: the ground, one pixel of it.
    readCanvas: () => ({ w: 1, h: 1, data: Uint8Array.of(...(ground ?? [0, 0, 0]).map(encode), 255) }),
    // No WebGL, so no float render targets: the linear read is refused, as under ?nofloat=1.
    readLinear: () => {
      throw new Error(LINEAR_NEEDS_FLOAT);
    },
    sheetGrid: () => ({ height: [], coverage: [], ink: [], slot: [], param: [] }),
    sheetRegion: () => ({ height: [], coverage: [], ink: [], slot: [], param: [] }),
    // No GL, so no probe pass.
    surroundProbe: () => null,
    waterProbe: () => null,
    waterProbeRows: () => null,
    exportMaps: () => {
      throw new Error(EXPORT_NEEDS_FLOAT);
    },
    setReduced: () => {},
    setAlbedoView: () => {},
    laws: () => lawsOf(input.materials, input.lights),
    fields: () => input.fields,
    // No sheet without WebGL2: each field's report with no points (a water field's depths empty, as sheet()'s lists).
    fieldReports: () => input.fields.map((f) => fieldReport(f, 0, 0, { w: 0, h: 0 })),
    materials: () => input.materials,
    // The fallback draws the ground only: no material or field to change.
    setMaterials() {},
    setFields() {},
    motion: () => "still",
    info: () => ({ frames: 0, dpr: input.dpr, webgl: false, sheetW: 0, sheetH: 0, compiles: 0, settle: 0, output: "display" as const, prep: { fieldDraws: 0, derives: 0, mipGens: 0 } }),
  });
  hook.ready = true;

  return {
    dispose() {
      unwatch();
      canvas.style.display = display;
      letRootGo();
      letParentGo?.();
      if (window.__paint === hook) delete window.__paint;
    },
  };
}
