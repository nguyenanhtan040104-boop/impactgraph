#!/usr/bin/env bash
# Runner of PROTOCOL_baseline_copy_dry_run.md (P7, C8 and C9), version of addendum 1. NOT RUN when written. Needs the owner's explicit permission to run; not for the gate.
# Four stages, each started as its own command, never chained with a pipe: run, convert, mustreach, analyze.
#   ATT=attempt1 INPUTS_SHA=<sha256 of the inputs file, written in DECISIONS row dm> bash baseline-dryrun-run.sh <stage>
# Every stage: (1) verifies ALL of the inputs file and the real bytes of every file listed in the workspace manifest (baseline-dryrun-inputs.mjs --verify, phase before for run, after for the others) and writes the verification result to <E>/baseline-dryrun/verify/<ATT>-<stage>-checkN.json;
# if anything differs it stops with exit code 3 BEFORE any run folder or stage folder is created; (2) refuses to start unless the previous stage has a record with exit code 0;
# (3) refuses to start if its own stage folder exists (nothing is overwritten); (4) writes its own stdout, stderr and exit code under <run folder>/stages/<stage>/ and a stage-record.json.
# DRYRUN_VERIFY_ONLY=1 (test aid) stops after a passing verification, before anything is created.
# Stage exit code 0 means the harness did what it should; for the run stage, the individual vitest exit codes (a failing test is a result, not a harness failure) are in exit-code.txt of each run folder.
set -e
set -o pipefail
STAGE="$1"
E="${E:-$HOME/Downloads/g1b-env}"; A="${A:-$HOME/Downloads/g1b-ai-stepmap}"; ATT="${ATT:-attempt1}"
R0="$(cd "$(dirname "$0")/../../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then E="$(cygpath -m "$E")"; A="$(cygpath -m "$A")"; R0="$(cygpath -m "$R0")"; fi
C="$E/vendure"; W="$E/baseline-workspace"; OUT="$E/baseline-dryrun/$ATT"; S="$R0/bench/g1b-discovery/scripts"
HB="$E/hook-borrow-check"; PROP="$A/p4-request/test-proposal.json"; MAP="$A/for-writer/step-map.json"
INPUTS="$R0/bench/g1b-discovery/baseline-copy-dryrun/RUN_INPUTS_dryrun_v3.json"; VERDIR="$E/baseline-dryrun/verify"
case "$STAGE" in run|convert|mustreach|analyze) ;; *) echo "stage: run | convert | mustreach | analyze (one per command)"; exit 1 ;; esac
[ -n "$INPUTS_SHA" ] || { echo "INPUTS_SHA is required (sha256 of the inputs file, from DECISIONS row dm)"; exit 1; }

# (1) verify all inputs, record the result, stop before creating anything of the run if one differs
mkdir -p "$VERDIR"; N=1; while [ -e "$VERDIR/$ATT-$STAGE-check$N.json" ]; do N=$((N+1)); done
VER="$VERDIR/$ATT-$STAGE-check$N.json"
set +e
PHASE=after; [ "$STAGE" = run ] && PHASE=before
node "$S/baseline-dryrun-inputs.mjs" --verify --inputs "$INPUTS" --expect-sha "$INPUTS_SHA" --repo-root "$R0" --env-dir "$E" --ai-dir "$A" --out "$VER" --phase "$PHASE"
VCODE=$?
set -e
set -o pipefail
if [ $VCODE -ne 0 ]; then echo "INPUTS DIFFER or the check failed (exit $VCODE). Nothing was created for the run. Result: $VER"; exit 3; fi

# Test aid: with DRYRUN_VERIFY_ONLY=1 the runner stops here, after a passing verification, before anything is created or run.
if [ -n "$DRYRUN_VERIFY_ONLY" ]; then echo "verification passed (verify-only); nothing created: $VER"; exit 0; fi

# (2) previous stage must be recorded with exit code 0; (3) own stage must not exist
prev() { case "$STAGE" in convert) echo run;; mustreach) echo convert;; analyze) echo mustreach;; esac; }
P="$(prev)"
if [ -n "$P" ]; then
  [ -f "$OUT/stages/$P/stage-record.json" ] || { echo "stage $P has no record; run it first"; exit 4; }
  node -e "const r=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.exit(r.exitCode===0?0:1)" "$OUT/stages/$P/stage-record.json" || { echo "stage $P is recorded with a non-zero exit code; stop and report"; exit 4; }
fi
if [ "$STAGE" = run ]; then [ -e "$OUT" ] && { echo "run folder exists: $OUT"; exit 1; }; mkdir -p "$OUT"; fi
SD="$OUT/stages/$STAGE"; [ -e "$SD" ] && { echo "stage folder exists: $SD"; exit 1; }
mkdir -p "$SD"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

journey() { case "$1" in order-promotion) echo J4;; shop-auth) echo J2;; esac; }

stage_run() {
  mkdir -p "$OUT/cache"
  cat > "$OUT/vitest.dryrun.config.mts" <<CFG
import { mergeConfig } from 'vitest/config';
import base from '$C/e2e-common/vitest.config.mts';
export default mergeConfig(base, { cacheDir: '$OUT/cache', test: { setupFiles: ['$E/records/coverage-hook.mjs'] } });
CFG
  cd "$OUT"
  export NODE_PATH="$C/node_modules"
  for spec in order-promotion shop-auth; do for i in 1 2 3; do
    D="$OUT/run-$spec-r$i"; mkdir -p "$D/cov"
    set +e
    NODE_V8_COVERAGE="$D/cov" G1B_COVERAGE_META="$D/meta.jsonl" PACKAGE=core node "$C/node_modules/vitest/vitest.mjs" run --config "$OUT/vitest.dryrun.config.mts" --root "$W" --reporter=default --reporter=json --outputFile.json="$D/results.json" "$spec.e2e-spec.ts" > "$D/stdout.txt" 2> "$D/stderr.txt"
    echo $? > "$D/exit-code.txt"; set -e
    echo "$spec run $i vitest exit $(cat "$D/exit-code.txt")"
    [ -s "$D/meta.jsonl" ] && [ -s "$D/results.json" ] || { echo "harness failure: no meta or no results in $D"; return 1; }
  done; done
}
stage_convert() {
  mkdir -p "$OUT/conv"
  for spec in order-promotion shop-auth; do for i in 1 2 3; do
    D="$OUT/run-$spec-r$i"; J=$(journey $spec)
    for root in clone workspace; do
      if [ $root = clone ]; then SR="$C/packages/core/src"; else SR="$W/packages/core/src"; fi
      node "$S/coverage-to-functions.mjs" --coverage-dir "$D/cov" --meta "$D/meta.jsonl" --scope-root "$SR" --journey "$J" --step-map "$HB/stepmaps/stepmap-$spec.json" --i3-seed 7 --per-test --out "$OUT/conv/$root-$spec-r$i.json" | cut -c1-300
    done
    node "$S/baseline-dryrun-merge.mjs" --clone-root "$OUT/conv/clone-$spec-r$i.json" --workspace-root "$OUT/conv/workspace-$spec-r$i.json" --out "$OUT/conv/merged-$spec-r$i.json"
  done; done
}
stage_mustreach() {
  mkdir -p "$OUT/mr"
  I3B=""; for f in "$OUT"/conv/merged-*.json "$HB"/conv/run-shop-order-r*.json "$HB"/conv/run-order-r*.json; do I3B="$I3B$f,"; done; I3B="${I3B%,}"
  for spec in order-promotion shop-auth; do
    runs="$OUT/conv/merged-$spec-r1.json,$OUT/conv/merged-$spec-r2.json,$OUT/conv/merged-$spec-r3.json"
    for n in $( [ $spec = order-promotion ] && echo "1 2" || echo "3 4 5" ); do
      NAME=$(node -e "const p=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const m=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));const b=p.blocks.find(x=>x.number===Number(process.argv[3]));const t=(b.code.match(/it\('([^']*)'/)||[])[1];const hits=m.perTest.filter(e=>e.phase==='test'&&e.name.endsWith(' > '+t));if(hits.length!==1)throw new Error('block '+process.argv[3]+': '+hits.length+' tests');console.log(hits[0].name)" "$PROP" "$OUT/conv/merged-$spec-r1.json" $n)
      node "$S/must-reach.mjs" --runs "$runs" --out-dir "$OUT/mr/block$n" --baseline-test "$NAME" --i3b-runs "$I3B" | cut -c1-300
    done
  done
}
stage_analyze() {
  node "$S/baseline-dryrun-analysis.mjs" --out-dir "$OUT" --hb "$HB" --proposal "$PROP" --old-proposal "$A/baseline-request/baseline-proposal.json" --ai-map "$MAP" --c1 "$R0/bench/g1b-discovery/env-record/check-c1.json" --out "$OUT/tables.json"
  node "$S/baseline-workspace-check.mjs" --clone "$C" --workspace "$W" --proposal "$PROP" --commit 13b5a596ca20c251c4e0005a091cc2d7354021e3 --out "$OUT/recheck-c1-c6.json" --diff-dir "$OUT/recheck-diff"
  git -C "$C" status --porcelain > "$OUT/clone-status-after.txt"; cat "$OUT/clone-status-after.txt"
}

# (4) run the stage with its own output files and exit code, then write the record
set +e
( set -e; stage_$STAGE ) > "$SD/stdout.txt" 2> "$SD/stderr.txt"
CODE=$?
set -e
set -o pipefail
echo "$CODE" > "$SD/exit-code.txt"
node -e "
const fs=require('fs'),c=require('crypto');const h=(p)=>c.createHash('sha256').update(fs.readFileSync(p)).digest('hex');const [sd,stage,att,code,started,ver,verSha]=process.argv.slice(1);
fs.writeFileSync(sd+'/stage-record.json',JSON.stringify({stage,attempt:att,exitCode:Number(code),startedUtc:started,endedUtc:new Date().toISOString(),stdoutSha256:h(sd+'/stdout.txt'),stderrSha256:h(sd+'/stderr.txt'),inputsVerification:ver,inputsVerificationSha256:verSha},null,2)+'\n');" "$SD" "$STAGE" "$ATT" "$CODE" "$STARTED" "$VER" "$(node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync(process.argv[1])).digest('hex'))" "$VER")"
tail -n 15 "$SD/stdout.txt"; [ -s "$SD/stderr.txt" ] && { echo "--- stderr (tail)"; tail -n 8 "$SD/stderr.txt"; }
echo "stage $STAGE exit code $CODE; record: $SD/stage-record.json"
exit $CODE
