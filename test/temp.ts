// A scratch folder for one test file, gone when the file's tests end.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

const made: string[] = [];
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A new empty folder under the system's temp folder. */
export function tempFolder(name: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `paint-kit-${name}-`));
  made.push(dir);
  return dir;
}
