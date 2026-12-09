# Roadmap

Ideas that are **not** in the MVP. Nothing here is promised, scheduled or approved. Items marked "from the spec" are named
as non-goals or known limits in `MVP_SPEC.md`; the rest are open questions.

## From the spec (non-goals and known limits)

- Other languages through the adapter interface in `ARCHITECTURE.md`.
- Multiple tsconfig files and multi-repository analysis (the MVP uses exactly one tsconfig).
- Tracing deleted and renamed symbols.
- Propagating an interface or base-class member change to its implementations with a stated level.
- Linking object-literal and structural implementations; attribution of object-literal members to their own symbols.
- Coverage or runtime data, and historical failures, as optional inputs (the report says both are not used).
- Test granularity below the file (individual `it` or `test` blocks).
- A route-based entrypoint helper, so journeys need not be written entirely by hand (the adoption risk in the spec).
- A JSON Schema file for `report.json` (`schemas/` currently holds only the journey schema).
- Dependency-injection resolution (`di-resolution` is a reserved reason code, not emitted).

## Open questions

- Whether the default `analysis.maxDepth` of 12 should change; it is a display default, not benchmarked.
- Whether import-only tests should fan out to every symbol of an imported module (it can add many low-ranked tests).
- Mock detection beyond `jest.mock`, `jest.doMock`, `vi.mock` and `mock.module` with literal paths.

To propose something, open an issue describing the question it answers and the evidence it needs; additions need the
owner's approval (`IMPLEMENTATION_PLAN.md`, section 1).
