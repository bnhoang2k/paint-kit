// What the kit's rules give for a limit from the readings kept with it (`honest` and `fault` in thresholds.json). A tool prints
// the difference; nothing writes a limit from it: a limit changes when a person changes it, with its reason.
/** Rounding a limit to a readable number moves it by less than this share. */
export const ROUNDING = 0.15;
/** What a rule gives for two readings, or null when it cannot be applied to them. */
export function ruleGives(l) {
    const { honest: h, fault: f } = l;
    if (l.rule === "gap" && h !== undefined && f !== undefined && h > 0 && f > 0)
        return Math.sqrt(h * f);
    if (l.rule === "half-honest" && h !== undefined)
        return h / 2;
    if (l.rule === "half-fault" && f !== undefined)
        return f / 2;
    return null;
}
/** What is wrong with a limit against readings (its own, or new ones): a reading on the wrong side, or a rule that gives another value. */
export function disagreements(l) {
    const out = [];
    const inside = (x) => (l.passes === "over" ? x >= l.value : x <= l.value);
    if (l.passes && l.honest !== undefined && !inside(l.honest))
        out.push(`the honest reading ${l.honest} is on the failing side`);
    if (l.passes && l.fault !== undefined && l.fault !== l.value && inside(l.fault))
        out.push(`the fault reading ${l.fault} is on the passing side`);
    const gives = ruleGives(l);
    if (gives !== null && Math.abs(gives / l.value - 1) > ROUNDING)
        out.push(`the rule (${l.rule}) gives ${Number(gives.toPrecision(3))}`);
    return out;
}
/**
 * A limit with its two readings replaced by the nearest ones measured, when there are any: the honest reading closest to
 * failing, and the closest fault among those that do fail it. A fault that reads honest on one limit may be another
 * limit's fault, so it does not count here; one that reads honest on all of them is `quietFaults`' to report.
 */
export function withReadings(l, honest, fault) {
    if (!l.passes || l.kind === "constant")
        return l;
    const over = l.passes === "over";
    const failing = fault.filter((v) => (over ? v < l.value : v > l.value));
    return {
        ...l,
        ...(honest.length ? { honest: over ? Math.min(...honest) : Math.max(...honest) } : {}),
        ...(failing.length ? { fault: over ? Math.max(...failing) : Math.min(...failing) } : {}),
    };
}
/** The faults that read honest on every limit they were read against: planted, and no longer caught by any number. `reads`: one entry per fault and limit. */
export function quietFaults(reads) {
    const caught = new Map();
    for (const { fault, limit, values } of reads) {
        if (!limit.passes || !values.length)
            continue;
        const fails = values.some((v) => (limit.passes === "over" ? v < limit.value : v > limit.value));
        caught.set(fault, (caught.get(fault) ?? false) || fails);
    }
    return [...caught].filter(([, c]) => !c).map(([f]) => f);
}
