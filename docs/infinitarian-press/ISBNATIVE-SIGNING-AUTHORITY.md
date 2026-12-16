# ISBNative publication signing authority

Status, December 16, 2026: implemented and tested with disposable keys only. The Federation's definitive publication owner key has **not** been generated or appointed. That step waits on the founder's explicit custody authorization. Until then the Aetherion journal stays provisional and can hold no receipts.

ISBNative identifiers are Infinitarian Press's own native identifiers. They are not ISBNs, are never encoded as ISBN or EAN barcodes, and a receipt is not proof of copyright, legal registration or publication quality.

## In plain language

A publication receipt is a signed statement that says: "the Federation's publishing key vouches that this exact file, with this exact fingerprint and size, is this ISBNative artifact, delivered at this address." Anyone can check the statement with public information alone.

The signing key itself is kept offline by the person the founder authorizes. It never goes into a repository, a CI runner, a chat or a log. Only its public part and a short fingerprint are published.

Keys can be replaced. A routine rotation is signed by the old key. If the key is lost or stolen, a separately held recovery key revokes it and appoints a new one. Receipts signed with a stolen key after the moment of compromise stop counting; earlier receipts keep counting.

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
| Tests | `tests/isbnative-authority.test.mjs` | 12 tests with disposable keys, run in `.github/workflows/isbnative-registry.yml`. |

## Technical design

### Trust anchor

The trust anchor is the SHA-256 fingerprint of the first owner key's DER SubjectPublicKeyInfo. It is fixed for the journal's life and pinned out of band: published on the Federation's own channels and recorded in `authority.json`. The journal file alone never establishes trust, because anyone who can write the file could add a key. Verifiers take the anchor as an input.

An ownerless journal (such as the Aetherion candidate journal) can adopt an anchor once, before it has any key or receipt entries. Its earlier entries are not rewritten.

### Key lifecycle entries (`aift.isbnative.authority.v1`)

Every lifecycle signature covers `["aift.isbnative.authority.v1", namespace, revision, previous, kind, canonical(record without signatures)]`. Binding the exact revision and previous entry digest means a signed entry cannot be replayed into another journal or another position.

- `key-register`
  - Bootstrap: role `owner`, `keyId` equal to the trust anchor, a proof-of-possession signature by the new key, no authorization.
  - Later: role `recovery` only, proof by the new key plus authorization by the active owner key. At most three active recovery keys.
- `key-rotate`: replaces the current owner. Proof by the new key. Authorized by the outgoing owner key while it is active, or by an active recovery key (lost or revoked owner). The outgoing key becomes `retired`.
- `key-revoke`: a key may revoke itself; the active owner or an active recovery key may revoke others. With `compromised: true` and `effectiveRevision`, receipts by that key at or after that revision are reported invalid.
- Key identifiers are never reused, even after retirement or revocation.

### Receipt v2 (`aift.isbnative.receipt.v2`)

Signed bytes: `["aift.isbnative.receipt.v2", namespace, trustAnchor, keyId, artifactId, sha256, bytes, location, issuedAt, nonce]`.

- Exact digest: `sha256` and `bytes` must equal the registered artifact record. The gateway also hashes the delivered file.
- Replay resistance: single-use 128-bit nonce across the whole journal; the trust anchor binds the receipt to this registry's authority; the key id binds it to one key; on first acceptance `issuedAt` must be no more than 5 minutes ahead and no more than 30 days old.
- Only the current, active owner key can sign new receipts. v1 receipts (no key id) are accepted only from a static legacy owner key.

### Gateway admission

`node scripts/isbnative/verify.mjs --journal J --anchor A --artifact ID --file PATH` admits a delivered file only if the journal verifies, the artifact is active, the file's SHA-256 and length match exactly, and at least one valid receipt exists. The registry exposes the same rule as `admission(artifactId, bytes)`. The Universal Federation Artifact Gateway is still a proposed contract (Flight Paper section 9; a private precursor exists in c-848263 PR #29), so this is the admission contract it can call, not a deployed gateway.

## Custody procedures

### Generating the owner and recovery keys (after founder authorization)

1. Use an offline machine. Do not run this on a CI runner or inside a repository; the tool refuses both for real keys.
2. Put a passphrase of at least 16 characters in a file readable only by you (`chmod 600`).
3. `node scripts/isbnative/keygen.mjs --out /path/outside/any/repo --role owner --passphrase-file PASSFILE`
4. Repeat with `--role recovery`, ideally on a different day and stored in a different place under different custody.
5. The tool prints the key id and the public key path. Publish the owner key id as the trust anchor on the Federation's own channels, and set it in `authority.json`.
6. Back up each `.key` file (encrypted) to at least two offline locations. Record where, and who holds them, outside the repository.

### Registering the keys

```
node scripts/isbnative/authority.mjs propose --journal J --anchor A --adopt-anchor --kind key-register --public-key OWNER.pub.pem --role owner --out p.json
# offline:
node scripts/isbnative/authority.mjs sign --proposal p.json --key OWNER.key --as proof --passphrase-file PASSFILE
# online:
node scripts/isbnative/authority.mjs apply --journal J --anchor A --adopt-anchor --proposal p.json
```

Register each recovery key the same way with `--role recovery`, signing once with the recovery key (`--as proof`) and once with the owner key (`--as authorization`).

### Issuing a receipt for an exact artifact

`propose --kind receipt --artifact ID --location https://...`, sign offline with `--as receipt`, then `apply`. Then confirm with the independent verifier against the delivered file.

### Routine rotation

Generate a new owner key offline, `propose --kind key-rotate --public-key NEW.pub.pem --reason "scheduled rotation"`, sign with the new key (`--as proof`) and the current owner key (`--as authorization`), apply. Publish the new current-owner key id; the trust anchor does not change.

### Loss or compromise

1. Revoke: `propose --kind key-revoke --key-id OWNER --reason "..." --compromised --effective-revision N --authorized-by RECOVERY`, where N is the first journal revision that may have been signed by someone else. Sign with the recovery key, apply.
2. Recover: `propose --kind key-rotate --public-key NEW.pub.pem --reason "recovery" --authorized-by RECOVERY`, sign with the new key and the recovery key, apply.
3. Announce the revocation and the new current owner on the same channels as the anchor.
4. If a recovery key is lost, revoke it with the owner key and register a replacement.

If every authority key is lost at once, the journal cannot issue new receipts. A new journal with a new anchor would be needed, and that decision is the founder's.

### What the tools refuse

- Real keys inside a git work tree, on a CI runner, unencrypted, or with group- or world-readable permissions.
- Signing with a key that does not match the identity the proposal expects.
- Overwriting an existing key file.
- Tracked private key material anywhere in the repository (tested in CI).

Disposable keys carry `DISPOSABLE-TEST-ONLY` in their file names, are unencrypted, and must never be registered in a production journal.

## Remaining gates

- Founder's explicit custody authorization, then offline generation of the owner and recovery keys and publication of the anchor.
- Edition-wide rights confirmation, the nine-part title mapping and independent final acceptance (tracked on the Aetherion publication task).
- Ingestion of `genome-projection.json` by the Living Genome's owner, and adoption of the admission contract by the artifact gateway when it exists.
