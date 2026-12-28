/**
 * `read`, run once for each set of arguments: for a healthy page that several planted faults in one file are compared with.
 * Frozen at one time and seed it draws the same frame every time, so a second read gives the first one's answer. Never for a
 * page that is itself under test: each row reads its own fault. A read that throws is not kept, so a rerun reads again.
 */
export function once<A extends readonly unknown[], R>(read: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  const kept = new Map<string, Promise<R>>();
  return (...args) => {
    const key = JSON.stringify(args);
    const found = kept.get(key);
    if (found) return found;
    const made = read(...args);
    kept.set(key, made);
    made.catch(() => kept.delete(key));
    return made;
  };
}
