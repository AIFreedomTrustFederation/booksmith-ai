# UXI-HLS-001 — Holographic Living Seeds and Fractal Memory

**Status:** founder-directed engineering architecture proposal, 2026-12-15. This document extends [UXI-001](https://github.com/AIFreedomTrustFederation/www.aifreedomtrust.com/issues/122) and the existing Living Genome work; it does not enact a constitutional amendment, define a new signing system, authorize a deployment, move value, grant credentials, or claim working peer replication. The objective is to make every Compose module independently reproducible and recoverable while preserving each node's sovereign boundaries.

> The whole exists in every part as structure, not as surveillance.

## 1. Design intent and reconciliation

A centralized source of reusable patterns is not a centralized runtime requirement. Forge can maintain the design-tool packaging and integration contract, but each authorized application/node must be able to verify and use an immutable, locally available projection without contacting Forge, GitHub, a hosted AI provider, or the original artifact producer at runtime. New modules inherit the structure of the whole, specialize, and can voluntarily offer verified changes back to other circles. They do not copy the world's data or inherit another node's authority.

This engineering proposal is grounded in existing public source; the exact references are inspection snapshots, not release approvals or assurances of live availability.

| Existing owner | Observed source and responsibility |
|---|---|
| AI-Freedom-Trust | [Holographic Trust Architecture](https://github.com/AIFreedomTrustFederation/AI-Freedom-Trust/blob/d9bc7b58a2588c2ddfd975aaf9ed38b1d752d2a9/docs/holographic-trust-architecture.md), [Aetherion/Circleunchain/Biozoe source summary](https://github.com/AIFreedomTrustFederation/AI-Freedom-Trust/blob/d9bc7b58a2588c2ddfd975aaf9ed38b1d752d2a9/docs/aetherion-circleunchain-biozoe-source-summary.md): local sovereignty, structure not data, FractalCoin memory/storage concept, concept-stage economic framing. |
| AIFT-Genesis | [Living Genome manifest](https://github.com/AIFreedomTrustFederation/AIFT-Genesis/blob/0f293706a9d1f813f78edf1071eb75f605f9bab7/manifests/living-genome.manifest.json), [Trust Seed binding and recovery](https://github.com/AIFreedomTrustFederation/AIFT-Genesis/blob/0f293706a9d1f813f78edf1071eb75f605f9bab7/tools/trust-seed/living_genome.py), [UXI discovery schema](https://github.com/AIFreedomTrustFederation/AIFT-Genesis/blob/0f293706a9d1f813f78edf1071eb75f605f9bab7/schemas/uxi-integration.schema.json): canonical schema and public constitutional inheritance, not new execution authority. |
| AIFT-Forge | [Living Genome package](https://github.com/AIFreedomTrustFederation/AIFT-Forge/blob/cb44464f93beafbd0eaa76493d5ebea8b626a11e/packages/living-genome/README.md): deterministic archive, hashes and dependency closure; alpha evidence package, not a runtime or signed distribution. V88 work extends the installation circuit; reconcile and reuse before changes. [UXI-001 P0 PR #63](https://github.com/AIFreedomTrustFederation/AIFT-Forge/pull/63) is the existing dependency/dependent inventory candidate, not merged by this document. |
| AIFT-OS | [Native UXI engine](https://github.com/AIFreedomTrustFederation/AIFT-OS/blob/4091519872a7f7a63def8ebe98d1ff50b5f1b48e/internal/uxi/engine.go), [adapter registry](https://github.com/AIFreedomTrustFederation/AIFT-OS/blob/4091519872a7f7a63def8ebe98d1ff50b5f1b48e/internal/uxi/adapter.go): existing discovery, native sessions, jobs, evidence and read-only adapters. Reconcile the current Monolithic0de, module lifecycle, identity and transaction/lease contracts before proposing mutations. Do not create another controller or permission store. |
| AIFT-Runtime | [Living Genome discovery adapter](https://github.com/AIFreedomTrustFederation/AIFT-Runtime/blob/8b319ea68edc5c33088f9969e4e841fbe5ce072e/runtime/living_genome.py), [native spectral UXI](https://github.com/AIFreedomTrustFederation/AIFT-Runtime/blob/8b319ea68edc5c33088f9969e4e841fbe5ce072e/runtime/android/aetherion-app/SPECTRAL-UXI.md): offline read-only retrieval, local model/provider integration and mobile parity. |
| Aetherion / Aether Coin | [Existing FractalStorage prototype](https://github.com/AIFreedomTrustFederation/Aether_Coin_biozonecurrency/blob/05360c400ecf908f62a59707bc4701a11a037506/client/src/core/fractal-storage/FractalStorage.ts): recursive in-memory storage; not durable distributed storage, not evidence of quantum resistance, and not a commissioned economic facility. Reconcile reusable pieces without moving wallet/custody logic into the UXI subsystem. |
| Biozoe / Circleunchain | [Circleunchain Standard v0.1](https://github.com/AIFreedomTrustFederation/biozone-harmony-boost/blob/ddb4b81a845cd8e87d557fce144878b923d99844/docs/circleunchain/standard-v0.1.md): purpose-scoped circles, proposed authenticated envelopes and stewardship evidence. Authenticated interoperability and agreement remain specifications, not observed production. |
| AIFT-Skills | [Registry bootstrap PR #1](https://github.com/AIFreedomTrustFederation/AIFT-Skills/pull/1), [original UXI skill candidates PR #2](https://github.com/AIFreedomTrustFederation/AIFT-Skills/pull/2): reuse existing reviewed registry admission; candidates are not admitted or automatically executable. |
| Mysterion Cortex | [DreamWeaver autonomous studio plan](https://github.com/AIFreedomTrustFederation/c-848263/blob/4a6d232b6de632e290da67e0de4a8775a5e36f48/docs/DREAMWEAVER-AUTONOMOUS-AI-STUDIO.md): existing Federation Studio, interface and visual workspace; not an authority issuer or replacement engine. |
| Website | [Living Spectrum public design tokens](https://github.com/AIFreedomTrustFederation/www.aifreedomtrust.com/blob/5b09a9bf5babf69f12ceb29727187c9969174a2a/assets/living-spectrum/tokens.json): current proposed source; use verified parity vectors, preserve user-directed design, do not duplicate palette or geometry. |

Current repository/PR heads, leases, authority and licensing must be rechecked before actual implementation. The public Living Genome package itself notes unresolved material licensing; preserve notices and resolve redistribution eligibility by artifact rather than assuming that public access permits replication.

## 2. Recursive module anatomy

**A Living Seed** is a reusable, versioned, independently verifiable module blueprint plus an explicitly separate local instance. It is not a financial asset, global private ledger, identity credential, or grant.

Every device, application, repository, Compose service, or authorized circle may express the same structure at its own scale:

| Organ | Required pattern | Ownership/boundary |
|---|---|---|
| Genesis | Pinned public Living Genome, inherited schema/version, lineage, capability interfaces | Canonical owner Genesis; no automatic policy ratification |
| Identity | Locally enrolled instance identity, authorized role/scope, revocation reference | Existing identity service and local key store; never carried in public seed |
| Intelligence | Interfaces for existing native LMM/provider and admitted reference-only skills | AIFT-Runtime / AIFT-Skills; no credentials, scripts or spending automatically enabled |
| Memory | Local state, public/shareable artifact manifest, receipts, explicit disclosure policy | Local sovereign steward; no universal private data cache |
| Function | Module-specific API, resource budget, platform requirements, lifecycle and typed capability declarations | Domain owner; service availability must be observed |
| Circulation | Scoped peer discovery, version offers, authorized artifact availability and receipt exchange | Circleunchain contract and existing node transport |
| Restoration | Verified install, retained known-good revision, recovery and rollback criteria | Existing Forge packaging and OS lifecycle; revocation survives rollback |
| Expression | Locally available Living Spectrum projection, UXI token/component contracts, accessible fallback | Forge/UXI plus existing website/runtime design source |

Separate three artifacts:

1. **Blueprint/projection:** public or explicitly shareable content, stable schema, source revisions, immutable files and dependency closure. Reproducible bytes are independent of device identity.
2. **Local instance binding:** local instance ID and enrolled identity binding, configured capabilities, current revision, resource inventory, private state paths, policy and consent. Created locally, never cloned as an identity or sent indiscriminately.
3. **Circulation receipt:** independently checkable, scoped statement of an observed event (offer, fetch, verify, install, restore, revoke, receipt). It references the exact artifact and actual result without logging private payloads. It cannot be converted automatically to a financial balance or an execution grant.

### Conceptual anatomy and versioning

The following is an **illustrative field inventory**, not a new JSON Schema or executable manifest. Genesis owns the reviewed extension of existing manifests; Forge should consume that contract, not implement a competing registry.

```text
living-seed blueprint (public metadata / no authority)
  schema & media type, stable module ID, human-readable version
  inherits: exact Living Genome manifest & schema digest
  lineage: parent blueprint digest(s), scope/owner, origin revision
  provides: versioned typed capability interfaces
  requires: compatible dependency IDs + exact selected artifact digests
  optional: platform/adapter candidates (never auto-installed)
  artifacts: path/media-type/size/content digest + dependency closure
  license: applicable source and artifact notices, redistribution decision
  profile: platform, resource limits, explicit offline fallback
  lifecycle: installation, upgrade, verification and recovery contract refs
  evidence: independently verified build/artifact receipt references
  authority: no execution, no production, no monetary activation
```

Use stable logical IDs and immutable revision/digest identities distinctly; a release label is not a content address. Define canonical serialization under the existing schema owner before signing/digesting. Bind signature, artifact type, namespace, exact revision, digest, issuer and verification context using approved existing identity/verification contracts; no new signature primitive or algorithm is defined here. A digest verifies bytes, not truth, provenance, freshness or authority; a source revision is not a distribution hash. Verify both content and authorized release provenance. Do not use a mutable URL, manifest-disclosed arbitrary command, unsigned label or a model answer as an authorization.

A small seed must be self-describing, **not** contain every module's binaries or models. Profiles select a dependency closure for the local platform. Required dependencies are explicit and acyclic (or isolate cycle behind reviewed versioned interface); optional design/server adapters remain disabled until independently admitted. Include digest-verified local fallbacks or declare an honest blocked state. Reject unknown critical fields, incompatible versions, unbounded size or recursion, unavailable required dependency and unauthorized scope before execution.

## 3. Holographic UXI inheritance

```text
Public Living Genome projection (Genesis)
  + UXI blueprint: design token projection, component contracts, admitted skill refs (Forge)
    + Cortex Studio / DreamWeaver local overlays
    + Booksmith local overlays
    + AetherPost, Sovereign Cloud local overlays (exact owner reconciliation first)
    + Biozoe / mobile / website local overlays
```

This is a versioned inheritance graph, **not a single shared running service** and not a mandatory central Git monorepo. Every consumer can cache its verified parent and selected dependency closure, operate offline within its scope, and pin an independently tested compatible variant. A child records exact inherited parent revisions and reviewed local overrides. A local override cannot weaken the constitutional, security, privacy, or permission minimum; enforce protected changes through existing policy owners. Conflicting sibling variants are not silently overwritten; compare semantic interfaces, test against exact pins, and adopt via a reviewed new immutable revision or preserve both. No runtime request to Forge/GitHub merely to render a local UI component, load an admitted skill, or start an already verified local module. Offline support does not imply permission to use stale credentials or make protected writes.

Use existing Living Spectrum tokens, parity and accessible non-3D presentation. Export original design assets as permitted by their licenses, maintain native/web parity and separation between symbolic color and actual operational state. Optional Penpot, OpenPencil, Onlook or AI Kit imports retain separate review, source locks, platform compatibility and no required external provider. Original skills are references until admitted. Existing UXI query/manifest contract remains read-only until actual authorized mutation adapters are accepted.

## 4. Fractal Memory: technical, nonmonetary foundation

The source summary treats FractalCoin as a concept for distributed memory/storage and contribution recognition. For the first engineering generation, implement **Fractal Memory** only: verified content distribution, restoration and nonmonetary evidence of useful storage/compute contributions. The concept name is not an operating coin. Circleunchain-native circulation and twelve-Native doctrine remain governed by their existing owners.

Prefer simple complete immutable public-artifact replicas for first acceptance. Use content-addressed chunks and a bounded manifest DAG only after interoperability and recovery are proven; evaluate erasure coding later. If an erasure-coded profile is approved, define the k-of-n threshold, coding profile/version, chunk order, exact size and digest, authenticated membership, resource bounds, failure domains and reconstruction test vectors. Sufficient **valid** fragments are required; no claim that every fragment or any node alone can reconstruct an arbitrary artifact. A replica count does not prove independent machines, persistence, availability or permission to disclose.

- Separate public/shareable artifact bytes from private local state. Default to public allowlisted data; no raw credentials, keys, account information, unpublished source or records, monetary balances or administrative grants. Never infer publication permission from hash equality or public repository visibility. For later confidential transfer, require explicit owner/recipient authorization, approved authenticated encryption and key lifecycle; avoid publicly exposing private-content digests, metadata or correlations. A hash is not anonymization.
- Discovery: use existing node transport, explicit authorized peer enrollment and scoped circle membership; initially a configured peer set. Discovery is not proof of identity or a grant. Gossip only approved public/scoped inventory and receipt records, not private indexes or a universal user/identity graph. Peer offers are untrusted until verified. No one service must be required to obtain already cached data; initial enrollment/authorization and fresh revocation may legitimately require authority.
- Acquisition: request exact expected digest plus media/size bounds, stream into a disposable quarantine with path/symlink/special-file, decompression, nesting and resource controls. Verify digest, manifest closure, source/receipt policy and freshness before atomically admitting a local object; failed verification leaves prior known-good content unchanged. No automatic execution, package lifecycle scripts, privilege, protocol mutation or downstream trust from artifact acquisition.
- Persistent storage: maintain an owner-scoped local content store and index using existing approved storage interfaces; enforce quota, eviction policy, retention and periodic verified readback, with durable writes, restart/reconciliation and repair. Do not evict the only required known-good recovery copy. Test persistence, rather than equating the existing in-memory FractalStorage prototype to a commissioned network.
- Circulation: model proposed, observed, verified, accepted, withdrawn/revoked and corrected records separately. Reuse Circleunchain and existing native transaction/receipt formats, scoped causal/expected revisions and replay/idempotency rules. Replication may converge immutable public artifacts without a universal global event order; protected multi-writer state requires explicit policy/authority, conflict handling and fencing. No consensus/availability claims from a local fixture.
- Contribution evidence: a signed receipt (under existing verified identity) can bind node/circle, authorized task or offer, artifact digest, observed byte count, operation/result, source/time/freshness, evidence and verification identity. Self-reported storage or duplicate copies do not prove independent, durable contribution. Verify actual custody/readback and de-duplicate scoped receipt IDs; quotas and authorization resist spam. No minting, reward balance, exchange, claim of economic entitlement, pricing or transfer follows from the receipt. Any later FractalCoin/Biozoe/AetherCoin monetary policy, consensus, regulatory or custody implementation requires separate reviewed authorization and is out of scope.
- Revocation and restoration: stop serving/using invalidated versions within policy, even if bytes remain cached. Revocation and expiry must not be undone by restoring old software, a stale policy snapshot or old grant; protected actions fail closed if freshness cannot be established. Selective deletion/retention applies at each authorized node, but previously disclosed/replicated public material cannot be promised globally erased. Do not put private records into irrecoverable public circulation.

## 5. Temporal circulation and the Living Spectrum

| Movement | Technical mapping | Boundary |
|---|---|---|
| Redshift / Past | Immutable artifact versions, verified history, restoration evidence and properly scoped receipts | History is not current authorization; corrections/revocations reference prior records |
| Greenshift / Present | Local active revision, healthy/degraded/blocked state, current policy and actual operating context | Report observed status, not symbolic color or a simulated job |
| Blueshift / Future | Proposed module variations, planned skills, prospective tasks and staged candidate revisions | Proposal never implies mutation, spending or approval |
| Whiteshift / Coherence | Independently accepted compatible revision and verified evidence within a defined circle | Not a universal vote, guaranteed truth, automatic promotion or production authority |

Use the already established spectral color vocabulary, including native parity and reduced-motion modes. This table assigns software lifecycle meanings as an engineering mapping, not a new doctrine or source palette.

## 6. Repository responsibilities and incremental implementation

Integrate rather than duplicate. No new repositories, GitHub Apps, credential stores, competing identity systems, registries, queues, native UXI engines or package managers are required by this architecture. Use #122 for the UXI scope and existing Living Genome coordination (#82, #98); keep existing V88 work independent and reconcile its actual branch before touching its scope. Each proposed implementation increment gets a scoped claim and exact head/base under existing lease rules; author cannot supply its own independent acceptance.

| Lane | Owner | Deliverable / dependencies |
|---|---|---|
| HLS-0 (documentation) | Forge, #122 | This architecture, precise source ownership and candidate acceptance plan; no operational readiness. Preserve UXI PR #63 evidence. |
| HLS-1 (schema) | Genesis | Reconcile Living Genome, Trust Seed and UXI schema; review an extension/profile for blueprint/instance separation, bounded dependencies, artifact scopes, explicit non-authority and conformance vectors. Coordinate Circleunchain envelope where needed. |
| HLS-2 (portable closure) | Forge | Reuse existing deterministic Living Genome packaging, V88 installer/recovery and UXI inventory. One public, redistribution-approved fixture seed with local dependency closure, provenance, license notices, approved verifier, hash-bound retained version and no secrets. Independent exact-head verification. |
| HLS-3 (local lifecycle) | OS / Runtime | Reuse discovery, module lifecycle and existing node/transaction/lease authorization. Create separate local bindings, local storage/quarantine, persistent state, verified install/rollback and bounded read-only discovery. Runtime inference unavailable is explicit; native model not required for artifact verification. |
| HLS-4 (three-node memory) | OS / existing Aetherion storage owners | Adapt existing transport and storage interfaces; run isolated authorized configured peers, persistent public artifact replication, restart, loss of origin, fail-closed verification and recovery. Reconcile the FractalStorage prototype; no wallet/economic coupling. |
| HLS-5 (skills and design) | Skills / Forge / Runtime | Generalize existing registry admission only through reviewed PR; source-pinned original/provider skills, local UXI projection and optional tool adapters, platform-specific profile and no mandatory paid APIs. |
| HLS-6 (circle circulation) | Biozoe / Genesis / OS | Use existing Circleunchain proposal and governance contracts for scoped offers, consent and receipts; review actual authenticated interoperability, replay/fencing, conflict and revocation. No token activation. |
| HLS-7 (visual client and dependents) | Cortex and each application owner | Render evidence-backed node tree/variants, local service and restoration state in existing Studio. Include accessible 2D fallback. Start one disposable UXI-dependent fixture; then Booksmith/website/other authorized products under per-surface acceptance. |
| HLS-8 (release) | Existing release and independent validators | Exact source/artifact/receipt, license/SBOM, independent checks, backup/restore and physical device evidence where relevant. Separate authorization for commissioning; no activation by a successful local test alone. |

No source, dependency status, native availability, replication, or contribution status is automatically promoted by this document.

## 7. Mandatory first executable acceptance: three-node loss-of-origin

This is a future implementation proof and must be recorded as **NOT RUN** until executed. The first proof uses a small non-sensitive redistribution-approved public UXI seed. Do not choose a monetary artifact, personal information, a production key, a private unpublished document or a real account as test data.

### Setup and happy path

1. Build one deterministic fixture and verify its schema, exact file/manifest/archive bytes, approved license/provenance and dependency closure. Record source and artifact digests separately using the existing verifier. No credentials, balances, hidden files, grants, model weights or automatic install scripts in the public package.
2. Instantiate A, B, C from the same blueprint using independent disposable persisted state directories, distinct local identities, scoped test enrollment and keys. Use the current node code/transport, not an invented fixture-only success API. Test on one host first if necessary; declare shared failure domain and do not claim physical multi-host acceptance. Use a configured scoped peer set and constrained resources.
3. A produces/serves the approved public artifact; B and C acquire, verify and retain full durable replicas. Record exact source/target identities, digest, observed bytes, receipt and persisted file checks. Process restarts demonstrate actual persistence. Locally validate seed metadata in each node without granting new module execution or external provider access.
4. Stop A and prevent further access to A, GitHub, Forge origin and hosted artifact/inference services. Retain previously enrolled test peers and authorized trust information; only public artifact recovery with cached verified release evidence is allowed offline. Remove or corrupt B's payload/cache using disposable test data while C retains an intact verified copy. Restart B.
5. B discovers/requests the expected digest from remaining authorized C, quarantines, verifies, atomically restores and re-reads the bytes; compare exact SHA-256 with original and dependency closure. Assert no fallback to A or a cloud endpoint and no regeneration of a merely equivalent artifact. Verify no copied identity or permissions, no monetary state and no private/local-only sentinel in A's exported artifact or either peer's shared record.
6. Repeat with B and C exchanging roles (repopulate and verify known-good data first). If later erasure coding is used, add valid-threshold recovery and refusal below threshold; do not claim coding from full replicas. Separate local three-process evidence from subsequent multi-host/physical-device tests.

### Required negative cases

| Failure experiment | Expected outcome |
|---|---|
| Tampered archive/chunk/manifest; wrong or unknown digest | Reject before admission, no false success receipt, preserve prior known-good revision |
| Missing dependency, oversized/symlink/traversal archive, unknown critical field | Reject safely, bounded failure and no writes outside quarantine |
| Unenrolled peer, wrong circle, revoked or expired authorization; unavailable fresh policy for protected write | Deny protected action and record reason; no implicit grant from source/receipt |
| Duplicate or replayed offer/receipt; conflicting version or stale expected revision | Idempotent deduplication or explicit conflict, no double contribution/overwrite |
| Both valid replicas unavailable; later threshold insufficient | Honest BLOCKED/UNAVAILABLE, no fake reconstruction or unauthorized cloud fallback |
| Crash between verify and commit, restart | Recover safely, no half-admitted object; previous verified revision preserved |
| Private sentinel, credentials/permission/monetary fields in export | Reject or exclude per explicit policy; do not leak through manifest, logs or receipt |
| Revoked version restored from older backup | Preserve revocation; no execution or protected use even if bytes exist |
| Optional AI provider or editor unavailable | Explicit degraded/optional-disabled path; core verification and permitted local reading work |

Acceptance evidence: exact repo/base/head, package/source hashes, schema version, actual transport/peer identities (public-safe opaque IDs), circle scope and policy/lease evidence, process/host failure domain, storage bytes verified/recovery sequence, egress observations, exit status and negative cases, receipts and readback URL, no secrets; independent verifier distinct from producer. Evidence is staged under #122 and #98. Report only tested capabilities; physical independent nodes, real production service, arbitrary peer topology, privacy audit, cryptographic resilience and monetary authority are separate claims. Actual results, license reconciliation, hosted/physical commissioning and independent acceptance are still pending.

## 8. Completion criteria for the design system

A module becomes a usable holographic UXI seed only after it can inherit the verified parent structure, run or degrade honestly from a local dependency closure, retain a sovereign identity, accept scoped version offers, and recover a byte-identical permitted artifact without the original producer. It can generate a verified local variation without modifying the parent, and a consumer can independently decide whether to adopt that variation. An aesthetic expression, shared manifest, hash or replication receipt alone is not evidence of a running decentralized system.

No central design-service dependency, no blanket data replication, no custody or balance transfer, no installation by discovery, no autonomous expansion of authority, no fabricated status. The Federation inherits relationship, structure and independently verifiable evidence, not surveillance or automatically imposed control.


## 9. HFS-08 — Aetherion Federated Intelligence Fabric

**Status: proposed HFS-001 integration profile; executable acceptance NOT RUN.** Extend HLS-3 through HLS-8 without creating another runtime, model registry, identity authority or execution broker. Aetherion is the native intelligence layer; a Living Seed inherits interfaces and verified public knowledge, not private memory, credentials or authority.

### Intelligence anatomy and routing

Separate model weights/tokenizers and licenses, Living Genome knowledge projections, admitted AIFT-Skills, private local memory, and execution authority. Each has independent versioning, admission, retention and revocation. Pin model and tokenizer digests, runtime compatibility, quantization, resource bounds, provenance and redistribution permission. A seed carries references and optional platform-specific closure, not all weights.

Use the existing Aetherion local inference server, model registry and gateway interfaces after exact-head discovery; the previously observed local OpenAI-compatible /v1 endpoint is an integration candidate, not proof of current availability. Prefer local inference; explicitly authorized peer inference is an optional fallback with disclosure consent, authenticated peer identity, scoped payloads, timeouts, quotas and cancellation. Collective inference means independent scoped reasoning and evidence comparison, not shared private memory, automatic consensus or mandatory distributed tensor execution. No silent cloud fallback. Core verification and recovery remain independent of inference.

### Repository integration and dependencies

| Owner | Responsibility |
|---|---|
| AIFT-Runtime / Aetherion | Reconcile actual model registry, local inference and gateway APIs; adapters, resource admission, streaming and cancellation; offline and mobile profiles. |
| AIFT-Genesis | Living Genome knowledge projection and reviewed schema extensions; immutable source lineage and public/private separation. |
| AIFT-OS / Monolithic0de | Native module lifecycle, identity-bound capability checks, leases, fencing, transaction grants, durable journals and receipts; no model-issued grants. |
| AIFT-Skills | Reviewed skill manifests, scoped tool permissions, source pins and explicit admission; retrieved instructions are untrusted data. |
| AIFT-Forge | Deterministic packaging, dependency closure, licenses, verified recovery and developer integration documentation. |
| Existing Sovereign Node owners | Authenticated peer discovery, scoped inference offers, resource limits, transport and persistent recovery. |
| Biozoe / Circleunchain / FractalCoin owners | Nonmonetary contribution receipts for independently observed compute/storage; no minting, balances, pricing or entitlement. |
| Mysterion Cortex and application owners | Native UXI for local/peer mode, evidence, consent, cancellation, degraded status and human authorization; no duplicate orchestration engine. |

Conceptual flow: user request -> local policy and context selection -> verified model/provider selection -> local or explicitly authorized peer inference -> attributed answer or typed action proposal -> existing independent authorization and transaction boundary -> observed receipt. A model answer is never evidence of execution. Private prompts, retrieval results, hidden reasoning, credentials and raw memory must not enter public circulation. Expose concise decision summaries, sources and actual tool receipts instead.

### Incremental implementation and acceptance

1. Inventory existing exact-head model/gateway/registry, Living Genome, Skills, node and Monolithic0de interfaces; record dependencies and dependents, licenses and gaps. Reuse before implementing. Publish interface mappings and negative test vectors under existing schema owners.
2. Demonstrate local offline inference against a pinned model and approved public knowledge fixture, with attributable retrieval and honest unavailable state. Test missing/tampered model, incompatible tokenizer, insufficient RAM/storage, cancellation and restart. Do not require inference for artifact verification.
3. Extend the existing three-node loss-of-origin experiment with scoped peer inference and independently verified public knowledge recovery. Disable origin and external providers; prove authorized peer fallback, refusal without consent, no private sentinel leakage, bounded timeout and honest failure when peers are unavailable. Distinguish same-host processes from independent physical devices.
4. Test collective inference with conflicting and malicious peer answers, prompt injection, stale evidence and fabricated receipts. Preserve dissent and provenance; do not equate agreement with truth. Test unauthorized tool calls, expired/revoked grants, replay, wrong scope and crash recovery against actual native authorization boundaries.
5. Verify nonmonetary resource receipts against actual observed work, deduplicate retries and reject self-attested or forged contributions. Keep monetary activation disabled. Publish exact source/model/artifact digests, policy scope, actual results, independent verifier and receipt readback; never publish private prompts or keys.

Coordinate claims through existing engineering ledgers #82, #98 and UXI #122. Agents must reconcile live heads, acquire existing scoped leases, integrate rather than duplicate, commit incremental work and publish exact-head evidence for independent review. No production commissioning, physical acceptance, autonomous training, monetary activation or completed interoperability is asserted by this documentation.
