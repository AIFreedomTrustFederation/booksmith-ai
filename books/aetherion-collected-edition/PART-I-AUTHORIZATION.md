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
