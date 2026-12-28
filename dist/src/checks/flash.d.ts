import { type FlashRule } from "./flash-count.ts";
import type { Check, Target } from "./types.ts";
/**
 * Frame px per CSS px. A bar's first seed is read whole. Its other seeds move the same picture about, so they are read at
 * half size, for a quarter of the drawing: the rule reads a box of 4 CSS px every 2 (thresholds.json flash.cell and
 * flash.stride), and half size gives each box four px in the same place. Half size takes one point in four, so a pattern
 * finer than 2 CSS px can come out brighter or darker than it is, and a glitter can seem to flash more than it does (the
 * golden sea read 3.5 per s at half size and 3 whole, at seeds 2 and 3, 2026-12-28). So half size may pass a seed and never fail it:
 * a seed over the limit there is read again whole, and that reading decides. A cell or a stride of an odd number of CSS px
 * has no half: every seed is read whole.
 */
export declare function scaleOf(target: Pick<Target, "allSeeds">, seed: number | undefined, rule: Pick<FlashRule, "cell" | "stride">): 1 | 0.5;
/** The rule with the bar's own overrides (bar.json `thresholds`), else thresholds.json. */
export declare const ruleOf: (target: Target) => FlashRule;
export declare const check: Check;
