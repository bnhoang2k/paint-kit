// The seeds a page test runs at. A seed is one roll of a page's random fields. Before a merge each page runs at its first
// seed; before a release it runs at every one: `pnpm test:pages:release` (it sets PK_SEEDS=all). The owner's decision of
// 2026-12-26: the other seeds are a third of the suite's time, and repeat evidence the first one gives. A row whose point
// is a certain seed (a fault that shows at seed 3 only) names that seed itself and always runs.
const PICK = process.env.PK_SEEDS ?? "first";
if (PICK !== "first" && PICK !== "all") throw new Error(`PK_SEEDS is "${PICK}": it takes "all" (before a release) or "first" (the default)`);

/** Whether this run is the one before a release, at every seed. */
export const EVERY_SEED = PICK === "all";

/** The seeds to run at, of all the seeds a page has. */
export const seedsToRun = (all: readonly number[] = [1, 2, 3], every = EVERY_SEED): number[] => (every ? [...all] : all.slice(0, 1));
