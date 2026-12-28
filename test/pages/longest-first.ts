// The order the page tests' files run in: the longest first, by the times of the last recorded whole run
// (test/pages/times.json). Vitest has no times of its own on a new cloud machine and goes by the size of the file, so a
// small file with long tests, such as bar 15's gate, would run last and alone while the other workers wait.
import { readFileSync } from "node:fs";
import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

const ROOT = path.resolve(import.meta.dirname, "../..");

export type Times = Record<string, Record<string, number>>;

/** The files, longest first. A file with no recorded time is new and may be long, so it goes before the others. */
export function longestFirst(files: readonly string[], times: Times): string[] {
  const seconds = (file: string) => (times[file] ? Object.values(times[file]).reduce((a, s) => a + s, 0) : Infinity);
  // Compared, not subtracted: two new files are both Infinity. The name settles a tie, so each run has the same order.
  return [...files].sort((a, b) => (seconds(a) === seconds(b) ? (a < b ? -1 : 1) : seconds(a) > seconds(b) ? -1 : 1));
}

export default class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const name = (f: TestSpecification) => path.relative(ROOT, f.moduleId).split(path.sep).join("/");
    const order = longestFirst(files.map(name), JSON.parse(readFileSync(path.join(import.meta.dirname, "times.json"), "utf8")) as Times);
    return [...files].sort((a, b) => order.indexOf(name(a)) - order.indexOf(name(b)));
  }
}
