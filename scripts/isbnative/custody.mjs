// Shared custody guards for ISBNative signing tools.
//
// Private keys must stay under offline owner custody: never in a repository, CI
// runner, chat or log. These guards make the tools refuse the common mistakes;
// they cannot replace an air-gapped machine and the owner's own care.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { createPrivateKey } from 'node:crypto';

export const DISPOSABLE_MARK = 'DISPOSABLE-TEST-ONLY';
export const MIN_PASSPHRASE = 16;

export function insideGitWorkTree(path) {
  let d = resolve(path);
  if (existsSync(d) && !statSync(d).isDirectory()) d = dirname(d);
  for (;;) {
    if (existsSync(resolve(d, '.git'))) return true;
    const up = dirname(d); if (up === d) return false; d = up;
  }
}
export const onCiRunner = (env = process.env) => Boolean(env.CI || env.GITHUB_ACTIONS || env.BUILDKITE || env.GITLAB_CI);
export const isDisposablePath = p => basename(p).includes(DISPOSABLE_MARK);

export function readPassphrase({ passphraseFile, env = process.env }) {
  const p = passphraseFile ? readFileSync(passphraseFile, 'utf8').replace(/\r?\n$/, '') : env.ISBNATIVE_KEY_PASSPHRASE;
  if (!p || p.length < MIN_PASSPHRASE) throw new Error('PASSPHRASE_REQUIRED: provide at least ' + MIN_PASSPHRASE + ' characters via --passphrase-file or ISBNATIVE_KEY_PASSPHRASE');
  return p;
}

// Refuses: key files inside a git work tree; non-disposable keys on CI runners;
// group/world-readable key files. Returns the KeyObject without ever printing it.
export function loadPrivateKey(path, { passphraseFile, env = process.env } = {}) {
  if (insideGitWorkTree(path)) throw new Error('KEY_IN_GIT_TREE: keep private keys outside any repository');
  const disposable = isDisposablePath(path);
  if (onCiRunner(env) && !disposable) throw new Error('REAL_KEY_ON_CI: owner keys are used offline only');
  const mode = statSync(path).mode & 0o077;
  if (mode !== 0 && process.platform !== 'win32') throw new Error('KEY_PERMISSIONS: chmod 600 the private key file');
  const pem = readFileSync(path, 'utf8');
  const encrypted = pem.includes('ENCRYPTED PRIVATE KEY');
  if (!disposable && !encrypted) throw new Error('UNENCRYPTED_OWNER_KEY: owner and recovery keys must be passphrase-encrypted');
  const key = createPrivateKey(encrypted ? { key: pem, passphrase: readPassphrase({ passphraseFile, env }) } : pem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('KEY_TYPE');
  return { key, disposable };
}
