// Static guard: a page test sets no time limit of its own. One file sets it for the machine the tests run on
// (test/pages/limits.ts, read by vitest.pages.config.ts); a limit on a row overrides that one, and a limit that suits
// the Mac fails honest rows on a cloud machine. A wait inside a test (waitForFunction's `timeout`) may be up to 120 s.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { limitsFor } from "../pages/limits.ts";

const LONGEST_WAIT = 120_000;
const root = join(__dirname, "..", "..");

const TEST_FNS = new Set(["it", "test", "describe", "suite"]); // (name, fn, timeout?) or (name, { timeout }, fn)
const HOOK_FNS = new Set(["beforeAll", "beforeEach", "afterAll", "afterEach"]); // (fn, timeout?)
const MODIFIERS_THAT_RETURN_THE_FN = new Set(["each", "for", "skipIf", "runIf"]); // `it.each(rows)` is not itself a test call
const CONFIG_PROPS = new Set(["testTimeout", "hookTimeout"]); // `timeout` is a test's option, or a wait inside one

export type Finding = { line: number; message: string };

/**
 * What the matcher recognizes (it parses the file with the TypeScript compiler, so line breaks do not matter):
 *  - a call to it / test / describe / suite, with any `.skip` `.only` `.each(rows)` `.skipIf(c)` `.runIf(c)` form in
 *    front: a third argument, or an options object with `timeout`, is a limit of its own: a finding, whatever it is;
 *  - a call to beforeAll / beforeEach / afterAll / afterEach with a second argument, `vi.setTimeout(n)`, and
 *    `testTimeout` or `hookTimeout` in any object (`vi.setConfig({ testTimeout })`): the same;
 *  - any other object property named `timeout` (a wait inside a test): a finding when it is over LONGEST_WAIT.
 * A wait is evaluated from numeric literals, `+ - * / **`, parentheses, and names the same file binds with
 * `const NAME = ...` or a default parameter. A wait that cannot be evaluated counts as a finding too, so nothing
 * slips by silently. It does not follow imports.
 */
export function findOverrides(text: string, fileName = "x.test.ts"): Finding[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  // Every initializer bound to a name in this file (a name may be bound more than once; all of them are checked).
  const bound = new Map<string, ts.Expression[]>();
  const bind = (name: ts.Node, init: ts.Expression | undefined) => {
    if (init && ts.isIdentifier(name)) bound.set(name.text, [...(bound.get(name.text) ?? []), init]);
  };
  const collect = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n)) bind(n.name, n.initializer);
    ts.forEachChild(n, collect);
  };
  collect(sf);

  /** Every value the expression can take (a name bound twice gives two), or null when it cannot be read. */
  const evaluate = (e: ts.Expression, seen: string[] = []): number[] | null => {
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) return evaluate(e.expression, seen);
    if (ts.isNumericLiteral(e)) return [Number(e.text)];
    if (ts.isPrefixUnaryExpression(e) && (e.operator === ts.SyntaxKind.PlusToken || e.operator === ts.SyntaxKind.MinusToken)) {
      const v = evaluate(e.operand, seen);
      return v && v.map((x) => (e.operator === ts.SyntaxKind.MinusToken ? -x : x));
    }
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      const f = { [ts.SyntaxKind.PlusToken]: (a: number, b: number) => a + b, [ts.SyntaxKind.MinusToken]: (a: number, b: number) => a - b, [ts.SyntaxKind.AsteriskToken]: (a: number, b: number) => a * b, [ts.SyntaxKind.SlashToken]: (a: number, b: number) => a / b, [ts.SyntaxKind.AsteriskAsteriskToken]: (a: number, b: number) => a ** b }[op as number];
      const l = evaluate(e.left, seen);
      const r = evaluate(e.right, seen);
      return f && l && r ? l.flatMap((a) => r.map((b) => f(a, b))) : null;
    }
    if (ts.isIdentifier(e) && !seen.includes(e.text)) {
      const inits = bound.get(e.text);
      if (!inits) return null;
      const all = inits.map((i) => evaluate(i, [...seen, e.text]));
      return all.some((v) => v === null) ? null : all.flatMap((v) => v!);
    }
    return null;
  };

  const found: Finding[] = [];
  const own = (e: ts.Node) => found.push({ line: lineOf(e), message: `sets its own time limit: ${e.getText(sf)}` });
  const checkWait = (e: ts.Expression) => {
    const v = evaluate(e);
    if (v === null) found.push({ line: lineOf(e), message: `cannot read this timeout: ${e.getText(sf)}` });
    else if (v.some((x) => !(x <= LONGEST_WAIT))) found.push({ line: lineOf(e), message: `timeout ${e.getText(sf)} = ${Math.max(...v)}` });
  };

  const chain = (e: ts.Expression): { root: string; last: string } => {
    let last = "";
    for (let c = e; ; ) {
      if (ts.isPropertyAccessExpression(c)) { last ||= c.name.text; c = c.expression; }
      else if (ts.isCallExpression(c)) { last ||= "()"; c = c.expression; }
      else if (ts.isElementAccessExpression(c)) c = c.expression;
      else return { root: ts.isIdentifier(c) ? c.text : "", last };
    }
  };

  /** Whether the object is a test's options: `it("x", { timeout }, fn)`. */
  const isTestOptions = (o: ts.Node) => {
    if (!ts.isCallExpression(o.parent) || o.parent.arguments[1] !== o) return false;
    const { root, last } = chain(o.parent.expression);
    return TEST_FNS.has(root) && !MODIFIERS_THAT_RETURN_THE_FN.has(last);
  };

  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) {
      const name = ts.isIdentifier(n.name) || ts.isStringLiteral(n.name) ? n.name.text : "";
      if (CONFIG_PROPS.has(name) || (name === "timeout" && isTestOptions(n.parent))) own(n);
      else if (name === "timeout") checkWait(ts.isPropertyAssignment(n) ? n.initializer : n.name);
    }
    if (ts.isCallExpression(n)) {
      const { root, last } = chain(n.expression);
      const isFn = (a: ts.Expression) => ts.isArrowFunction(a) || ts.isFunctionExpression(a);
      if (TEST_FNS.has(root) && !MODIFIERS_THAT_RETURN_THE_FN.has(last) && n.arguments[2] && !isFn(n.arguments[2])) own(n.arguments[2]);
      // the options object by name: `const o = { timeout: 5_000 }; it("x", o, fn)`
      const o = n.arguments[1];
      if (TEST_FNS.has(root) && !MODIFIERS_THAT_RETURN_THE_FN.has(last) && o && ts.isIdentifier(o) && bound.get(o.text)?.some((i) => ts.isObjectLiteralExpression(i) && i.properties.some((p) => p.name && ts.isIdentifier(p.name) && p.name.text === "timeout"))) own(o);
      if (HOOK_FNS.has(root) && n.arguments[1]) own(n.arguments[1]);
      if (root === "vi" && last === "setTimeout" && n.arguments[0]) own(n.arguments[0]);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found.sort((a, b) => a.line - b.line);
}

function files(): string[] {
  // Recursive: a test in a subfolder (such as test/pages/baseline/copies.test.ts) counts too.
  const pages = (readdirSync(join(root, "test/pages"), { recursive: true }) as string[])
    .filter((f) => f.endsWith(".test.ts"))
    .sort()
    .map((f) => `test/pages/${f}`);
  const bars = readdirSync(join(root, "bars"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `bars/${d.name}/gate.test.ts`)
    .filter((f) => {
      try { readFileSync(join(root, f)); return true; } catch { return false; }
    });
  return [...pages, ...bars];
}

describe("page test timeouts", () => {
  it("files() finds test/pages/baseline/copies.test.ts", () => {
    expect(files()).toContain("test/pages/baseline/copies.test.ts");
  });

  it("no page test sets a time limit of its own, or waits over 120 s", () => {
    const bad = files().flatMap((f) => findOverrides(readFileSync(join(root, f), "utf8"), f).map((o) => `${f}:${o.line} ${o.message}`));
    expect(bad).toEqual([]);
  });

  it("the matcher catches a planted limit in every form, whatever its size", () => {
    const own = (line: number, text: string) => [{ line, message: `sets its own time limit: ${text}` }];
    // one line, also under the machine's limit
    expect(findOverrides(`it("x", async () => {}, 121_000);`)).toEqual(own(1, "121_000"));
    expect(findOverrides(`it("x", async () => {}, 60_000);`)).toEqual(own(1, "60_000"));
    // named constant, closing brace on its own line
    expect(findOverrides(`const T = 600_000;\nit("x", async () => {\n}, T);`)).toEqual(own(3, "T"));
    // the last argument on its own line
    expect(findOverrides(`it(\n  "x",\n  async () => {},\n  121_000,\n);`)).toEqual(own(4, "121_000"));
    // vi.setConfig and the options-object form
    expect(findOverrides(`vi.setConfig({ testTimeout: 600_000 });`)).toEqual(own(1, "testTimeout: 600_000"));
    expect(findOverrides(`it("x", { timeout: 1_000 }, async () => {});`)).toEqual(own(1, "timeout: 1_000"));
    expect(findOverrides(`const o = { timeout: 5_000 };\nit("x", o, async () => {});`)).toEqual(own(2, "o"));
    // .each, .skipIf, .only forms and hooks
    expect(findOverrides(`it.each([1])("x %s", async () => {}, 121_000);`)).toEqual(own(1, "121_000"));
    expect(findOverrides(`it.skipIf(!D)("x", async () => {}, 121_000);`)).toEqual(own(1, "121_000"));
    expect(findOverrides(`describe.only("x", () => {}, 121_000);`)).toEqual(own(1, "121_000"));
    expect(findOverrides(`beforeAll(async () => {}, 121_000);`)).toEqual(own(1, "121_000"));
  });

  it("the matcher catches a wait over 120 s inside a test, and one it cannot read, and leaves the others", () => {
    const wait = (n: string) => findOverrides(`const M = 100_000;\nit("x", async () => { await page.waitForFunction("a", undefined, { timeout: ${n} }); });`).map((f) => f.message);
    expect(wait("121_000")).toEqual(["timeout 121_000 = 121000"]);
    expect(wait("M * 2")).toEqual(["timeout M * 2 = 200000"]);
    expect(wait("Number(process.env.T)")).toEqual(["cannot read this timeout: Number(process.env.T)"]);
    expect(wait("120_000")).toEqual([]);
    expect(findOverrides(`it.each([1])("y", async () => {});\nconst o = { timeout: 5000 };`)).toEqual([]);
  });

  it("the workers follow the machine's cores, and the speed limits hold on a small machine", () => {
    expect(limitsFor(12)).toEqual({ workers: 4, judged: false });
    expect(limitsFor(8)).toEqual({ workers: 4, judged: false });
    expect(limitsFor(4)).toEqual({ workers: 3, judged: true });
    expect(limitsFor(1)).toEqual({ workers: 1, judged: true });
  });

  it("the workers keep to the cores a job queue gives, which never raise them, and the speed limits stay the machine's", () => {
    expect(limitsFor(12, { HEAVY_CORES: "6", VITEST_MAX_WORKERS: "6" })).toEqual({ workers: 4, judged: false });
    expect(limitsFor(12, { HEAVY_CORES: "4", VITEST_MAX_WORKERS: "4" })).toEqual({ workers: 3, judged: false });
    expect(limitsFor(12, { HEAVY_CORES: "1" })).toEqual({ workers: 1, judged: false });
    expect(limitsFor(12, { VITEST_MAX_WORKERS: "2" })).toEqual({ workers: 2, judged: false });
    expect(limitsFor(4, { HEAVY_CORES: "12", VITEST_MAX_WORKERS: "12" })).toEqual({ workers: 3, judged: true });
    for (const bad of ["", "0", "all"]) expect(limitsFor(12, { HEAVY_CORES: bad, VITEST_MAX_WORKERS: bad })).toEqual({ workers: 4, judged: false });
  });

  it("vitest runs the page tests, and the graphics chip run's, with that number, whatever the queue sets for other tests", async () => {
    // Asked of vitest itself: it takes VITEST_MAX_WORKERS over the config's own maxWorkers.
    const ask = (config: string) => `const { createVitest } = await import("vitest/node"); const v = await createVitest("test", { config: "${config}", watch: false }); console.log("workers " + v.config.maxWorkers); await v.close();`;
    const workers = (env: Record<string, string>, config = "vitest.pages.config.ts") => spawnSync(process.execPath, ["--input-type=module", "-e", ask(config)], { cwd: root, encoding: "utf8", env: { ...process.env, ...env } }).stdout.match(/workers (\d+)/)?.[1];
    const cores = availableParallelism();
    expect(workers({ HEAVY_CORES: "6", VITEST_MAX_WORKERS: "99" })).toBe(String(limitsFor(cores, { HEAVY_CORES: "6" }).workers));
    expect(workers({ HEAVY_CORES: "2", VITEST_MAX_WORKERS: "2" })).toBe(String(limitsFor(cores, { HEAVY_CORES: "2" }).workers));
    expect(workers({ HEAVY_CORES: "6", VITEST_MAX_WORKERS: "6" }, "vitest.chip.config.ts")).toBe(String(Math.min(2, limitsFor(cores).workers)));
  });
});
