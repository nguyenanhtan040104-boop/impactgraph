# Options for P1 to P7: read-only baseline test in a copy of the spec (order-promotion, shop-auth)

Written 2026-12-12 after the owner's H1 decision (row cv), as the owner asked ("P1 to P7 after H3"). It extends section 3 of `PROPOSAL_baseline_copy_and_i3a.md` (row cr, whose file is not edited). Nothing here chooses an option, writes a test, creates a copy or runs anything. Tests are named by spec file and start line; no Vendure source text or titles (U10). G1b stays DRAFT.

## 0. Facts used (read from files, nothing run)

- The exploratory runs used a Vitest config copy kept outside the Vendure tree: it merges the clone's `e2e-common/vitest.config.mts` and adds the coverage hook as a setup file. The spec files ran **in place** inside the clone. The base config includes `**/*.e2e-spec.ts` relative to the root, has an alias only for `graphql`, and uses the SWC plugin (needed for decorators in test plugins).
- The step tests and the `describe` blocks that hold them (line ranges from the spec copies):

| Spec | Step tests (start line) | Block that holds them | Hook of the block that runs for them |
|---|---|---|---|
| `order-promotion` | 267 (J4-S1), 337 (J4-S4) | `order-promotion.e2e-spec.ts` lines 163 to 509 (block 1) | none per test (`beforeAll`/`afterAll` only) |
| `order-promotion` | 515 (J1-S1 and J4-S2, shared test) | `order-promotion.e2e-spec.ts` lines 510 to 851 (block 2) | `beforeEach` at 511: logout call to the server |
| `shop-auth` | 149, 278 (J2-S1, J2-S2) | `shop-auth.e2e-spec.ts` lines 124 to 345 (block 3), first server setup | `beforeEach` at 130: assigns a mock function |
| `shop-auth` | 460, 499 (J2-S4a, J2-S4b) | `shop-auth.e2e-spec.ts` lines 433 to 534 (block 4), first server setup | `beforeEach` at 444: assigns a mock function |
| `shop-auth` | 952 (J2-S3) | `shop-auth.e2e-spec.ts` lines 893 to 1014 (block 5), third server setup | `beforeEach` at 913: assigns a mock function |

- `order-promotion` has one server setup (line 98); `shop-auth` has four (lines 102, 804, 894, 1016). The outermost `describe` of `shop-auth` (line 101) and of `order-promotion` (line 96) have no `beforeEach` of their own.
- The approved baselines are of two kinds: `order` line 227 (a listing read) and `shop-order` line 205 (creates a session). They show what "read-only" has meant so far.
- Rule U24: the baseline delta is taken in all three runs of the **same** spec and subtracted from the step candidates, together with the boot entry.
- Not verified: whether a copy outside the tree resolves its imports (none was tried).

## P1. Where the added test sits

| Option | What it means here | Effect read from the facts |
|---|---|---|
| P1a. One test at the outermost `describe` of each setup that holds steps | `order-promotion`: 1 test. `shop-auth`: 2 tests (first setup, third setup) | Gets no nested `beforeEach`. For J4-S1 and J4-S4 that equals the hook set of the step test; for J1-S1/J4-S2 (logout hook) it does not contain the logout; for `shop-auth` it does not contain the mock-assignment hooks |
| P1b. One test inside each block that holds step tests | `order-promotion`: 2 tests. `shop-auth`: 3 tests (deferred password, password reset, registration without verification) | Gets the same `beforeEach` as the step tests of that block, so the hook functions are in its delta and can be subtracted. More tests added to the spec |
| P1c. Mixed | for example P1b for `order-promotion.e2e-spec.ts` lines 510 to 851 (the only block whose hook calls the server) and P1a elsewhere | Fewer added tests; the rule is per block |

Sub-point P1d, position of the added test inside its block: first, last, or between. Tests of a block run in file order and the block's data is shared, so a test that is not truly read-only could change what later tests see; at the end of the block it cannot change earlier tests. This is a consideration, not something measured.

## P2. How the copy finds its imports

| Option | Description | Cost or open question |
|---|---|---|
| P2a. Config copy with aliases | the copy lives outside the tree; the local Vitest config maps the relative imports (`e2e-common`, `src`, `graphql`, `fixtures`, `utils`) to the clone | needs a list of every import the two specs use and a check that the alias covers each; not tried |
| P2b. Mirror of the needed folders next to the copy | copy the folders so the relative paths hold | a second copy of parts of the tree; its identity to the pinned source has to be shown (hash) |
| P2c. The copy as a new untracked file in the clone's e2e folder | imports hold as they are | it is inside the Vendure tree, which the owner's wording excludes; the clone would no longer be clean (it already has one untracked folder) |

## P3. What counts as read-only

| Option | Allowed in the added test |
|---|---|
| P3a. Reads only | queries through an existing client, no mutation, no login, no data creation |
| P3b. Same kind as an approved baseline | a listing read like `order` line 227; for specs where that needs an admin login, the login is stated as the one allowed write-like call |
| P3c. P3a plus the call that the block's hook makes | for the `order-promotion.e2e-spec.ts` lines 510 to 851 block, the logout, so that the baseline equals the hook |

Whatever is chosen is written as a list **before** the test is written, and the test is compared to the list (P6).

## P4. Who writes the test

| Option | Note |
|---|---|
| P4a. The AI chat of 5.2b, from the same kind of packet as 6.4b | consistent with B1; weaker independence is already recorded (5.2b); the output is an AI proposal |
| P4b. A person who understands Vendure (the 5.2a role) | strongest independence; no person is named yet |
| P4c. Me | not suggested: the exploratory baselines chosen by the analyzer author were not used because nobody reviewed them (6.4a) |

## P5. Review

| Option | Note |
|---|---|
| P5a. No review, labelled an AI proposal | as 6.4b; the owner approves the use |
| P5b. The owner reads the added test and the list of P3 | the owner decides each |
| P5c. A person who knows Vendure reads and signs | strongest; needs the person |

## P6. Check that the copy changes nothing else

Candidate checks, which can be combined:
1. The copy with the added test removed is byte-identical to the pinned spec (hash recorded).
2. The diff between the copy and the pinned spec consists only of the added lines; their hash is recorded.
3. The added lines are compared to the P3 list by a person or by a mechanical scan (no mutation keyword, no login call) and the result is recorded.
4. The copy's test list has exactly the pinned list plus the added tests.
5. The pinned spec files in the clone stay unmodified (git status of tracked files).

## P7. What replaces the exploratory evidence

Rule U24 needs three runs of the changed spec, so the recorded exploratory runs cannot be reused. A dry run, registered like the hook dry run (`PROTOCOL_hook_boundary_and_borrow.md`): inputs and scripts hashed and committed before; three runs of each changed spec with the coverage hook; tables fixed before:
- T1: entrypoints of the 19 in the delta of each added test (expected by the approved reasoning: none; reported whatever it is);
- T2: delta size per added test and per run;
- T3: for each step of the two specs, candidate counts with the added test as baseline, against the in-place exploratory runs (descriptive, no acceptance);
- T4: whether the other tests of the changed spec produce the same pass or fail result as in place.
The owner may state an acceptance criterion before the run; if none is stated, none is applied. Nothing from the result is used to choose between P1 options after the fact.

## Order that avoids rework (a suggestion, not a decision)

P1, P2 and P3 define the packet; P4 and P5 say who writes and who reviews it; P6 and P7 are fixed before any run. The packet for the writer is prepared only after P1 to P5 are decided.

## Not done

No option chosen, no test written, no copy created, no run, no push. The lock stays DRAFT; the 9 steps without an approved baseline stay without one.
