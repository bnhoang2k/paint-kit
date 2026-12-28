import type { PageHandle } from "./harness.ts";
/** What one moment draws: the material of each slot and whether a texel shows it, each `fields.text` selector with whether it finds words and whether the sheet holds any ink, and the pixels and sheet texels with a value that is not a finite number. `unread`: why the frame's own values could not be read (no float render targets), so only the sheet's are counted. */
export type Drawn = {
    materials: {
        id: string;
        drawn: boolean;
    }[];
    texts: {
        selector: string;
        found: boolean;
        inked: boolean;
    }[];
    notFinite: number;
    unread?: string;
};
/** Reads it on the page as it stands. `null` from an engine copy that has no way to. */
export declare const readDrawn: (h: Pick<PageHandle, "hook">) => Promise<Drawn | null>;
/** The declared parts no moment draws, in words. A part is one with its place in the list: a view may declare other parts. */
export declare function neverDrawn(moments: Drawn[]): string[];
