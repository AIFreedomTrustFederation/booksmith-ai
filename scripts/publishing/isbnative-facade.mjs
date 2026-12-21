// BSM-05 facade over the existing ISBNative journal implementation.
//
// The registry already provides work/edition/manifestation/artifact allocation,
// hash-chained entries, collision/replay rejection, supersession, withdrawal,
// optional official-ISBN assignment evidence, Ed25519 receipts and (authority v1)
// a key history with rotation, recovery and revocation. This module adds a
// read-only inspection contract, cross-checks the writer against the independent
// verifier, and refuses to treat an ownerless provisional journal as an accepted
// publication record.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadJournal, PROFILE } from '../isbnative/registry.mjs';
import { verifyJournal } from '../isbnative/verify.mjs';

export { PROFILE };

// The authority pin (isbnative/authority.json beside the journal) records the trust
// anchor fingerprint that the founder publishes out of band. A pin in the same
// repository is a convenience for builds; an independent verifier should compare
// it with the fingerprint published on the Federation's own channels.
export function readAuthorityPin(journalFile) {
  const f = join(dirname(journalFile), 'authority.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

export function inspectIsbnativeJournal(file, ownerPem = null, { trustAnchor } = {}) {
  const pin = readAuthorityPin(file);
  const anchor = trustAnchor !== undefined ? trustAnchor : (pin?.trustAnchor ?? null);
  // Scoped signing: once the Monolithic0de issuer keys are pinned, every receipt must carry a lease authorization.
  const la = pin?.leaseAuthority;
  const leaseAuthority = la && Array.isArray(la.issuerPublicKeys) && la.issuerPublicKeys.length ? { issuerPublicKeys: la.issuerPublicKeys, scope: la.scope, operation: la.operation } : null;
  const reg = loadJournal(file, ownerPem, { trustAnchor: anchor, leaseAuthority });
  const entries = reg.entries();
  const receipts = reg.receipts();
  const authority = reg.authority();
  const independent = verifyJournal(JSON.parse(readFileSync(file, 'utf8')), anchor ? { anchor, ownerKeyPem: ownerPem, leaseAuthority } : { provisional: true });
  const validReceipts = receipts.filter((r) => r.valid).length;
  const agree = independent.ok && independent.receipts.filter((r) => r.valid).length === validReceipts && independent.currentOwner === authority.currentOwner;
  return {
    profile: PROFILE,
    namespace: reg.namespace,
    ownerFingerprint: reg.ownerFingerprint,
    trustAnchor: authority.trustAnchor,
    currentOwner: authority.currentOwner,
    keys: authority.keys.map(({ keyId, role, status }) => ({ keyId, role, status })),
    scopedSigning: leaseAuthority ? 'monolithic0de-lease-required' : 'not-pinned',
    head: reg.head(),
    entryCount: entries.length,
    receiptEntryCount: entries.filter((e) => e.kind === 'receipt').length,
    receiptCount: validReceipts,
    officialIsbnCount: entries.filter((e) => e.kind === 'official-isbn').length,
    independentVerification: { ok: independent.ok, agreesWithWriter: agree, errors: independent.errors },
    provisional: reg.ownerFingerprint === null || authority.currentOwner === null || reg.head().revision === 0 || !agree,
    note: 'A provisional journal is not an accepted publication. Official ISBNs require agency assignment evidence; receipts require an authorized, non-compromised owner key. ISBNative identifiers are not ISBNs.',
  };
}

export function assertPublicationRecord(inspection) {
  if (!inspection || inspection.provisional) throw new Error('PROVISIONAL_ISBNATIVE_NOT_ACCEPTED');
  if (inspection.receiptCount < 1) throw new Error('NO_RECEIPT');
  return inspection;
}
