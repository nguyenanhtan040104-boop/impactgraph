#!/usr/bin/env bash
# Runner of PROTOCOL_baseline_copy_dry_run.md (P7, C8 and C9). NOT RUN when written. Needs the owner's explicit permission to run; not for the gate.
# Stages: run | convert | mustreach | analyze. Nothing is overwritten (the scripts refuse). Usage: ATT=attempt1 bash baseline-dryrun-run.sh <stage>
set -e
E="${E:-$HOME/Downloads/g1b-env}"; A="${A:-$HOME/Downloads/g1b-ai-stepmap}"; ATT="${ATT:-attempt1}"
R0="$(cd "$(dirname "$0")/../../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then E="$(cygpath -m "$E")"; A="$(cygpath -m "$A")"; R0="$(cygpath -m "$R0")"; fi
C="$E/vendure"; W="$E/baseline-workspace"; OUT="$E/baseline-dryrun/$ATT"; S="$R0/bench/g1b-discovery/scripts"
HB="$E/hook-borrow-check"; PROP="$A/p4-request/test-proposal.json"; MAP="$A/for-writer/step-map.json"
export NODE_PATH="$C/node_modules"
journey() { case "$1" in order-promotion) echo J4;; shop-auth) echo J2;; esac; }
case "$1" in
run)
  [ -e "$OUT" ] && { echo "run folder exists: $OUT"; exit 1; }
  mkdir -p "$OUT/cache"
  cat > "$OUT/vitest.dryrun.config.mts" <<CFG
import { mergeConfig } from 'vitest/config';
import base from '$C/e2e-common/vitest.config.mts';
export default mergeConfig(base, { cacheDir: '$OUT/cache', test: { setupFiles: ['$E/records/coverage-hook.mjs'] } });
CFG
  cd "$OUT"
  for spec in order-promotion shop-auth; do for i in 1 2 3; do
    D="$OUT/run-$spec-r$i"; mkdir -p "$D/cov"
    set +e
    NODE_V8_COVERAGE="$D/cov" G1B_COVERAGE_META="$D/meta.jsonl" PACKAGE=core node "$C/node_modules/vitest/vitest.mjs" run --config "$OUT/vitest.dryrun.config.mts" --root "$W" --reporter=default --reporter=json --outputFile.json="$D/results.json" "$spec.e2e-spec.ts" > "$D/stdout.txt" 2> "$D/stderr.txt"
    echo $? > "$D/exit-code.txt"; set -e
    echo "$spec run $i exit $(cat "$D/exit-code.txt")"
  done; done ;;
convert)
  mkdir -p "$OUT/conv"
  for spec in order-promotion shop-auth; do for i in 1 2 3; do
    D="$OUT/run-$spec-r$i"; J=$(journey $spec)
    for root in clone workspace; do
      if [ $root = clone ]; then SR="$C/packages/core/src"; else SR="$W/packages/core/src"; fi
      node "$S/coverage-to-functions.mjs" --coverage-dir "$D/cov" --meta "$D/meta.jsonl" --scope-root "$SR" --journey "$J" --step-map "$HB/stepmaps/stepmap-$spec.json" --i3-seed 7 --per-test --out "$OUT/conv/$root-$spec-r$i.json" | cut -c1-300
    done
    node "$S/baseline-dryrun-merge.mjs" --clone-root "$OUT/conv/clone-$spec-r$i.json" --workspace-root "$OUT/conv/workspace-$spec-r$i.json" --out "$OUT/conv/merged-$spec-r$i.json"
  done; done ;;
mustreach)
  mkdir -p "$OUT/mr"
  I3B=""; for f in "$OUT"/conv/merged-*.json "$HB"/conv/run-shop-order-r*.json "$HB"/conv/run-order-r*.json; do I3B="$I3B$f,"; done; I3B="${I3B%,}"
  for spec in order-promotion shop-auth; do
    runs="$OUT/conv/merged-$spec-r1.json,$OUT/conv/merged-$spec-r2.json,$OUT/conv/merged-$spec-r3.json"
    for n in $( [ $spec = order-promotion ] && echo "1 2" || echo "3 4 5" ); do
      NAME=$(node -e "const p=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const m=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));const b=p.blocks.find(x=>x.number===Number(process.argv[3]));const t=(b.code.match(/it\('([^']*)'/)||[])[1];const hits=m.perTest.filter(e=>e.phase==='test'&&e.name.endsWith(' > '+t));if(hits.length!==1)throw new Error('block '+process.argv[3]+': '+hits.length+' tests');console.log(hits[0].name)" "$PROP" "$OUT/conv/merged-$spec-r1.json" $n)
      node "$S/must-reach.mjs" --runs "$runs" --out-dir "$OUT/mr/block$n" --baseline-test "$NAME" --i3b-runs "$I3B" | cut -c1-300
    done
  done ;;
analyze)
  node "$S/baseline-dryrun-analysis.mjs" --out-dir "$OUT" --hb "$HB" --proposal "$PROP" --old-proposal "$A/baseline-request/baseline-proposal.json" --ai-map "$MAP" --c1 "$R0/bench/g1b-discovery/env-record/check-c1.json" --out "$OUT/tables.json"
  node "$S/baseline-workspace-check.mjs" --clone "$C" --workspace "$W" --proposal "$PROP" --commit 13b5a596ca20c251c4e0005a091cc2d7354021e3 --out "$OUT/recheck-c1-c6.json" --diff-dir "$OUT/recheck-diff"
  git -C "$C" status --porcelain > "$OUT/clone-status-after.txt"; cat "$OUT/clone-status-after.txt" ;;
*) echo "stage: run | convert | mustreach | analyze"; exit 1 ;;
esac
