#!/bin/bash
# usage: run-cov.sh <J> <spec-filter> <run-number>
export PATH="<downloads>/g1b-env/tools/node_modules/.bin:$PATH"
E=<downloads>/g1b-env; J=$1; F=$2; i=$3
mkdir -p <downloads>/g1b-env/cov/$J-r$i
cd <downloads>/g1b-env/vendure/packages/core
NODE_V8_COVERAGE="$E/cov/$J-r$i" G1B_COVERAGE_META="$E/cov/$J-r$i-meta.jsonl" PACKAGE=core node ../../node_modules/vitest/vitest.mjs --config "$E/records/vitest.cov.config.mts" --root . --run "$F" > <downloads>/g1b-env/cov/$J-r$i.log 2>&1
echo "$J run$i vitest exit=$?"
sed 's/\x1b\[[0-9;]*m//g' <downloads>/g1b-env/cov/$J-r$i.log | grep -E "Tests |Test Files"
cd <repo>
NODE_PATH=<downloads>/g1b-env/vendure/node_modules node bench/g1b-discovery/scripts/coverage-to-functions.mjs --coverage-dir "$E/cov/$J-r$i" --meta "$E/cov/$J-r$i-meta.jsonl" --scope-root "$E/vendure/packages/core/src" --journey $J --step-map "$E/records/stepmap-$J.json" --i3-seed 7 --per-test --out "$E/cov/run-$J-r$i.json" | cut -c1-300
