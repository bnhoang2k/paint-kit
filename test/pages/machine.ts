// Frozen readings, by machine. SwiftShader compiles the page's shaders for the processor it runs on, so the last bits of a
// float, and now and then an 8-bit level, differ between an arm64 Mac and an x64 Linux machine. A row that compares with
// a frame or a reading taken from an old commit therefore keeps one record per kind of machine, each read from that
// commit's build on that machine, and stays exact on both.

/** The kind of machine this is: "darwin-arm64" (the owner's Mac), "linux-x64" (a cloud machine). */
export const MACHINE = `${process.platform}-${process.arch}`;

/** This machine's record. `base` is the commit it is read from; a machine with no record is told how to make one. */
export function recorded<T>(what: string, base: string, records: Record<string, T>, machine = MACHINE): T {
  if (!Object.hasOwn(records, machine))
    throw new Error(`${what} has no record for a ${machine} machine (it has ${Object.keys(records).join(" and ")}): build ${base} on this machine, take the reading there, and add it`);
  return records[machine]!;
}
