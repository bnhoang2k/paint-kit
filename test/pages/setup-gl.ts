// Page tests run on SwiftShader only. The thresholds and planted faults were measured there, and the GPU preview
// (`PK_GL=metal`, src/checks/harness.ts `glMode`) draws different pixels. A page test reads openPage or runChecks
// directly and never reaches the gate's "preview" verdict, so a stray PK_GL would let it pass on the GPU. Refuse it.
const gl = process.env.PK_GL;
if (gl !== undefined && gl !== "" && gl !== "swiftshader") {
  throw new Error(`page tests run on SwiftShader only: unset PK_GL (it is "${gl}"); the GPU preview is never a pass`);
}
