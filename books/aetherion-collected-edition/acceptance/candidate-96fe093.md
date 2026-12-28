# Candidate 96fe093: exact-revision build record

This records a build of the candidate at one exact commit. It is not an acceptance of the edition. No one other than the author of these commits has reviewed this build; the CI comparison below is a second build on another machine, not an independent review. Machine-readable form: `candidate-96fe093.json`.

- Revision: `96fe0930f15d3eb8b527b6d834a29cea8ea77d63` (reproducible tagged PDF and source archive).
- Parents in this increment: `5fc611cf8344e7d55d52ab403753ecd81ee27f5d` (tagged reading PDF, alternative text, headings, print places the tagged pages, tagging checks) on top of `78cac8a67215252717240b63889caf327b4d395a` (the record for 46b99f7). PR #51 is based on `6346af34bc9245c7bd6e55ee45e3c79d3fbc9e82`, the head of PR #45.
- Command: `AETHERION_STRICT=1 scripts/aetherion/build-collected-edition.sh OUTDIR`, run once from a clean checkout of the revision. The checkout was unchanged after the build.
- Environment: a Claude Code cloud container (Ubuntu 24.04) with LuaHBTeX 1.17.0 and XeTeX from TeX Live 2023, pandoc 3.1.3, poppler 24.02.0, PyMuPDF 2.3 and EPUBCheck. This is the toolchain the CI workflow installs, but this build is not a CI run.

## Comparison with CI

CI built the same revision in workflow run 51224559529 (Aetherion Collected Edition Proof, success; strict build, gate exit code 2). Its artifact digests were read from the job log, because the artifact download host is not reachable from this session.

- Byte-identical: the reading PDF, the print PDF, the cover PDF, the EPUB, the HTML and the LaTeX source archive (6 of 10 files).
- Different: the three cover PNG panels and `illustrations/illustrations.json`, which lists digests of images rendered by poppler. The cover PDF they are rendered from is identical, and both machines run poppler 24.02.0, so the difference is in how the images are rendered or encoded on each machine; the pixels have not been compared.

Before this revision the reading PDF and the archive did not reproduce. Revision 96fe093 fixed three causes: tagpdf named its user namespace with unseeded random numbers, LuaTeX derived the PDF's trailer `/ID` from the output path, and the archive picked up a local Python bytecode cache.

## Artifacts

| File | Bytes | Pages | SHA-256 |
|---|---:|---:|---|
| `Aetherion_Second_Genesis_Collected_Edition.pdf` | 8,093,756 | 619 | `c9b372f906dabe7a07147ab8401eb9002e0de1141a15b24cf68811501d2046ff` |
| `Aetherion_Second_Genesis_Collected_Edition_print.pdf` | 4,528,224 | 619 | `299f3506457df5d5c0613b93703da103625ff18e61d306f79b725d7d17cdf4c0` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_wrap.pdf` | 23,254 | 1 | `2c22ec8c360e5b632b9893a1563892722d74e8fec85082f5837e3a569a02ce17` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_front.png` | 144,788 | | `1a3609449b8109dac64afa017da6dc82690bd3085181e86be99af6c061aa0251` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_spine.png` | 32,901 | | `db87544ee132d58e0b2f50ed8ae5e889072b0a453f003125dfd28289421bf86a` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_back.png` | 110,773 | | `41bff17b1fad5acd1dfef6a0c3f6b25f22d789dc8a73db6e43c36be8759fc91e` |
| `Aetherion_Second_Genesis_Collected_Edition.epub` | 2,551,204 | | `cf557c8293a3c08af2413fca975ae26a7c82cd8e8bbc59fbd361f0feed991d4b` |
| `Aetherion_Second_Genesis_Collected_Edition.html` | 5,971,729 | | `38e6171f0e9954f0c01de454f42acd786cb48c5b9587bed7bcf3eddb490979e2` |
| `Aetherion_Second_Genesis_Collected_Edition_LaTeX_source.tar.gz` | 3,238,399 | | `8fbcee1978592df1f78b7608fa39d2ce32bb335eef21c05bed8c165d4b1e62fc` |
| `illustrations/illustrations.json` | 25,970 | | `520616cd74fb3a7f6046b6fd6f5750df2b32e5aa240e70518bcec98f5c730b30` |

The artifacts themselves are not committed. The evidence files the gate read are in `evidence-96fe093/`, with their digests in `candidate-96fe093.json`.

## Page inspection

`scripts/publishing/page-diagnostics.py` inspected all 619 pages of the reading and print PDFs:

- Text outside the margins: 0 pages (measured on visible glyphs; the largest overhang is a hyphen hung 2.84 pt into the margin by microtype protrusion). Clipped text: 0. Missing glyphs: 0. Encoding defects: 0. Garbled code or math: 0.
- Running heads too wide or on two lines: 0. Pages with only a running head: 0. Underfilled pages: 0.
- Blank pages: 37, all the expected empty verso before a part or chapter that opens on a recto. Unexpected blank pages: 0.
- LaTeX log: 0 errors, 0 missing files, 0 undefined references, 0 duplicate labels, 0 missing characters, 0 overfull boxes. Underfull lines: 147 (415 in the XeLaTeX build at 46b99f7; LuaTeX's microtype also uses font expansion).
- Print PDF: the reading PDF's pages placed on 468 × 684 pt sheets, 6 × 9 in trim (432 × 648 pt), with a TrimBox and BleedBox on every page and crop marks. It has no link annotations. Its text, clipped to the TrimBox, matches the reading PDF on all 619 pages.
- EPUB: EPUBCheck reports 0 fatals, 0 errors, 0 warnings and 0 infos. All 39 images have alt text, and schema.org accessibility metadata is present. HTML: all 39 images have alt text.

Part I occupies PDF pages 13 to 118: the editorial introduction, then the founding manuscript typeset from `manuscript/founding/part-i.md`. `founding_to_markdown.py --check` matches the words of all 66 original pages (23,886 words, 0 mismatches).

## Tagged PDF

The reading PDF is PDF 2.0 with a structure tree, `/Marked true`, language `en-US`, a title and 62 outline entries.

- Structure: 20,906 elements, including 742 sections with headings (54 H1, 113 H2, 351 H3, 224 H4), 9 part groupings, 40 figures, 107 code blocks and 40 tables with 141 header cells.
- Graphics: 69 image or form XObjects are drawn. 29 lie in structure carrying `/Alt`: the emblem, the recovered illustrations, their enlarged details and the images in Part VIII. 40 are decorative TikZ shadings drawn as artifacts on the title and part-opener pages. 0 lack alternative text. The 11 TikZ diagrams are Figure elements with `/Alt`.
- ParentTree: every page whose content uses marked-content ids has an entry, and every entry is an array. Mismatches: 0.
- tagpdf warnings: 18 "Destination … has no related structure" notices, for the 17 figure caption anchors and the index heading. Those links work; their targets are plain destinations, not structure destinations.
- Not claimed: PDF/UA or WCAG conformance. No external validator such as veraPDF has been run. The tagging uses the 2023 LaTeX test phase; see `docs/publishing-bsm-v1.md`.

## Acceptance gate

`node scripts/publishing-gate-v1.mjs --artifacts-dir OUT --revision 96fe0930f15d3eb8b527b6d834a29cea8ea77d63 --require-page-diagnostics`

Result: **CANDIDATE_NOT_ACCEPTED** (exit 2), with 10 of 14 checks passing and no critical failure. The full output is in `publication-acceptance.json` and `publication-acceptance.md`.

- Passed: PART_I_FIDELITY, SOURCE_PROVENANCE, ARTIFACT_MANIFEST, CHECKSUMS, PDF_PAGE_BOUNDARIES, TABLE_LAYOUT, PROOF_COUNTS, EPUB_VALIDATION, ACCESSIBILITY (`tagged=true`, `missingAlt=0`), PRINT_PREFLIGHT.
- Pending: PART_VIII_GAP, RIGHTS, ISBNATIVE, INDEPENDENT_ACCEPTANCE. Only people can close these; no build can.

## Checks run on the revision

- `python3 -m unittest discover -s tests -p 'test_page_diagnostics*.py'`: 10 of 10 passed (also in CI). `test_git_sync_validation.py`: 4 of 4 passed.
- `node --test tests/*.test.mjs`: 31 of 31 passed.
- `npm run validate:library`: passed, with 75 warnings about folders that do not exist yet.
- `npm run tables:check`: 43 generated files, 0 unrestricted columns.
- `build_collected_edition.py --verify-only` (run by the build): 39 sources, 6 figures and 11 diagrams verified.
- `main.tex` alone still compiles untagged with XeLaTeX (627 pages on a first pass).

## Not claimed

- Independent non-author acceptance: none has been recorded.
- Founder approval: not given for the typeset Part I text, the 8 author queries in `manuscript/founding/PROOFREADING.md`, or the provisional part titles.
- Rights: no copyright ownership, rights clearance or release authorization is claimed.
- ISBNative: no receipt or signing authority exists. No owner key has been generated; see PR #47.
- PDF/UA or WCAG conformance.
- Merge, deployment or production commissioning: none has happened.

## Blockers and next actions

1. **Founder decisions.** These are needed:
   - approval of the typeset Part I and the author queries;
   - the part titles (the originals were not found; see `part-title-recovery.json`);
   - the rights record.
2. **ISBNative custody.** The founder must authorize custody, generate the owner and recovery keys offline (PR #47, `scripts/isbnative/keygen.mjs`) and publish the trust anchor fingerprint.
3. **Independent acceptance.** A non-author must rebuild this revision, compare the digests above (the six that reproduce across machines are the reading PDF, print PDF, cover PDF, EPUB, HTML and LaTeX archive) and record `independent-acceptance.json`. An external PDF accessibility check (veraPDF or a screen-reader pass) belongs in that review.
4. **Part VIII gap.** It stays recorded until the missing implementation records are admitted or the gap is accepted editorially.
