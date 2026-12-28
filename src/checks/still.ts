// still: the page stops when it should. Reduced motion settles to one frame (on a page with a settle time, the frame
// setTime gives there: the held picture); a hidden tab stops the loop. On a bar the settle time is the one bar.json
// declares (none when unset), not the one the engine under test reports: the engine must report the same, and the
// rested frame must be a redraw (setTime) at the declared time, so a first draw that differs from a redraw fails. A bare page has no declaration, so the engine's is used.
import { NO_POINTER, PAINT_INFO, type PageHandle } from "./harness.ts";
import { hasHook, open, round, sleep } from "./frames.ts";
import { meanAbsDiff } from "./image.ts";
import { threshold } from "./threshold.ts";
import type { Check, CheckResult, Target } from "./types.ts";
import { TICKS_PER_SECOND } from "../bar.ts";

const NAME = "still";

// Every page here is opened with NO_POINTER: the check reads what a page does with no hand on it. Headless Chromium sends a pointer
// event of its own now and then, and on a page whose light follows the pointer that moves a resting frame and starts the page's own loop.
// Headless pages are never hidden, so the check owns document.hidden and document.visibilityState.
const HIDDEN_INIT = `${NO_POINTER}
  Object.defineProperty(document, "hidden", { configurable: true, get: () => globalThis.__fakeHidden === true });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (globalThis.__fakeHidden === true ? "hidden" : "visible") });`;
const flip = (hidden: boolean) => `globalThis.__fakeHidden = ${hidden}; document.dispatchEvent(new Event("visibilitychange"))`;
const TWO_FRAMES = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";

/** How long a visible page gets to draw its first new frame: at least LOOP_MS, and up to LOOP_MAX_MS while none has come. */
const LOOP_MS = 300;
const LOOP_MAX_MS = 5000;

const result = (status: CheckResult["status"], line: string, measured: Record<string, number>): CheckResult => ({ name: NAME, status, line: `${NAME}: ${line}`, measured });

/** Reduced motion: two frames 2 s apart (after the first frames have settled) are identical. Returns the difference. */
async function reducedDiff(h: PageHandle): Promise<number> {
  return (await reducedFrames(h)).diff;
}

async function reducedFrames(h: PageHandle): Promise<{ diff: number; last: Awaited<ReturnType<PageHandle["shot"]>> }> {
  await h.hook(TWO_FRAMES);
  const a = await h.shot();
  await sleep(2000);
  const last = await h.shot();
  return { diff: meanAbsDiff(a, last), last };
}

export const check: Check = async (target, opts) => {
  const reducedMax = threshold("still.reducedDiff", target.bar);
  const hiddenMax = threshold("still.hiddenFrames", target.bar);
  const heldMax = threshold("still.heldDiff", target.bar);
  const problems: string[] = [];
  const measured: Record<string, number> = {};

  const r = await open(target, opts, { reduced: true, initScript: NO_POINTER });
  try {
    if (!(await hasHook(r))) return result("partial", "the page has no window.__paint hook, so its loop cannot be read", {});
    const red = await reducedFrames(r);
    measured.reducedDiff = red.diff;
    if (red.diff > reducedMax) problems.push(`reduced motion still moves: frames 2 s apart differ by ${round(red.diff, 6)}, over ${reducedMax}`);
    // A page with a settle time rests on the frame setTime gives there (the held picture): compare with a frozen open
    // at the declared time. Times are compared in whole ticks, the engine's unit.
    measured.engineSettle = (await r.hook<{ settle?: number }>(PAINT_INFO)).settle ?? 0;
    measured.settle = target.bar ? (target.bar.settle ?? 0) : measured.engineSettle;
    const ticks = (s: number) => Math.round(s * TICKS_PER_SECOND);
    if (ticks(measured.engineSettle) !== ticks(measured.settle)) {
      problems.push(`the engine settles at ${round(measured.engineSettle, 3)} s, but bar.json declares ${measured.settle > 0 ? `${round(measured.settle, 3)} s` : "none"}`);
    }
    if (measured.settle > 0) {
      // The frozen frame is a redraw: setTime at the settle time, then the shot. A fresh open's first frame is the
      // same kind of draw as the rested one (the first after load), so an engine whose first draw is wrong would
      // agree with itself; a replay is what the rested frame must equal.
      const f = await open(target, opts, { t: measured.settle, initScript: NO_POINTER });
      try {
        await f.hook(`__paint.setTime(${measured.settle})`);
        measured.heldDiff = meanAbsDiff(red.last, await f.shot());
      } finally {
        await f.close();
      }
      if (measured.heldDiff > heldMax) {
        problems.push(`the reduced-motion frame is not the held one: it differs from the frozen frame at the settle time ${round(measured.settle, 3)} s by ${round(measured.heldDiff, 6)}, over ${heldMax}`);
      }
    }
  } finally {
    await r.close();
  }

  // Hidden tab: the loop must be running before the flip (a new frame drawn), and then stop.
  const h = await open(target, opts, { initScript: HIDDEN_INIT });
  try {
    const frames = async () => (await h.hook<{ frames: number }>(PAINT_INFO)).frames;
    const first = await frames();
    // A heavy page can take longer than this for one frame, so the wait goes on until one is drawn.
    await sleep(LOOP_MS);
    for (let waited = LOOP_MS; (await frames()) === first && waited < LOOP_MAX_MS; waited += LOOP_MS) await sleep(LOOP_MS);
    const before = await frames();
    measured.framesBeforeFlip = before - first;
    if (before - first <= 0) {
      const why = `the page drew no frames in ${LOOP_MAX_MS / 1000} s while visible, so a hidden tab cannot be told from a loop that never runs`;
      return problems.length > 0 ? result("fail", `${problems.join("; ")}; ${why}`, measured) : result("partial", why, measured);
    }
    await h.hook(flip(true));
    const flipped = await frames();
    await sleep(1000);
    const after = await frames();
    measured.hiddenFrames = after - flipped;
    if (after - flipped > hiddenMax) problems.push(`a hidden tab still draws: ${after - flipped} frames in 1 s, over ${hiddenMax}`);
  } finally {
    await h.close();
  }

  const held =
    measured.settle! > 0
      ? `; rested frame vs the frozen frame at the settle time ${round(measured.settle!, 3)} s: differ by ${round(measured.heldDiff!, 6)}`
      : " (no settle time: it rests on its first frame)";
  const facts = `reduced-motion frames 2 s apart differ by ${round(measured.reducedDiff!, 6)}${held}; ${measured.hiddenFrames} frames drawn in 1 s hidden (${measured.framesBeforeFlip} before, while visible)`;
  return problems.length > 0 ? result("fail", `${problems.join("; ")} (${facts})`, measured) : result("pass", facts, measured);
};

/** A control runs the reduced-motion half only: the drape leans on the browser to throttle a hidden tab. */
export const controlCheck: Check = async (target: Target, opts) => {
  const reducedMax = threshold("still.reducedDiff", target.bar);
  const r = await open(target, opts, { reduced: true, initScript: NO_POINTER });
  try {
    const diff = await reducedDiff(r);
    const facts = `reduced-motion frames 2 s apart differ by ${round(diff, 6)}; hidden-tab half does not apply to a control`;
    return diff > reducedMax
      ? result("fail", `reduced motion still moves: frames 2 s apart differ by ${round(diff, 6)}, over ${reducedMax} (${facts})`, { reducedDiff: diff })
      : result("pass", facts, { reducedDiff: diff });
  } finally {
    await r.close();
  }
};
