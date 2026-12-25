// A field's picture read on the CPU, as the shade pass samples it: linear between texel centres, clamped at the edges,
// uv y up with the picture's rows top down (the upload flips y, shade.ts). `fields.water` reads its rise map and its
// layer this way for `__paint.fields()`. Each picture is read once (it uploads once, so it never changes for the GPU
// either).

type Pixels = { width: number; height: number; data: ArrayLike<number> };
const READ = new WeakMap<object, Pixels>();

function pixelsOf(src: TexImageSource): Pixels {
  const done = READ.get(src);
  if (done) return done;
  let px: Pixels;
  if ("data" in src && "width" in src) px = src as unknown as Pixels;
  else {
    const s = src as unknown as { width: number; height: number; videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number };
    const w = s.videoWidth ?? s.displayWidth ?? s.width;
    const h = s.videoHeight ?? s.displayHeight ?? s.height;
    const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const ctx = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error("paint-kit: a field's picture could not be read back (no 2D context)");
    ctx.drawImage(src as CanvasImageSource, 0, 0);
    px = ctx.getImageData(0, 0, w, h);
  }
  READ.set(src, px);
  return px;
}

/** The channels `ch` of `src` at uv, each 0..1, bilinear between texel centres and clamped, as a LINEAR CLAMP sampler. */
function sampler(src: TexImageSource, ch: number[]): (u: number, v: number) => number[] {
  const { width: w, height: h, data } = pixelsOf(src);
  const at = (x: number, yTop: number, c: number) => data[(Math.min(h - 1, Math.max(0, yTop)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + c]! / 255;
  return (u, v) => {
    const x = Math.min(Math.max(u, 0), 1) * w - 0.5;
    // uv y up; the upload flips the picture, so v 1 is its top row.
    const y = (1 - Math.min(Math.max(v, 0), 1)) * h - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    return ch.map((c) => (1 - fy) * ((1 - fx) * at(x0, y0, c) + fx * at(x0 + 1, y0, c)) + fy * ((1 - fx) * at(x0, y0 + 1, c) + fx * at(x0 + 1, y0 + 1, c)));
  };
}

/** The red channel of `src` at uv (0..1, y up), as the shade pass samples it. */
export const pictureRed = (src: TexImageSource) => {
  const s = sampler(src, [0]);
  return (u: number, v: number) => s(u, v)[0]!;
};

/** The red and green channels of `src` at uv (0..1, y up), as the shade pass samples them. */
export const pictureRG = (src: TexImageSource) => {
  const s = sampler(src, [0, 1]);
  return (u: number, v: number) => s(u, v) as [number, number];
};
