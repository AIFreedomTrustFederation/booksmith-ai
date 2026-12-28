# Infinitarian Press | Aetherion: The Internet of Living Relationships

Collected research edition — December 2026. Publisher: Infinitarian Press (existing Federation imprint at https://www.aifreedomtrust.com/infinitarian-press/). Originating institution: AI Freedom Trust Federation. Production: BookForge profile of Booksmith. Editorial proof, not released.

## Contents and provenance

The sources directory preserves eight full source snapshots, not summaries. Source Git blob IDs below identify the original bytes. Relative links and figures require resolution against their original repository, not this copied directory.

| Part | Source repository | Document | Git blob |
|---|---|---|---|
| I | AI-Freedom-Trust | docs/aetherion-genesis-whitepaper-alpha.md | 8e30e62886a3b63bc0d10d0ec555ad0c55f4de1d |
| II | AI-Freedom-Trust | docs/aetherion-flight-paper-post-quantum-sovereign-network.md | 618eb0ea8f0cf76b87bd10fe6f1c9a2bfa5156e0 |
| III | AI-Freedom-Trust | docs/v70-biozoegraphics-circleunchain-redshift.md | 572e6afb567d649909bee33307c34d39d3d8b8f4 |
| III | biozone-harmony-boost | docs/circleunchain/standard-v0.1.md | 7f4ce14945eda57a639b6bc51ad74bf20622bf18 |
| III | biozone-harmony-boost | docs/decisions/FDR-CIRCLEUNCHAIN-0001.md | dc6bb4d3c13dc82e6fbf0aee692e4eb39f453b30 |
| IV | AI-Freedom-Trust | docs/aetherion-circleunchain-biozoe-source-summary.md | 24d9e88394bef3580ef327d70804f2742be62e9d |
| IV | AIFT-Forge | docs/UXI-HOLOGRAPHIC-LIVING-SEEDS.md | fd4845d889edf31240975c0ba888bab31e160399 (candidate commit 48527902c017ceddd4eff9c056b823e42b40a092) |
| Historical appendix | AI-Freedom-Trust | docs/aetherion-flight-paper-original.md | f2f1aa3143c67b0f9a7ae063bb8db7b733b780cf |

Preserve historical and proposed claims as such; no monetary activation or quantum-security certification. Reconcile current CircleUnchain branches and additional theory papers before final release. Use the existing Infinitarian Press emblem and visual identity from the website assets/infinitarian directory. Recover original historical artwork with provenance and rights, resolve all figure references, and use native Booksmith LaTeX proof and release gates. No ISBN, copyright ownership assertion, completed PDF or live publication is claimed by this intake.

## Collected edition build (Booksmith project `books/aetherion-collected-edition`)

The nine-part collected research proof is a registered Booksmith project. `parts.json` maps every admitted source (repository, path, commit, Git blob, SHA-256, status) to one of nine parts; `scripts/aetherion/build_collected_edition.py` verifies each digest, converts the verbatim Markdown to LaTeX with pandoc, and `scripts/aetherion/build-collected-edition.sh` compiles the tagged reading PDF with LuaLaTeX and places its pages on the print sheet with XeLaTeX (no shell escape), builds an EPUB, checks glyph coverage and font embedding, writes `SHA256SUMS.txt`, and runs `scripts/publishing/page-diagnostics.py` over every page (see `docs/publishing-bsm-v1.md`). CI: `.github/workflows/aetherion-collected-edition-proof.yml` (read-only token, artifact upload only, no release or deployment).

| Part | Title | Coverage |
|---|---|---|
| I | The Founding Vision | Editorial introduction; founding 2024 manuscript typeset from the original PDF (`manuscript/founding/part-i.md`, 66/66 pages word-matched); founder approval of the typeset text pending |
| II | Genesis | Genesis White Paper (Alpha) |
| III | The Flight Paper: Second Genesis | Post-Quantum Sovereign Network Flight Paper |
| IV | The Tree of Emergence and the Living Atlas | AIFT-Genesis Tree of Emergence, Tree of Life, Living Atlas, Emergence |
| V | Biozoe, Biozoegraphics and CircleUnchain | V70, Biozoe Civilization Engine, CircleUnchain Standard v0.1, FDR-0001, source summary |
| VI | Restorative Civilization Economy and Holographic Trusts | Restorative economy, holographic trust architecture, constitutional chapter, living mathematics |
| VII | Living Spectrum and the Holographic UXI | Living Spectrum design system; UXI-HLS-001 (candidate, unmerged) |
| VIII | Sovereign Systems, Security and Living Knowledge | Partial: OS alignment, security and privacy, Mysterion; no OS/Runtime/VPS long-form source yet |
| IX | The Historical Record | Original Flight Paper (historical edition) |

Part titles are the current provisional mapping; the original nine titles were not recovered (`part-title-recovery.json`).

Encyclopedia: seed appendix only (recovered Federation Library Glossary plus six recovered illustrations); no encyclopedia manuscript exists in the repositories. Copyright holder pending verification; no ISBN; ISBNative identifier pending allocation. Proof only, not released.
