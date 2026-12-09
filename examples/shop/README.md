# examples/shop

A small shop used to demonstrate ImpactGraph. Two journeys are declared in `.impactgraph/journeys/`:
`checkout` (criticality high, four steps) and `reports` (criticality low, one step).

Try it in a git repository:

```
impactgraph journey validate
impactgraph analyze --base main --fail-on confirmed
impactgraph explain step:checkout/calculate_total
```

Edit `roundCurrency` in `src/util/money.ts` and `checkout / calculate_total` becomes CONFIRMED, so the command exits 1.
Change only a comment and it exits 0. `.github/workflows/impactgraph.yml` runs the same command on a pull request
(see the note in that file: the tool is not published yet).
