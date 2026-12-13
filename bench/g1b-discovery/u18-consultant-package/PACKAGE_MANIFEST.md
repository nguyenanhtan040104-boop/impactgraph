# U18 consultant package: manifest (identifiers and hashes only)

Prepared 2026-12-13 on the owner's instruction (relay after DECISIONS row ei). **The package has not been sent to anyone, and U18 is not closed.** It is a neutral briefing for a person competent in copyright and software licensing; no such person is named yet.

Location of the package: a folder named `g1b-u18-consultant-package`, outside this repository, next to the project folder in the owner's `Downloads` folder. It is not tracked, not ignored by a rule and not published.

| File | Bytes | SHA-256 | Where |
|---|---|---|---|
| `00_README_COVER.md` | 3304 | `a6b5ac8a2d54c35ec079783895956977416a0d3c4ffcf72715978701db8c58fe` | outside the repository |
| `01_FACTS.md` | 10968 | `12f34514b01c709d1c1040cd1b35b2f7e9d79a457f95e2bc2af73a7199625150` | outside the repository |
| `02_QUESTIONS.md` | 3408 | `fc9d293d18cf5f52af512101b505be533dc532751a4890523c44af7391c902ad` | outside the repository |
| `03_matched_passages_CONTROLLED.csv` | 144636 | `f820bf841d0b9fd744cc1a74a85234ee6d06c9f5fb7937efc6eec2bb3ce465a1` | **controlled, holds Vendure test titles, never in the repository** |
| `04_FILE_CATALOGUE.md` | 7151 | `d3e38dd0e765a9fc3d1c334ceb9076c5bbdca8e40c99cec6a78abbac40b3b694` | also in the repository |
| `MANIFEST.sha256` | 433 | `0572f175f18c0c280b79bf50cddf9f0304d56b7cbdd50d9c157e9637d8d5e987` | outside the repository |

What each file is: `00` cover and scope; `01` neutral facts (licence of the pinned Vendure commit with hashes and links, what is public, copies given to AI chat services, local material, npm check, what was not checked, jurisdiction as an open question); `02` thirteen open questions on the 24 files, the copies given to AI chats, history and remediation, local material and process; `03` the exact matched title texts with their line in the project file and their file and line in the pinned Vendure checkout (833 distinct file and title matches; titles only, no test bodies); `04` the 24-file catalogue with push history and hashes (a copy is in this folder: `04_FILE_CATALOGUE.md`). `MANIFEST.sha256` lists the hashes of the five numbered files in the package.

Rules kept: no Vendure source file, log, analyzer output or excerpt is in the package; the one file with Vendure text (`03`) stays outside the repository; this manifest and the catalogue hold paths, counts and hashes only (checked with `scripts/overlap-scan.mjs`: 0 matches in the catalogue and in files 00 to 02). The package does not state a jurisdiction; it lists the facts needed to decide one as open questions.
