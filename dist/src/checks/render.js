// render: the page draws something, draws it without errors, and the drawing moves when it should. What it declares is there
// to see (drawn.ts): a material with no pixel, or a text field that finds no words, at none of the times read is partial,
// since it may come later; a pixel whose value is not a finite number fails. Read in every view and in both colour schemes.
import { neverDrawn, readDrawn } from "./drawn.js";
import { hasHook, hideText, open, round, sleep } from "./frames.js";
import { luminance, meanAbsDiff, std } from "./image.js";
import { allViews, viewTarget } from "./target.js";
import { threshold } from "./threshold.js";
const NAME = "render";
const LIVE_MS = 2000;
const result = (status, line, measured) => ({ name: NAME, status, line: `${NAME}: ${line}`, measured });
const firstLine = (e) => e.split("\n")[0];
/** The verdict from the numbers; `alive` says what "dead" compares (text for the line). `drawn`: what each time read draws (null: this engine copy cannot say); unset on a control, which declares no parts. */
function judge(target, errors, frameStd, diff, aliveWhat, rests, drawn) {
    const blankStd = threshold("render.blankStd", target.bar);
    const aliveDiff = threshold("render.aliveDiff", target.bar);
    const measured = { std: frameStd, errors: errors.length };
    if (diff !== undefined)
        measured.aliveDiff = diff;
    const moments = (drawn ?? []).filter((d) => d !== null);
    const notFinite = Math.max(0, ...moments.map((d) => d.notFinite));
    const missing = neverDrawn(moments);
    if (moments.length)
        Object.assign(measured, { notFinite, neverDrawn: missing.length });
    const problems = [];
    if (errors.length > 0)
        problems.push(`${errors.length} page error(s), first: ${firstLine(errors[0])}`);
    if (frameStd < blankStd)
        problems.push(`the frame is blank: luminance std ${round(frameStd)} is under ${blankStd}`);
    if (diff !== undefined && diff <= aliveDiff)
        problems.push(`the page is dead: frames ${aliveWhat} apart differ by ${round(diff, 6)}, not above ${aliveDiff}`);
    if (notFinite > 0)
        problems.push(`${notFinite} pixel(s) or sheet texel(s) hold a value that is not a finite number, which no other check can judge`);
    const facts = `luminance std ${round(frameStd)}${diff !== undefined ? `, frames apart differ by ${round(diff, 6)}` : ""}, ${errors.length} errors`;
    if (problems.length > 0)
        return result("fail", `${problems.join("; ")} (${facts})`, measured);
    if (missing.length > 0)
        return result("partial", `${missing.join("; ")} at any time read, so nothing about it is measured (${facts})`, measured);
    const unread = moments.find((d) => d.unread !== undefined)?.unread;
    if (unread !== undefined)
        return result("partial", `a value that is not a number would go unseen, the frame's own values cannot be read: ${unread} (${facts})`, measured);
    if (drawn && !moments.length)
        return result("partial", `the page's engine cannot say what it draws, so it is older than this kit: run paint-kit init again to refresh the copy (${facts})`, measured);
    return result("pass", rests !== undefined ? `${facts}; alive half skipped, the page rests: ${rests}` : facts, measured);
}
export const check = async (target, opts) => {
    const { bar } = target;
    // Live: collect errors over 2 s.
    const live = await open(target, opts);
    let errors;
    try {
        if (!(await hasHook(live))) {
            await sleep(500);
            // A page whose paint call threw has no hook and real errors: that is a render failure, not a gap in the run.
            if (live.errors.length > 0)
                return result("fail", `the page has no window.__paint hook and reported ${live.errors.length} error(s), first: ${firstLine(live.errors[0])}`, { std: 0, errors: live.errors.length });
            return result("partial", "the page has no window.__paint hook, so the frame cannot be set to a time", {});
        }
        await sleep(LIVE_MS);
        errors = [...live.errors];
    }
    finally {
        await live.close();
    }
    // The page's other views and the dark scheme: parts the light default view may declare and leave out, or not declare.
    const drawn = [];
    const views = allViews(target);
    const others = [...views.slice(1).map((view) => ({ view, dark: false })), ...views.map((view) => ({ view, dark: true }))];
    for (const { view, dark } of others) {
        const v = await open(viewTarget(target, view), { ...opts, dark }, { t: bar?.alive && "t0" in bar.alive ? bar.alive.t0 : 1 });
        try {
            if (await hasHook(v))
                drawn.push(await readDrawn(v));
            errors.push(...v.errors.map((e) => `${dark ? "dark, " : ""}view ${view.name}: ${e}`));
        }
        finally {
            await v.close();
        }
    }
    const alive = bar?.alive ?? { t0: 0.5, t1: 1.5 };
    // Frozen: open at t0 (the page stays still), measure the painted surface alone, then move the clock to t1.
    const h = await open(target, opts, { t: "rests" in alive ? 1 : alive.t0 });
    try {
        await hideText(h);
        const a = await h.shot();
        const frameStd = std(luminance(a));
        drawn.unshift(await readDrawn(h));
        let diff;
        if (!("rests" in alive)) {
            await h.hook(`__paint.setTime(${alive.t1})`);
            diff = meanAbsDiff(a, await h.shot());
            drawn.push(await readDrawn(h));
        }
        // A page that settles holds its last picture there, which may be the only one with every part in it.
        if (bar?.settle) {
            await h.hook(`__paint.setTime(${bar.settle})`);
            drawn.push(await readDrawn(h));
        }
        const all = [...errors, ...h.errors];
        return "rests" in alive ? judge(target, all, frameStd, undefined, "", alive.rests, drawn) : judge(target, all, frameStd, diff, `${alive.t0} s and ${alive.t1} s`, undefined, drawn);
    }
    finally {
        await h.close();
    }
};
/** A control has no `__paint`: it is live, and `__drape.step` stands in for setTime. */
export const controlCheck = async (target, opts) => {
    const h = await open(target, opts);
    try {
        await hideText(h);
        const a = await h.shot();
        await h.hook("__drape.step(1)");
        await sleep(250);
        const diff = meanAbsDiff(a, await h.shot());
        await sleep(LIVE_MS);
        return judge(target, [...h.errors], std(luminance(a)), diff, "1 s of step", undefined);
    }
    finally {
        await h.close();
    }
};
