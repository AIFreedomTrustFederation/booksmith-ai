# Candidate b7272aa: the canonical Second Genesis candidate

On Dec 19, 2026, the founder chose the Dec 19 Part I build as the canonical candidate and asked that everything unique to the Dec 16 build be carried over before the older candidate is retired. Revision `b7272aa3cf82379724facf3c61b0c6acddbc424d` (branch `aetherion/second-genesis-canonical`) is that candidate: the Dec 19 build `78cac8a` plus the Dec 16 material. Machine-readable form: `candidate-b7272aa.json`. This is a build record, not an acceptance.

## What was carried over from the Dec 16 build

- The build check that compares the printed Part I with the original founding PDF itself, character by character (`scripts/aetherion/compare_part1.py`, report `part1-comparison.json`; the CI verify step fails on any difference).
- Original page numbers: "orig. p. N" in the outer margin of the PDF and print editions (66 notes), a small marker in the EPUB and HTML (66 each).
- Source, transcription, emphasis, fidelity, references and authorization notes in the Part I editorial introduction, and the boundary that Part I is not evidence of implemented infrastructure.
- Author queries 9 to 11 and the emphasis-marker count in `manuscript/founding/PROOFREADING.md`.
- Milestone records of the 495-page candidate, the 521-page proof and the Dec 16 candidate (`milestones.json`), and the Dec 16 and Dec 19 directions in `PART-I-AUTHORIZATION.md`.

Nothing else was unique to the Dec 16 build: its transcript conversion (`founding_text.py`) duplicates `founding_to_markdown.py`, and its other layout fixes were already covered in the Dec 19 build (0 overfull lines, 0 duplicate labels).

## Found and fixed while comparing

The Dec 19 build printed 21 of the author's straight quotes as curly quotes (pandoc smart typography and XeTeX ligatures), for example "God's" and the quotation from Tegmark (2017). Part I is now read without smart typography, so its punctuation is kept as written.

## Hosted build (run 50518694368, TeX Live 2023, pandoc 3.1.3, strict page inspection)

| File | Pages | SHA-256 |
|---|---:|---|
| Reading PDF | 631 | `d029f6e29828fb4da5332141a636296942ee78eecd6065cf722c4ffe91c6657e` |
| Print PDF | 631 | `5e4f882f4eac283e6373e723aabb867b0e8fc252e7a3e81d2f56ee72a8bead26` |
| EPUB | | `69a897e1ef58dee89b7487ce1c14e513fd988c0eae519b9409bfe8d7410502e9` |
| HTML | | `204e74689979b2868421cf84f48e30e52481e29b142d4e369687af390a17ddd0` |
| LaTeX source | | `d63b2952a45b701c28c80cab4e0b78339094f7b48b81976132daf61a9a611291` |

All ten artifacts with bytes are in `candidate-b7272aa.json`.

- Part I comparison: PASS, 138,791 of 138,791 original characters, 0 added, physical pages 21 to 122.
- Page inspection: 0 pages with text outside the margins, 0 clipped text, 0 missing glyphs.
- Publication gate: FAIL_ACCESSIBILITY, 9 of 14 checks passing, the same as the Dec 19 build. The PDF is untagged and its 28 images have no alternative text.

## Reproduction of the Dec 19 build

A session that did not write the Dec 19 commits rebuilt them in a separate container (`reproduction-dec19.json`):

- `78cac8a`: all 10 artifacts equal the hosted run 50459757304, byte for byte.
- `46b99f7`: the PDFs, EPUB, HTML and LaTeX archive equal `candidate-46b99f7.json`. The three cover PNGs and `illustrations.json` differ; the hosted runner and this container agree on the cover PNGs, so those recorded digests depend on the author container's tools.

## Not claimed

Independent non-author acceptance of this revision, founder approval of the typeset Part I and the 11 author queries, the part titles, rights, an ISBNative receipt, Living Genome registration, a merge and production commissioning. The Dec 16 branch is kept until the founder agrees that nothing of value is left on it.
