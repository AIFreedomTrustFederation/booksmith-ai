# Candidate 46b99f7: exact-revision build record

This records a build of the candidate at one exact commit. It is not an acceptance of the edition. No one other than the author of these commits has reproduced or reviewed this build. Machine-readable form: `candidate-46b99f7.json`.

- Revision: `46b99f774868e2e142ac6d9ac4fde2dceef68277`
- Parents in this increment: `ff90d7608c867cbf5b900df5458110c251665235` (Part I typeset, page diagnostics, layout and provenance fixes) on top of `6346af34bc9245c7bd6e55ee45e3c79d3fbc9e82` (PR #45 head when the increment started).
- Command: `AETHERION_STRICT=1 scripts/aetherion/build-collected-edition.sh OUTDIR`, run twice from a clean detached checkout of the revision.
- Environment: a Claude Code cloud container (Ubuntu 24.04) with XeTeX from TeX Live 2023, pandoc 3.1.3, PyMuPDF 2.3 and EPUBCheck. This is the same toolchain as the CI workflow, but it is not a CI run.
- Reproducibility: both builds exited 0 and produced byte-identical artifacts (all 10 SHA-256 digests equal). The checkout was unchanged after each build, so the committed generated LaTeX matches what the sources produce.

## Artifacts

| File | Bytes | Pages | SHA-256 |
|---|---:|---:|---|
| `Aetherion_Second_Genesis_Collected_Edition.pdf` | 3,302,679 | 631 | `2ee3f01132d022c757a4f9a53c77f2d00b6521f3a7d09b60f989c72916f67a8f` |
| `Aetherion_Second_Genesis_Collected_Edition_print.pdf` | 3,364,284 | 631 | `bda0ec5e7608f9a6e45e722c4bf0c94dc07be0f2cc16766679a0571821eb9817` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_wrap.pdf` | 23,250 | 1 | `bcd4ca46339498b708d810c2f18787b36ddfee16da90be91681b58da3ccf24a3` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_front.png` | 144,558 | | `4c117cae67496f5033b7e3d22a89062943687a6eb2ab829842de630194aadf8e` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_spine.png` | 32,833 | | `20b878ea88e2a7444d16a1e96b1950b0e7d2a303aed9f0770fb2c995d0997498` |
| `Aetherion_Second_Genesis_Collected_Edition_cover_back.png` | 110,773 | | `41bff17b1fad5acd1dfef6a0c3f6b25f22d789dc8a73db6e43c36be8759fc91e` |
| `Aetherion_Second_Genesis_Collected_Edition.epub` | 2,551,204 | | `ed110adf89d308a589c9be28a057916a0168a38631ddb4e541f29b50c327029c` |
| `Aetherion_Second_Genesis_Collected_Edition.html` | 5,971,729 | | `38e6171f0e9954f0c01de454f42acd786cb48c5b9587bed7bcf3eddb490979e2` |
| `Aetherion_Second_Genesis_Collected_Edition_LaTeX_source.tar.gz` | 3,227,408 | | `773bde4d6efa7467dca29414643dafb3037198a5f9ea2d64c6634286335e08ec` |
| `illustrations/illustrations.json` | 25,970 | | `2b5b6e11400a6fe835172fbd8e6af25455826f35b8ea22900f34c011aeb2dd53` |

The artifacts themselves are not committed. The evidence files the gate read are in `evidence-46b99f7/`, with their digests in `candidate-46b99f7.json`.

## Page inspection

`scripts/publishing/page-diagnostics.py` inspected all 631 pages of the reading and print PDFs:

- Text outside the margins: 0 pages. Clipped text: 0. Missing glyphs: 0. Encoding defects: 0. Garbled code or math: 0.
- Running heads too wide or on two lines: 0. Pages with only a running head: 0. Underfilled pages: 0.
- Blank pages: 42, all the expected empty verso before a part or chapter that opens on a recto. Unexpected blank pages: 0.
- LaTeX log: 0 errors, 0 missing files, 0 undefined references, 0 duplicate labels, 0 missing characters, 0 overfull boxes.
- Print PDF: 6 × 9 in trim (432 × 648 pt) on a 468 × 684 pt sheet, with a TrimBox and BleedBox on every page and crop marks. It has no link annotations. Its text matches the reading PDF on every page.
- EPUB: EPUBCheck reports 0 fatals, 0 errors, 0 warnings and 0 infos. All 39 images have alt text, and schema.org accessibility metadata is present. HTML: all 39 images have alt text.
- PDF: language `en-US`, title set, 62 outline entries. The PDF is **untagged**, and its 28 images carry no alternative text.

Part I runs from page 15 to page 122: the editorial introduction, then the founding manuscript typeset from `manuscript/founding/part-i.md`. `founding_to_markdown.py --check` matches the words of all 66 original pages (23,886 words, 0 mismatches).

## Acceptance gate

`node scripts/publishing-gate-v1.mjs --artifacts-dir OUT --revision 46b99f774868e2e142ac6d9ac4fde2dceef68277 --require-page-diagnostics`

Result: **FAIL_ACCESSIBILITY** (exit 1), with 9 of 14 checks passing. The full output is in `publication-acceptance.json` and `publication-acceptance.md`.

- Passed: PART_I_FIDELITY, SOURCE_PROVENANCE, ARTIFACT_MANIFEST, CHECKSUMS, PDF_PAGE_BOUNDARIES, TABLE_LAYOUT, PROOF_COUNTS, EPUB_VALIDATION, PRINT_PREFLIGHT.
- Critical failure: ACCESSIBILITY (`tagged=false`, 28 PDF images without alternative text).
- Pending: PART_VIII_GAP, RIGHTS, ISBNATIVE, INDEPENDENT_ACCEPTANCE.

## Checks run on the revision

- `npm run validate:library`: passed, with 75 warnings about folders that do not exist yet.
- `node --test tests/*.test.mjs`: 31 of 31 passed. `pytest tests/test_git_sync_validation.py`: 4 of 4 passed.
- `npm run tables:check`: 43 generated files, 0 unrestricted columns.
- `build_collected_edition.py --verify-only`: 39 sources, 6 figures and 11 diagrams verified.

## Not claimed

- Independent non-author acceptance: none has been recorded.
- Founder approval: not given for the typeset Part I text, the 8 author queries in `manuscript/founding/PROOFREADING.md`, or the provisional part titles.
- Rights: no copyright ownership, rights clearance or release authorization is claimed.
- ISBNative: no receipt or signing authority exists. No owner key has been generated; see PR #47.
- Merge, deployment or production commissioning: none has happened.

## Blockers and next actions

1. **PDF tagging (critical gate failure).** XeLaTeX on TeX Live 2023 cannot tag this book. Next action: build the reading PDF with LuaLaTeX and a LaTeX kernel that has stable tagging (2024-11 or later), with alternative text for the 28 figures, then re-run the gate.
2. **Founder decisions.** These are needed:
   - approval of the typeset Part I and the author queries;
   - the part titles (the originals were not found; see `part-title-recovery.json`);
   - the rights record.
3. **ISBNative custody.** The founder must authorize custody, generate the owner and recovery keys offline (PR #47, `scripts/isbnative/keygen.mjs`) and publish the trust anchor fingerprint.
4. **Independent acceptance.** A non-author must rebuild this revision, compare the digests above and record `independent-acceptance.json`.
