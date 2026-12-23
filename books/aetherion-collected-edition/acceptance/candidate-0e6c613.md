# Candidate 0e6c613: exact-revision build record

This records a build of the candidate at one exact commit. It is not an acceptance of the edition. No one other than the authors of these commits has reviewed this build. The CI comparison below is a second build on another machine, not an independent review. Machine-readable form: `candidate-0e6c613.json`.

- Revision: `0e6c6136e8031e64cd5b6f6b10a3c9cc57bd058a`.
- It merges two lines that both start at `78cac8a67215252717240b63889caf327b4d395a`:
  - `ff1d143faa42d39fcd0b390354d8a8956c12fce0` (`aetherion/second-genesis-canonical`): the candidate the founder directed on Dec 19 to be canonical, with the Dec 16 material carried over (see `candidate-b7272aa.md`).
  - `630e071a10a3320765ce69a19e21c6b276220082`: the tagged reading PDF (`5fc611c`), reproducible output (`96fe093`) and the record for `96fe093`.
- Adaptations made in the merge:
  - The Part I original-page notes are tagged as inline `Span`s; marginnote's own paragraph left the tagging unbalanced.
  - `compare_part1.py` reads `tagged.aux`.
- PR #51 is based on `6346af34bc9245c7bd6e55ee45e3c79d3fbc9e82`, the head of PR #45.
- Command: `AETHERION_STRICT=1 scripts/aetherion/build-collected-edition.sh OUTDIR`, run once in a clean worktree of the revision. The worktree was unchanged after the build.
- Environment: a Claude Code cloud container (Ubuntu 24.04). Tools:
  - LuaHBTeX 1.17.0 and XeTeX (TeX Live 2023);
  - pandoc 3.1.3;
  - poppler 24.02.0;
  - PyMuPDF 2.3 and pypdf 6.17.0;
  - EPUBCheck.

  This is the toolchain the CI workflow installs, but this build is not a CI run.

## Comparison with CI

CI built the same revision in workflow run 51229472028 (Aetherion Collected Edition Proof, success; strict build; Part I comparison PASS; gate exit code 2). Its artifact digests were read from the job log, because the artifact download host is not reachable from this session.

- Byte-identical (6 of 10 files): the reading PDF, print PDF, cover PDF, EPUB, HTML and LaTeX source archive.
- Different:
  - the three cover PNG panels;
  - `illustrations/illustrations.json`, which lists digests of images rendered by poppler.

  The cover PDF they are rendered from is identical, so the difference is in image rendering or encoding on each machine. The pixels have not been compared.

## Artifacts

| File | Bytes | Pages | SHA-256 |
|---|---:|---:|---|
| `Aetherion_Second_Genesis_Collected_Edition.pdf` | 8,145,264 | 619 | `7a3a0de6bbd3d94bd78742291517b2ce46e0a2be4231306ab7727538318301aa` |
| `Aetherion_Second_Genesis_Collected_Edition_print.pdf` | 4,553,933 | 619 | `3b549718ae36bcc361f430f4a156006fddbfc331ca43c72d7b1d85aa885330ad` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_wrap.pdf` | 23,255 | 1 | `80d819d48cf704e9f07da783ff749cbd6b1b2647cd0e73a0922541de6de16631` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_front.png` | 144,788 | | `1a3609449b8109dac64afa017da6dc82690bd3085181e86be99af6c061aa0251` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_spine.png` | 32,901 | | `db87544ee132d58e0b2f50ed8ae5e889072b0a453f003125dfd28289421bf86a` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_back.png` | 110,773 | | `41bff17b1fad5acd1dfef6a0c3f6b25f22d789dc8a73db6e43c36be8759fc91e` |
| `Aetherion_Second_Genesis_Collected_Edition.epub` | 2,553,147 | | `0980c33147361d4f6f098180b89f9c4a24f8f041fe0ccd6d8bb427f98bacf608` |
| `Aetherion_Second_Genesis_Collected_Edition.html` | 5,978,126 | | `204e74689979b2868421cf84f48e30e52481e29b142d4e369687af390a17ddd0` |
| `Aetherion_Second_Genesis_Collected_Edition_LaTeX_source.tar.gz` | 3,257,293 | | `8c90221a594ba98aba52d7de3e93d92139694ba8c1ba547ff7bd8d75c5499ef6` |
| `illustrations/illustrations.json` | 25,970 | | `569de2e9c1f6e2d7d4420b883b0e59e1edb5dc3b67465ee86f14ae346141f0b9` |

The artifacts themselves are not committed. The evidence files the gate read, and the Part I comparison report, are in `evidence-0e6c613/`; their digests are in `candidate-0e6c613.json`.

## Part I against the original PDF

`scripts/aetherion/compare_part1.py` compares the typeset founding manuscript in the tagged reading PDF, PDF pages 19 to 118, with the original founding PDF (SHA-256 `1953bd99…78bf8ae`). It reads the original with `pdftotext`, never from the transcription.

- Result: **PASS**.
- Characters: 138,791 of 138,791 original characters matched; 0 missing or changed; 0 added; 0 unexplained differences.
- Margin notes: 66 original-page notes ("orig. p. N"), one for each original page.

`founding_to_markdown.py --check` also word-matches the transcription with all 66 original pages (23,886 words, 0 mismatches). Part I as a whole is PDF pages 13 to 118: the part opener, the editorial introduction, then the founding manuscript.

## Page inspection

`scripts/publishing/page-diagnostics.py` inspected all 619 pages of the reading and print PDFs:

- Layout defects: 0 pages with text outside the margins (measured on visible glyphs; the original-page notes are recognised as intended margin notes), 0 clipped text, 0 missing glyphs, 0 encoding defects, 0 garbled code or math. Running heads too wide or on two lines: 0. Pages with only a running head: 0. Underfilled pages: 0.
- Blank pages: 36, each an expected empty verso before a part or chapter that opens on a recto. Unexpected blank pages: 0.
- LaTeX log:
  - 0 errors, 0 overfull boxes, 0 missing characters;
  - 148 underfull lines.
- Print PDF:
  - the reading PDF's pages on 468 × 684 pt sheets, with 6 × 9 in trim, a TrimBox and BleedBox on every page, and crop marks;
  - no link annotations;
  - its text, clipped to the TrimBox, matches the reading PDF on all 619 pages.
- EPUB and HTML:
  - EPUBCheck reports 0 fatals, 0 errors, 0 warnings and 0 infos;
  - every image has alt text in both;
  - the EPUB carries schema.org accessibility metadata.

## Tagged PDF

The reading PDF is PDF 2.0 with a structure tree, `/Marked true`, language `en-US`, a title and an outline.

- Structure: 21,011 elements, including:
  - 742 sections with headings (54 H1, 113 H2, 351 H3, 224 H4);
  - 9 part groupings;
  - 40 figures;
  - 107 code blocks;
  - 40 tables with 141 header cells;
  - 66 original-page notes, each an inline `Span` with the ActualText "[orig. p. N]".
- Graphics: 69 image or form XObjects are drawn.
  - 29 carry `/Alt`.
  - 40 are decorative shadings on the title and part-opener pages, drawn as artifacts.
  - 0 lack alternative text.
- ParentTree mismatches: 0.
- tagpdf warnings: 18 "Destination … has no related structure" notices, for 17 figure anchors and the index heading. Those links work.
- Not claimed: PDF/UA or WCAG conformance. No external validator such as veraPDF has been run.

## Acceptance gate

`node scripts/publishing-gate-v1.mjs --artifacts-dir OUT --revision 0e6c6136e8031e64cd5b6f6b10a3c9cc57bd058a --require-page-diagnostics`

Result: **CANDIDATE_NOT_ACCEPTED** (exit 2), with 10 of 14 checks passing and no critical failure. The full output is in `publication-acceptance.json` and `publication-acceptance.md`.

- Passed (10):
  - PART_I_FIDELITY, SOURCE_PROVENANCE;
  - ARTIFACT_MANIFEST, CHECKSUMS;
  - PDF_PAGE_BOUNDARIES, TABLE_LAYOUT, PROOF_COUNTS;
  - EPUB_VALIDATION, ACCESSIBILITY, PRINT_PREFLIGHT.
- Pending (4): PART_VIII_GAP, RIGHTS, ISBNATIVE, INDEPENDENT_ACCEPTANCE. Only people can close these; no build can.

## Checks run on the revision

- `python3 -m unittest discover -s tests -p 'test_page_diagnostics*.py'`: 10 of 10 passed (also in CI). `test_git_sync_validation.py`: 4 of 4 passed.
- `node --test tests/*.test.mjs`: 31 of 31 passed.
- `npm run validate:library`: passed, with 75 warnings about folders that do not exist yet.
- `npm run tables:check`: 43 generated files, 0 unrestricted columns.
- The merged generator reproduces the committed generated LaTeX unchanged.

## Not claimed

- Independent non-author acceptance: none has been recorded.
- Founder approval of the typeset Part I text: not given.
- Founder answers to the 11 author queries in `manuscript/founding/PROOFREADING.md`: not given.
- Founder approval of the provisional part titles: not given.
- Rights: no copyright ownership, rights clearance or release authorization is claimed.
- ISBNative: no receipt or signing authority exists, and no owner key has been generated (PR #47).
- PDF/UA or WCAG conformance.
- Merge, deployment or production commissioning.
- A Monolithic0de lease: none was used. All writes went to the development branch only.

## Blockers and next actions

1. **Founder.** These decisions are needed:
   - approval of the typeset Part I and the 11 author queries;
   - the part titles (the originals were not recovered);
   - the rights record;
   - the retirement of `aetherion/second-genesis-part-i`, once nothing of value is left on it.
2. **ISBNative custody.** The founder must authorize custody, generate the owner and recovery keys offline (PR #47, `scripts/isbnative/keygen.mjs`) and publish the trust anchor fingerprint.
3. **Independent acceptance.** A non-author must rebuild this revision and compare the six digests that reproduce across machines. They must also run an external PDF accessibility check (veraPDF or a screen-reader pass) and record `independent-acceptance.json`.
4. **Part VIII gap.** It stays recorded until the missing implementation records are admitted or the gap is accepted editorially.
