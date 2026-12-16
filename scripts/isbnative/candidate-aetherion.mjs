#!/usr/bin/env node
// Generates the provisional ISBNative candidate identity journal for the Aetherion
// Second Genesis Collected Research Edition. Deterministic: no clocks, no randomness.
// The journal has no owner key, so it can hold no publication receipts; every record
// is a candidate that awaits founder confirmation. No official ISBN is recorded.
// Usage: node scripts/isbnative/candidate-aetherion.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry, loadJournal } from './registry.mjs';
import { genomeProjection } from './genome-projection.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'books', 'aetherion-collected-edition', 'isbnative');
const milestones = JSON.parse(readFileSync(join(ROOT, 'books', 'aetherion-collected-edition', 'milestones.json'), 'utf8'));
const NOTE = 'Candidate identity, subject to founder confirmation of legal rights. Not an ISBN. No publication receipt.';

export function build() {
  const reg = createRegistry('INFINITARIAN', null);
  const add = (kind, record) => reg.apply(reg.propose(kind, record));
  const w = reg.nextWorkId('AETHERION', 2026);
  add('work', {
    id: w.id, workKey: 'AETHERION', year: 2026, sequence: w.sequence,
    title: 'Aetherion: The Internet of Living Relationships',
    rights: {
      authorship: 'Zechariah Daniel Edwards (founding author, as directed by the founder; subject to founder confirmation of legal rights)',
      copyrightHolder: null,
      publishingRights: 'Infinitarian Press (claimed mark; subject to founder confirmation of legal rights)',
      license: null
    },
    originatingInstitution: 'AI Freedom Trust Federation',
    status: 'candidate', note: NOTE, idempotencyKey: 'aetherion-work-v1'
  });
  const e = w.id + '-E01';
  add('edition', { id: e, workId: w.id, number: 1, name: 'Second Genesis Collected Research Edition',
    production: 'BookForge and BookSmith AI', status: 'candidate', note: NOTE, idempotencyKey: 'aetherion-edition-e01-v1' });
  for (const format of ['PDF', 'PRINTPDF', 'EPUB', 'HTML', 'LATEX', 'COVER', 'DATA'])
    add('manifestation', { id: e + '-' + format, editionId: e, format, status: 'candidate', idempotencyKey: 'aetherion-e01-' + format.toLowerCase() + '-v1' });
  // Only artifacts with a recorded, reproducible digest are registered: the preserved 45099df proof milestone.
  const m = milestones.milestones.find(x => x.tag === 'aetherion-proof-45099df');
  for (const a of m.registeredArtifacts) {
    const mid = e + '-' + a.format;
    add('artifact', { id: mid + '-A' + a.sha256.slice(0, 12).toUpperCase(), manifestationId: mid, sha256: a.sha256, bytes: a.bytes,
      provenance: { sourceCommit: m.commit, tag: m.tag, builder: a.builder, pages: a.pages ?? null },
      status: 'candidate-proof', note: 'Proof milestone; not a released edition.', idempotencyKey: 'aetherion-45099df-' + a.format.toLowerCase() + '-v1' });
  }
  return reg;
}

const reg = build();
const json = JSON.stringify(reg.exportJson(), null, 2) + '\n';
const csv = reg.exportCsv();
const pin = JSON.parse(readFileSync(join(DIR, 'authority.json'), 'utf8'));
const projection = JSON.stringify(genomeProjection(reg, { journalPath: 'books/aetherion-collected-edition/isbnative/registry.journal.json', pin }), null, 2) + '\n';
if (process.argv.includes('--check')) {
  const committed = readFileSync(join(DIR, 'registry.journal.json'), 'utf8');
  if (pin.trustAnchor !== null) { console.error('authority.json sets a trust anchor; this generator only builds the ownerless candidate journal.'); process.exit(1); }
  if (committed !== json || readFileSync(join(DIR, 'registry.csv'), 'utf8') !== csv || readFileSync(join(DIR, 'genome-projection.json'), 'utf8') !== projection) { console.error('ISBNative candidate journal is stale; regenerate it.'); process.exit(1); }
  const replay = loadJournal(join(DIR, 'registry.journal.json'), null);
  console.log('ISBNative journal verified: revision', replay.head().revision, 'head', replay.head().previous);
} else {
  writeFileSync(join(DIR, 'registry.journal.json'), json);
  writeFileSync(join(DIR, 'registry.csv'), csv);
  writeFileSync(join(DIR, 'genome-projection.json'), projection);
  console.log('wrote journal revision', reg.head().revision);
}
