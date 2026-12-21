// ISBNative signing authority: key custody lifecycle, receipt v2, replay and
// exact-digest checks, gateway admission and the independent verifier.
// Every key here is a disposable test key generated in memory or in a temp dir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRegistry, signReceipt, signLifecycle, keyFingerprint, loadJournal, saveJournal } from '../scripts/isbnative/registry.mjs';
import { verifyJournal } from '../scripts/isbnative/verify.mjs';
import { generate } from '../scripts/isbnative/keygen.mjs';
import { propose, signProposal, applyProposal } from '../scripts/isbnative/authority.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const kp = () => { const k = generateKeyPairSync('ed25519'); const pem = k.publicKey.export({ type: 'spki', format: 'pem' }); return { ...k, pem, id: keyFingerprint(pem) }; };
const rights = { authorship: 'Test Author', copyrightHolder: null, publishingRights: 'pending', license: null };
let n = 0; const ik = () => 'idem-' + (++n) + '-' + randomBytes(4).toString('hex');
const nonce = () => randomBytes(16).toString('hex');
const T = 1765843200;
const NOCI = { PATH: process.env.PATH };

function seed(reg, data = randomBytes(64)) {
  const w = reg.nextWorkId('TESTWORK', 2026);
  reg.apply(reg.propose('work', { id: w.id, workKey: 'TESTWORK', year: 2026, sequence: w.sequence, title: 'T', rights, idempotencyKey: ik() }));
  reg.apply(reg.propose('edition', { id: w.id + '-E01', workId: w.id, number: 1, name: 'First', idempotencyKey: ik() }));
  reg.apply(reg.propose('manifestation', { id: w.id + '-E01-PDF', editionId: w.id + '-E01', format: 'PDF', idempotencyKey: ik() }));
  const d = createHash('sha256').update(data).digest('hex');
  const aid = w.id + '-E01-PDF-A' + d.slice(0, 12).toUpperCase();
  reg.apply(reg.propose('artifact', { id: aid, manifestationId: w.id + '-E01-PDF', sha256: d, bytes: data.length, provenance: { sourceCommit: 'abcdef1' }, idempotencyKey: ik() }));
  return { aid, d, data };
}
const lifecycle = (reg, kind, record, signers) => {
  let e = reg.propose(kind, { ...record, idempotencyKey: ik() });
  for (const [k, as] of signers) e = signLifecycle(e, k.privateKey, as);
  return e;
};
const register = (reg, k, role, by) => reg.apply(lifecycle(reg, 'key-register',
  { keyId: k.id, publicKey: k.pem, role, authorization: by ? { keyId: by.id } : null }, by ? [[k, 'proof'], [by, 'authorization']] : [[k, 'proof']]));
const receipt = (reg, k, aid, d, bytes, extra = {}) => signReceipt({ version: 2, namespace: reg.namespace, keyId: k.id, artifactId: aid, sha256: d, bytes,
  location: 'https://example.org/a.pdf', issuedAt: T, nonce: nonce(), ...extra }, k.privateKey, reg.ownerFingerprint);
const addReceipt = (reg, r, opts) => reg.apply(reg.propose('receipt', { ...r, idempotencyKey: ik() }), opts);
const independent = (reg, anchor, extra) => verifyJournal(reg.exportJson(), { anchor, ...extra });

test('bootstrap: only the pinned trust anchor, self-proved, can become the first owner', () => {
  const owner = kp(), other = kp();
  const reg = createRegistry('IPTEST', null, { trustAnchor: owner.id }); seed(reg);
  assert.throws(() => register(reg, other, 'owner'), /ANCHOR_MISMATCH/);
  assert.throws(() => reg.apply(lifecycle(reg, 'key-register', { keyId: owner.id, publicKey: owner.pem, role: 'owner', authorization: null }, [[other, 'proof']])), /KEY_PROOF/);
  register(reg, owner, 'owner');
  assert.equal(reg.authority().currentOwner, owner.id);
  assert.throws(() => register(reg, other, 'owner', owner), /OWNER_CHANGE_REQUIRES_ROTATION/);
  const noAnchor = createRegistry('IPTEST', null);
  assert.throws(() => register(noAnchor, owner, 'owner'), /NO_TRUST_ANCHOR/);
});

test('receipt v2: exact digest and byte length, anchor and key binding, replay and freshness', () => {
  const owner = kp(); const reg = createRegistry('IPTEST', null, { trustAnchor: owner.id }); const { aid, d, data } = seed(reg);
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, d, data.length)), /NO_RECEIPT_AUTHORITY/);
  register(reg, owner, 'owner');
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, d, data.length + 1)), /RECEIPT_FINGERPRINT/);
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, 'f'.repeat(64), data.length)), /RECEIPT_FINGERPRINT/);
  // A receipt signed for a registry with another anchor does not verify here, even with the same namespace and key id claim.
  const tampered = { ...receipt(reg, owner, aid, d, data.length) }; tampered.location = 'https://evil.example/a.pdf';
  assert.throws(() => addReceipt(reg, tampered), /RECEIPT_SIGNATURE/);
  const foreign = signReceipt({ version: 2, namespace: 'IPTEST', keyId: owner.id, artifactId: aid, sha256: d, bytes: data.length, location: 'https://example.org/a.pdf', issuedAt: T, nonce: nonce() }, owner.privateKey, 'a'.repeat(64));
  assert.throws(() => addReceipt(reg, foreign), /RECEIPT_SIGNATURE/);
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, d, data.length), { now: T - 3600 }), /RECEIPT_FROM_FUTURE/);
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, d, data.length), { now: T + 31 * 86400 }), /RECEIPT_STALE/);
  const good = receipt(reg, owner, aid, d, data.length);
  addReceipt(reg, good, { now: T + 60 });
  assert.throws(() => addReceipt(reg, good), /RECEIPT_REPLAY/);
  const unversioned = signReceipt({ namespace: 'IPTEST', artifactId: aid, sha256: d, location: 'https://x.org/a', issuedAt: T, nonce: nonce() }, owner.privateKey);
  assert.throws(() => addReceipt(reg, unversioned), /RECEIPT_KEY_NOT_AUTHORIZED/);
  assert.equal(reg.receipts().filter(r => r.valid).length, 1);
  assert.equal(independent(reg, owner.id).ok, true);
});

test('rotation: the outgoing owner authorizes; the retired key can no longer sign receipts', () => {
  const k1 = kp(), k2 = kp(); const reg = createRegistry('IPTEST', null, { trustAnchor: k1.id }); const { aid, d, data } = seed(reg);
  register(reg, k1, 'owner');
  addReceipt(reg, receipt(reg, k1, aid, d, data.length));
  const rot = { fromKeyId: k1.id, keyId: k2.id, publicKey: k2.pem, reason: 'scheduled rotation', authorization: { keyId: k1.id } };
  assert.throws(() => reg.apply(lifecycle(reg, 'key-rotate', rot, [[k2, 'proof'], [k2, 'authorization']])), /AUTHORIZATION_SIGNATURE/);
  assert.throws(() => reg.apply(lifecycle(reg, 'key-rotate', rot, [[k1, 'authorization']])), /KEY_PROOF/);
  reg.apply(lifecycle(reg, 'key-rotate', rot, [[k2, 'proof'], [k1, 'authorization']]));
  const a = reg.authority();
  assert.equal(a.currentOwner, k2.id); assert.equal(a.trustAnchor, k1.id);
  assert.equal(a.keys.find(k => k.keyId === k1.id).status, 'retired');
  assert.throws(() => addReceipt(reg, receipt(reg, k1, aid, d, data.length)), /RECEIPT_KEY_NOT_AUTHORIZED/);
  addReceipt(reg, receipt(reg, k2, aid, d, data.length));
  assert.equal(reg.receipts().every(r => r.valid), true, 'receipts from a retired (not compromised) key stay valid');
  assert.throws(() => register(reg, k1, 'recovery', k2), /KEY_REUSE/);
  const v = independent(reg, k1.id); assert.equal(v.ok, true); assert.equal(v.currentOwner, k2.id);
});

test('recovery: a lost or compromised owner key is revoked and replaced through a recovery key; its receipts are invalidated', () => {
  const owner = kp(), rec = kp(), next = kp(), rogue = kp();
  const reg = createRegistry('IPTEST', null, { trustAnchor: owner.id }); const { aid, d, data } = seed(reg);
  register(reg, owner, 'owner');
  assert.throws(() => register(reg, rec, 'recovery', rogue), /UNAUTHORIZED_KEY/);
  register(reg, rec, 'recovery', owner);
  addReceipt(reg, receipt(reg, owner, aid, d, data.length));
  const compromisedAt = reg.head().revision + 1;
  addReceipt(reg, receipt(reg, owner, aid, d, data.length));     // signed by an attacker holding the stolen key
  reg.apply(lifecycle(reg, 'key-revoke', { keyId: owner.id, reason: 'owner key exposed', compromised: true, effectiveRevision: compromisedAt, authorization: { keyId: rec.id } }, [[rec, 'authorization']]));
  assert.throws(() => addReceipt(reg, receipt(reg, owner, aid, d, data.length)), /RECEIPT_KEY_NOT_AUTHORIZED/);
  assert.deepEqual(reg.receipts().map(r => r.valid), [true, false]);
  assert.deepEqual(reg.admission(aid, data).reasons, []);         // the earlier receipt still admits the exact bytes
  // The revoked owner cannot rotate itself out; the recovery key can.
  const rot = { fromKeyId: owner.id, keyId: next.id, publicKey: next.pem, reason: 'recovery after compromise', authorization: { keyId: owner.id } };
  assert.throws(() => reg.apply(lifecycle(reg, 'key-rotate', rot, [[next, 'proof'], [owner, 'authorization']])), /UNAUTHORIZED_KEY/);
  reg.apply(lifecycle(reg, 'key-rotate', { ...rot, authorization: { keyId: rec.id } }, [[next, 'proof'], [rec, 'authorization']]));
  assert.equal(reg.authority().currentOwner, next.id);
  addReceipt(reg, receipt(reg, next, aid, d, data.length));
  const v = independent(reg, owner.id);
  assert.equal(v.ok, true); assert.deepEqual(v.receipts.map(r => r.valid), [true, false, true]);
  assert.equal(v.keys.find(k => k.keyId === owner.id).status, 'revoked');
});

test('lifecycle signatures are bound to the journal position: no replay into another revision or journal', () => {
  const owner = kp(), rec = kp();
  const a = createRegistry('IPTEST', null, { trustAnchor: owner.id }); seed(a);
  const b = createRegistry('IPTEST', null, { trustAnchor: owner.id }); seed(b); seed(b);
  const boot = lifecycle(a, 'key-register', { keyId: owner.id, publicKey: owner.pem, role: 'owner', authorization: null }, [[owner, 'proof']]);
  assert.throws(() => b.apply({ ...boot }), /CONFLICT/);
  assert.throws(() => b.apply({ ...boot, revision: b.head().revision + 1, previous: b.head().previous }), /KEY_PROOF/);
  a.apply(boot);
  const later = lifecycle(a, 'key-register', { keyId: rec.id, publicKey: rec.pem, role: 'recovery', authorization: { keyId: owner.id } }, [[rec, 'proof'], [owner, 'authorization']]);
  seed(a);   // head moves on
  assert.throws(() => a.apply(later), /CONFLICT/);
  assert.throws(() => a.apply({ ...later, revision: a.head().revision + 1, previous: a.head().previous }), /KEY_PROOF|AUTHORIZATION_SIGNATURE/);
});

test('gateway admission requires the exact bytes, an active artifact and a valid receipt', () => {
  const owner = kp(); const reg = createRegistry('IPTEST', null, { trustAnchor: owner.id }); const { aid, d, data } = seed(reg);
  register(reg, owner, 'owner');
  assert.deepEqual(reg.admission(aid, data).reasons, ['NO_VALID_RECEIPT']);
  addReceipt(reg, receipt(reg, owner, aid, d, data.length));
  assert.equal(reg.admission(aid, data).admit, true);
  const altered = Buffer.from(data); altered[0] ^= 1;
  assert.deepEqual(reg.admission(aid, altered).reasons, ['DIGEST_MISMATCH']);
  assert.deepEqual(reg.admission(aid, Buffer.concat([data, Buffer.from([0])])).reasons, ['DIGEST_MISMATCH']);
  assert.deepEqual(reg.admission('IP-NOPE', data).reasons, ['UNKNOWN_ARTIFACT']);
  reg.apply(reg.propose('withdraw', { targetId: aid, reason: 'test', idempotencyKey: ik() }));
  assert.deepEqual(reg.admission(aid, data).reasons, ['ARTIFACT_WITHDRAWN']);
});

test('independent verifier detects tampering the writer would also reject', () => {
  const owner = kp(), rec = kp(); const reg = createRegistry('IPTEST', null, { trustAnchor: owner.id }); const { aid, d, data } = seed(reg);
  register(reg, owner, 'owner'); register(reg, rec, 'recovery', owner);
  addReceipt(reg, receipt(reg, owner, aid, d, data.length));
  const clean = reg.exportJson();
  assert.equal(verifyJournal(clean, { anchor: owner.id }).ok, true);
  assert.deepEqual(verifyJournal(clean, { anchor: rec.id }).errors.slice(0, 1), ['ANCHOR_MISMATCH']);
  const t1 = structuredClone(clean); t1.entries.at(-1).record.location = 'https://evil.example/x';
  assert.equal(verifyJournal(t1, { anchor: owner.id }).ok, false);
  const t2 = structuredClone(clean); t2.entries.splice(4, 1);
  assert.equal(verifyJournal(t2, { anchor: owner.id }).ok, false);
  const t3 = structuredClone(clean); t3.entries[5].record.proof = t3.entries[4].record.proof;
  assert.equal(verifyJournal(t3, { anchor: owner.id }).ok, false);
  assert.equal(verifyJournal(clean, { anchor: owner.id, artifactId: aid, file: null }).admission.admit, false);
});

test('legacy static owner key and v1 receipts still verify, with and without the independent verifier', () => {
  const k = kp(); const reg = createRegistry('IPTEST', k.pem); const { aid, d } = seed(reg);
  const r = signReceipt({ namespace: 'IPTEST', artifactId: aid, sha256: d, location: 'https://example.org/a.pdf', issuedAt: T, nonce: nonce() }, k.privateKey);
  reg.apply(reg.propose('receipt', { ...r, idempotencyKey: ik() }));
  assert.equal(verifyJournal(reg.exportJson(), { anchor: k.id, ownerKeyPem: k.pem }).ok, true);
  assert.equal(verifyJournal(reg.exportJson(), { anchor: k.id }).ok, false, 'without the legacy public key a v1 receipt cannot be checked');
});

test('the provisional Aetherion journal is unchanged and can adopt an anchor once, without rewriting its history', () => {
  const src = join(ROOT, 'books/aetherion-collected-edition/isbnative/registry.journal.json');
  const before = JSON.parse(readFileSync(src, 'utf8'));
  assert.equal(before.ownerFingerprint, null);
  assert.equal(verifyJournal(before, { provisional: true }).ok, true);
  const dir = mkdtempSync(join(tmpdir(), 'isbn-adopt-')); const f = join(dir, 'j.json'); copyFileSync(src, f);
  const owner = kp();
  assert.throws(() => loadJournal(f, null, { trustAnchor: owner.id }), /OWNER_FINGERPRINT/);
  const reg = loadJournal(f, null, { trustAnchor: owner.id, adoptAnchor: true });
  register(reg, owner, 'owner'); saveJournal(f, reg);
  const after = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual(after.entries.slice(0, before.entries.length), before.entries);
  assert.equal(verifyJournal(after, { anchor: owner.id }).ok, true);
  assert.throws(() => loadJournal(f, null, { trustAnchor: kp().id, adoptAnchor: true }), /OWNER_FINGERPRINT|ANCHOR_MISMATCH/, 'adoption is one-time');
});

test('custody CLI flow with disposable keys: propose online, sign offline, apply, verify', () => {
  const work = mkdtempSync(join(tmpdir(), 'isbn-cli-')); const keys = join(work, 'keys'); const f = join(work, 'journal.json');
  const owner = generate({ out: keys, role: 'owner', disposable: true });
  const rec = generate({ out: keys, role: 'recovery', disposable: true });
  const reg = createRegistry('IPTEST', null, { trustAnchor: owner.keyId }); const { aid, data } = seed(reg); saveJournal(f, reg);
  const P = join(work, 'p.json'); const step = (p, signs) => { let x = p; for (const [k, as] of signs) x = signProposal(x, k, as, { env: NOCI }); return applyProposal({ journal: f, anchor: owner.keyId, proposal: x, now: x.entry.record.issuedAt ?? 0 }); };
  step(propose({ journal: f, anchor: owner.keyId, kind: 'key-register', publicKey: owner.publicKeyPath, role: 'owner' }), [[owner.privateKeyPath, 'proof']]);
  const recP = propose({ journal: f, anchor: owner.keyId, kind: 'key-register', publicKey: rec.publicKeyPath, role: 'recovery' });
  assert.throws(() => signProposal(recP, owner.privateKeyPath, 'proof', { env: NOCI }), /WRONG_KEY_FOR_ROLE/);
  step(recP, [[rec.privateKeyPath, 'proof'], [owner.privateKeyPath, 'authorization']]);
  const rp = propose({ journal: f, anchor: owner.keyId, kind: 'receipt', artifact: aid, location: 'https://aifreedomtrust.com/books/test.pdf' });
  writeFileSync(P, JSON.stringify(rp));
  step(JSON.parse(readFileSync(P, 'utf8')), [[owner.privateKeyPath, 'receipt']]);
  const artifactFile = join(work, 'a.pdf'); writeFileSync(artifactFile, data);
  const out = execFileSync(process.execPath, [join(ROOT, 'scripts/isbnative/verify.mjs'), '--journal', f, '--anchor', owner.keyId, '--artifact', aid, '--file', artifactFile], { encoding: 'utf8' });
  const report = JSON.parse(out);
  assert.equal(report.ok, true); assert.equal(report.admission.admit, true); assert.equal(report.keys.length, 2);
  assert.doesNotMatch(readFileSync(f, 'utf8'), /PRIVATE KEY/);
});

test('custody guards: real keys refuse CI runners, git work trees, missing passphrases and loose permissions', () => {
  const work = mkdtempSync(join(tmpdir(), 'isbn-guard-'));
  assert.throws(() => generate({ out: join(ROOT, 'tmp-keys'), role: 'owner', disposable: true }), /KEY_IN_GIT_TREE/);
  assert.throws(() => generate({ out: join(work, 'a'), role: 'owner', env: { CI: 'true', ISBNATIVE_KEY_PASSPHRASE: 'x'.repeat(20) } }), /REAL_KEY_ON_CI/);
  assert.throws(() => generate({ out: join(work, 'b'), role: 'owner', env: {} }), /PASSPHRASE_REQUIRED/);
  const pass = join(work, 'pass.txt'); writeFileSync(pass, 'correct horse battery staple\n', { mode: 0o600 });
  const real = generate({ out: join(work, 'c'), role: 'owner', passphraseFile: pass, env: {} });
  assert.match(readFileSync(real.privateKeyPath, 'utf8'), /ENCRYPTED PRIVATE KEY/);
  const reg = createRegistry('IPTEST', null, { trustAnchor: real.keyId }); seed(reg); const f = join(work, 'j.json'); saveJournal(f, reg);
  const p = propose({ journal: f, anchor: real.keyId, kind: 'key-register', publicKey: real.publicKeyPath, role: 'owner' });
  assert.throws(() => signProposal(p, real.privateKeyPath, 'proof', { env: { CI: 'true' } }), /REAL_KEY_ON_CI/);
  assert.throws(() => signProposal(p, real.privateKeyPath, 'proof', { env: {} }), /PASSPHRASE_REQUIRED/);
  chmodSync(real.privateKeyPath, 0o644);
  assert.throws(() => signProposal(p, real.privateKeyPath, 'proof', { passphraseFile: pass, env: {} }), /KEY_PERMISSIONS/);
  chmodSync(real.privateKeyPath, 0o600);
  const signed = signProposal(p, real.privateKeyPath, 'proof', { passphraseFile: pass, env: {} });
  applyProposal({ journal: f, anchor: real.keyId, proposal: signed });
  assert.equal(loadJournal(f, null, { trustAnchor: real.keyId }).authority().currentOwner, real.keyId);
});

test('secret guard: no private key material is tracked in the repository', () => {
  let files;
  try { files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean); }
  catch { return; }   // not a git checkout (e.g. a source tarball)
  const hits = [];
  for (const p of files) {
    if (/\.(png|jpe?g|gif|pdf|woff2?|ttf|otf|ico|zip|gz)$/i.test(p)) continue;
    let s; try { s = readFileSync(join(ROOT, p), 'utf8'); } catch { continue; }
    if (/-----BEGIN (ENCRYPTED |RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(s) && p !== 'tests/isbnative-authority.test.mjs') hits.push(p);
  }
  assert.deepEqual(hits, []);
});

// ---------------------------------------------------------------------------
// Founder decision (Dec 19): the signing authority belongs to the Federation
// through FIAM and Monolithic0de under founder stewardship; no AI agent holds the
// private signing key; scoped signing, rotation, revocation and signed audit
// receipts; only the public trust root is committed.
const FIX = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/monolithic0de-authorization.json'), 'utf8'));
const LEASE = { issuerPublicKeys: [FIX.issuerPublicKey], scope: FIX.scope, operation: 'isbnative:sign-receipt' };
const IN_LEASE = Date.parse('2026-12-21T09:05:00Z') / 1000;

test('founder root as trust anchor: appoints, rotates and revokes the Federation signer; the signer cannot act above its role', () => {
  const root = kp(), signer = kp(), next = kp(), rec = kp(), extra = kp();
  const reg = createRegistry('IPTEST', null, { trustAnchor: root.id }); const { aid, d, data } = seed(reg);
  register(reg, root, 'root');
  assert.equal(reg.authority().currentOwner, null);
  assert.throws(() => addReceipt(reg, receipt(reg, root, aid, d, data.length)), /NO_RECEIPT_AUTHORITY/, 'the root never signs receipts');
  assert.throws(() => register(reg, signer, 'owner', signer), /UNAUTHORIZED_KEY/);
  register(reg, signer, 'owner', root);
  assert.throws(() => register(reg, extra, 'root', root), /SINGLE_ROOT/);
  assert.throws(() => register(reg, rec, 'recovery', signer), /UNAUTHORIZED_KEY/, 'with a root active, only the root adds recovery keys');
  register(reg, rec, 'recovery', root);
  assert.throws(() => reg.apply(lifecycle(reg, 'key-revoke', { keyId: root.id, reason: 'x', compromised: false, effectiveRevision: reg.head().revision + 1, authorization: { keyId: signer.id } }, [[signer, 'authorization']])), /UNAUTHORIZED_KEY/);
  addReceipt(reg, receipt(reg, signer, aid, d, data.length));
  reg.apply(lifecycle(reg, 'key-revoke', { keyId: signer.id, reason: 'signer host compromised', compromised: true, effectiveRevision: reg.head().revision, authorization: { keyId: root.id } }, [[root, 'authorization']]));
  reg.apply(lifecycle(reg, 'key-rotate', { fromKeyId: signer.id, keyId: next.id, publicKey: next.pem, reason: 'new signer', authorization: { keyId: root.id } }, [[next, 'proof'], [root, 'authorization']]));
  addReceipt(reg, receipt(reg, next, aid, d, data.length));
  assert.deepEqual(reg.receipts().map(r => r.valid), [false, true]);
  const v = independent(reg, root.id);
  assert.equal(v.ok, true); assert.deepEqual(v.receipts.map(r => r.valid), [false, true]); assert.equal(v.currentOwner, next.id);
});

test('scoped signing: each receipt needs a real Monolithic0de lease authorization for that exact artifact digest', () => {
  const root = kp(), signer = kp();
  const reg = createRegistry('IPTEST', null, { trustAnchor: root.id, leaseAuthority: LEASE });
  const { aid, d, data } = seed(reg, Buffer.from(FIX.artifactData, 'utf8'));
  assert.equal(d, FIX.artifactSha256);
  register(reg, root, 'root'); register(reg, signer, 'owner', root);
  const at = { issuedAt: IN_LEASE };
  assert.throws(() => addReceipt(reg, receipt(reg, signer, aid, d, data.length, at)), /LEASE_AUTHORIZATION_REQUIRED/);
  assert.throws(() => addReceipt(reg, receipt(reg, signer, aid, d, data.length, { ...at, authorization: FIX.receipts.wrongOperation })), /LEASE_SCOPE/);
  assert.throws(() => addReceipt(reg, receipt(reg, signer, aid, d, data.length, { ...at, authorization: { ...FIX.receipts.good, fencing: 2 } })), /LEASE_SIGNATURE/);
  assert.throws(() => addReceipt(reg, receipt(reg, signer, aid, d, data.length, { issuedAt: IN_LEASE + 900, authorization: FIX.receipts.good })), /LEASE_WINDOW/);
  const good = receipt(reg, signer, aid, d, data.length, { ...at, authorization: FIX.receipts.good });
  addReceipt(reg, good);
  assert.throws(() => addReceipt(reg, receipt(reg, signer, aid, d, data.length, { ...at, authorization: FIX.receipts.good })), /LEASE_AUTHORIZATION_REPLAY/);
  // Another artifact cannot borrow this lease: the lease revision is the first artifact's exact digest.
  const other = seed(reg);
  assert.throws(() => addReceipt(reg, receipt(reg, signer, other.aid, other.d, other.data.length, { ...at, authorization: FIX.receipts.good })), /LEASE_REVISION/);
  // Swapping the attached authorization after signing breaks the receipt signature.
  const v = verifyJournal(reg.exportJson(), { anchor: root.id, leaseAuthority: LEASE });
  assert.equal(v.ok, true); assert.equal(v.receipts.length, 1);
  const t = structuredClone(reg.exportJson()); t.entries.at(-1).record.authorization = FIX.receipts.wrongOperation;
  assert.equal(verifyJournal(t, { anchor: root.id, leaseAuthority: LEASE }).ok, false);
  assert.equal(reg.admission(aid, data).admit, true);
});
