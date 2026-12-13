# Proposal: seeds and procedure for the 20-pair review sample, I3a and I3b of the gate run

Drafted 2026-12-12 on the owner's instruction. **Update 2026-12-13: the owner kept the three values and decided the two open points; the registered text is in lock 7.2 and DECISIONS rows dt and du, and where they differ (I3b key without the cause; fewer than 20 pairs stops; I3b per root) the lock text governs.** Original draft below, corrected where the owner required:  No sample is drawn, no gate run is made, no analyzer is run, nothing is pushed. The lock stays DRAFT.

## 1. What is already registered, and what is missing

| Item | State |
|---|---|
| Must-reach selection | seed 20261210, registered (U7), algorithm in `scripts/lib.mjs` (`ALGORITHM_TEXT`), implemented in `scripts/draw.mjs` |
| Labeled-change draw | seed 20261211, registered (U7), same algorithm |
| Exploratory seeds | 20270101 and 20270102 (U21): burned for the gate; the dry-run seed 7 of I3a is not a gate seed |
| 20-pair review sample (8.1, 8.2 step 4, 8.5) | seed, frame and algorithm **not registered**; the lock says only "seed fixed before review" |
| I3a (6.3, 6.3a, 6.3b) | "seeded sample of 30 mapped functions, seed fixed before running"; **no gate seed registered**; the converter takes it as `--i3-seed` |
| I3b (6.6, option C) | every unmapped in-scope function classified; all of them if at most 200, otherwise a seeded sample of 100; **no seed registered** |

## 2. Proposed values

The three values continue the reserved sequence and have never been used: they do not occur in the repository's `bench` and `docs` folders or in the environment records (searched 2026-12-12). They are not chosen from any data.

| Purpose | Proposed seed |
|---|---|
| 20-pair review sample | **20261212** |
| I3a sample of 30 (every root, every run, same value, as exploratory used 7 for every run) | **20261213** |
| I3b sample of 100 (only if a root has more than 200 unmapped in-scope functions) | **20261214** |

The owner may keep these, give other values, or decide that a reserved value is reused; the choice is the owner's, not a rule (row cc).

## 3. Algorithm (the registered one, unchanged)

mulberry32 with the seed as an unsigned 32-bit integer; the frame is sorted by (first key, second key) with ordinal string comparison; partial Fisher-Yates: for i in 0..k-1, j = i + floor(rand() * (n - i)), swap(i, j); the first k are taken. The text is `ALGORITHM_TEXT` in `scripts/lib.mjs` and is written, with the hash of the sorted frame, into the output file before the selection. If the frame has fewer than k members nothing is padded (S7).

## 4. Frames and order of events

**20-pair review sample.**
- Frame: every unique labeled pair, as (change ID, step ID), taken from the labeler's file **after the labeler has finished and the file is hashed**, before the reviewer sees anything. Sorted by change ID, then step ID, ordinal. No stratification and no use of any label value, `impact` or `chain` in the frame or the draw.
- Draw: k = 20 with seed 20261212, using the `draw.mjs` input shape with `file` = change ID and `symbol` = step ID (so its sort order is exactly the order above).
- The output file (frame hash, algorithm text, selection, hash of selection) is hashed and committed before it goes to the reviewer. Reviewed in addition, outside the sample and outside the denominator of 8.2 step 5: every `chain` that uses a dispatch hop or `not-executed` reachability, as the lock says.
- If the frame has fewer than 20 pairs (decided 2026-12-13): the run stops and reports that the sample is not sufficient; the sample is not reduced.

**I3a (per run and per root under 6.3b).**
- Frame: the root's pool exactly as the converter computes and orders it (6.3a; no other order is defined here); seed 20261213; k = 30; pool 0 not applicable, 1 to 29 stop and report, 30 or more draw and require 30 of 30 (6.3b). The converter computes the sample itself from `--i3-seed` when it converts the coverage, so **the seed must be registered before the gate coverage is converted**.

**I3b.**
- Frame (corrected 2026-12-13): the distinct unmapped in-scope functions of a root and run, keyed by V8 identity (file, V8 start offset, V8 name); **the cause is not part of the key** because it is a result of classification; sorted ordinal; at most 200 all classified, otherwise exactly 100 with seed 20261214, drawn once. Assessed per root.

## 5. What would have to be registered, and in what order (no step is done)

1. The owner decides section 2 (values), the open points of section 4 (fewer than 20 pairs; I3b per root), and says that the values are registered.
2. Registration: lock section 7.2 and a DECISIONS row give the values, the frames, the algorithm hash and the order of events; `docs/G1B_GATE_READINESS.md` row Seeds is updated.
3. A separately registered script change, not made now: `draw.mjs` accepts the purposes `review-sample` (and a purpose for I3b if sampled) with the registered gate seeds enforced in gate mode as for the two existing purposes; the converter in gate mode refuses an `--i3-seed` other than the registered one; `selftest.mjs` gets cases for both. Until then these seeds are only written values.
4. Only then: gate coverage, conversion (I3a), pools and the draws of 7.2, in the order of 8.2. Each step is separately authorized by the owner as the lock requires.

## 6. Limits

Seeds fix a selection; they do not make it representative, and they say nothing about impact accuracy. The review sample is drawn from the labeler's finished work, so it checks the labeler's file as it stands; the 2-in-20 limit of 8.2 is unchanged and untouched here.
