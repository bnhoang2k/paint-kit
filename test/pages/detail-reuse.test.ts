// The detail check opens one page per scheme and sets its dial in place (`__paint.setDetail`), where it used to open a fresh
// page at each level; relight at detail 0 then reads that same page, put back as opened (src/checks/detail.ts `readShares`,
// `restoreRead`). That is only sound if the page drawn that way is the page a fresh open draws. This test holds it, pixel for
// pixel, for every bar and every swatch, at seed 1, in the light scheme, in the two states the check reads:
//
// - the share read (text hidden, ink off, finish off: `prepareRead`) at detail 0.5 and 1, on a page opened at detail 0 with
//   the dial set in place, against a page opened fresh at that detail and set up the same way; read as the check reads it
//   (the close view's centre crop on a swatch that has one, `frameOf`);
// - relight's start at detail 0: the reused page after the levels and `restoreRead`, against a fresh open at detail 0 with
//   its text hidden, and the hook's dial, grain and screen as a fresh open reports them. A close-view page is not reused for
//   relight (another size), so it has no such row.
//
// Every channel of every pixel must match: the change must not move a pixel. One test per page, each well under 120 s
// (bar 15's sea is the slowest open).
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { closeViewOf, frameOf, prepareRead, restoreRead, type CloseView } from "../../src/checks/detail.ts";
import { hideText, open } from "../../src/checks/frames.ts";
import { resolveTarget } from "../../src/checks/gate.ts";
import { closeBrowsers, type PageHandle, type Rgba } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { threshold } from "../../src/checks/threshold.ts";
import type { Target } from "../../src/checks/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const T = 2;
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const pagesIn = (dir: string) =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(path.join(ROOT, dir, e.name, "index.html")))
    .map((e) => `${dir}/${e.name}`);
const PAGES = [...pagesIn("bars"), ...pagesIn("swatches")];

/** The number of channels that differ between two frames (every channel when their sizes differ). */
function diffChannels(a: Rgba, b: Rgba): number {
  if (a.w !== b.w || a.h !== b.h) return Math.max(a.data.length, b.data.length);
  let n = 0;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) n++;
  return n;
}

const opener = (target: Target, close: CloseView | null) => (detail: number) =>
  open(target, { seed: 1 }, { t: T, detail, ...(close ? { width: close.width, height: close.height } : {}) });

/** A fresh page at `detail`, set up for the share read, and its frame. */
async function freshShare(openAt: (d: number) => Promise<PageHandle>, detail: number, close: CloseView | null): Promise<Rgba> {
  const h = await openAt(detail);
  try {
    expect(await prepareRead(h)).not.toBeNull();
    return await frameOf(h, close);
  } finally {
    await h.close();
  }
}

const state = (h: PageHandle) => h.hook<{ detail: number; grain: number; screen: boolean }>("({ detail: __paint.detail(), grain: __paint.grain(), screen: __paint.screen() })");

it("detail reuse: there is a page to test", () => {
  expect(PAGES.length).toBeGreaterThan(10);
});

it.each(PAGES)("detail reuse: setDetail draws what a fresh open draws, %s", async (rel) => {
  const target = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const close = closeViewOf(target, threshold("detail.closeScalePx", target.bar), threshold("detail.maxSheetPx", target.bar));
  const openAt = opener(target, close);
  const rows: string[] = [];
  const h = await openAt(0);
  try {
    const p = await prepareRead(h);
    expect(p).not.toBeNull();
    for (const d of [0.5, 1]) {
      await h.hook(`__paint.setDetail(${d})`);
      const n = diffChannels(await frameOf(h, close), await freshShare(openAt, d, close));
      rows.push(`share read at detail ${d}: ${n} channels differ`);
    }
    if (!close) {
      await restoreRead(h, p!, 0);
      const reused = await h.shot();
      const reusedState = await state(h);
      const f = await openAt(0);
      try {
        await hideText(f);
        rows.push(`relight start at detail 0: ${diffChannels(reused, await f.shot())} channels differ`);
        expect(reusedState, `${rel}: hook state after restoreRead`).toEqual(await state(f));
      } finally {
        await f.close();
      }
    }
  } finally {
    await h.close();
  }
  console.log(`${rel}${close ? ` (close view ${close.width} x ${close.height})` : ""}: ${rows.join("; ")}`);
  for (const r of rows) expect(r, rel).toMatch(/: 0 channels differ$/);
});
