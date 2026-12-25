import table from "./thresholds.json";
import type { BarConfig } from "../bar.ts";
/** Every limit the table holds: a name that is not in it is a type error, not a crash in the gate. */
export type ThresholdName = keyof typeof table;
/** Whether the table holds a limit of this name. */
export declare const isThreshold: (name: string) => name is ThresholdName;
/**
 * Whether a target is swatch-scale (Phase 5 Task 9, the owner's decision of 2026-12-04, "swatches with a real-world size get their own
 * relief and blank-frame limits"): it is a swatch, so its config carries `tile.metres`. A swatch reads `<name>Swatch` in `thresholds.json`
 * where the table has one (`render.blankStdSwatch`, `relight.reliefDiffSwatch`, ...), else the plain `<name>`. Each Swatch key is set by the
 * gap rule from the kept swatches and their planted faults, never from the art bars' readings. Bars and test pages carry no `tile`, so they
 * read exactly the plain keys as before.
 */
export declare function isSwatchScale(bar: BarConfig | null): boolean;
/** A threshold's value: the bar's own entry when it has one, else (a swatch) the `<name>Swatch` entry, else `thresholds.json`. Throws on an unknown name. */
export declare function threshold(name: ThresholdName, bar: BarConfig | null): number;
/** The art-page value of a threshold, whatever the target: for a definition that is stated against that floor (the plain-paint misuse guard). */
export declare function artThreshold(name: ThresholdName, bar: BarConfig | null): number;
