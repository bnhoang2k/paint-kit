// fields.text on a card that CSS turns with its canvas inside (ink-turned.html). The browser turns the finished picture, so
// the words must not be turned again; words with a turn of their own keep that one. Each row compares the dark pixels of
// two screenshots: the picture with its ink, and the same page with the canvas hidden and the browser's own words shown.
// The last row turns the words by a CSS transition and reads after it ends.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle, type Rgba } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { lumAt } from "../../src/engine/colour.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
/**
 * The least overlap (the pixels dark in both over the pixels dark in either). The picture is turned after it is drawn, so its
 * edges are softer than the browser's glyphs. Near the middle (builder) between the worst honest row, 0.924, and the best of
 * the turned rows on the engine before, 0.299 (the words turned twice, or upright in steps).
 */
const MIN_OVERLAP = 0.6;

let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const open = (q: Record<string, string>) => openPage(`${server.url}/test/pages/ink-turned.html?${new URLSearchParams(q)}`, { dpr: 1, width: 800, height: 520, t: 0 });

/** The overlap of the drawn words with the browser's. */
async function overlap(h: PageHandle): Promise<number> {
  const drawn = await h.shot();
  await h.hook(`(() => { document.querySelector("canvas").style.visibility = "hidden"; const s = document.createElement("style"); s.textContent = "#words { -webkit-text-fill-color: black !important; }"; document.head.append(s); })()`);
  const own = await h.shot();
  const dark = (f: Rgba, i: number) => lumAt(f.data, i) < 100;
  let both = 0;
  let either = 0;
  for (let i = 0; i < own.data.length; i += 4) {
    const [a, b] = [dark(drawn, i), dark(own, i)];
    if (a && b) both++;
    if (a || b) either++;
  }
  expect(either).toBeGreaterThan(1000);
  return both / either;
}

describe("fields.text on a turned card", () => {
  it.each([
    ["straight", {}],
    ["turned", { card: "rotate: 8deg" }],
    ["turned and scaled by a transform", { card: "transform: scale(1.15) rotate(-20deg)" }],
    ["mirrored", { card: "scale: -1 1" }],
    ["leaning", { card: "transform: skewX(-18deg)" }],
    ["turned, with words turned on it", { card: "rotate: 8deg", words: "rotate: -14deg" }],
    ["straight, with words turned on it", { words: "transform: rotate(9deg)" }],
  ] as [string, Record<string, string>][])("%s: the ink lies where the browser puts the words", async (name, q) => {
    const h = await open(q);
    try {
      const o = await overlap(h);
      console.log(`${name}: overlap ${o.toFixed(3)}`);
      expect(o).toBeGreaterThan(MIN_OVERLAP);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("words turned by a CSS transition: the ink follows once it has ended", async () => {
    const h = await open({ move: "1" });
    try {
      await h.hook(`new Promise((done) => {
        const words = document.querySelector("#words");
        words.addEventListener("transitionend", () => requestAnimationFrame(() => requestAnimationFrame(() => done(true))), { once: true });
        words.classList.add("moved");
      })`);
      const o = await overlap(h);
      console.log(`after a transition: overlap ${o.toFixed(3)}`);
      expect(o).toBeGreaterThan(MIN_OVERLAP);
    } finally {
      await h.close();
    }
  });
});
