#!/usr/bin/env node
// Independent ISBNative journal, authority and receipt verifier.
//
// Deliberately does NOT import scripts/isbnative/registry.mjs: it re-derives the
// entry hash chain, the key history and every signature from the published
// formats (aift.isbnative.registry.v1, aift.isbnative.authority.v1, receipt v1/v2)
// so that a defect in the writer is not silently shared by the checker.
// It needs only public material: the journal, the trust-anchor fingerprint pinned
// out of band, and optionally the delivered artifact file.
//
// Usage:
//   node scripts/isbnative/verify.mjs --journal FILE (--anchor HEX64 | --provisional) [--owner-key PEM_FILE]
//        [--lease-authority FILE]      # pinned Monolithic0de issuer keys, scope and operation (JSON)
//        [--artifact ID --file PATH]   # gateway admission: exact digest + valid receipt
// Exit code 0 when the journal verifies (and, with --artifact, the artifact is admitted).
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const hex = b => createHash('sha256').update(b).digest('hex');
const H64 = /^[0-9a-f]{64}$/;
function canon(v) {
  if (v === null || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'number') { if (!Number.isSafeInteger(v)) throw new Error('NON_INTEGER'); return String(v); }
  if (typeof v === 'string') { if (v !== v.normalize('NFC')) throw new Error('NON_NFC'); return JSON.stringify(v); }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
const fp = key => hex(key.export({ type: 'spki', format: 'der' }));
const sigOk = (msg, key, b64) => { const raw = Buffer.from(typeof b64 === 'string' ? b64 : '', 'base64url'); return raw.length === 64 && verify(null, Buffer.from(msg, 'utf8'), key, raw); };
// Independent re-implementation of Go encoding/json for Monolithic0de's ULP-002 Receipt.
const ULP = ['protocol', 'type', 'subject', '?principal', '?scope', '?revision', '?fencing', '?operations', '?operation', '?delegationId',
  '?state', '?digest', 'issuedAt', '?expiresAt', 'auditSeq', 'auditHash', 'issuer', '?signature', '?resourceId', '?resourceRevision', '?epoch'];
const gq = v => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function ulpJson(r, withSig) {
  const out = [];
  for (const f of ULP) {
    const k = f.replace('?', ''); const v = r[k];
    if (k === 'signature' && !withSig) continue;
    if (f.startsWith('?') && (v === undefined || v === null || v === '' || v === 0 || (Array.isArray(v) && !v.length))) continue;
    out.push(JSON.stringify(k) + ':' + (Array.isArray(v) ? '[' + v.map(gq).join(',') + ']' : gq(v)));
  }
  return '{' + out.join(',') + '}';
}
function leaseCheck(auth, la, sha, issuedAt) {
  if (!auth) return 'LEASE_AUTHORIZATION_REQUIRED';
  const keys = (la.issuerPublicKeys || []).map(b => { const raw = Buffer.from(b, 'base64');
    return { id: 'ed25519:' + hex(raw).slice(0, 16), key: createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' }) }; });
  const k = keys.find(x => x.id === auth.issuer); if (!k) return 'LEASE_ISSUER_UNKNOWN';
  const sig = Buffer.from(String(auth.signature || ''), 'base64');
  if (sig.length !== 64 || !verify(null, Buffer.from('AIFT-ULP-002-RECEIPT\n' + ulpJson(auth, false), 'utf8'), k.key, sig)) return 'LEASE_SIGNATURE';
  if (auth.type !== 'authorization' || auth.state !== 'active' || auth.operation !== la.operation || auth.scope !== la.scope || auth.revision !== 'sha256:' + sha) return 'LEASE_SCOPE';
  if (issuedAt * 1000 < Date.parse(auth.issuedAt) - 300000 || issuedAt * 1000 > Date.parse(auth.expiresAt)) return 'LEASE_WINDOW';
  return null;
}

function lifecycleMessage(ns, e) {
  const { proof, authorization, ...rest } = e.record;
  if (authorization) rest.authorization = { keyId: authorization.keyId };
  return JSON.stringify(['aift.isbnative.authority.v1', ns, e.revision, e.previous, e.kind, canon(rest)]);
}

export function verifyJournal(data, { anchor = null, provisional = false, ownerKeyPem = null, artifactId = null, file = null, leaseAuthority = null } = {}) {
  const errors = [];
  const fail = (code, at) => errors.push(at === undefined ? code : code + '@' + at);
  if (data.profile !== 'aift.isbnative.registry.v1') fail('PROFILE');
  const ns = data.namespace;
  if (provisional) { if (data.ownerFingerprint !== null) fail('NOT_PROVISIONAL'); }
  else if (!H64.test(anchor || '') || data.ownerFingerprint !== anchor) fail('ANCHOR_MISMATCH');

  const keys = new Map(); let owner = null;
  if (ownerKeyPem) {
    const k = createPublicKey(ownerKeyPem);
    if (fp(k) !== anchor) fail('OWNER_KEY_NOT_ANCHOR'); else { keys.set(anchor, { key: k, role: 'owner', status: 'active', legacy: true }); owner = anchor; }
  }
  const artifacts = new Map(); const nonces = new Set(); const receipts = []; const leases = new Set();
  const recoveryClass = k => k.role === 'recovery' || k.role === 'root';
  const activeRoot = () => [...keys.values()].some(k => k.role === 'root' && k.status === 'active');
  let prev = '0'.repeat(64);
  (data.entries || []).forEach((e, i) => {
    const rev = i + 1;
    if (e.namespace !== ns || e.revision !== rev || e.previous !== prev) fail('CHAIN', rev);
    let id; try { id = hex(Buffer.from(JSON.stringify(['aift.isbnative.registry.v1', e.namespace, e.revision, e.previous, e.kind, canon(e.record)]), 'utf8')); } catch (x) { fail('ENCODING', rev); }
    if (id !== e.id) fail('ENTRY_DIGEST', rev);
    prev = e.id;
    const r = e.record || {};
    const authBy = allowed => { const a = r.authorization; const k = a && keys.get(a.keyId); if (!k || !allowed(a.keyId, k) || !sigOk(lifecycleMessage(ns, e), k.key, a.signature)) fail('AUTHORIZATION', rev); };
    const proveNew = () => { let k; try { k = createPublicKey(r.publicKey); } catch { fail('PUBLIC_KEY', rev); return null; }
      if (k.asymmetricKeyType !== 'ed25519' || fp(k) !== r.keyId || keys.has(r.keyId)) { fail('KEY_IDENTITY', rev); return null; }
      if (!sigOk(lifecycleMessage(ns, e), k, r.proof)) { fail('KEY_PROOF', rev); return null; }
      return k; };
    switch (e.kind) {
      case 'artifact': artifacts.set(r.id, { sha256: r.sha256, bytes: r.bytes, status: 'active' }); break;
      case 'supersede': if (artifacts.has(r.supersededId)) artifacts.get(r.supersededId).status = 'superseded'; break;
      case 'withdraw': if (artifacts.has(r.targetId)) artifacts.get(r.targetId).status = 'withdrawn'; break;
      case 'key-register': {
        if (keys.size === 0) { if (!['owner', 'root'].includes(r.role) || r.keyId !== anchor || r.authorization !== null) fail('BOOTSTRAP', rev); }
        else if (r.role === 'owner') { if (owner) fail('KEY_ROLE', rev); authBy((kid, k) => k.status === 'active' && recoveryClass(k)); }
        else if (r.role === 'recovery') authBy((kid, k) => k.status === 'active' && (activeRoot() ? k.role === 'root' : kid === owner));
        else fail('KEY_ROLE', rev);
        const k = proveNew(); if (k) { keys.set(r.keyId, { key: k, role: r.role, status: 'active' }); if (r.role === 'owner') owner = r.keyId; }
        break;
      }
      case 'key-rotate': {
        const from = keys.get(r.fromKeyId);
        if (!from || r.fromKeyId !== owner) { fail('ROTATE_FROM', rev); break; }
        authBy((kid, k) => k.status === 'active' && ((kid === owner && from.status === 'active') || recoveryClass(k)));
        const k = proveNew(); if (k) { if (from.status === 'active') from.status = 'retired'; keys.set(r.keyId, { key: k, role: 'owner', status: 'active' }); owner = r.keyId; }
        break;
      }
      case 'key-revoke': {
        const t = keys.get(r.keyId); if (!t || t.status === 'revoked') { fail('REVOKE_TARGET', rev); break; }
        authBy((kid, k) => (kid === r.keyId && k.status !== 'revoked') || (k.status === 'active' && (recoveryClass(k) || (kid === owner && !recoveryClass(t)))));
        if (!Number.isSafeInteger(r.effectiveRevision) || r.effectiveRevision < 1 || r.effectiveRevision > rev) fail('REVOKE_EFFECTIVE', rev);
        t.status = 'revoked'; if (r.compromised) t.compromisedFrom = r.effectiveRevision;
        break;
      }
      case 'receipt': {
        const a = artifacts.get(r.artifactId);
        if (!a || a.status !== 'active' || r.sha256 !== a.sha256 || r.namespace !== ns) { fail('RECEIPT_ARTIFACT', rev); break; }
        if (nonces.has(r.nonce)) { fail('RECEIPT_REPLAY', rev); break; }
        nonces.add(r.nonce);
        let kid, msg;
        if (r.version === 2) {
          kid = r.keyId; if (r.bytes !== a.bytes) fail('RECEIPT_BYTES', rev);
          const authDigest = r.authorization ? hex(Buffer.from(ulpJson(r.authorization, true), 'utf8')) : null;
          if (leaseAuthority) {
            const code = leaseCheck(r.authorization, leaseAuthority, a.sha256, r.issuedAt);
            if (code) fail(code, rev); else if (leases.has(authDigest)) fail('LEASE_AUTHORIZATION_REPLAY', rev); else leases.add(authDigest);
          }
          msg = JSON.stringify(['aift.isbnative.receipt.v2', r.namespace, anchor, r.keyId, r.artifactId, r.sha256, r.bytes, r.location, r.issuedAt, r.nonce, authDigest]);
        } else { kid = owner; msg = JSON.stringify(['aift.isbnative.receipt.v1', r.namespace, r.artifactId, r.sha256, r.location, r.issuedAt, r.nonce]); }
        const k = keys.get(kid);
        if (!k || kid !== owner || k.status !== 'active' || (r.version !== 2 && !k.legacy) || !sigOk(msg, k.key, r.signature)) { fail('RECEIPT_SIGNATURE', rev); break; }
        receipts.push({ revision: rev, keyId: kid, artifactId: r.artifactId, nonce: r.nonce, location: r.location });
        break;
      }
    }
  });
  if (data.head && (data.head.revision !== (data.entries || []).length || data.head.previous !== prev)) fail('HEAD');
  for (const x of receipts) { const k = keys.get(x.keyId); x.valid = !(k.compromisedFrom !== undefined && x.revision >= k.compromisedFrom); }

  const report = {
    verifier: 'aift.isbnative.independent-verifier.v1', namespace: ns, trustAnchor: provisional ? null : anchor,
    head: { revision: (data.entries || []).length, previous: prev }, ok: errors.length === 0, errors,
    currentOwner: owner,
    keys: [...keys].map(([keyId, k]) => ({ keyId, role: k.role, status: k.status, ...(k.compromisedFrom ? { compromisedFrom: k.compromisedFrom } : {}) })),
    receipts, provisional: provisional || owner === null,
  };
  if (artifactId) {
    const reasons = [];
    const a = artifacts.get(artifactId);
    if (!a) reasons.push('UNKNOWN_ARTIFACT');
    else {
      if (a.status !== 'active') reasons.push('ARTIFACT_' + a.status.toUpperCase());
      const buf = file ? readFileSync(file) : null;
      if (!buf || buf.length !== a.bytes || hex(buf) !== a.sha256) reasons.push('DIGEST_MISMATCH');
      if (!receipts.some(x => x.artifactId === artifactId && x.valid)) reasons.push('NO_VALID_RECEIPT');
    }
    if (errors.length) reasons.push('JOURNAL_INVALID');
    report.admission = { artifactId, admit: reasons.length === 0, reasons };
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const get = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
  const journal = get('--journal');
  if (!journal) { console.error('usage: verify.mjs --journal FILE (--anchor HEX64 | --provisional) [--owner-key PEM] [--artifact ID --file PATH]'); process.exit(2); }
  const report = verifyJournal(JSON.parse(readFileSync(journal, 'utf8')), {
    anchor: get('--anchor'), provisional: args.includes('--provisional'),
    leaseAuthority: get('--lease-authority') ? JSON.parse(readFileSync(get('--lease-authority'), 'utf8')) : null,
    ownerKeyPem: get('--owner-key') ? readFileSync(get('--owner-key'), 'utf8') : null,
    artifactId: get('--artifact'), file: get('--file'),
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok && (!report.admission || report.admission.admit) ? 0 : 1);
}
