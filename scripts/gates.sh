#!/usr/bin/env bash
# Runs the full checks in order and prints a count: typecheck, test, build, test:pages:steps (the runner kills a vitest
# command that hangs and, with no --steps, runs to the end). That is the check before a merge, at each page's first seed:
# every bar has a gate.test.ts, so the page tests hold the gate on each of them (test/unit/page-seeds.test.ts), and
# faults.test.ts holds it on the control.
# With --release the page tests run at every seed: the check before a release.
set -u
cd "$(dirname "$0")/.."
seeds=first
case "${1:-}" in
  "") ;;
  --release) seeds=all ;;
  *) echo "usage: scripts/gates.sh [--release]" >&2; exit 2 ;;
esac
pass=0; fail=0
step() { echo "== $*"; if "$@"; then pass=$((pass+1)); else fail=$((fail+1)); fi; }
step pnpm typecheck
step pnpm test
step pnpm build
step env PK_SEEDS=$seeds pnpm test:pages:steps --jobs 3 --group 80
echo "gates: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
