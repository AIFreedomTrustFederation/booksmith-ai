# Part I founding manuscript: founder authorization

On Tuesday, Dec 15, 2026, at 6:03 PM PST, the founder directed:

> "The founding manuscript may be published; Hermes can keep it in the repo."

Recorded by Grok Engineering.

- The founding manuscript files stay in the repository, as committed by Hermes Agent:
  - `manuscript/founding/founding-manuscript.pdf` (573,585 bytes, SHA-256 `1953bd99daf8948320714f58075a4255eb6f001c086d17f4e01b3f06d78bf8ae`)
  - `manuscript/founding/transcript.md` (171,211 bytes, SHA-256 `7278bdbfa58528d0a5de01a995a7bcf24f300dc1bb8d3c405e69887a0388fbd0`)
- Commit `0664a73` had removed both files and added a content-based withholding guard, following the earlier instruction that Part I stay withheld. That removal is reversed by a normal commit that restores Hermes's versions unchanged.
- `scripts/aetherion/check-part1-withheld.sh` was retired (a no-op exiting 0) and has since been deleted. The content-based guard (`check_part1_withheld.py` and `part1-withheld-fingerprints.json`) is removed.
- Part I is the original founding wording. It is identified as the founding manuscript and kept distinct from the new editorial chapters.

## Typeset inclusion in the candidate (Dec 19, 2026)

The BookForge Native Production Commissioning V2 instruction of Dec 19, 2026 directs: "Complete the founding manuscript proofreading and prepare Part I for full printed and digital inclusion."

- `manuscript/founding/part-i.md` is generated from the original PDF by `scripts/aetherion/founding_to_markdown.py`. It keeps the PDF's bold, italic, heading, list and rule structure and records where each original page begins. Every page is checked character for character against the committed transcript (66 of 66 pages match). The report is in `manuscript/founding/part-i-structure.json`.
- The candidate build typesets Part I in the reading PDF, the print PDF, the EPUB and the HTML. It opens with a new editorial introduction (`editorial/part-i-introduction.md`) that frames the manuscript's speculative and theological claims historically. The author's wording is not edited.
- Proofreading queries for the author are listed in `manuscript/founding/PROOFREADING.md`. None of them has been applied to the text.
- **Still pending:** founder approval of the typeset Part I text and decisions on the proofreading queries. Typesetting Part I in the candidate is not editorial approval, a rights determination or a release.

## Integration as Part I (Dec 16, 2026)

The founder's "ALO'ha Federation Unified Engineering, Publication and Production Commissioning Directive" (Dec 16, 2026), section III, directs:

> "Integrate the original founding manuscript as Part I into a new, unreleased publication candidate."

and

> "Do not declare the publication definitive until editorial acceptance, rights verification, publication identity, signing authority and independent final acceptance are complete."

A first integration was built on branch `aetherion/second-genesis-part-i` (candidate `db7f76c`, hosted proof run 49888915192, recorded in `milestones.json`). The Part I title, "The Founding Vision", stays provisional until the founder confirms the original nine part titles.

## Canonical candidate chosen (Dec 19, 2026)

On Dec 19, 2026, the founder directed: "Adopt the newer Part I build as the preferred canonical candidate after independently comparing both exact revisions", "Recover all unique writings, illustrations, diagrams, research, citations and technical specifications from both builds" and "Retire redundant candidates only after confirming that no valuable material has been lost."

- The canonical candidate is the Dec 19 typesetting (from `part-i.md`, revisions `ff90d76`, `46b99f7` and `78cac8a`).
- Carried over from the Dec 16 build: the build check that compares the printed Part I with the original PDF (`scripts/aetherion/compare_part1.py`, report `part1-comparison.json`); the original page numbers in the outer margin of the PDF and print editions and as small markers in the EPUB and HTML; the source, transcription, emphasis and authorization notes in the editorial introduction; three further proofreading queries (9 to 11 in `PROOFREADING.md`); and the milestone records of the 495-page candidate, the 521-page proof and the Dec 16 candidate.
- The Dec 16 branch stays in the repository until the founder agrees that nothing of value is left on it.
- The candidate is not released and is not definitive.

## Author's corrections (Dec 23, 2026)

On Dec 23, 2026 (8:01 AM PST), the author answered the Part I author queries in `manuscript/founding/PROOFREADING.md`. The answers are applied as recorded emendations listed in `manuscript/founding/emendations.json`, applied by `scripts/aetherion/founding_to_markdown.py` after the page-by-page check against the transcript. The original PDF and the transcript are unchanged, and the Part I comparison applies the same emendations to the original before comparing. Founder approval of the corrected typeset Part I, the part titles and rights are still pending.
