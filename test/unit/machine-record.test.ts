// The frozen readings kept by machine (test/pages/machine.ts): a row compares with the record of the machine it runs on,
// exactly, and a machine with no record fails with the commit to build and measure, never with a wrong comparison.
import { describe, expect, it } from "vitest";
import { MACHINE, recorded } from "../pages/machine.ts";

describe("recorded", () => {
  const RECORDS = { "darwin-arm64": "a", "linux-x64": "b" };

  it("gives the record of the machine", () => {
    expect(recorded("the frame", "68a468a", RECORDS, "darwin-arm64")).toBe("a");
    expect(recorded("the frame", "68a468a", RECORDS, "linux-x64")).toBe("b");
    expect(recorded("the frame", "68a468a", { [MACHINE]: "here" })).toBe("here");
  });

  it("throws on a machine with no record, and names the commit to read it from", () => {
    expect(() => recorded("the frame", "68a468a", RECORDS, "win32-x64")).toThrow(/no record for a win32-x64 machine \(it has darwin-arm64 and linux-x64\): build 68a468a on this machine/);
    expect(() => recorded("the frame", "68a468a", RECORDS, "toString")).toThrow(/no record/);
  });
});
