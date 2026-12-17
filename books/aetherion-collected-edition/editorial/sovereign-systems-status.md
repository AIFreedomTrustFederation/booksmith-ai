# Sovereign Systems: What Is Implemented, What Is Proposed

*New editorial chapter, written for this collected edition (December 2026). This is not a historical manuscript. Every statement points to a repository path at a recorded commit. Where no implementation exists, the chapter says so. Verbatim source documents follow in the next chapters of this part.*

## Sources consulted

| Repository | Commit (captured) | Paths relied on |
|---|---|---|
| AIFT-OS | `4091519872a7` (2026-12-11) | `README.md`, `cmd/aift`, `cmd/aiftd`, `internal/eventbus`, `internal/eventmesh` |
| AIFT-Runtime | `8b319ea68edc` (2026-12-15) | `README.md`, `runtime/living_genome.py` |
| AIFT-Forge | `cb44464f93be` (2026-12-15) | `README.md`, `scripts/public-artifact-preflight.mjs` |
| VPS | `e6771a663306` (2026-12-13) | `ops/federation-cloud.md`, `ops/cortex/`, `ops/gateway/gateway.py`, `ops/storage/objects.py`, `ops/artifacts/ingest.py`, `docs/federation-network-architecture.md` |
| AI-Freedom-Trust | `39070879a32e` | `docs/aetherion-flight-paper-post-quantum-sovereign-network.md`, sections 7–10 and the evidence table |
| Aether_Coin_biozonecurrency | `e060fdd4d365` (branch `feat/circleunchain-native-foundation`, PR #56, unmerged) | `packages/circle-core/` |

## The layered architecture as the Flight Paper states it

The Flight Paper (section 7) assigns responsibilities as follows. AIFT-Genesis supplies constitutional identity and inheritance. AIFT-OS discovers services and governs orchestration. AIFT-Runtime supplies local execution. Forge supplies packages and provenance. Monolithic0de coordinates bounded engineering work. Sovereign Cloud and VPS supply hosting, storage, compute and relay. CircleUnchain and Biozoe keep their own protocol and monetary authority. The diagram of this flow (Figure: *Federation architecture flow*) redraws the Flight Paper's own flowchart, with its labels unchanged.

## Component status

| Component | Repository located? | What exists at the recorded commit | Status |
|---|---|---|---|
| AIFT-OS | Yes, AIFT-OS | The README describes a "truthful federation control plane" written mainly in Go. The commands are `cmd/aift` and `cmd/aiftd`. The packages include `internal/eventbus` and `internal/eventmesh`, each with tests. | Implemented source. This edition did not verify it in production. |
| AIFT-Runtime | Yes, AIFT-Runtime | The README describes local runtime intelligence, repository awareness, health and governed synchronization. It includes the read-only Living Genome adapter `runtime/living_genome.py`. | Implemented source |
| AIFT-Forge | Yes, AIFT-Forge | The README describes the forge layer: repository, package and agent orchestration. The public-artifact preflight is `scripts/public-artifact-preflight.mjs`. | Implemented source |
| VPS / Sovereign Cloud | Yes, VPS | `ops/federation-cloud.md` records the first native slice, dated 2026-12-11. It covers a verified static origin (`ops/cortex/serve.py`), blue/green promotion with receipts (`ops/cortex/promote.py`), a host-routing gateway (`ops/gateway/gateway.py`), encrypted object storage (`ops/storage/objects.py`) and verified artifact ingest (`ops/artifacts/ingest.py`). The document states that it "does not claim hosted, independent, physical or production acceptance". | Locally tested implementation slice |
| Mysterion Cortex | No standalone public repository | Cortex source is in the private repository c-848263, which is not admitted to this edition. VPS `ops/cortex/README.md` documents a staging-only hosting slice: 8 Python files, three of which are test files with 64 test functions in total ( `test_stage.py`, `test_promote.py` and `test_serve.py`). | Hosting slice only. The application source is private. |
| Monolithic0de | No repository found | The Flight Paper (section 8) defines it as the *proposed* native software-engineering capability. The Flight Paper evidence table points to ledger issue #118. | Proposed |
| Federation Nervous System | No repository found | The Flight Paper (section 10) defines it as the *proposed* authenticated event fabric. The Flight Paper evidence table cites a V63 receipt reporting durable outbox work, with lifecycle wiring still outstanding. AIFT-OS contains `internal/eventbus` and `internal/eventmesh`. This edition does not establish that they are the Nervous System. | Proposed, with partial evidence |
| Universal Federation Artifact Gateway | No repository found | The Flight Paper (section 9) defines it as the *proposed* common delivery contract. VPS `ops/cortex/README.md` notes that an existing private artifact gateway (c-848263 PR #29) handles private engineering quarantine, not public deployments. | Proposed. A private precursor exists. |
| CircleUnchain reference kernel | Yes, on an unmerged branch | `packages/circle-core` 0.4.0 has owner-signed evidence, a local store, a grant/revocation journal and a limited Consent, Reflection and Witness dispatcher. | Candidate (PR #56) |

## The Sovereign Cloud release path

`ops/federation-cloud.md` (section 2) describes a fail-closed path. A verified release is ingested into encrypted storage, and a receipt is issued. A staged candidate is served only when its marker commit and root digest match. Promotion swaps `active.json` atomically, and only after the candidate passes `/healthz` with the exact commit and digest. Rollback restarts the previous verified bundle. The gateway resolves `active.json` per request. The figure *Sovereign Cloud verified release path* draws this sequence using the module names given in that document.

## What this edition does not claim

This chapter does not certify production operation, hosting independence, distributed consensus, post-quantum security or monetary capability for any component. Repository presence and README descriptions are not runtime acceptance. Where the Flight Paper calls a component *proposed*, it is reported as proposed.
