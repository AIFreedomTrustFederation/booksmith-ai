#!/usr/bin/env node
// ISBNative signing key generation for offline owner custody.
//
//   node scripts/isbnative/keygen.mjs --out DIR --role root|owner|recovery [--passphrase-file FILE]
//   node scripts/isbnative/keygen.mjs --out DIR --role owner --disposable     # tests only
//
// Real (non-disposable) keys: refused on CI runners and inside any git work tree;
// the private key is written once (never overwritten), mode 600, as
// passphrase-encrypted PKCS#8. Only the public key and its fingerprint are printed.
// Disposable keys carry DISPOSABLE-TEST-ONLY in the file name, are unencrypted and
// must never be registered in a production journal.
//
// Generating the definitive Federation publication owner key requires the
// founder's explicit custody authorization and should be run on an offline machine.
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyFingerprint } from './registry.mjs';
import { insideGitWorkTree, onCiRunner, readPassphrase, DISPOSABLE_MARK } from './custody.mjs';

export function generate({ out, role, disposable = false, passphraseFile, env = process.env }) {
  if (!['root', 'owner', 'recovery'].includes(role)) throw new Error('ROLE: root, owner or recovery');
  if (!out) throw new Error('OUT_REQUIRED');
  const dir = resolve(out);
  if (insideGitWorkTree(dir)) throw new Error('KEY_IN_GIT_TREE: choose a directory outside any repository');
  if (!disposable && onCiRunner(env)) throw new Error('REAL_KEY_ON_CI: generate owner and recovery keys offline only');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const keyId = keyFingerprint(publicKey);
  const stem = (disposable ? DISPOSABLE_MARK + '-' : '') + 'isbnative-' + role + '-' + keyId.slice(0, 16);
  const pkcs8 = disposable
    ? privateKey.export({ type: 'pkcs8', format: 'pem' })
    : privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: readPassphrase({ passphraseFile, env }) });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const privatePath = join(dir, stem + '.key');
  const publicPath = join(dir, stem + '.pub.pem');
  writeFileSync(privatePath, pkcs8, { flag: 'wx', mode: 0o600 });
  writeFileSync(publicPath, publicKey.export({ type: 'spki', format: 'pem' }), { flag: 'wx', mode: 0o644 });
  return { keyId, role, disposable, publicKeyPath: publicPath, privateKeyPath: privatePath };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const get = f => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
  try {
    const r = generate({ out: get('--out'), role: get('--role'), disposable: a.includes('--disposable'), passphraseFile: get('--passphrase-file') });
    console.log(JSON.stringify({ ...r, next: 'Publish only keyId and the .pub.pem. Keep the .key file offline under owner custody.' }, null, 2));
  } catch (e) { console.error(e.message); process.exit(1); }
}
