// A shared test helper (not a test file): the text a GLSL preprocessor keeps, for unit rows that read which shade text
// a set of defines compiles, and that text cut into its declarations for the shader-text snapshot.

/**
 * The text a GLSL preprocessor keeps: `#define` lines are read, `#ifdef`, `#ifndef`, `#if` over `defined(...)`, names
 * with a value, `!`, `&&` and `||`, `#elif`, `#else` and `#endif` are resolved, and every directive line goes. With
 * `values`, a live `#define` that has a value stays, since the text after it reads the value.
 */
export function preprocess(src: string, values = false): string {
  const defined = new Map<string, string>();
  const out: string[] = [];
  // One entry per open conditional: whether its branch is live, and whether a branch of it was taken.
  const stack: { live: boolean; taken: boolean }[] = [];
  const live = () => stack.every((s) => s.live);
  const test = (expr: string) => {
    const known = expr.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_m, n: string) => (defined.has(n) ? "1" : "0")).replace(/\b[A-Za-z_]\w*\b/g, (n) => defined.get(n) || "0");
    return !!Function(`return (${known});`)();
  };
  for (const line of src.split("\n")) {
    const t = line.trim();
    const m = /^#(\w+)\s*(.*)$/.exec(t);
    if (!m) {
      if (live()) out.push(line);
      continue;
    }
    const [, dir, rest] = m as unknown as [string, string, string];
    const outer = stack.every((s) => s.live);
    if (dir === "define") {
      const [name, ...value] = rest.split(/\s+/);
      if (outer) defined.set(name!, value.join(" "));
      if (outer && values && value.length) out.push(line);
    } else if (dir === "ifdef" || dir === "ifndef" || dir === "if") {
      const v = dir === "ifdef" ? defined.has(rest) : dir === "ifndef" ? !defined.has(rest) : test(rest);
      stack.push({ live: v, taken: v });
    } else if (dir === "elif") {
      const top = stack[stack.length - 1]!;
      top.live = !top.taken && test(rest);
      top.taken ||= top.live;
    } else if (dir === "else") {
      const top = stack[stack.length - 1]!;
      top.live = !top.taken;
      top.taken = true;
    } else if (dir === "endif") stack.pop();
    else if (outer) out.push(line); // #version, #extension, #pragma
  }
  return out.join("\n");
}

/**
 * What the GPU compiles from `src`, cut into its top-level declarations (a function, a uniform, a constant, a struct):
 * comments, unused blocks, blank lines and the run of spaces inside a line are gone, so an edit to any of those changes nothing here.
 */
export function declarations(src: string): string[] {
  const text = preprocess(src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, ""), true);
  const out: string[] = [];
  let open: string[] = [];
  let depth = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd().replace(/(\S)\s+/g, "$1 ");
    if (!line.trim()) continue;
    open.push(line);
    for (const c of line) depth += "{(".includes(c) ? 1 : "})".includes(c) ? -1 : 0;
    if (depth === 0 && (/[;}]\s*$/.test(line) || line.startsWith("#"))) {
      out.push(open.join("\n"));
      open = [];
    }
  }
  if (open.length) out.push(open.join("\n"));
  return out;
}
