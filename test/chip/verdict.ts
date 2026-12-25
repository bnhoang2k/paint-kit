// What the chip run says of a vitest JSON report (scripts/chip-run.mjs). It never says "passed" and never gives 0.
import path from "node:path";

export type Report = { testResults: { name: string; message?: string; status?: string; assertionResults: { fullName: string; status: string; failureMessages?: string[] | null }[] }[] };

export function chipVerdict(report: Report | null, exit: number, root: string, chosen: Record<string, string[]>, left: { file: string; tests: string[] }[]): { code: 1 | 2; lines: string[] } {
  if (!report) return { code: 1, lines: ["chip run: did not run (vitest wrote no report)"] };
  const ran = new Map<string, { status: string; message: string }>();
  const bad: string[] = [];
  const known = new Set<string>();
  let pixels = 0;
  for (const f of report.testResults) {
    const file = path.relative(root, f.name).split(path.sep).join("/");
    if (f.status === "failed" && !f.assertionResults.some((a) => a.status === "failed")) bad.push(`FAILED ${file}: ${f.message || "the file did not load"}`);
    for (const a of f.assertionResults) {
      const key = `${file} :: ${a.fullName}`;
      known.add(key);
      if (a.status !== "passed" && a.status !== "failed") {
        // Every pixel test runs, so one that did not (an it.only or it.skip left behind) is a hole.
        if (file.startsWith("test/chip/")) bad.push(`DID NOT RUN ${key}`);
        continue;
      }
      ran.set(key, { status: a.status, message: a.failureMessages?.[0] ?? "" });
      if (file.startsWith("test/chip/")) pixels++;
    }
  }
  for (const [k, r] of ran) if (r.status === "failed") bad.push(`FAILED ${k}\n  ${r.message.split("\n    at ")[0]}`);
  for (const [file, tests] of Object.entries(chosen)) for (const t of tests) if (!ran.has(`${file} :: ${t}`)) bad.push(`DID NOT RUN ${file} :: ${t}`);
  if (!pixels) bad.push("DID NOT RUN test/chip/pixels.chip.ts");
  for (const { file, tests } of left) for (const t of tests) {
    if (ran.has(`${file} :: ${t}`)) bad.push(`MUST NOT RUN HERE ${file} :: ${t}`);
    else if (!known.has(`${file} :: ${t}`)) bad.push(`NO SUCH TEST ${file} :: ${t} (SWIFTSHADER_ONLY)`);
  }
  // An error outside any test (an unhandled rejection) fails vitest and leaves every row passed.
  if (exit !== 0 && !bad.length) bad.push(`FAILED vitest exited ${exit} with no failed test: read its output above`);
  const not = "This is a look, not a pass: `pnpm test:pages` (SwiftShader) gives the pass.";
  const kept = left.reduce((s, l) => s + l.tests.length, 0);
  if (bad.length) return { code: 1, lines: [...bad, `chip run: ${bad.length} found in ${ran.size} tests on the graphics chip. ${not}`] };
  return { code: 2, lines: [`chip run: nothing found in ${ran.size} tests on the graphics chip. ${not} ${kept} tests are left to SwiftShader (test/chip/list.ts).`] };
}
