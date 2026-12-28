// REFERENCE.md says it names every public export, and the command's help every check. Both lists are read from the code here,
// so a new export or a new check that nobody wrote down fails by its name.
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CHECKS } from "../../src/checks/gate.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

/** Every name a page can import from `file`, types too, as the compiler sees them (an `export *` followed). */
function exportsOf(file: string): string[] {
  const full = path.join(ROOT, file);
  const program = ts.createProgram([full], { allowImportingTsExtensions: true, noEmit: true, noLib: true, types: [], module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ESNext });
  const checker = program.getTypeChecker();
  return checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(full)!)!).map((s) => s.name);
}

/** The code of a Markdown text: its fenced blocks and what stands between backticks. A name that is also an English word counts there only. */
const codeOf = (md: string) => (md.match(/^ *```[\s\S]*?^ *```|`(?:[^`\n]|\n(?!\n))+`/gm) ?? []).join("\n"); // a code span never crosses an empty line
/** The names of `list` that `text` does not hold as a whole word. */
const missing = (list: readonly string[], text: string) => list.filter((n) => !new RegExp(`(?<![\\w$-])${n}(?![\\w$-])`).test(text));

describe("what the kit offers is written down", () => {
  it("REFERENCE.md names every export of src/engine/index.ts", () => {
    const names = exportsOf("src/engine/index.ts");
    expect(names.length).toBeGreaterThan(50);
    expect(missing(names, codeOf(read("REFERENCE.md")))).toEqual([]);
  });

  it("the help of `paint-kit gate --checks` names every check", () => {
    const help = /--checks <name,name>([\s\S]*?)\n {2}gate /.exec(read("src/cli/paint-kit.ts"))![1]!;
    expect(missing(CHECKS.map((c) => c.name), help)).toEqual([]);
  });

  it("and a name that is not there is found out", () => {
    expect(missing(["paint", "paintNot", "text"], "`paint` and `text-contrast`")).toEqual(["paintNot", "text"]);
    expect(missing(["paint", "luminance"], codeOf("`paint(el)` reads the luminance"))).toEqual(["luminance"]);
  });
});
