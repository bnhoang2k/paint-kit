// banding-grain: the finish is on. Smooth slopes show no wide quantised bands, and the frame carries grain.
// A page is read in light and dark (banding shows most on a dark ground); a control has one scheme of its own.
//
// The grain half reads the finish's own grain, not the picture: the frozen frame at the page's declared grain minus
// the same frame redrawn at grain 0 (`__paint.setGrain(0)`), high-pass std of that difference. Paper fibre, cloth
// weave and halftone dots are in both frames, so they cancel; so does the dither, which does not depend on the grain.
// So the grain ceiling now bounds only the finish's grain: noise a page writes itself (hash noise in a field's height,
// say) cancels the same way, and can hide banding runs under the ceiling. KNOWN GAP, owned by Task 20; the
// core-fieldnoise tripwire (test/pages/grain.test.ts) records it.
//
// A run counts as banding only when it has the shape of a quantised ramp (see `longestStaircaseRun`): a masked run of
// one level whose outside neighbours are exactly one 8-bit step away, one darker and one lighter. A flat fill is not banding.
import type { Rgba } from "./harness.ts";
import { hasHook, hideText, open, round, sleep } from "./frames.ts";
import { highPassStd, longestStaircaseRun, luminance, smoothMask } from "./image.ts";
import { threshold } from "./threshold.ts";
import type { Check, CheckResult, Target } from "./types.ts";

const NAME = "banding-grain";
/** A 32 px box blur is a window of 2 x 16 + 1 px: a large scale, so the inside of a wide band still counts. */
const BLUR_RADIUS = 16;

const result = (status: CheckResult["status"], line: string, measured: Record<string, number>): CheckResult => ({ name: NAME, status, line: `${NAME}: ${line}`, measured });

/**
 * The staircase runs of a frame inside its smooth-slope mask, across and down, and the share of pixels in that mask. The two ways
 * have a limit each: most lamps light a page from above or below, so an honest page's slowest ramps, and its longest runs, go down it.
 */
export function bandingOf(frame: Rgba, smoothMax: number): { across: number; down: number; share: number } {
  const lum = luminance(frame);
  const mask = smoothMask(lum, frame.w, frame.h, BLUR_RADIUS, smoothMax);
  let n = 0;
  for (const m of mask) n += m;
  const { across, down } = longestStaircaseRun(frame, mask);
  return { across, down, share: n / mask.length };
}

/** The finish's grain: high-pass std of the luminance of `frame` (declared grain) minus `bare` (grain 0, else the same). */
export function finishGrain(frame: Rgba, bare: Rgba): number {
  const a = luminance(frame);
  const b = luminance(bare);
  const d = new Float64Array(a.length);
  for (let i = 0; i < d.length; i++) d[i] = a[i]! - b[i]!;
  return highPassStd(d, frame.w, frame.h);
}

export const check: Check = async (target, opts) => {
  const { bar } = target;
  const smoothMax = threshold("banding.smoothMax", bar);
  const [maxRun, maxDown] = [threshold("banding.maxRun", bar), threshold("banding.maxRunDown", bar)];
  const floor = threshold("grain.floor", bar);
  const ceiling = threshold("grain.ceiling", bar);
  const t0 = bar?.alive && "t0" in bar.alive ? bar.alive.t0 : 1;
  const measured: Record<string, number> = {};
  const problems: string[] = [];
  const facts: string[] = [];

  for (const scheme of ["light", "dark"] as const) {
    const h = await open(target, opts, { t: t0, dark: scheme === "dark", hold: true });
    let frame: Rgba;
    let bare: Rgba;
    let declared: number;
    try {
      if (!(await hasHook(h))) return result("partial", "the page has no window.__paint hook, so the frame cannot be frozen", {});
      await hideText(h);
      declared = await h.hook<number>("__paint.grain()");
      frame = await h.shot();
      await h.hook("__paint.setGrain(0)");
      bare = await h.shot();
    } finally {
      await h.close();
    }
    const { across, down, share } = bandingOf(frame, smoothMax);
    const grain = finishGrain(frame, bare);
    measured[`run.${scheme}`] = across;
    measured[`runDown.${scheme}`] = down;
    measured[`grain.${scheme}`] = grain;
    measured[`share.${scheme}`] = share;
    measured.declared = declared;
    if (across > maxRun) problems.push(`banding (${scheme}): a quantised run of ${across} px across the page is over ${maxRun}`);
    if (down > maxDown) problems.push(`banding (${scheme}): a quantised run of ${down} px down the page is over ${maxDown}`);
    if (grain < floor) problems.push(`grain (${scheme}): high-pass std ${round(grain, 5)} is under ${floor}, so the frame has no grain`);
    if (grain > ceiling) problems.push(`grain (${scheme}): high-pass std ${round(grain, 5)} is over ${ceiling}, so the grain is too loud`);
    facts.push(`${scheme} runs ${across} px across and ${down} px down, grain std ${round(grain, 5)}`);
  }
  const summary = `${facts.join("; ")} (run limits ${maxRun} and ${maxDown}, grain range ${floor} to ${ceiling}; grain read as the frame at finish grain ${measured.declared} minus the frame at 0)`;
  return problems.length > 0 ? result("fail", `${problems.join("; ")} (${summary})`, measured) : result("pass", summary, measured);
};

/** A control has no grain to judge: the banding half only, read live. */
export const controlCheck: Check = async (target: Target, opts) => {
  const smoothMax = threshold("banding.smoothMax", target.bar);
  const [maxRun, maxDown] = [threshold("banding.maxRun", target.bar), threshold("banding.maxRunDown", target.bar)];
  const h = await open(target, opts);
  let frame: Rgba;
  try {
    await hideText(h);
    await sleep(300);
    frame = await h.shot();
  } finally {
    await h.close();
  }
  const { across, down, share } = bandingOf(frame, smoothMax);
  const summary = `live runs ${across} px across and ${down} px down (run limits ${maxRun} and ${maxDown}; grain half does not apply to a control)`;
  const measured = { "run.live": across, "runDown.live": down, "share.live": share };
  const [run, way, limit] = across > maxRun ? [across, "across", maxRun] : [down, "down", maxDown];
  return run > limit ? result("fail", `banding (live): a quantised run of ${run} px ${way} the page is over ${limit} (${summary})`, measured) : result("pass", summary, measured);
};
