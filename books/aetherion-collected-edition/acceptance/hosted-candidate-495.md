# Hosted candidate 495 — build b320352

- CI run: `49695234169` (`Aetherion Collected Edition Proof`), conclusion `success`.
- Candidate commit: `b320352794e1505a72bb5ca474841c8b47660665` (`docs/federation-illustrated-library`).
- Build output: 495 pages, 432 × 648 pt (6 × 9 in) trim; print PDF 468 × 684 pt sheet with crop marks.
- PDF SHA-256: `34acb11306e99373c190faeca4052dac71c3d6f6648c52512ebb75ccf7740190`
- EPUB SHA-256: `84e22b7e2bdfc03d1e96f370c365a49b2319b69d0d0f0765045032e47388e7f1`
- All 10 artifact manifest entries and `SHA256SUMS.txt` verified (`sha256sum -c`: 10/10 OK).
- EPUBCheck: 0 fatals / 0 errors / 0 warnings.
- LaTeX table audit: 40 longtables, 0 unrestricted columns; generated LaTeX passes `npm run tables:check`.
- LaTeX proof counts: 0 errors, 0 missing files, 0 missing bibliography, 0 duplicate labels.
- Page inspection (PyMuPDF): 495 pages; 22 pages contain 38 text spans extending 0.2–4 pt past the page edge. Missing glyphs: 0; table overflow: 0. These are code/table fragments, not table bounding boxes.
- Acceptance gate: `FAIL_PDF_PAGE_BOUNDARIES`; 7/14 checks passed. The page-boundary check fails because `pagesOutsideMargin=22` and `clippedText=38`.

## Part I status

The original PDF and page-aligned transcript are preserved in the repository:

- `books/aetherion-collected-edition/manuscript/founding/founding-manuscript.pdf`
  - 573,585 bytes, SHA-256 `1953bd99daf8948320714f58075a4255eb6f001c086d17f4e01b3f06d78bf8ae`, 66 pages.
- `books/aetherion-collected-edition/manuscript/founding/transcript.md`
  - 171,211 bytes, SHA-256 `7278bdbfa58528d0a5de01a995a7bcf24f300dc1bb8d3c405e69887a0388fbd0`, 66 pages, `reviewRequired: []`.

Part I is **not printed** in the 495-page candidate. The build emits a recovery record/gap for Part I and the guard `scripts/aetherion/check-part1-withheld.sh` permits the preserved files but blocks a default or repository-local build input. This is a candidate, not a definitive edition: Part I remains withheld pending founder confirmation of text and rights. The nine-part structure is preserved in the table of contents and `parts.json`.

## Remaining release blockers

- PDF page-boundary spans (22 pages / 38 spans) must be eliminated by code/table line wrapping and reflow.
- Accessibility, print preflight, rights authorization, non-provisional ISBNative receipt, and independent non-author acceptance are not recorded.
- Rights remain unknown for copyright holder, illustration rights, and contributor permissions; no release authorization has been fabricated.
- This report is not a claim of completed production, independent acceptance, or definitive publication.