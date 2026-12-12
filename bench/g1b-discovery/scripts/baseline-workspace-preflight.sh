#!/usr/bin/env bash
# Preflight C7 of lock 6.4d for the workspace copy. Collection only: `vitest list` imports the two spec files and runs their describe callbacks to list the tests;
# it runs no test body and no hook, and takes no coverage. No coverage hook, no NODE_V8_COVERAGE. Needs the owner's permission (given 2026-12-12 for C7 only).
# Stages: collect | resolve | verify.  Usage: ATT=attempt1 bash baseline-workspace-preflight.sh <stage>
set -e
E="${E:-$HOME/Downloads/g1b-env}"; A="${A:-$HOME/Downloads/g1b-ai-stepmap}"; ATT="${ATT:-attempt1}"
R0="$(cd "$(dirname "$0")/../../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then E="$(cygpath -m "$E")"; A="$(cygpath -m "$A")"; R0="$(cygpath -m "$R0")"; fi
C="$E/vendure"; W="$E/baseline-workspace"; R="$E/baseline-workspace-preflight/$ATT"; S="$R0/bench/g1b-discovery/scripts"
PINNED=13b5a596ca20c251c4e0005a091cc2d7354021e3
case "$1" in
collect)
  [ -e "$R" ] && { echo "run folder exists: $R"; exit 1; }
  mkdir -p "$R/cache"
  cat > "$R/vitest.preflight.config.mts" <<CFG
import { mergeConfig } from 'vitest/config';
import base from '$C/e2e-common/vitest.config.mts';
export default mergeConfig(base, { cacheDir: '$R/cache' });
CFG
  cd "$R"
  set +e
  PACKAGE=core node "$C/node_modules/vitest/vitest.mjs" list --config "$R/vitest.preflight.config.mts" --root "$W" --json "$R/list.json" > "$R/stdout.txt" 2> "$R/stderr.txt"
  echo $? > "$R/exit-code.txt"; set -e
  echo "exit code $(cat "$R/exit-code.txt")"; ls -la "$R" | head -12 ;;
resolve)
  node "$S/baseline-workspace-preflight-read.mjs" --clone "$C" --workspace "$W" --proposal "$A/p4-request/test-proposal.json" --run "$R" --out "$R/c7-report.json" ;;
verify)
  node "$S/baseline-workspace-check.mjs" --clone "$C" --workspace "$W" --proposal "$A/p4-request/test-proposal.json" --commit $PINNED --out "$R/recheck-c1-c6.json" --diff-dir "$R/recheck-diff"
  git -C "$C" status --porcelain > "$R/clone-status-after.txt"; cat "$R/clone-status-after.txt" ;;
*) echo "stage: collect | resolve | verify"; exit 1 ;;
esac
