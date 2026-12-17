import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRegistry, signReceipt, isValidIsbn13, loadJournal, saveJournal, entryId, canonical, ZERO } from '../scripts/isbnative/registry.mjs';

const keys = () => generateKeyPairSync('ed25519');
const pem = k => k.publicKey.export({ type: 'spki', format: 'pem' });
const rights = { authorship: 'Test Author', copyrightHolder: null, publishingRights: 'pending', license: null };
let n = 0; const ik = () => 'idem-' + (++n) + '-' + randomBytes(4).toString('hex');
const sha = () => randomBytes(32).toString('hex');

function seed(reg) {
  const w = reg.nextWorkId('TESTWORK', 2026);
  reg.apply(reg.propose('work', { id: w.id, workKey: 'TESTWORK', year: 2026, sequence: w.sequence, title: 'T', rights, idempotencyKey: ik() }));
  reg.apply(reg.propose('edition', { id: w.id + '-E01', workId: w.id, number: 1, name: 'First', idempotencyKey: ik() }));
  reg.apply(reg.propose('manifestation', { id: w.id + '-E01-PDF', editionId: w.id + '-E01', format: 'PDF', idempotencyKey: ik() }));
  const d = sha();
  const aid = w.id + '-E01-PDF-A' + d.slice(0, 12).toUpperCase();
  reg.apply(reg.propose('artifact', { id: aid, manifestationId: w.id + '-E01-PDF', sha256: d, bytes: 10, provenance: { sourceCommit: 'abcdef1' }, idempotencyKey: ik() }));
  return { w, aid, d };
}

test('allocates unique hierarchical work, edition, format and artifact identifiers', () => {
  const k = keys(); const reg = createRegistry('IPTEST', pem(k));
  const { w, aid } = seed(reg);
  assert.equal(w.id, 'IP-TESTWORK-2026-0001');
  assert.equal(reg.get(aid).type, 'artifact');
  assert.equal(reg.nextWorkId('TESTWORK', 2026).id, 'IP-TESTWORK-2026-0002');
  assert.equal(reg.head().revision, 4);
});

test('concurrent allocation against the same head: exactly one wins, the other conflicts', () => {
  const reg = createRegistry('IPTEST', null);
  const w = reg.nextWorkId('RACE', 2026);
  const a = reg.propose('work', { id: w.id, workKey: 'RACE', year: 2026, sequence: w.sequence, title: 'A', rights, idempotencyKey: ik() });
  const b = reg.propose('work', { id: w.id, workKey: 'RACE', year: 2026, sequence: w.sequence, title: 'B', rights, idempotencyKey: ik() });
  reg.apply(a);
  assert.throws(() => reg.apply(b), /CONFLICT/);
  const b2 = reg.propose('work', { ...b.record });
  assert.throws(() => reg.apply(b2), /SEQUENCE|COLLISION/);
});

test('duplicate submission is idempotent; same key with different content is rejected', () => {
  const reg = createRegistry('IPTEST', null);
  const w = reg.nextWorkId('DUP', 2026); const key = ik();
  const e = reg.propose('work', { id: w.id, workKey: 'DUP', year: 2026, sequence: 1, title: 'X', rights, idempotencyKey: key });
  assert.equal(reg.apply(e).duplicate, false);
  assert.equal(reg.apply(e).duplicate, true);
  const e2 = { ...e, record: { ...e.record, title: 'Y' } };
  assert.throws(() => reg.apply(e2), /IDEMPOTENCY_CONFLICT/);
});

test('duplicate artifact fingerprint and identifier collision are rejected', () => {
  const reg = createRegistry('IPTEST', null); const { w, d } = seed(reg);
  const aid = w.id + '-E01-PDF-A' + d.slice(0, 12).toUpperCase();
  assert.throws(() => reg.apply(reg.propose('artifact', { id: aid, manifestationId: w.id + '-E01-PDF', sha256: d, bytes: 10, provenance: { sourceCommit: 'abcdef1' }, idempotencyKey: ik() })), /COLLISION|DUPLICATE_FINGERPRINT/);
});

test('official ISBN: invalid checksum and unverified assignment rejected; native IDs never encoded as ISBN', () => {
  const reg = createRegistry('IPTEST', null); const { w } = seed(reg);
  assert.equal(isValidIsbn13('9780306406157'), true);
  assert.equal(isValidIsbn13('9780306406158'), false);
  const m = w.id + '-E01-PDF';
  assert.throws(() => reg.apply(reg.propose('official-isbn', { manifestationId: m, isbn: '9780306406158', assignmentEvidence: { agency: 'x', reference: 'y' }, idempotencyKey: ik() })), /INVALID_ISBN/);
  assert.throws(() => reg.apply(reg.propose('official-isbn', { manifestationId: m, isbn: '9780306406157', idempotencyKey: ik() })), /UNVERIFIED_ISBN_ASSIGNMENT/);
  assert.throws(() => reg.apply(reg.propose('edition', { id: w.id + '-E02', workId: w.id, number: 2, name: '9780306406157', idempotencyKey: ik() })), /NATIVE_ENCODED_AS_ISBN/);
  reg.apply(reg.propose('official-isbn', { manifestationId: m, isbn: '9780306406157', assignmentEvidence: { agency: 'Test agency', reference: 'REF-1' }, idempotencyKey: ik() }));
  assert.equal(reg.get(m).isbn, '9780306406157');
});

test('records are immutable; supersession and withdrawal never reuse identifiers', () => {
  const reg = createRegistry('IPTEST', null); const { w } = seed(reg);
  reg.apply(reg.propose('edition', { id: w.id + '-E02', workId: w.id, number: 2, name: 'Second', idempotencyKey: ik() }));
  reg.apply(reg.propose('supersede', { supersededId: w.id + '-E01', successorId: w.id + '-E02', idempotencyKey: ik() }));
  assert.equal(reg.get(w.id + '-E01').status, 'superseded');
  assert.throws(() => reg.apply(reg.propose('supersede', { supersededId: w.id + '-E01', successorId: w.id + '-E02', idempotencyKey: ik() })), /ALREADY_INACTIVE/);
  reg.apply(reg.propose('withdraw', { targetId: w.id + '-E02', reason: 'test withdrawal', idempotencyKey: ik() }));
  assert.throws(() => reg.apply(reg.propose('edition', { id: w.id + '-E02', workId: w.id, number: 2, name: 'Reuse', idempotencyKey: ik() })), /SEQUENCE|COLLISION/);
  const got = reg.get(w.id); got.record.title = 'mutated';
  assert.equal(reg.get(w.id).record.title, 'T');
});

test('verified publication receipt: valid signature accepted; wrong key, wrong digest and replay rejected', () => {
  const k = keys(); const reg = createRegistry('IPTEST', pem(k)); const { aid, d } = seed(reg);
  const base = { namespace: 'IPTEST', artifactId: aid, sha256: d, location: 'https://example.org/a.pdf', issuedAt: 1765843200, nonce: randomBytes(16).toString('hex') };
  const good = signReceipt(base, k.privateKey);
  const forged = signReceipt({ ...base, nonce: randomBytes(16).toString('hex') }, keys().privateKey);
  assert.throws(() => reg.apply(reg.propose('receipt', { ...forged, idempotencyKey: ik() })), /RECEIPT_SIGNATURE/);
  const wrong = signReceipt({ ...base, sha256: sha(), nonce: randomBytes(16).toString('hex') }, k.privateKey);
  assert.throws(() => reg.apply(reg.propose('receipt', { ...wrong, idempotencyKey: ik() })), /RECEIPT_FINGERPRINT/);
  reg.apply(reg.propose('receipt', { ...good, idempotencyKey: ik() }));
  assert.throws(() => reg.apply(reg.propose('receipt', { ...good, idempotencyKey: ik() })), /RECEIPT_REPLAY/);
});

test('registry without an owner key cannot accept receipts', () => {
  const reg = createRegistry('IPTEST', null); const { aid, d } = seed(reg);
  const r = signReceipt({ namespace: 'IPTEST', artifactId: aid, sha256: d, location: 'https://x.org/a', issuedAt: 1, nonce: randomBytes(16).toString('hex') }, keys().privateKey);
  assert.throws(() => reg.apply(reg.propose('receipt', { ...r, idempotencyKey: ik() })), /NO_RECEIPT_AUTHORITY/);
});

test('recovery: journal round-trip, tamper detection and checkpoint divergence', () => {
  const k = keys(); const reg = createRegistry('IPTEST', pem(k)); seed(reg);
  const dir = mkdtempSync(join(tmpdir(), 'isbn-')); const f = join(dir, 'j.json');
  saveJournal(f, reg);
  const back = loadJournal(f, pem(k));
  assert.deepEqual(back.head(), reg.head());
  assert.equal(back.exportCsv(), reg.exportCsv());
  const data = JSON.parse(readFileSync(f, 'utf8'));
  data.entries[0].record.title = 'tampered'; writeFileSync(f, JSON.stringify(data));
  assert.throws(() => loadJournal(f, pem(k)), /JOURNAL_DIGEST/);
  saveJournal(f, reg);
  assert.throws(() => loadJournal(f, pem(k), { checkpoint: { revision: 2, previous: ZERO } }), /CHECKPOINT_DIVERGENCE/);
  assert.throws(() => loadJournal(f, pem(keys())), /OWNER_FINGERPRINT/);
});

test('unauthorized mutation: entries for another namespace or with a wrong Native label are rejected', () => {
  const reg = createRegistry('IPTEST', null); const w = reg.nextWorkId('X', 2026);
  const e = reg.propose('work', { id: w.id, workKey: 'X1', year: 2026, sequence: 1, title: 'x', rights, idempotencyKey: ik() });
  assert.throws(() => reg.apply({ ...e, namespace: 'OTHER' }), /ENTRY/);
  assert.throws(() => reg.apply({ ...e, native: 'Generation' }), /NATIVE/);
});

test('CircleUnchain evidence event matches the @aift/circle-core 0.1 evidence tuple rules', () => {
  const reg = createRegistry('IPTEST', null); seed(reg);
  const head = reg.head();
  const ev = reg.circleEvidenceEvent('infinitarian-press', 1, ZERO, head.previous);
  assert.deepEqual(Object.keys(ev), ['circle', 'revision', 'previous', 'kind', 'evidence']);
  assert.match(ev.circle, /^[a-z0-9][a-z0-9-]{0,62}$/);
  assert.match(ev.evidence, /^[0-9a-f]{64}$/);
  assert.equal(ev.kind, 'witness');
});

test('canonical encoding rejects floats and non-NFC strings', () => {
  assert.throws(() => canonical({ a: 1.5 }), /NON_INTEGER/);
  assert.throws(() => canonical({ a: 'e\u0301' }), /NON_NFC/);
  assert.equal(canonical({ b: 1, a: [true, null] }), '{"a":[true,null],"b":1}');
});
