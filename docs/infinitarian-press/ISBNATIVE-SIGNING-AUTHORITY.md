# ISBNative publication signing authority

Status, December 23, 2026: implemented and tested with disposable keys and real Monolithic0de authorization receipts. No real key exists. The founder decided the custody model on December 19, 2026 (below) and chose the Hermes host for the signer on December 23; the founder's root key is still to come. Until then the Aetherion journal stays provisional and can hold no receipts.

ISBNative identifiers are Infinitarian Press's own native identifiers. They are not ISBNs, are never encoded as ISBN or EAN barcodes, and a receipt is not proof of copyright, legal registration or publication quality.

## Founder decision (December 19, 2026)

> The signing authority shall belong to the Federation through FIAM and Monolithic0de, under founder stewardship. No individual AI agent shall permanently possess the private signing key. Implement protected key storage, scoped signing, rotation, revocation and signed audit receipts. Commit only the public trust root.

How this design meets it:

| Requirement | Where it is met |
|---|---|
| Federation authority under founder stewardship | The trust anchor is the founder's **root** key, kept offline by the founder. Only the root appoints, rotates and revokes the signer. |
| Through FIAM and Monolithic0de | The signer signs only inside a Monolithic0de ULP-002 lease held by a FIAM/FUIP principal with a founder-granted standing delegation (`isbnative:INFINITARIAN/receipts`, operation `isbnative:sign-receipt`). |
| No AI agent holds the private key | The signer key lives in protected storage on the Hermes host (founder's choice, December 23, 2026), held by AIFT-OS `isbnative-signer` (AIFT-OS PR #269). Agents ask for a signature; they receive only the signed receipt. |
| Scoped signing | Each receipt must embed the issuer-signed Monolithic0de authorization whose lease revision is `sha256:` plus that artifact's exact digest. One authorization signs one receipt. |
| Rotation and revocation | `key-rotate` and `key-revoke` journal entries, authorized by the root (or recovery keys), effective at an exact journal revision. |
| Signed audit receipts | Every journal entry is hash-chained; lifecycle entries carry signatures; each receipt carries the Monolithic0de authorization, itself signed and tied to Monolithic0de's hash-chained audit. |
| Commit only the public trust root | `authority.json` holds the anchor fingerprint and public Monolithic0de issuer keys; tests refuse tracked private keys. |

## In plain language

A publication receipt is a signed statement that says: "the Federation's publishing signer vouches that this exact file, with this exact fingerprint and size, is this ISBNative artifact, delivered at this address, and Monolithic0de authorized that one signature." Anyone can check it with public information alone.

The founder keeps a root key offline. It never signs books. It decides which signer the Federation trusts, replaces it, and switches it off if something goes wrong.

The signer key stays on a protected Federation machine. An agent that needs a book signed asks Monolithic0de for a ten-minute lease for that exact file, and the signer signs only with that lease. No agent ever holds the key.

Receipts signed by a stolen signer after the moment of compromise stop counting; earlier receipts keep counting.

The book pipeline, the Living Genome and the artifact gateway all read the same journal. Nothing here creates a second registry.

## What exists now

| Piece | File | What it does |
|---|---|---|
| Registry with key history | `scripts/isbnative/registry.mjs` | Existing hash-chained journal, extended with `key-register`, `key-rotate`, `key-revoke` entries and receipt v2. Old journals and v1 receipts still load unchanged. |
| Independent verifier | `scripts/isbnative/verify.mjs` | Re-derives the hash chain, key history and every signature without importing the writer. Also the gateway admission check. |
| Key generation | `scripts/isbnative/keygen.mjs` | Ed25519 keys for offline custody. |
| Propose, sign, apply | `scripts/isbnative/authority.mjs` | Three separate steps so the private key never touches the journal's machine. |
| Custody guards | `scripts/isbnative/custody.mjs` | Refuses common mistakes (see below). |
| Booksmith gate | `scripts/publishing/isbnative-facade.mjs` | Counts only valid receipts and requires the independent verifier to agree with the writer. |
| Living Genome projection | `scripts/isbnative/genome-projection.mjs`, `books/aetherion-collected-edition/isbnative/genome-projection.json` | Read-only evidence document for the genome's owner. |
| Authority pin | `books/aetherion-collected-edition/isbnative/authority.json` | Machine-readable custody state; `trustAnchor` is `null` until the founder authorizes custody. |
| Tests | `tests/isbnative-authority.test.mjs` | 14 tests with disposable keys and real Monolithic0de receipts, run in `.github/workflows/isbnative-registry.yml`. |

## Technical design

### Trust anchor

The trust anchor is the SHA-256 fingerprint of the first registered key's DER SubjectPublicKeyInfo. Under the founder decision that key is the founder's `root` key; journals bootstrapped with an `owner` key (the earlier model) still verify. It is fixed for the journal's life and pinned out of band: published on the Federation's own channels and recorded in `authority.json`. The journal file alone never establishes trust, because anyone who can write the file could add a key. Verifiers take the anchor as an input.

An ownerless journal (such as the Aetherion candidate journal) can adopt an anchor once, before it has any key or receipt entries. Its earlier entries are not rewritten.

### Key lifecycle entries (`aift.isbnative.authority.v1`)

Every lifecycle signature covers `["aift.isbnative.authority.v1", namespace, revision, previous, kind, canonical(record without signatures)]`. Binding the exact revision and previous entry digest means a signed entry cannot be replayed into another journal or another position.

- `key-register`
  - Bootstrap: role `root` (or legacy `owner`), `keyId` equal to the trust anchor, a proof-of-possession signature by the new key, no authorization. There is only one root.
  - Signer appointment: role `owner`, only while no signer exists, authorized by the root or a recovery key.
  - Recovery keys: role `recovery`, authorized by the root while it is active (otherwise by the signer). At most three active recovery keys.
- `key-rotate`: replaces the current signer. Proof by the new key. Authorized by the outgoing signer while it is active, or by the root or a recovery key (lost or revoked signer). The outgoing key becomes `retired`.
- `key-revoke`: a key may revoke itself; the root or a recovery key may revoke any key; the signer may revoke only other signer-class keys, never the root or a recovery key. With `compromised: true` and `effectiveRevision`, receipts by that key at or after that revision are reported invalid.
- Key identifiers are never reused, even after retirement or revocation.

### Receipt v2 (`aift.isbnative.receipt.v2`)

Signed bytes: `["aift.isbnative.receipt.v2", namespace, trustAnchor, keyId, artifactId, sha256, bytes, location, issuedAt, nonce, authorizationDigest]`, where `authorizationDigest` is the SHA-256 of the embedded Monolithic0de authorization (or `null` when no lease authority is pinned).

### Scoped signing through Monolithic0de

When `authority.json` pins `leaseAuthority.issuerPublicKeys`, every receipt must embed a Monolithic0de ULP-002 `authorization` receipt (as returned by `AuthorizeTransaction`) that:

- verifies against a pinned issuer key (`AIFT-ULP-002-RECEIPT` message, Go `encoding/json` field order reproduced in both the writer and the independent verifier);
- has type `authorization`, state `active`, scope `isbnative:INFINITARIAN/receipts` and operation `isbnative:sign-receipt`;
- has lease revision `sha256:<the artifact's exact SHA-256>`, so a lease for one file cannot sign another;
- covers the receipt's `issuedAt` within the lease window;
- has not been used by an earlier receipt.

`tests/fixtures/monolithic0de-authorization.json` holds real receipts produced by AIFT-OS `internal/monolithic0de` (main `f16444f`) with a disposable issuer key, so the cross-language signature check is tested against the Go implementation, not a copy of it.

- Exact digest: `sha256` and `bytes` must equal the registered artifact record. The gateway also hashes the delivered file.
- Replay resistance: single-use 128-bit nonce across the whole journal; the trust anchor binds the receipt to this registry's authority; the key id binds it to one key; on first acceptance `issuedAt` must be no more than 5 minutes ahead and no more than 30 days old.
- Only the current, active owner key can sign new receipts. v1 receipts (no key id) are accepted only from a static legacy owner key.

### Gateway admission

`node scripts/isbnative/verify.mjs --journal J --anchor A --artifact ID --file PATH` admits a delivered file only if the journal verifies, the artifact is active, the file's SHA-256 and length match exactly, and at least one valid receipt exists. The registry exposes the same rule as `admission(artifactId, bytes)`. The Universal Federation Artifact Gateway is still a proposed contract (Flight Paper section 9; a private precursor exists in c-848263 PR #29), so this is the admission contract it can call, not a deployed gateway.

## Custody procedures

Under the founder decision, the steps below run as follows: the founder generates and keeps the **root** key (`keygen.mjs --role root`, then `propose --kind key-register --role root`); the **signer** key (`--role owner`) is generated on the protected Federation host itself and never leaves it; the signer host's Monolithic0de store gets a founder-granted delegation for `isbnative:INFINITARIAN/receipts` / `isbnative:sign-receipt`, and its issuer public key goes into `authority.json`. Each receipt proposal then carries `--authorization` (the Monolithic0de authorization for that artifact) and is signed on the signer host.

### Generating the root, signer and recovery keys

1. Use an offline machine. Do not run this on a CI runner or inside a repository; the tool refuses both for real keys.
2. Put a passphrase of at least 16 characters in a file readable only by you (`chmod 600`).
3. Founder, offline: `node scripts/isbnative/keygen.mjs --out /path/outside/any/repo --role root --passphrase-file PASSFILE`. On the signer host: the same with `--role owner`.
4. Optional recovery keys: `--role recovery`, held by someone the founder chooses, in a different place.
5. The tool prints the key id and the public key path. The **root** key id is the trust anchor: publish it on the Federation's own channels and set it in `authority.json`.
6. Back up the root `.key` file (encrypted) to at least two offline locations. Record where, and who holds them, outside the repository.

### Registering the keys

```
# 1. Root (founder): bootstrap the anchor on the ownerless journal
node scripts/isbnative/authority.mjs propose --journal J --anchor ROOT_ID --adopt-anchor --kind key-register --public-key ROOT.pub.pem --role root --out p.json
node scripts/isbnative/authority.mjs sign --proposal p.json --key ROOT.key --as proof --passphrase-file PASSFILE      # offline
node scripts/isbnative/authority.mjs apply --journal J --anchor ROOT_ID --adopt-anchor --proposal p.json
# 2. Signer appointment: proof on the signer host, authorization by the founder's root, offline
node scripts/isbnative/authority.mjs propose --journal J --anchor ROOT_ID --kind key-register --public-key SIGNER.pub.pem --role owner --authorized-by ROOT_ID --out s.json
node scripts/isbnative/authority.mjs sign --proposal s.json --key SIGNER.key --as proof          # on the signer host
node scripts/isbnative/authority.mjs sign --proposal s.json --key ROOT.key --as authorization    # founder, offline
node scripts/isbnative/authority.mjs apply --journal J --anchor ROOT_ID --proposal s.json
```

Recovery keys are registered the same way with `--role recovery`, signed once by the recovery key (`--as proof`) and once by the root (`--as authorization`).

### Issuing a receipt for an exact artifact

On the signer host: obtain a Monolithic0de authorization for scope `isbnative:INFINITARIAN/receipts`, operation `isbnative:sign-receipt`, revision `sha256:<artifact digest>`; then `propose --kind receipt --artifact ID --location https://... --authorization AUTH.json --lease-authority LA.json`, `sign --as receipt` with the signer key, and `apply --lease-authority LA.json`. Confirm with `verify.mjs --lease-authority LA.json --artifact ID --file PATH` against the delivered file.

### Routine rotation

Generate a new signer key on the signer host, `propose --kind key-rotate --public-key NEW.pub.pem --reason "scheduled rotation"`, sign with the new key (`--as proof`) and either the current signer or the founder's root (`--authorized-by ROOT_ID`, `--as authorization`), apply. The trust anchor does not change.

### Loss or compromise

1. Revoke the signer: `propose --kind key-revoke --key-id SIGNER --reason "..." --compromised --effective-revision N --authorized-by ROOT_ID` (or a recovery key), where N is the first journal revision that may have been signed by someone else. Sign with the root offline, apply. Also revoke the signer principal's Monolithic0de delegation, which immediately revokes its leases.
2. Replace it: `propose --kind key-rotate --public-key NEW.pub.pem --reason "recovery" --authorized-by ROOT_ID`, sign with the new signer key and the root, apply.
3. Announce the revocation and the new signer on the same channels as the anchor.
4. If a recovery key is lost, revoke it with the root and register a replacement.
5. If the root itself is exposed, a recovery key can revoke it; a new journal anchor is then the founder's decision.

If the root and every recovery key are lost at once, the signer can keep signing but nobody can rotate or revoke it. A new journal with a new anchor would be needed, and that decision is the founder's.

### What the tools refuse

- Real keys inside a git work tree, on a CI runner, unencrypted, or with group- or world-readable permissions.
- Signing with a key that does not match the identity the proposal expects.
- Overwriting an existing key file.
- Tracked private key material anywhere in the repository (tested in CI).

Disposable keys carry `DISPOSABLE-TEST-ONLY` in their file names, are unencrypted, and must never be registered in a production journal.

## Remaining gates

- Signer host: the Hermes host (founder's choice, December 23, 2026).
- The founder generates the root key offline and publishes its fingerprint; the signer key is generated on that host; the Monolithic0de delegation is granted and its issuer key pinned.
- The signer service is built in AIFT-OS (`cmd/isbnative-signer`, PR #269) and tested end to end with this journal code using disposable keys; it is not installed on the Hermes host yet.
- Edition-wide rights confirmation, the nine-part title mapping and independent final acceptance (tracked on the Aetherion publication task).
- Ingestion of `genome-projection.json` by the Living Genome's owner, and adoption of the admission contract by the artifact gateway when it exists.
