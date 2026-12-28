// What of the page is there at all, for the render check: a part the page declares and never draws, and a pixel whose value is
// not a number. No other check sees either. A law that reads no pixel of a material says so only for a material that declares
// it, and a frame's 8 bits show a value that is not a number as black or white, which is a colour like any other.
import type { PageHandle } from "./harness.ts";
import { SHEET_READ } from "./laws/surface.ts";

/** What one moment draws: the material of each slot and whether a texel shows it, each `fields.text` selector with whether it finds words and whether the sheet holds any ink, and the pixels and sheet texels with a value that is not a finite number. `unread`: why the frame's own values could not be read (no float render targets), so only the sheet's are counted. */
export type Drawn = { materials: { id: string; drawn: boolean }[]; texts: { selector: string; found: boolean; inked: boolean }[]; notFinite: number; unread?: string };

/** Reads it on the page as it stands. `null` from an engine copy that has no way to. */
export const readDrawn = (h: Pick<PageHandle, "hook">): Promise<Drawn | null> =>
  h.hook<Drawn | null>(`(() => {
    if (typeof __paint.linear !== "function" || typeof __paint.sheetRegion !== "function" || typeof __paint.fields !== "function") return null;
    const g = ${SHEET_READ};
    const seen = new Set();
    let notFinite = 0;
    let inked = false;
    for (let k = 0; k < g.slot.length; k++) {
      if (g.coverage[k] > 0) seen.add(Math.round(g.slot[k]));
      if (![g.height[k], g.coverage[k], g.ink[k], g.slot[k]].every(Number.isFinite)) notFinite++;
      if (g.ink[k] > 0) inked = true;
    }
    let data = [];
    let unread;
    try {
      data = __paint.linear(0, 0, innerWidth, innerHeight).data;
    } catch (e) {
      unread = e.message;
    }
    for (let o = 0; o < data.length; o += 4) if (!Number.isFinite(data[o] + data[o + 1] + data[o + 2])) notFinite++;
    return {
      materials: __paint.materials().map((m, k) => ({ id: m.id, drawn: seen.has(k) })),
      texts: __paint.fields().flatMap((f) => (f.kind === "ink" && f.selector ? [{ selector: f.selector, found: [...document.querySelectorAll(f.selector)].some((e) => e.textContent.trim() !== ""), inked }] : [])),
      notFinite,
      ...(unread === undefined ? {} : { unread }),
    };
  })()`);

/** The declared parts no moment draws, in words. A part is one with its place in the list: a view may declare other parts. */
export function neverDrawn(moments: Drawn[]): string[] {
  const shown = new Map<string, boolean>();
  const words = new Map<string, { found: boolean; inked: boolean }>();
  const see = (part: string, here: boolean) => shown.set(part, here || shown.get(part) === true);
  for (const d of moments) {
    d.materials.forEach((m, k) => see(`material ${m.id} (slot ${k}) draws no pixel`, m.drawn));
    for (const t of d.texts) words.set(t.selector, { found: t.found || words.get(t.selector)?.found === true, inked: (t.found && t.inked) || words.get(t.selector)?.inked === true });
  }
  const text = [...words].flatMap(([selector, w]) => (w.inked ? [] : [w.found ? `fields.text prints none of the words at ${selector}` : `fields.text finds no words at ${selector}`]));
  return [...[...shown].flatMap(([part, here]) => (here ? [] : [part])), ...text];
}
