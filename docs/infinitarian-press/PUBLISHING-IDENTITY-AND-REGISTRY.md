# Infinitarian Press — native publishing and rights registry

Founder-directed expansion, 2026-12-15. Proposed BookForge profile; no registration, rights ownership, ISBN assignment, or production deployment claimed.

## Imprint and rights
Use existing Infinitarian Press identity assets from www.aifreedomtrust.com/assets/infinitarian. Publisher: Infinitarian Press™; production: BookForge™; originating institution: AI Freedom Trust Federation. Trademark symbols indicate claimed marks only, subject to clearance and actual use; never use ® without verified registration. Record owner, jurisdiction, clearance status, license and registration evidence separately. Copyright page must identify verified rights holder(s), year, edition, contributors, third-party licenses and image credits. Do not override open-source licenses or assert exclusive rights over public-domain or solely AI-generated material. Suggested notice only after ownership verification: © 2026 [verified rights holder]. Rights reserved except as expressly licensed. Preserve source notices. Do not invent registration numbers.

## Sovereign publication registry
Proposed ISBNative identifier namespace, distinct from official ISBN. Example IP-AETHERION-2026-0001-E02-PDF is illustrative and unassigned. Official ISBN is optional and must be verified against agency assignment; checksum alone is insufficient. Maintain distinct work, edition, manifestation and artifact IDs. Never encode native identifiers as official ISBN/EAN barcodes. Allocate unique IDs transactionally under scoped publisher authority; immutable edition records, supersession and withdrawal without reuse, collision and replay rejection, offline provisional IDs reconciled before release. Record title, contributors, publisher, date, language, format, source revision, rights, asset provenance, SHA-256, optional official ISBN, and authorized release receipt. Export JSON/CSV and ONIX-compatible metadata where appropriate. Use existing Genesis identity, Booksmith library and CircleUnchain interfaces; no monetary issuance. CircleUnchain receipt is a candidate integration, not proof of copyright or official ISBN assignment.

## Illustrated collected edition
Include complete eight imported source manuscripts; discover additional theory papers and latest CircleUnchain candidate and canonical developments; retain exact source revisions and statuses. Apply official emblem, consistent cover/spine/title/copyright pages, TOC, running heads, cross-references, glossary, index, bibliography, figure register and edition colophon. Use original historical artwork only when recovered and authorized; label new vector diagrams. Diagram each substantive architectural section: Tree of Life, twelve Natives, circle lifecycle, consensus/finality, holographic inheritance, Fractal Memory, intelligence routing, authority leases, native services, reverse pyramid, treasury and value exchange, threat model, commissioning. Preserve all text, tables, equations, references and code; resolve relative links and figures against original repositories. Produce PDF and LaTeX source bundle; optional EPUB separately. Build via existing Booksmith production jobs, verify rendered pages, missing glyphs, links, source coverage, rights and independent exact-artifact acceptance before public release. No fabricated ISBN, legal claims, historical imagery, or production evidence.

## Acceptance
Registry tests: concurrent allocation, duplicate rejection, invalid official ISBN, unverified assignment, immutable edition, withdrawal, recovery, export round-trip, unauthorized mutation, receipt replay. Publication tests: complete source coverage, figure rights/provenance, PDF rendering, font embedding, metadata, checksum, independent proof and public readback. Current status: registry implemented with CI tests; candidate identity provisional (see Implementation).

## Implementation (ISBNative registry v1, December 2026)
- `scripts/isbnative/registry.mjs`: an append-only, hash-chained journal (profile `aift.isbnative.registry.v1`).
  - Record types: work, edition, manifestation (format), artifact, supersede, withdraw, official-isbn and receipt.
  - Each entry carries a Biozoegraphic Native label (Genesis, Emergence, Witness, Restoration). The labels are vocabulary only; the Natives are not invoked as running code.
  - Allocation and validation:
    - Identifiers are allocated under optimistic concurrency against the journal head.
    - Idempotency keys, collision checks and duplicate-fingerprint checks apply.
    - Official ISBNs live in separate records and need both a valid checksum and agency assignment evidence.
    - Native identifiers that look like ISBN-13 are rejected.
  - Publication receipts are verified with Ed25519 against the registry owner key, and replayed nonces are rejected. A registry without an owner key cannot accept receipts.
  - The CircleUnchain evidence event is shaped like the `aift.circle.evidence.v1` tuple of `@aift/circle-core`. That package is on unmerged Aether_Coin_biozonecurrency PR #56, so it is mirrored here, not imported or duplicated.
- `tests/isbnative-registry.test.mjs`: covers every acceptance case listed above. CI runs it in `.github/workflows/isbnative-registry.yml`.
- `scripts/isbnative/candidate-aetherion.mjs`: deterministically generates `books/aetherion-collected-edition/isbnative/registry.journal.json` and `registry.csv`.
  - The work is IP-AETHERION-2026-0001, with edition E01, "Second Genesis Collected Research Edition".
  - The journal has seven format manifestations and three artifacts from the preserved `aetherion-proof-45099df` milestone.
  - Status: a provisional candidate, subject to founder confirmation of legal rights. It has no owner key, no receipts and no official ISBN.

## Signing authority (authority v1, December 16, 2026)
- The receipt authority is now a key history in the journal: trust anchor pinned out of band, `key-register`, `key-rotate` and `key-revoke` entries, recovery keys, and receipt v2 bound to the anchor, key, exact digest and byte length.
- `scripts/isbnative/verify.mjs` is an independent verifier and the gateway admission check. The Booksmith facade counts only valid receipts and requires it to agree with the writer.
- `books/aetherion-collected-edition/isbnative/authority.json` records custody state and the founder decision of December 19, 2026 (Federation authority through FIAM and Monolithic0de, founder root key as trust anchor, signer on a protected host, Monolithic0de-scoped signing). The trust anchor is `null`: no key has been generated yet.
- Procedures and design: [ISBNATIVE-SIGNING-AUTHORITY.md](ISBNATIVE-SIGNING-AUTHORITY.md).
