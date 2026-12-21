// ISBNative(TM) native publication identifier registry -- reference implementation 0.1
// Infinitarian Press / BookForge profile of Booksmith AI.
//
// An append-only, hash-chained journal of immutable publication records. It
// allocates unique work, edition, manifestation (format) and artifact
// identifiers, binds provenance, rights and SHA-256 integrity fingerprints,
// records supersession and withdrawal without identifier reuse, and verifies
// owner-signed publication receipts (Ed25519 via node:crypto).
//
// Signing authority (profile aift.isbnative.authority.v1): the receipt authority is
// a key history recorded in the journal itself. A trust anchor (the SHA-256 SPKI
// fingerprint of the first owner key) is pinned out of band; key-register,
// key-rotate and key-revoke entries then carry proof-of-possession and
// authorization signatures bound to the exact journal position, so they cannot be
// replayed into another journal or revision. Receipts v2 bind the trust anchor,
// signing key, artifact, exact SHA-256 and byte length. Private keys never enter
// this module except as KeyObjects passed to the signing helpers.
//
// Boundaries: ISBNative identifiers are NOT ISBNs and are never encoded as
// ISBN/EAN. Official ISBN assignment is recorded separately, only with agency
// assignment evidence. A receipt attests that the registry owner key signed a
// statement; it is not proof of copyright, legal registration or publication
// quality. Entry digests can be witnessed by a CircleUnchain circle using the
// @aift/circle-core evidence profile (aift.circle.evidence.v1); that package is
// a candidate on Aether_Coin_biozonecurrency PR #56 and is not vendored here.
import { createHash, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';

export const PROFILE = 'aift.isbnative.registry.v1';
export const ZERO = '0'.repeat(64);
const HEX64 = /^[0-9a-f]{64}$/;
const NS = /^[A-Z][A-Z0-9]{1,15}$/;
const KEY = /^[A-Z][A-Z0-9]{1,23}$/;
const FORMATS = new Set(['PDF', 'PRINTPDF', 'EPUB', 'HTML', 'LATEX', 'COVER', 'DATA']);
const KINDS = new Set(['work', 'edition', 'manifestation', 'artifact', 'supersede', 'withdraw', 'official-isbn', 'receipt',
  'key-register', 'key-rotate', 'key-revoke']);
export const AUTHORITY_PROFILE = 'aift.isbnative.authority.v1';
export const MAX_RECOVERY_KEYS = 3;
export const RECEIPT_MAX_AGE_SECONDS = 30 * 24 * 3600;
export const RECEIPT_MAX_SKEW_SECONDS = 300;
// Biozoegraphic Native vocabulary (Flight Paper, Second Genesis) used as labels only.
export const NATIVE_OF = Object.freeze({ work: 'Genesis', edition: 'Emergence', manifestation: 'Emergence', artifact: 'Witness',
  supersede: 'Restoration', withdraw: 'Restoration', 'official-isbn': 'Witness', receipt: 'Witness',
  'key-register': 'Genesis', 'key-rotate': 'Restoration', 'key-revoke': 'Restoration' });
const rule = (ok, code) => { if (!ok) throw new Error(code); };
export const sha256 = data => createHash('sha256').update(data).digest('hex');

// Canonical JSON: sorted object keys, no undefined, integers only, NFC strings.
export function canonical(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') { rule(Number.isSafeInteger(value), 'NON_INTEGER'); return String(value); }
  if (typeof value === 'string') { rule(value === value.normalize('NFC'), 'NON_NFC'); return JSON.stringify(value); }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  rule(typeof value === 'object', 'TYPE');
  return '{' + Object.keys(value).sort().map(k => { rule(value[k] !== undefined, 'UNDEFINED'); return JSON.stringify(k) + ':' + canonical(value[k]); }).join(',') + '}';
}
export function entryBytes(e) {
  return Buffer.from(JSON.stringify([PROFILE, e.namespace, e.revision, e.previous, e.kind, canonical(e.record)]), 'utf8');
}
export const entryId = e => sha256(entryBytes(e));

// Official ISBN-13 checksum (used only to validate a separately evidenced assignment).
export function isValidIsbn13(s) {
  if (!/^97[89]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  const sum = d.slice(0, 12).reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === d[12];
}
const looksLikeIsbnOrEan = s => /\d{13}/.test(s.replace(/[-\s]/g, '')) || /^97[89]/.test(s);

export function receiptBytes(r) {
  return Buffer.from(JSON.stringify(['aift.isbnative.receipt.v1', r.namespace, r.artifactId, r.sha256, r.location, r.issuedAt, r.nonce]), 'utf8');
}
// Receipt v2 statement: binds the registry trust anchor, the signing key, the
// artifact identifier, its exact SHA-256 and byte length, the delivery location,
// the issue time, a single-use nonce and, when a lease authority is pinned, the
// digest of the Monolithic0de authorization receipt that permitted this signature.
export function receiptBytesV2(r, anchor) {
  return Buffer.from(JSON.stringify(['aift.isbnative.receipt.v2', r.namespace, anchor, r.keyId, r.artifactId, r.sha256, r.bytes,
    r.location, r.issuedAt, r.nonce, r.authorization ? authorizationDigest(r.authorization) : null]), 'utf8');
}

// ---------------------------------------------------------------------------
// Monolithic0de (AIFT-OS internal/monolithic0de, ULP-002) authorization receipts.
// Scoped signing: the Federation signer signs a receipt only inside a 600-second
// lease, and records the issuer-signed authorization decision in the receipt.
// The encoding below reproduces Go's encoding/json output for the Receipt struct
// (field order, omitempty, HTML escaping) so the issuer signature can be checked
// here without a Go toolchain.
const ULP_FIELDS = [['protocol', 0], ['type', 0], ['subject', 0], ['principal', 1], ['scope', 1], ['revision', 1], ['fencing', 1],
  ['operations', 1], ['operation', 1], ['delegationId', 1], ['state', 1], ['digest', 1], ['issuedAt', 0], ['expiresAt', 1],
  ['auditSeq', 0], ['auditHash', 0], ['issuer', 0], ['signature', 1], ['resourceId', 1], ['resourceRevision', 1], ['epoch', 1]];
const goEsc = v => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const goEmpty = v => v === undefined || v === null || v === '' || v === 0 || (Array.isArray(v) && v.length === 0);
export function ulpReceiptJson(r, { withSignature = true } = {}) {
  const parts = [];
  for (const [k, omit] of ULP_FIELDS) {
    if (k === 'signature' && !withSignature) continue;
    const v = r[k];
    if (omit && goEmpty(v)) continue;
    parts.push(JSON.stringify(k) + ':' + (Array.isArray(v) ? '[' + v.map(goEsc).join(',') + ']' : goEsc(v ?? (typeof v === 'number' ? 0 : ''))));
  }
  return '{' + parts.join(',') + '}';
}
export const authorizationDigest = r => sha256(Buffer.from(ulpReceiptJson(r), 'utf8'));
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
export function ulpIssuerKey(base64Pub) {
  const raw = Buffer.from(base64Pub, 'base64'); rule(raw.length === 32, 'LEASE_ISSUER_KEY');
  return { key: createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' }),
    id: 'ed25519:' + sha256(raw).slice(0, 16) };
}
// Checks one authorization receipt against the pinned lease authority, the exact
// artifact digest and the receipt time. Returns an error code or null.
export function checkLeaseAuthorization(auth, leaseAuthority, { artifactSha256, issuedAt }) {
  if (!auth || typeof auth !== 'object') return 'LEASE_AUTHORIZATION_REQUIRED';
  const issuer = (leaseAuthority.issuerPublicKeys || []).map(ulpIssuerKey).find(k => k.id === auth.issuer);
  if (!issuer) return 'LEASE_ISSUER_UNKNOWN';
  const sig = Buffer.from(typeof auth.signature === 'string' ? auth.signature : '', 'base64');
  const msg = Buffer.concat([Buffer.from('AIFT-ULP-002-RECEIPT\n'), Buffer.from(ulpReceiptJson(auth, { withSignature: false }), 'utf8')]);
  if (sig.length !== 64 || !verify(null, msg, issuer.key, sig)) return 'LEASE_SIGNATURE';
  if (auth.protocol !== 'ULP-002/1' || auth.type !== 'authorization' || auth.state !== 'active') return 'LEASE_DECISION';
  if (auth.operation !== leaseAuthority.operation || auth.scope !== leaseAuthority.scope) return 'LEASE_SCOPE';
  if (auth.revision !== 'sha256:' + artifactSha256) return 'LEASE_REVISION';
  const from = Date.parse(auth.issuedAt), to = Date.parse(auth.expiresAt);
  if (!Number.isFinite(from) || !Number.isFinite(to) || issuedAt * 1000 < from - RECEIPT_MAX_SKEW_SECONDS * 1000 || issuedAt * 1000 > to) return 'LEASE_WINDOW';
  return null;
}
export function signReceipt(fields, privateKey, anchor) {
  const bytes = fields.version === 2 ? receiptBytesV2(fields, anchor) : receiptBytes(fields);
  const sig = sign(null, bytes, privateKey).toString('base64url');
  return { ...fields, signature: sig };
}

// Key identity: SHA-256 of the DER SubjectPublicKeyInfo, lowercase hex.
export function keyFingerprint(publicKeyOrPem) {
  const k = typeof publicKeyOrPem === 'string' ? createPublicKey(publicKeyOrPem) : publicKeyOrPem;
  rule(k.asymmetricKeyType === 'ed25519', 'KEY_TYPE');
  return sha256(k.export({ type: 'spki', format: 'der' }));
}
export const publicKeyPem = k => (typeof k === 'string' ? createPublicKey(k) : k).export({ type: 'spki', format: 'pem' });

// Lifecycle statement: the record without its signatures, bound to namespace and
// to the exact journal position (revision, previous) the entry will occupy.
export function unsignedLifecycle(record) {
  const { proof, authorization, ...rest } = record;
  if (authorization) rest.authorization = { keyId: authorization.keyId };
  return rest;
}
export function lifecycleBytes(entry) {
  return Buffer.from(JSON.stringify([AUTHORITY_PROFILE, entry.namespace, entry.revision, entry.previous, entry.kind,
    canonical(unsignedLifecycle(entry.record))]), 'utf8');
}
// Adds one signature to a lifecycle proposal: 'proof' (by the key being registered)
// or 'authorization' (by an existing authorized key).
export function signLifecycle(entry, privateKey, as) {
  rule(as === 'proof' || as === 'authorization', 'SIGN_ROLE');
  const sig = sign(null, lifecycleBytes(entry), privateKey).toString('base64url');
  const record = { ...entry.record };
  if (as === 'proof') record.proof = sig;
  else { rule(record.authorization && typeof record.authorization.keyId === 'string', 'AUTHORIZATION_KEY'); record.authorization = { keyId: record.authorization.keyId, signature: sig }; }
  return { ...entry, record };
}
const sigOk = (bytes, key, b64) => { const raw = Buffer.from(typeof b64 === 'string' ? b64 : '', 'base64url'); return raw.length === 64 && verify(null, bytes, key, raw); };

// Exact-digest check of delivered bytes against a registered artifact record.
export function digestMatches(record, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  return buf.length === record.bytes && sha256(buf) === record.sha256;
}

export function createRegistry(namespace, ownerPublicKeyPem, { entries = [], checkpoint, trustAnchor = null, leaseAuthority = null } = {}) {
  if (leaseAuthority) rule(Array.isArray(leaseAuthority.issuerPublicKeys) && leaseAuthority.issuerPublicKeys.length > 0
    && typeof leaseAuthority.scope === 'string' && typeof leaseAuthority.operation === 'string', 'LEASE_AUTHORITY');
  rule(typeof namespace === 'string' && NS.test(namespace), 'NAMESPACE');
  // A registry without an owner key or trust anchor can allocate provisional
  // identifiers but cannot accept receipts or key-lifecycle entries.
  const legacyOwner = ownerPublicKeyPem ? createPublicKey(ownerPublicKeyPem) : null;
  rule(!legacyOwner || legacyOwner.asymmetricKeyType === 'ed25519', 'KEY_TYPE');
  rule(trustAnchor === null || HEX64.test(trustAnchor), 'TRUST_ANCHOR');
  const legacyFingerprint = legacyOwner ? keyFingerprint(legacyOwner) : null;
  rule(!(legacyFingerprint && trustAnchor) || legacyFingerprint === trustAnchor, 'ANCHOR_MISMATCH');
  const ownerFingerprint = legacyFingerprint || trustAnchor;   // the trust anchor; constant for the journal's life
  const keys = new Map();         // keyId -> {role, key, status, registeredAt, retiredAt, revokedAt, compromisedFrom}
  let currentOwner = null;
  if (legacyOwner) { keys.set(legacyFingerprint, { keyId: legacyFingerprint, role: 'owner', key: legacyOwner, status: 'active', registeredAt: 0, legacy: true }); currentOwner = legacyFingerprint; }
  const receiptLog = [];          // {nonce, keyId, artifactId, revision, version}
  const journal = [];
  const ids = new Map();          // identifier -> {type, record, status}
  const seq = new Map();          // workKey/year -> last sequence
  const idem = new Map();         // idempotency key -> entry id
  const receiptNonces = new Set();
  const usedAuthorizations = new Set();
  let revision = 0, previous = ZERO;

  const activeRecoveryCount = () => [...keys.values()].filter(k => k.role === 'recovery' && k.status === 'active').length;
  // Recovery class: the founder-held root key (the trust anchor, when bootstrapped as root) and recovery keys.
  const recoveryClass = k => k.role === 'recovery' || k.role === 'root';
  const activeRoot = () => [...keys.values()].find(k => k.role === 'root' && k.status === 'active');
  function newKey(r, entry) {
    rule(typeof r.publicKey === 'string', 'PUBLIC_KEY');
    let key; try { key = createPublicKey(r.publicKey); } catch { throw new Error('PUBLIC_KEY'); }
    rule(key.asymmetricKeyType === 'ed25519', 'KEY_TYPE');
    rule(HEX64.test(r.keyId) && keyFingerprint(key) === r.keyId, 'KEY_FINGERPRINT');
    rule(!keys.has(r.keyId), 'KEY_REUSE');               // never reuse a key, even after retirement or revocation
    rule(sigOk(lifecycleBytes(entry), key, r.proof), 'KEY_PROOF');
    return key;
  }
  function authorizer(r, entry, allowed) {
    const a = r.authorization; rule(a && typeof a.keyId === 'string', 'AUTHORIZATION_KEY');
    const k = keys.get(a.keyId); rule(k && allowed(k), 'UNAUTHORIZED_KEY');
    rule(sigOk(lifecycleBytes(entry), k.key, a.signature), 'AUTHORIZATION_SIGNATURE');
    return k;
  }
  function need(id, type) { const x = ids.get(id); rule(x && x.type === type, 'UNKNOWN_' + type.toUpperCase()); return x; }
  function validate(entry) {
    const { kind, record: r } = entry;
    switch (kind) {
      case 'work': {
        rule(KEY.test(r.workKey) && Number.isSafeInteger(r.year) && r.year >= 1900 && r.year <= 9999, 'WORK_FIELDS');
        rule(typeof r.title === 'string' && r.title.length > 0, 'WORK_TITLE');
        rule(r.rights && typeof r.rights === 'object' && 'authorship' in r.rights && 'copyrightHolder' in r.rights && 'publishingRights' in r.rights, 'WORK_RIGHTS');
        const k = r.workKey + '/' + r.year; const next = (seq.get(k) || 0) + 1;
        rule(r.sequence === next, 'SEQUENCE');
        const id = ['IP', r.workKey, r.year, String(r.sequence).padStart(4, '0')].join('-');
        rule(r.id === id && !ids.has(id), 'COLLISION');
        return () => { seq.set(k, next); ids.set(id, { type: 'work', record: r, status: 'active', editions: 0 }); };
      }
      case 'edition': {
        const w = need(r.workId, 'work'); rule(w.status === 'active', 'WORK_WITHDRAWN');
        const n = w.editions + 1; rule(r.number === n, 'SEQUENCE');
        const id = r.workId + '-E' + String(n).padStart(2, '0');
        rule(r.id === id && !ids.has(id) && typeof r.name === 'string', 'COLLISION');
        return () => { w.editions = n; ids.set(id, { type: 'edition', record: r, status: 'active' }); };
      }
      case 'manifestation': {
        const ed = need(r.editionId, 'edition'); rule(ed.status === 'active', 'EDITION_INACTIVE');
        rule(FORMATS.has(r.format), 'FORMAT');
        const id = r.editionId + '-' + r.format; rule(r.id === id && !ids.has(id), 'COLLISION');
        return () => ids.set(id, { type: 'manifestation', record: r, status: 'active' });
      }
      case 'artifact': {
        const m = need(r.manifestationId, 'manifestation'); rule(m.status === 'active', 'MANIFESTATION_INACTIVE');
        rule(HEX64.test(r.sha256) && Number.isSafeInteger(r.bytes) && r.bytes > 0, 'FINGERPRINT');
        rule(r.provenance && typeof r.provenance.sourceCommit === 'string' && /^[0-9a-f]{7,40}$/.test(r.provenance.sourceCommit), 'PROVENANCE');
        const id = r.manifestationId + '-A' + r.sha256.slice(0, 12).toUpperCase();
        rule(r.id === id && !ids.has(id), 'COLLISION');
        for (const [, v] of ids) if (v.type === 'artifact') rule(v.record.sha256 !== r.sha256, 'DUPLICATE_FINGERPRINT');
        return () => ids.set(id, { type: 'artifact', record: r, status: 'active', receipts: [] });
      }
      case 'supersede': {
        const a = ids.get(r.supersededId), b = ids.get(r.successorId);
        rule(a && b && a.type === b.type && r.supersededId !== r.successorId, 'SUPERSEDE_TARGET');
        rule(a.status === 'active', 'ALREADY_INACTIVE');
        return () => { a.status = 'superseded'; a.successor = r.successorId; };
      }
      case 'withdraw': {
        const a = ids.get(r.targetId); rule(a, 'WITHDRAW_TARGET'); rule(a.status !== 'withdrawn', 'ALREADY_WITHDRAWN');
        rule(typeof r.reason === 'string' && r.reason.length > 0, 'WITHDRAW_REASON');
        return () => { a.status = 'withdrawn'; a.reason = r.reason; };
      }
      case 'official-isbn': {
        const m = need(r.manifestationId, 'manifestation');
        rule(isValidIsbn13(r.isbn), 'INVALID_ISBN');
        rule(r.assignmentEvidence && typeof r.assignmentEvidence.agency === 'string' && typeof r.assignmentEvidence.reference === 'string', 'UNVERIFIED_ISBN_ASSIGNMENT');
        for (const [, v] of ids) if (v.isbn === r.isbn) throw new Error('ISBN_ALREADY_BOUND');
        return () => { m.isbn = r.isbn; };
      }
      case 'receipt': {
        rule(currentOwner, 'NO_RECEIPT_AUTHORITY');
        const a = need(r.artifactId, 'artifact'); rule(a.status === 'active', 'ARTIFACT_INACTIVE');
        rule(r.namespace === namespace && r.sha256 === a.record.sha256, 'RECEIPT_FINGERPRINT');
        rule(typeof r.location === 'string' && /^https:\/\//.test(r.location) && Number.isSafeInteger(r.issuedAt) && /^[0-9a-f]{32}$/.test(r.nonce), 'RECEIPT_FIELDS');
        rule(!receiptNonces.has(r.nonce), 'RECEIPT_REPLAY');
        let signer, bytes;
        if (r.version === 2) {
          rule(r.bytes === a.record.bytes, 'RECEIPT_FINGERPRINT');
          signer = keys.get(r.keyId);
          rule(signer && r.keyId === currentOwner && signer.status === 'active', 'RECEIPT_KEY_NOT_AUTHORIZED');
          if (leaseAuthority) {
            const code = checkLeaseAuthorization(r.authorization, leaseAuthority, { artifactSha256: a.record.sha256, issuedAt: r.issuedAt });
            rule(code === null, code);
            rule(!usedAuthorizations.has(authorizationDigest(r.authorization)), 'LEASE_AUTHORIZATION_REPLAY');
          }
          bytes = receiptBytesV2(r, ownerFingerprint);
        } else {
          // v1 receipts carry no key id: accepted only from a static legacy owner key that is still active.
          rule(r.version === undefined && r.keyId === undefined, 'RECEIPT_VERSION');
          signer = keys.get(currentOwner);
          rule(signer.legacy && signer.status === 'active', 'RECEIPT_KEY_NOT_AUTHORIZED');
          bytes = receiptBytes(r);
        }
        rule(sigOk(bytes, signer.key, r.signature), 'RECEIPT_SIGNATURE');
        if (opts.now !== undefined) {
          rule(r.issuedAt <= opts.now + RECEIPT_MAX_SKEW_SECONDS, 'RECEIPT_FROM_FUTURE');
          rule(r.issuedAt >= opts.now - (opts.maxAgeSeconds ?? RECEIPT_MAX_AGE_SECONDS), 'RECEIPT_STALE');
        }
        return () => { receiptNonces.add(r.nonce); a.receipts.push(r.nonce); if (r.authorization) usedAuthorizations.add(authorizationDigest(r.authorization));
          receiptLog.push({ nonce: r.nonce, keyId: signer.keyId, artifactId: r.artifactId, revision: entry.revision, version: r.version === 2 ? 2 : 1, location: r.location, issuedAt: r.issuedAt }); };
      }
      case 'key-register': {
        rule(ownerFingerprint, 'NO_TRUST_ANCHOR');
        rule(r.role === 'owner' || r.role === 'recovery' || r.role === 'root', 'KEY_ROLE');
        const key = newKey(r, entry);
        if (keys.size === 0) {
          // Bootstrap: the first key must be the pinned trust anchor, self-proved. It is either the
          // founder-held root (recommended: it then appoints the operational signer) or, as before, the owner.
          rule((r.role === 'owner' || r.role === 'root') && r.keyId === ownerFingerprint && r.authorization === null, 'ANCHOR_MISMATCH');
        } else if (r.role === 'owner') {
          // The first operational signer is appointed by the root or a recovery key; later changes use key-rotate.
          rule(!currentOwner, 'OWNER_CHANGE_REQUIRES_ROTATION');
          authorizer(r, entry, k => k.status === 'active' && recoveryClass(k));
        } else {
          rule(r.role === 'recovery', 'SINGLE_ROOT');
          // Recovery keys are registered by the root while one is active, otherwise by the active owner.
          authorizer(r, entry, k => k.status === 'active' && (activeRoot() ? k.role === 'root' : k.keyId === currentOwner));
          rule(activeRecoveryCount() < MAX_RECOVERY_KEYS, 'TOO_MANY_RECOVERY_KEYS');
        }
        return () => { keys.set(r.keyId, { keyId: r.keyId, role: r.role, key, status: 'active', registeredAt: entry.revision }); if (r.role === 'owner') currentOwner = r.keyId; };
      }
      case 'key-rotate': {
        rule(currentOwner && r.fromKeyId === currentOwner, 'ROTATE_FROM');
        rule(typeof r.reason === 'string' && r.reason.length > 0, 'ROTATE_REASON');
        const from = keys.get(r.fromKeyId);
        rule(from.status === 'active' || from.status === 'revoked', 'ROTATE_FROM');
        // Normal rotation is signed by the outgoing owner key; a lost or revoked owner key is replaced by a recovery key.
        authorizer(r, entry, k => k.status === 'active' && ((k.keyId === from.keyId && from.status === 'active') || recoveryClass(k)));
        const key = newKey(r, entry);
        return () => { if (from.status === 'active') { from.status = 'retired'; from.retiredAt = entry.revision; }
          keys.set(r.keyId, { keyId: r.keyId, role: 'owner', key, status: 'active', registeredAt: entry.revision }); currentOwner = r.keyId; };
      }
      case 'key-revoke': {
        const t = keys.get(r.keyId); rule(t, 'UNKNOWN_KEY'); rule(t.status !== 'revoked', 'ALREADY_REVOKED');
        rule(typeof r.reason === 'string' && r.reason.length > 0 && typeof r.compromised === 'boolean', 'REVOKE_FIELDS');
        rule(Number.isSafeInteger(r.effectiveRevision) && r.effectiveRevision >= 1 && r.effectiveRevision <= entry.revision, 'REVOKE_EFFECTIVE');
        rule(r.compromised || r.effectiveRevision === entry.revision, 'REVOKE_EFFECTIVE');
        // A key may revoke itself; the active owner or any active recovery key may revoke others.
        authorizer(r, entry, k => (k.keyId === t.keyId && k.status !== 'revoked') || (k.status === 'active' && (recoveryClass(k) || (k.keyId === currentOwner && !recoveryClass(t)))));
        return () => { t.status = 'revoked'; t.revokedAt = entry.revision; if (r.compromised) t.compromisedFrom = r.effectiveRevision; };
      }
    }
    throw new Error('KIND');
  }
  let opts = {};
  function apply(entry, applyOptions = {}) {
    rule(entry && KINDS.has(entry.kind) && entry.namespace === namespace, 'ENTRY');
    rule(entry.native === NATIVE_OF[entry.kind], 'NATIVE');
    const key = entry.record && entry.record.idempotencyKey;
    rule(typeof key === 'string' && key.length >= 8 && key.length <= 128, 'IDEMPOTENCY_KEY');
    const id = entryId(entry);
    if (idem.has(key)) { rule(idem.get(key) === id, 'IDEMPOTENCY_CONFLICT'); return { duplicate: true, id }; }
    rule(entry.revision === revision + 1 && entry.previous === previous, 'CONFLICT');
    for (const s of Object.values(entry.record)) if (typeof s === 'string' && entry.kind !== 'official-isbn') rule(!(/^97[89]\d{10}$/.test(s)), 'NATIVE_ENCODED_AS_ISBN');
    opts = applyOptions;
    try { validate(entry)(); } finally { opts = {}; }
    idem.set(key, id); journal.push({ ...entry, id }); revision = entry.revision; previous = id;
    return { duplicate: false, id };
  }
  // Build the next entry against the current head (optimistic concurrency).
  function propose(kind, record) {
    return { namespace, revision: revision + 1, previous, kind, native: NATIVE_OF[kind], record };
  }
  function nextWorkId(workKey, year) { const n = (seq.get(workKey + '/' + year) || 0) + 1; return { sequence: n, id: ['IP', workKey, year, String(n).padStart(4, '0')].join('-') }; }

  function receiptValid(x) {
    const k = keys.get(x.keyId);
    return !(k.compromisedFrom !== undefined && x.revision >= k.compromisedFrom);
  }
  function authority() {
    return { profile: AUTHORITY_PROFILE, namespace, trustAnchor: ownerFingerprint, currentOwner,
      keys: [...keys.values()].map(({ key, ...k }) => ({ ...k, publicKey: publicKeyPem(key) })) };
  }
  function receipts() { return receiptLog.map(x => ({ ...x, valid: receiptValid(x) })); }
  // Gateway admission: an artifact is admitted only if it is active, the delivered
  // bytes match its exact SHA-256 and length, and at least one receipt from a
  // non-compromised authority key exists for it.
  function admission(artifactId, data) {
    const reasons = [];
    const a = ids.get(artifactId);
    if (!a || a.type !== 'artifact') reasons.push('UNKNOWN_ARTIFACT');
    else {
      if (a.status !== 'active') reasons.push('ARTIFACT_' + a.status.toUpperCase());
      if (!digestMatches(a.record, data)) reasons.push('DIGEST_MISMATCH');
      if (!receiptLog.some(x => x.artifactId === artifactId && receiptValid(x))) reasons.push('NO_VALID_RECEIPT');
    }
    return { admit: reasons.length === 0, artifactId, reasons };
  }

  for (const e of entries) { const { id, ...rest } = e; const r = apply(rest); rule(r.id === id, 'JOURNAL_DIGEST'); }
  if (checkpoint) rule(journal.length >= checkpoint.revision && (checkpoint.revision === 0 ? ZERO : journal[checkpoint.revision - 1].id) === checkpoint.previous, 'CHECKPOINT_DIVERGENCE');

  return Object.freeze({
    namespace, ownerFingerprint, propose, apply, nextWorkId,
    head: () => ({ revision, previous }),
    get: id => { const x = ids.get(id); return x ? structuredClone(x) : undefined; },
    authority,
    receipts,
    verifyArtifactBytes: (artifactId, data) => { const a = ids.get(artifactId); return Boolean(a && a.type === 'artifact' && digestMatches(a.record, data)); },
    admission,
    entries: () => structuredClone(journal),
    exportJson: () => ({ profile: PROFILE, namespace, ownerFingerprint, head: { revision, previous }, entries: structuredClone(journal) }),
    exportCsv: () => ['identifier,type,status,sha256,successor'].concat([...ids].map(([k, v]) => [k, v.type, v.status, v.record.sha256 || '', v.successor || ''].join(','))).join('\n') + '\n',
    // Evidence event in the @aift/circle-core 0.1 shape, so a circle owner can witness an entry digest.
    circleEvidenceEvent: (circle, circleRevision, circlePrevious, entryDigest) => ({ circle, revision: circleRevision, previous: circlePrevious, kind: 'witness', evidence: entryDigest })
  });
}

// opts.trustAnchor: the out-of-band pinned anchor fingerprint. opts.adoptAnchor
// lets an ownerless journal that has no lifecycle entries yet take its first
// anchor (one-time bootstrap); the anchor is then written on the next save.
export function loadJournal(file, ownerPem, opts = {}) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  rule(data.profile === PROFILE, 'PROFILE');
  const reg = createRegistry(data.namespace, ownerPem, { entries: data.entries, checkpoint: opts.checkpoint, trustAnchor: opts.trustAnchor ?? null, leaseAuthority: opts.leaseAuthority ?? null });
  const adopting = opts.adoptAnchor === true && data.ownerFingerprint === null && opts.trustAnchor
    && !data.entries.some(e => e.kind.startsWith('key-') || e.kind === 'receipt');
  rule(adopting || reg.ownerFingerprint === data.ownerFingerprint, 'OWNER_FINGERPRINT');
  rule(reg.head().previous === data.head.previous && reg.head().revision === data.head.revision, 'HEAD');
  return reg;
}
export function saveJournal(file, reg) {
  const tmp = file + '.tmp-' + process.pid;
  writeFileSync(tmp, JSON.stringify(reg.exportJson(), null, 2) + '\n');
  renameSync(tmp, file);
}
export { existsSync };
