import type { Scheme } from "./types.ts";
export type FaultSwitch = {
    page: string;
    switch: string;
    why: string;
    scheme?: Scheme;
    query?: string;
};
/** The switch a folder or page under test/faults holds, or null: any other path, and a fault with a page of its own. */
export declare function faultSwitch(file: string): FaultSwitch | null;
/** The live page's html file for a switch. */
export declare const livePage: (f: FaultSwitch) => string;
/** What to open for a page's url: the live page and the script that turns the switch on, or the url as it is. */
export declare function openedAs(url: URL): {
    url: URL;
    init?: string;
};
