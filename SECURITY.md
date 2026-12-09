# Security policy

## Scope

ImpactGraph is a local command line tool. It reads a Git repository and the TypeScript sources and `node_modules` types on
disk, and it writes `graph.json`, `report.json` and `report.html` into the output directory. It makes no network requests
and executes none of the analyzed code. Tests of the analyzer itself run `git` and the TypeScript compiler API only.

Things worth reporting: a path traversal or file overwrite outside `--out` or `.impactgraph/`, HTML output that executes
repository-controlled text (the report must escape it), a crash on crafted input that corrupts results silently, and
dependency vulnerabilities in `typescript` or `yaml`.

## Reporting

Please report privately and do not open a public issue with exploit details. Use the private vulnerability reporting of the
hosting repository (on GitHub: the Security tab, then "Report a vulnerability"). **The project owner must enable that feature
when the repository is published; until then there is no reporting channel and this file lists no address.** Include the
version, your operating system, the command you ran, and the smallest input that shows the problem.

## Supported versions

There is no release yet. Once there is one, only the latest release is supported.

## What the tool does not promise

It is not a security scanner and it makes no claim about the safety of the code it analyzes. A report is not evidence that a
change is safe or unsafe.
