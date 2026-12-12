# AI baseline-test proposal (not approved, not gate evidence)

On 2026-12-12 the same AI chat that wrote the step map (see `../ai-step-map/README.md`; configured model `gpt-6.1-sol`, self-described as "Codex, based on GPT-6", not verified) was given a separate request (lock 6.4b, DECISIONS row ci) to propose one read-only baseline test for each of the four specs that contain a selected step test. This is an **AI proposal, not a human confirmation**, and the owner has not approved it.

The raw proposal and the report stay outside this repository (U10; they contain Vendure test-title text). `baseline-proposal.json` sha256 `304bd091cb1273170e086c1a6c93be74a040c4cda3dd367c9163a7ce8ca4b7e0`; `BASELINE_REPORT.md` sha256 `4241214afdf1a1d8a1d68cbe9304fbc63a37ef53a7d4e5e4bf8429612a902b65`. `baseline-identifiers.csv` here holds only spec file names and test-start lines.

What the proposal says (the chat's statements, not checked semantically):
- `shop-order`: its own test at line 205 (a single active-order query before any item exists). The chat notes that the next test expects an anonymous session, so this query appears to create session state.
- `order`: its own test at line 227 (lists orders and checks IDs). The chat notes that the hooks of this spec log customers in and add items through step entrypoints.
- `order-promotion` and `shop-auth`: no same-spec test judged ordinary infrastructure, so both borrow the `order` test at line 227 (U24a). The chat lists differences in server setup between donor and recipient and says the subtraction may remove or keep wrong infrastructure functions; it does not quantify them.
- The chat states it is the same conversation that wrote the map, so it cannot claim not to have seen the map or the discussion of the method; it says it did not use the map, did not see coverage, candidate counts, labels, draws, analyzer output or earlier baseline choices, and did not open the lock. These statements are unverified.

What the coordinator and the analyzer author checked mechanically: both files hash as stated; the JSON parses and has the four specs; each cited line starts a test in the copied source and carries the stated title; none of the four proposed tests is a step test of the locked map; all other packet files still match their manifest (the filled JSON differs from the empty template, as expected).

Not done: no semantic approval, no coverage, no draw, no analyzer run. The lock stays DRAFT.
