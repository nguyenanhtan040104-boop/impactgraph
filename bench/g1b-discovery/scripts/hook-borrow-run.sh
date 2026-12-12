#!/bin/bash
# Runner of PROTOCOL_hook_boundary_and_borrow.md. Stages: probe | convert | analyze | crosscheck. Nothing is overwritten (the scripts refuse).
# E = the exploratory environment folder (default $HOME/Downloads/g1b-env), A = the folder of the AI step map and baseline proposal.
# Needs the owner's explicit authorization to run (the protocol file says so). Not for gate coverage.
set -e
E="${E:-$HOME/Downloads/g1b-env}"; A="${A:-$HOME/Downloads/g1b-ai-stepmap}"
R="$(cd "$(dirname "$0")/../../.." && pwd)"
# Windows Node does not resolve /c/... inside comma-separated lists: use drive-letter paths when cygpath exists
if command -v cygpath >/dev/null 2>&1; then E="$(cygpath -m "$E")"; A="$(cygpath -m "$A")"; R="$(cygpath -m "$R")"; fi
S="$R/bench/g1b-discovery/scripts"
OUT="$E/hook-borrow-check"; MAP="$A/for-writer/step-map.json"; PROP="$A/baseline-request/baseline-proposal.json"
export NODE_PATH="$E/vendure/node_modules"
raw() { case "$1" in shop-order) echo "J1 $E/cov/J1-r$2 $E/cov/J1-r$2-meta.jsonl";; order) echo "J3 $E/cov/J3-r$2 $E/cov/J3-r$2-meta.jsonl";;
        order-promotion) echo "J4 $E/cov/J4-r$2 $E/cov/J4-r$2-meta.jsonl";; shop-auth) echo "J2 $E/cov/r$2 $E/cov/r$2-meta.jsonl";; esac; }
case "$1" in
probe)
  export PATH="$E/tools/node_modules/.bin:$PATH"
  for i in 1 2 3; do
    D="$OUT/probe/run$i"; mkdir -p "$D/cov"
    ( cd "$E/probe-hook" && NODE_V8_COVERAGE="$D/cov" G1B_COVERAGE_META="$D/meta.jsonl" PACKAGE=core node ../vendure/node_modules/vitest/vitest.mjs --config vitest.probe.config.mts --root . --run > "$D/vitest.log" 2>&1 ) || echo "probe run $i vitest exit=$?"
    node "$S/hook-probe-read.mjs" --coverage-dir "$D/cov" --meta "$D/meta.jsonl" --out "$D/markers.json" | cut -c1-600
  done ;;
convert)
  mkdir -p "$OUT/stepmaps" "$OUT/conv"
  node "$S/hook-borrow-analysis.mjs" prepare --ai-map "$MAP" --out-dir "$OUT/stepmaps"
  for spec in shop-order order order-promotion shop-auth; do for i in 1 2 3; do
    read J DIR META <<< "$(raw $spec $i)"
    node "$S/coverage-to-functions.mjs" --coverage-dir "$DIR" --meta "$META" --scope-root "$E/vendure/packages/core/src" --journey "$J" --step-map "$OUT/stepmaps/stepmap-$spec.json" --i3-seed 7 --per-test --out "$OUT/conv/run-$spec-r$i.json" | cut -c1-200
  done; done ;;
analyze)
  node "$S/hook-borrow-analysis.mjs" analyze --conv-dir "$OUT/conv" --ai-map "$MAP" --proposal "$PROP" --c1 "$R/bench/g1b-discovery/env-record/check-c1.json" --out-dir "$OUT/tables" ;;
crosscheck)
  I3B=$(for s in shop-order order order-promotion shop-auth; do for i in 1 2 3; do printf "%s," "$OUT/conv/run-$s-r$i.json"; done; done); I3B="${I3B%,}"
  mr() { # spec baseline-spec baseline-test-name label
    local spec=$1 bspec=$2 name=$3 label=$4; local runs="$OUT/conv/run-$spec-r1.json,$OUT/conv/run-$spec-r2.json,$OUT/conv/run-$spec-r3.json"
    if [ "$spec" = "$bspec" ]; then node "$S/must-reach.mjs" --runs "$runs" --out-dir "$OUT/mr/${label//[|:]/_}" --baseline-test "$name" --i3b-runs "$I3B" | cut -c1-400
    else node "$S/must-reach.mjs" --runs "$runs" --out-dir "$OUT/mr/${label//[|:]/_}" --baseline-test "$name" --baseline-runs "$OUT/conv/run-$bspec-r1.json,$OUT/conv/run-$bspec-r2.json,$OUT/conv/run-$bspec-r3.json" --i3b-runs "$I3B" | cut -c1-400; fi; }
  N_SO=$(node -e "const p=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))['shop-order.e2e-spec.ts'].test;console.log([...p.describePath,p.title].join(' > '))" "$PROP")
  N_OR=$(node -e "const p=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))['order.e2e-spec.ts'].test;console.log([...p.describePath,p.title].join(' > '))" "$PROP")
  mr shop-order shop-order "$N_SO" "shop-order|own|shop-order:205"; mr shop-order order "$N_OR" "shop-order|borrowed|order:227"
  mr order order "$N_OR" "order|own|order:227"; mr order shop-order "$N_SO" "order|borrowed|shop-order:205"
  for sp in order-promotion shop-auth; do mr $sp order "$N_OR" "$sp|borrowed|order:227"; mr $sp shop-order "$N_SO" "$sp|borrowed|shop-order:205"; done ;;
*) echo "stage: probe | convert | analyze | crosscheck"; exit 1 ;;
esac
