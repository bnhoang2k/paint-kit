// The planted-fault switch: a name the engine does not know must throw. Read as "no fault", it would open an honest page in a fault's row.
import { describe, expect, it } from "vitest";
import { TEST_FAULTS, testFault } from "../../src/engine/faults.ts";

describe("testFault", () => {
  it("is empty with no fault asked for, and every known name is itself", () => {
    expect(testFault(undefined)).toBe("");
    expect(testFault("")).toBe("");
    for (const f of TEST_FAULTS) expect(testFault(f)).toBe(f);
  });
  it("throws on a name it does not know", () => {
    expect(() => testFault("film-clok")).toThrow('__PAINT_TEST_FAULT names no planted fault: "film-clok"');
    expect(() => testFault(true)).toThrow("names no planted fault");
  });
});
