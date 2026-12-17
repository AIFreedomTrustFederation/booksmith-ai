// BSM-05 facade over the existing ISBNative journal implementation.
//
// The registry already provides work/edition/manifestation/artifact allocation,
// hash-chained entries, collision/replay rejection, supersession, withdrawal,
// optional official-ISBN assignment evidence and Ed25519 receipts. This module
// adds a read-only inspection contract and refuses to treat an ownerless
// provisional journal as an accepted publication record.
import { loadJournal, PROFILE } from '../isbnative/registry.mjs';

export { PROFILE };

export function inspectIsbnativeJournal(file, ownerPem = null) {
  const reg = loadJournal(file, ownerPem);
  const entries = reg.entries();
  return {
    profile: PROFILE,
    namespace: reg.namespace,
    ownerFingerprint: reg.ownerFingerprint,
    head: reg.head(),
    entryCount: entries.length,
    receiptCount: entries.filter((e) => e.kind === 'receipt').length,
    officialIsbnCount: entries.filter((e) => e.kind === 'official-isbn').length,
    provisional: reg.ownerFingerprint === null || reg.head().revision === 0,
    note: 'A provisional journal is not an accepted publication. Official ISBNs require agency assignment evidence; receipts require the owner key.',
  };
}

export function assertPublicationRecord(inspection) {
  if (!inspection || inspection.provisional) throw new Error('PROVISIONAL_ISBNATIVE_NOT_ACCEPTED');
  if (inspection.receiptCount < 1) throw new Error('NO_RECEIPT');
  return inspection;
}