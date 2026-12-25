// A planted fault that is a switch: the live page with one engine fault on, never a copy of the page. A copy stops
// following the page it was made from (bar 10 gained a studio light and a varnish its seven fault copies never had), so
// its red says nothing about the page the gate reads today. The folder test/faults/<name>/ holds only `fault.json`:
//   { "page": "bars/10-foil-card", "switch": "iridescence-clock", "why": "what the fault does and what must fail" }
// `scheme: "dark"` turns the switch on in that colour scheme only, and `query` opens the page with those parameters.
// The folder may hold its own bar.json, for a test of the bar file itself; without one the live page's is used.
// A fault that edits the page (its material, its text, its bar file) is still a page of its own under test/faults.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./root.ts";
import type { Scheme } from "./types.ts";

export type FaultSwitch = { page: string; switch: string; why: string; scheme?: Scheme; query?: string };

const DIR = path.join(REPO_ROOT, "test", "faults");
const KEYS = ["page", "switch", "why", "scheme", "query"];

/** The switch a folder or page under test/faults holds, or null: any other path, and a fault with a page of its own. */
export function faultSwitch(file: string): FaultSwitch | null {
  const [name, ...rest] = path.relative(DIR, path.resolve(file)).split(path.sep);
  if (!name || name === ".." || path.isAbsolute(name) || rest.length > 1 || (rest[0] ?? "index.html") !== "index.html") return null;
  const json = path.join(DIR, name, "fault.json");
  if (!existsSync(json)) return null;
  const f = JSON.parse(readFileSync(json, "utf8")) as FaultSwitch;
  const unknown = Object.keys(f).filter((k) => !KEYS.includes(k));
  if (unknown.length || !f.page || !f.switch || !f.why) throw new Error(`test/faults/${name}/fault.json: ${unknown.length ? `unknown ${unknown.join(", ")}` : "page, switch and why are required"}`);
  return f;
}

/** The live page's html file for a switch. */
export const livePage = (f: FaultSwitch): string => path.join(REPO_ROOT, f.page, ...(f.page.endsWith(".html") ? [] : ["index.html"]));

/** What to open for a page's url: the live page and the script that turns the switch on, or the url as it is. */
export function openedAs(url: URL): { url: URL; init?: string } {
  if (!url.pathname.startsWith("/test/faults/")) return { url };
  const f = faultSwitch(path.join(REPO_ROOT, decodeURIComponent(url.pathname)));
  if (!f) return { url };
  const live = new URL(path.relative(REPO_ROOT, livePage(f)).split(path.sep).join("/"), `${url.origin}/`);
  const query = new URLSearchParams(f.query);
  for (const [k, v] of url.searchParams) query.set(k, v);
  live.search = query.toString();
  const on = `globalThis.__PAINT_TEST_FAULT = ${JSON.stringify(f.switch)};`;
  return { url: live, init: f.scheme ? `if (matchMedia("(prefers-color-scheme: ${f.scheme})").matches) ${on}` : on };
}
