// Nothing in src is exported and then named nowhere: a function that outlives its last caller fails here, where the compiler
// (`noUnusedLocals`) sees only what a file keeps to itself. A name counts when code uses it, in its own file, another file or
// a page's script, or when the public entry (src/engine/index.ts) gives it out, by name or with `export *`. A comment does not count.
// It reads names, not bindings, so it misses a dead export that shares its name with anything else in the code (a field, a
// local), and one whose only caller is its own test.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const ENTRY = "src/engine/index.ts";
const PLACES = ["src", "test", "scripts", "bars", "swatches", "controls", "site"];

const filesIn = (dir: string, ext: RegExp) =>
  readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => ext.test(f))
    .map((f) => path.join(dir, f));

/** The names a declaration binds: its own, or each one a pattern takes out (`const { a, b: [c] } = …`). */
const bound = (n: ts.BindingName): string[] => (ts.isIdentifier(n) ? [n.text] : n.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bound(e.name))));

const isExported = (n: ts.Node) => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** The names `text` exports of its own, by a declaration or a list, and how often its code names each word. An `export … from` counts as a use only where `gives` (the public entry). `starred`: the files it gives out whole. */
export function namesOf(file: string, text: string, gives = false): { exported: string[]; used: Map<string, number>; starred: string[] } {
  const starred: string[] = [];
  const exported = new Set<string>();
  const used = new Map<string, number>();
  const use = (name: string) => used.set(name, (used.get(name) ?? 0) + 1);
  const visit = (n: ts.Node): void => {
    if (ts.isExportDeclaration(n)) {
      if (!n.exportClause) return void starred.push(path.posix.join(path.posix.dirname(file), (n.moduleSpecifier as ts.StringLiteral).text));
      if (!ts.isNamedExports(n.exportClause)) return;
      for (const e of n.exportClause.elements) {
        const name = (e.propertyName ?? e.name).text;
        if (!n.moduleSpecifier) exported.add(name);
        if (gives) use(name);
      }
      return;
    }
    if (ts.isIdentifier(n)) use(n.text);
    ts.forEachChild(n, visit);
  };
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, false);
  for (const s of source.statements) {
    if (!isExported(s)) continue;
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) for (const name of bound(d.name)) exported.add(name);
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name) exported.add(s.name.text);
  }
  visit(source);
  return { exported: [...exported], used, starred };
}

/** The exports of the files in src that no code names beyond their own declaration. */
export function deadExports(files: { file: string; text: string }[], entry = ENTRY): string[] {
  const all = files.map(({ file, text }) => ({ file, ...namesOf(file, text, file === entry) }));
  const given = new Set([entry]);
  for (const file of given) for (const s of all.find((f) => f.file === file)?.starred ?? []) given.add(s);
  given.delete(entry);
  const total = new Map<string, number>();
  for (const { used } of all) for (const [name, n] of used) total.set(name, (total.get(name) ?? 0) + n);
  return all.filter((f) => f.file.startsWith("src") && !given.has(f.file)).flatMap((f) => f.exported.filter((name) => (total.get(name) ?? 0) <= 1).map((name) => `${f.file}: ${name}`));
}

/** The scripts written in a page, as code: its comments and its markup name nothing. */
const scriptsOf = (html: string) => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).join("\n;\n");

it("a planted dead export is named, however it is exported, and a used one is not", () => {
  const src = { file: "src/a.ts", text: `export const dead = 1; // dead\nexport const live = 2;\nexport type Gone = string;\nexport { dead as again };\nconst listed = 3;\nexport { listed };\nexport const shown = 4, given = 5;\nexport const { one, two: [three] } = live;` };
  const rest = [
    { file: "test/a.test.ts", text: `import { live } from "../src/a.ts"; live;` },
    { file: "src/entry.ts", text: `export { given } from "./a.ts"; export * from "./b.ts"; // Gone` },
    { file: "src/b.ts", text: `export const open = 1; export * from "./c.ts";` },
    { file: "src/c.ts", text: `export const open2 = 1;` },
    { file: "src/d.ts", text: `export const shut = 1;` },
    { file: "src/e.ts", text: `export * from "./d.ts";` },
    { file: "bars/a.html", text: scriptsOf(`<!-- listed --><p>dead</p><script type="module">shown; // dead</script>`) },
  ];
  expect(deadExports([src, ...rest], "src/entry.ts").sort()).toEqual(["src/a.ts: Gone", "src/a.ts: dead", "src/a.ts: listed", "src/a.ts: one", "src/a.ts: three", "src/d.ts: shut"]);
});

it("no export in src is dead", () => {
  const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
  const code = PLACES.flatMap((d) => filesIn(d, /\.(ts|mjs|js)$/)).map((file) => ({ file, text: read(file) }));
  const pages = PLACES.flatMap((d) => filesIn(d, /\.html$/)).map((file) => ({ file, text: scriptsOf(read(file)) }));
  expect(deadExports([...code, ...pages])).toEqual([]);
});
