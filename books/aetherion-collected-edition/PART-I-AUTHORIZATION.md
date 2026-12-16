# Part I founding manuscript: founder authorization

On Tuesday, Dec 15, 2026, at 6:03 PM PST, the founder directed:

> "The founding manuscript may be published; Hermes can keep it in the repo."

Recorded by Grok Engineering.

- The founding manuscript files stay in the repository, as committed by Hermes Agent:
  - `manuscript/founding/founding-manuscript.pdf` (573,585 bytes, SHA-256 `1953bd99daf8948320714f58075a4255eb6f001c086d17f4e01b3f06d78bf8ae`)
  - `manuscript/founding/transcript.md` (171,211 bytes, SHA-256 `7278bdbfa58528d0a5de01a995a7bcf24f300dc1bb8d3c405e69887a0388fbd0`)
- Commit `0664a73` had removed both files and added a content-based withholding guard, following the earlier instruction that Part I stay withheld. That removal is reversed by a normal commit that restores Hermes's versions unchanged.
- `scripts/aetherion/check-part1-withheld.sh` is retired and exits 0. The content-based guard (`check_part1_withheld.py` and `part1-withheld-fingerprints.json`) is removed.
- Part I is the original founding wording. It is identified as the founding manuscript and kept distinct from the new editorial chapters.

## Dec 16, 2026: integration as Part I

The founder's "ALO'ha Federation Unified Engineering, Publication and Production Commissioning Directive" (Dec 16, 2026), section III, directs:

> "Integrate the original founding manuscript as Part I into a new, unreleased publication candidate."

and

> "Do not declare the publication definitive until editorial acceptance, rights verification, publication identity, signing authority and independent final acceptance are complete."

Recorded with the Part I integration on branch `aetherion/second-genesis-part-i`.

- Part I is typeset in full from `manuscript/founding/transcript.md` (status `historical-original`), verified against its recorded SHA-256 and Git blob at every build.
- The rendered Part I is compared with the original PDF by `scripts/aetherion/compare_part1.py` at every build; the report is `part1-comparison.json` in the proof artifacts.
- The Part I title, "The Founding Vision", stays provisional until the founder confirms the original nine part titles.
- The candidate is not released and is not definitive.
