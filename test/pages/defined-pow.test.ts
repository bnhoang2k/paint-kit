// GLSL leaves `pow(x, y)` undefined where x is under 0, and where x is 0 and y is 0 or less. SwiftShader gives a plain number
// there, so no page test on it saw that a Mac's GPU gives NaN: lone black pixels on the sea (bar 15). Here every `pow` in
// the page's shaders is swapped for one that gives 1e6 where GLSL gives no answer. A page that never asks for
// such a power draws the same frame either way.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const STRICT = `
highp float pkStrictPow(highp float x, highp float y) { return x < 0.0 || (x == 0.0 && y <= 0.0) ? 1e6 : pow(x, y); }
highp vec3 pkStrictPow(highp vec3 x, highp vec3 y) { return vec3(pkStrictPow(x.x, y.x), pkStrictPow(x.y, y.y), pkStrictPow(x.z, y.z)); }
`;
/** Page script: rewrites each shader's source on its way to the compiler. `swap` runs first (a planted fault); `strict` swaps `pow`. */
const rewrite = (strict: boolean, swap?: [string, string]) => `{
  const set = WebGL2RenderingContext.prototype.shaderSource;
  window.__swapped = 0;
  WebGL2RenderingContext.prototype.shaderSource = function (shader, text) {
    const swap = ${JSON.stringify(swap ?? null)};
    if (swap && text.includes(swap[0])) { text = text.replaceAll(swap[0], swap[1]); window.__swapped++; }
    if (${strict} && /\\bpow\\(/.test(text)) {
      text = text.replace(/\\bpow\\(/g, "pkStrictPow(").replace(/^(#version[^\\n]*\\n(?:\\s*#extension[^\\n]*\\n)*)/, (head) => head + ${JSON.stringify(STRICT)});
      window.__strict = (window.__strict ?? 0) + 1;
    }
    return set.call(this, shader, text);
  };
}`;

/** How many pixels of a frame change when undefined powers are made to show. */
async function undefinedPixels(page: string, swap?: [string, string]): Promise<number> {
  const shots = [];
  for (const strict of [false, true]) {
    const h = await openPage(`${server.url}/${page}`, { seed: 1, t: 1, width: 960, height: 600, dpr: 1, initScript: rewrite(strict, swap) });
    try {
      shots.push(await h.shot());
      expect(h.errors).toEqual([]);
      if (strict) expect(await h.hook<number>("window.__strict")).toBeGreaterThan(0);
      if (swap) expect(await h.hook<number>("window.__swapped")).toBeGreaterThan(0);
    } finally {
      await h.close();
    }
  }
  const [a, b] = shots as [(typeof shots)[0], (typeof shots)[0]];
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) n++;
  return n;
}

describe("no pow without an answer", () => {
  it("bar 15's sea asks for none", async () => {
    expect(await undefinedPixels("bars/15-golden-sea/index.html")).toBe(0);
  });
  it("the sea as it was in 0.2.0 (pow(b, 0) on every wave of 4 m and under) shows", async () => {
    expect(await undefinedPixels("bars/15-golden-sea/index.html", ["sh > 1.0 ? pow(max(b, 0.0), sh - 1.0) : 1.0", "pow(b, sh - 1.0)"])).toBeGreaterThan(0);
  });
});
