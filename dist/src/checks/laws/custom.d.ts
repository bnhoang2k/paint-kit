import type { Law } from "../../engine/types.ts";
import { type Ctx, type LawMaterial, type LawResult } from "./ctx.ts";
/** What `customMaterials` found: the materials as the laws read them, the laws it adds, and its own line (none when no custom material). */
export type CustomReading = {
    mats: LawMaterial[];
    laws: Law[];
    result: LawResult | null;
};
/** One custom material as the probe read it: its slot, id, declared laws, and whether the key's specular term lights it (null: not read, and why). */
export type CustomMaterial = {
    slot: number;
    id: string;
    laws: Law[];
    lobe: boolean | {
        notRead: string;
    };
};
/**
 * The custom materials' verdict (header, "Custom materials"): (a) a custom material with no laws fails; (b) one whose
 * lobe could not be read is partial. Its laws are what it declares, plus highlight for a lobe. Null when the page has
 * no custom material. `old` is a page whose engine has no `__paint.parts()`.
 */
export declare function customVerdict(found: CustomMaterial[] | "old"): {
    laws: Law[];
    implied: Map<number, Law[]>;
    result: LawResult;
} | null;
/**
 * Finds the page's custom materials (`__paint.parts()`) and probes each for a specular lobe at the declared light
 * place (header, "Custom materials"). Returns the materials with implied laws added, for every law to read.
 */
export declare function customMaterials(c: Ctx): Promise<CustomReading | null>;
