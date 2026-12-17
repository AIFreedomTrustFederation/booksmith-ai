// ISBNative(TM) native publication identifier registry -- reference implementation 0.1
// Infinitarian Press / BookForge profile of Booksmith AI.
//
// An append-only, hash-chained journal of immutable publication records. It
// allocates unique work, edition, manifestation (format) and artifact
// identifiers, binds provenance, rights and SHA-256 integrity fingerprints,
// records supersession and withdrawal without identifier reuse, and verifies
// owner-signed publication receipts (Ed25519 via node:crypto).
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
const KINDS = new Set(['work', 'edition', 'manifestation', 'artifact', 'supersede', 'withdraw', 'official-isbn', 'receipt']);
// Biozoegraphic Native vocabulary (Flight Paper, Second Genesis) used as labels only.
export const NATIVE_OF = Object.freeze({ work: 'Genesis', edition: 'Emergence', manifestation: 'Emergence', artifact: 'Witness',
  supersede: 'Restoration', withdraw: 'Restoration', 'official-isbn': 'Witness', receipt: 'Witness' });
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
export function signReceipt(fields, privateKey) {
  const sig = sign(null, receiptBytes(fields), privateKey).toString('base64url');
  return { ...fields, signature: sig };
}

export function createRegistry(namespace, ownerPublicKeyPem, { entries = [], checkpoint } = {}) {
  rule(typeof namespace === 'string' && NS.test(namespace), 'NAMESPACE');
  // A registry without an owner key can allocate provisional identifiers but cannot accept receipts.
  const owner = ownerPublicKeyPem ? createPublicKey(ownerPublicKeyPem) : null;
  rule(!owner || owner.asymmetricKeyType === 'ed25519', 'KEY_TYPE');
  const ownerFingerprint = owner ? sha256(owner.export({ type: 'spki', format: 'der' })) : null;
  const journal = [];
  const ids = new Map();          // identifier -> {type, record, status}
  const seq = new Map();          // workKey/year -> last sequence
  const idem = new Map();         // idempotency key -> entry id
  const receiptNonces = new Set();
  let revision = 0, previous = ZERO;

  function need(id, type) { const x = ids.get(id); rule(x && x.type === type, 'UNKNOWN_' + type.toUpperCase()); return x; }
  function validate(kind, r) {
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
        rule(owner, 'NO_RECEIPT_AUTHORITY');
        const a = need(r.artifactId, 'artifact'); rule(a.status === 'active', 'ARTIFACT_INACTIVE');
        rule(r.namespace === namespace && r.sha256 === a.record.sha256, 'RECEIPT_FINGERPRINT');
        rule(typeof r.location === 'string' && /^https:\/\//.test(r.location) && Number.isSafeInteger(r.issuedAt) && /^[0-9a-f]{32}$/.test(r.nonce), 'RECEIPT_FIELDS');
        rule(!receiptNonces.has(r.nonce), 'RECEIPT_REPLAY');
        const raw = Buffer.from(r.signature || '', 'base64url');
        rule(raw.length === 64 && verify(null, receiptBytes(r), owner, raw), 'RECEIPT_SIGNATURE');
        return () => { receiptNonces.add(r.nonce); a.receipts.push(r.nonce); };
      }
    }
    throw new Error('KIND');
  }
  function apply(entry) {
    rule(entry && KINDS.has(entry.kind) && entry.namespace === namespace, 'ENTRY');
    rule(entry.native === NATIVE_OF[entry.kind], 'NATIVE');
    const key = entry.record && entry.record.idempotencyKey;
    rule(typeof key === 'string' && key.length >= 8 && key.length <= 128, 'IDEMPOTENCY_KEY');
    const id = entryId(entry);
    if (idem.has(key)) { rule(idem.get(key) === id, 'IDEMPOTENCY_CONFLICT'); return { duplicate: true, id }; }
    rule(entry.revision === revision + 1 && entry.previous === previous, 'CONFLICT');
    for (const s of Object.values(entry.record)) if (typeof s === 'string' && entry.kind !== 'official-isbn') rule(!(/^97[89]\d{10}$/.test(s)), 'NATIVE_ENCODED_AS_ISBN');
    const commit = validate(entry.kind, entry.record);
    commit();
    idem.set(key, id); journal.push({ ...entry, id }); revision = entry.revision; previous = id;
    return { duplicate: false, id };
  }
  // Build the next entry against the current head (optimistic concurrency).
  function propose(kind, record) {
    return { namespace, revision: revision + 1, previous, kind, native: NATIVE_OF[kind], record };
  }
  function nextWorkId(workKey, year) { const n = (seq.get(workKey + '/' + year) || 0) + 1; return { sequence: n, id: ['IP', workKey, year, String(n).padStart(4, '0')].join('-') }; }

  for (const e of entries) { const { id, ...rest } = e; const r = apply(rest); rule(r.id === id, 'JOURNAL_DIGEST'); }
  if (checkpoint) rule(journal.length >= checkpoint.revision && (checkpoint.revision === 0 ? ZERO : journal[checkpoint.revision - 1].id) === checkpoint.previous, 'CHECKPOINT_DIVERGENCE');

  return Object.freeze({
    namespace, ownerFingerprint, propose, apply, nextWorkId,
    head: () => ({ revision, previous }),
    get: id => { const x = ids.get(id); return x ? structuredClone(x) : undefined; },
    entries: () => structuredClone(journal),
    exportJson: () => ({ profile: PROFILE, namespace, ownerFingerprint, head: { revision, previous }, entries: structuredClone(journal) }),
    exportCsv: () => ['identifier,type,status,sha256,successor'].concat([...ids].map(([k, v]) => [k, v.type, v.status, v.record.sha256 || '', v.successor || ''].join(','))).join('\n') + '\n',
    // Evidence event in the @aift/circle-core 0.1 shape, so a circle owner can witness an entry digest.
    circleEvidenceEvent: (circle, circleRevision, circlePrevious, entryDigest) => ({ circle, revision: circleRevision, previous: circlePrevious, kind: 'witness', evidence: entryDigest })
  });
}

export function loadJournal(file, ownerPem, opts = {}) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  rule(data.profile === PROFILE, 'PROFILE');
  const reg = createRegistry(data.namespace, ownerPem, { entries: data.entries, checkpoint: opts.checkpoint });
  rule(reg.ownerFingerprint === data.ownerFingerprint, 'OWNER_FINGERPRINT');
  rule(reg.head().previous === data.head.previous && reg.head().revision === data.head.revision, 'HEAD');
  return reg;
}
export function saveJournal(file, reg) {
  const tmp = file + '.tmp-' + process.pid;
  writeFileSync(tmp, JSON.stringify(reg.exportJson(), null, 2) + '\n');
  renameSync(tmp, file);
}
export { existsSync };
