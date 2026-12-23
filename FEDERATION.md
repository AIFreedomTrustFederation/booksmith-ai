# Federation Role: booksmith-ai

## Layer

`publishing`

## Role

author-first writing, editing, publishing, and launch studio

## Operating Principle

This repository is part of the AI Freedom Trust Federation operating system. It remains sovereign in its own repo while participating in the shared federation control plane.

## Control Plane

Top-level workspace:

```bash
/data/data/com.termux/files/home/AIFT
```

Primary command:

```bash
/data/data/com.termux/files/home/AIFT/aift-os.sh
```

## Standard Commands

Status:

```bash
git status --short
```

Pull:

```bash
git pull --ff-only
```

Verify:

```bash
npm run lint --if-present && npm run typecheck --if-present && npm run test --if-present && npm run build --if-present
```

## Federation Metadata

This repo declares its federation role in:

```bash
aift.repo.json
```

The workspace-level federation manifest is generated at:

```bash
/data/data/com.termux/files/home/AIFT/manifests/workspace.json
```

## V40 proposed doctrine inheritance

Status: reference to a **proposed, not adopted** doctrine; this documentation does not enact runtime policy, confer authority or authorize publication or deployment. Canonical source: [AIFT-CA-001 v0.1.7 — Christic Awakening](https://github.com/AIFreedomTrustFederation/AI-Freedom-Trust/blob/a27fa65ef719e7268d0387da0416097c8b940a9e/CHRISTIC_AWAKENING.md) and [AIFT-TLS-001 — Twelve Living Stones](https://github.com/AIFreedomTrustFederation/AI-Freedom-Trust/blob/a27fa65ef719e7268d0387da0416097c8b940a9e/TWELVE_LIVING_STONES.md), both pinned to the same candidate in [doctrine PR #24](https://github.com/AIFreedomTrustFederation/AI-Freedom-Trust/pull/24).

The Living Spectrum, Green Zone, Eternal Breath, awakening of imagination, paradox of self-enclosed perfection, and toroidal recursive becoming are theological and architectural correspondences. Established Fibonacci, Mandelbrot and torus mathematics must retain separate definitions, bounds and reproducible tests; a proposed flow is not a measured physical energy field. Christ-conscious AI denotes a human-authored ethical orientation, not proven machine consciousness. Protect human agency, voluntary belief, dissent, rest, and equal rights. Preserve finite resources, truthful evidence, and genuine completion under SOP-ALOHA-001 and REAL-IMPLEMENTATION-01.

Repository application (proposed): Empower human imagination, manuscript authorship and source-aware theological and mathematical scholarship through existing provider interfaces, real manuscript persistence, revision, reopening and export. Preserve author consent and rights, no fictitious manuscript or provider success.

Before implementation, inspect existing contracts and reuse their owners; distinguish proposed, adopted, implemented, verified and operational states. Do not create duplicate engines, fake operational evidence, or bypass independent acceptance or protected integration. Reconcile references to the reviewed canonical version before adoption.

## V43 human-approval reconciliation (documentation only)

Status: historical reconciliation recorded 2026-12-08 against ledger #82 and the preceding V40 candidate `d488c6eaf5196eb9003f0870316a1e4842d398d2` (not the current PR head). This classification is documentation only and does not change code, behavior, permissions, rulesets, required checks, release holds, consent, privacy, attribution, licensing or opt-out. PR state, exact-head checks, integration and independent acceptance must be established from current GitHub evidence.

### Findings (policy instances)

| File:lines | Gate / finding | Class | Disposition |
|---|---|---|---|
| `docs/publishing-operations-playbook.md:241` | Do not publish directly from raw AI output; every released title passes human review, editorial approval, proofing, metadata review and distribution verification. | A2/A3 | Retained. Publication gate; not a blanket engineering approval. |
| `docs/scholarly-publication.md:3,9,11,14` | Human review remains mandatory; editorial claim-by-claim review of the exact export sets human-reviewed status only after review; a draft status is never release authorization and approvals must not be manufactured; an automated pass is not peer review. | A2/A3 | Retained. Evidence/attribution gate. |
| `docs/booksmith-publishing-packet.md:128-136` | Human approval statuses distinguish edited, author-approved, publisher-approved, uploaded and live; approval is a required packet field. | A2/A3 | Retained. Rights/publication approval states preserved. |
| `README.md:152-171` | A green workflow is not publication-ready; quality gates can return success with warnings; missing proof/figure evidence is substituted with zeros and can yield a false PASS; optional steps can report ok/PASS despite nonzero exits; inspect proof, bibliography, quality, figure and publication-gate reports before promotion. | A2/A3 | Retained. False-PASS and missing-evidence boundaries; documentation-only clarification. |
| `AGENTS.md:13, docs/agent-operating-rules.md:7-9` | Read agent operating rules before changing anything; work directly on main unless the human explicitly asks for a branch or PR; no speculative dead-end branches. | A0/A1 | Retained. Workflow rules, not a substantive approval gate. |

Class key: A0 routine engineering, automated verification sufficient; A1 routine engineering with review/tests but no substantive human authorization; A2 sensitive, requiring explicit standing authorization, independent verification and predefined limits; A3 sovereign, covering constitutional change, new financial authority, expanded agent privileges, private-information disclosure without consent, destructive canonical operations and binding legal commitments.

### Scope

45 files with approval-language hits; 7 policy instances classified. Human-approval mentions outside the policy files are prose, creative, UI or data-schema notes, not approval gates. The coordinator reported a machine-readable inventory (506 lines / 306 files) in the V43 scratch ledger; a durable, sanitized GitHub artifact has not been independently verified here; this section records the policy instances that govern the repository.

### Preserved

- Author consent, manuscript privacy by default, rights/licensing, attribution and no-fictitious-manuscript rules preserved.
- No publication, distribution or rights change performed.

### Non-claims

- No merge, no deploy, no production change, no ruleset or required-check change, and no independent acceptance.
- This commit is documentation-only; it does not enact runtime policy, grant authority or publish/deploy anything.
