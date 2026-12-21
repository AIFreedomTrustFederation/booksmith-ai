#!/usr/bin/env node
// ISBNative publication signing authority: propose, sign offline, apply, inspect.
//
// The three steps are separate so the private key never has to touch the machine
// or repository that holds the journal:
//   1. propose  (online, public data only)  -> proposal.json
//   2. sign     (offline, owner custody)    -> proposal.json gains a signature
//   3. apply    (online)                    -> journal entry appended and saved
//
//   propose --journal J --anchor A --kind key-register --public-key PUB --role owner|recovery [--authorized-by KEYID] --out P
//   propose --journal J --anchor A --kind key-rotate   --public-key PUB --reason TEXT --authorized-by KEYID --out P
//   propose --journal J --anchor A --kind key-revoke   --key-id KEYID --reason TEXT --authorized-by KEYID [--compromised --effective-revision N] --out P
//   propose --journal J --anchor A --kind receipt      --artifact ID --location https://... [--issued-at UNIX] [--authorization M0_RECEIPT.json] --out P
//   (every command also takes --lease-authority FILE: pinned Monolithic0de issuer keys, scope and operation)
//   sign    --proposal P --key KEYFILE --as proof|authorization|receipt [--passphrase-file F]
//   apply   --journal J --anchor A --proposal P [--adopt-anchor]
//   status  --journal J --anchor A
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadJournal, saveJournal, keyFingerprint, publicKeyPem, signLifecycle, signReceipt, NATIVE_OF } from './registry.mjs';
import { loadPrivateKey } from './custody.mjs';

export const PROPOSAL_PROFILE = 'aift.isbnative.proposal.v1';

export function propose({ journal, anchor, adoptAnchor = false, leaseAuthority = null, kind, publicKey, role, authorizedBy, reason, keyId, compromised = false, effectiveRevision, artifact, location, issuedAt, nonce, authorization }) {
  const reg = loadJournal(journal, null, { trustAnchor: anchor, adoptAnchor, leaseAuthority });
  const { revision, previous } = reg.head();
  const auth = reg.authority();
  const entry = r => ({ namespace: reg.namespace, revision: revision + 1, previous, kind, native: NATIVE_OF[kind], record: r });
  const pub = () => { const pem = publicKeyPem(readFileSync(publicKey, 'utf8')); return { keyId: keyFingerprint(pem), publicKey: pem }; };
  let e;
  if (kind === 'key-register') {
    const k = pub();
    const first = auth.keys.length === 0;
    e = entry({ ...k, role, authorization: first ? null : { keyId: authorizedBy ?? auth.currentOwner ?? auth.trustAnchor }, idempotencyKey: 'key-register-' + k.keyId.slice(0, 32) });
  } else if (kind === 'key-rotate') {
    const k = pub();
    e = entry({ fromKeyId: auth.currentOwner, ...k, reason, authorization: { keyId: authorizedBy ?? auth.currentOwner }, idempotencyKey: 'key-rotate-' + k.keyId.slice(0, 32) });
  } else if (kind === 'key-revoke') {
    e = entry({ keyId, reason, compromised, effectiveRevision: compromised ? Number(effectiveRevision) : revision + 1,
      authorization: { keyId: authorizedBy }, idempotencyKey: 'key-revoke-' + keyId.slice(0, 32) });
  } else if (kind === 'receipt') {
    const a = reg.get(artifact); if (!a || a.type !== 'artifact') throw new Error('UNKNOWN_ARTIFACT');
    const n = nonce ?? randomBytes(16).toString('hex');
    e = entry({ version: 2, namespace: reg.namespace, keyId: auth.currentOwner, artifactId: artifact, sha256: a.record.sha256, bytes: a.record.bytes,
      location, issuedAt: issuedAt ?? Math.floor(Date.now() / 1000), nonce: n, ...(authorization ? { authorization } : {}), idempotencyKey: 'receipt-' + n });
  } else throw new Error('KIND');
  return { profile: PROPOSAL_PROFILE, trustAnchor: anchor, entry: e };
}

// Offline step. Checks the key matches the identity the proposal expects before signing.
export function signProposal(proposal, keyPath, as, { passphraseFile, env } = {}) {
  if (proposal.profile !== PROPOSAL_PROFILE) throw new Error('PROPOSAL_PROFILE');
  const { key } = loadPrivateKey(keyPath, { passphraseFile, env });
  const kid = keyFingerprint(createPublicKey(key));
  const r = proposal.entry.record;
  const expected = as === 'proof' ? r.keyId : as === 'authorization' ? r.authorization?.keyId : r.keyId;
  if (kid !== expected) throw new Error('WRONG_KEY_FOR_ROLE: this key is ' + kid.slice(0, 16) + '…, the proposal expects ' + String(expected).slice(0, 16) + '…');
  if (as === 'receipt') {
    if (proposal.entry.kind !== 'receipt') throw new Error('SIGN_ROLE');
    return { ...proposal, entry: { ...proposal.entry, record: signReceipt(r, key, proposal.trustAnchor) } };
  }
  return { ...proposal, entry: signLifecycle(proposal.entry, key, as) };
}

export function applyProposal({ journal, anchor, proposal, adoptAnchor = false, leaseAuthority = null, now = Math.floor(Date.now() / 1000) }) {
  if (proposal.profile !== PROPOSAL_PROFILE || proposal.trustAnchor !== anchor) throw new Error('PROPOSAL_ANCHOR');
  const reg = loadJournal(journal, null, { trustAnchor: anchor, adoptAnchor, leaseAuthority });
  let entry = proposal.entry;
  // Receipts are not bound to a journal position, so they are re-based on the current head.
  if (entry.kind === 'receipt') entry = reg.propose('receipt', entry.record);
  const result = reg.apply(entry, { now });
  saveJournal(journal, reg);
  return { ...result, head: reg.head() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2); const get = f => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
  const json = f => (get(f) ? JSON.parse(readFileSync(get(f), 'utf8')) : undefined);
  const leaseAuthority = json('--lease-authority') ?? null;
  try {
    if (cmd === 'propose') {
      const p = propose({ journal: get('--journal'), anchor: get('--anchor'), adoptAnchor: a.includes('--adopt-anchor'), leaseAuthority, authorization: json('--authorization'), kind: get('--kind'),
        publicKey: get('--public-key'), role: get('--role'), authorizedBy: get('--authorized-by'), reason: get('--reason'), keyId: get('--key-id'),
        compromised: a.includes('--compromised'), effectiveRevision: get('--effective-revision'), artifact: get('--artifact'), location: get('--location'),
        issuedAt: get('--issued-at') ? Number(get('--issued-at')) : undefined });
      writeFileSync(get('--out'), JSON.stringify(p, null, 2) + '\n'); console.log('proposal written for revision', p.entry.revision);
    } else if (cmd === 'sign') {
      const f = get('--proposal');
      const p = signProposal(JSON.parse(readFileSync(f, 'utf8')), get('--key'), get('--as'), { passphraseFile: get('--passphrase-file') });
      writeFileSync(f, JSON.stringify(p, null, 2) + '\n'); console.log('signed as', get('--as'));
    } else if (cmd === 'apply') {
      const r = applyProposal({ journal: get('--journal'), anchor: get('--anchor'), proposal: JSON.parse(readFileSync(get('--proposal'), 'utf8')), adoptAnchor: a.includes('--adopt-anchor'), leaseAuthority });
      console.log(JSON.stringify(r));
    } else if (cmd === 'status') {
      const reg = loadJournal(get('--journal'), null, { trustAnchor: get('--anchor') ?? null, leaseAuthority });
      const { keys, ...rest } = reg.authority();
      console.log(JSON.stringify({ ...rest, keys: keys.map(({ publicKey, ...k }) => k), receipts: reg.receipts(), head: reg.head() }, null, 2));
    } else { console.error('commands: propose | sign | apply | status'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
