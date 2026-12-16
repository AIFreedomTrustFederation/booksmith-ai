// Read-only Living Genome projection of an ISBNative journal.
//
// The canonical Living Genome lives in AIFT-Genesis (schemas/LivingGenome.schema.json,
// manifests/living-genome.manifest.json) and is read by AIFT-Runtime's read-only
// adapter. This module does not write to that genome or create a second registry:
// it emits a deterministic projection document that the genome's owner can ingest
// as evidence for the publication-identity node. It records only what the journal
// itself proves; source integration, runtime, physical and production layers are
// established by their own evidence, never inferred here.
export const GENOME_PROJECTION_PROFILE = 'aift.isbnative.genome-projection.v1';

export function genomeProjection(reg, { journalPath, pin = null } = {}) {
  const entries = reg.entries();
  const receipts = reg.receipts();
  const authority = reg.authority();
  const works = entries.filter((e) => e.kind === 'work').map((e) => e.record.id);
  const node = (id) => { const x = reg.get(id); return { id, type: x.type, status: x.status }; };
  const publications = works.map((workId) => {
    const ids = entries.filter((e) => ['edition', 'manifestation', 'artifact'].includes(e.kind) && e.record.id.startsWith(workId + '-')).map((e) => e.record.id);
    return {
      work: { ...node(workId), title: reg.get(workId).record.title },
      editions: ids.filter((id) => reg.get(id).type === 'edition').map(node),
      manifestations: ids.filter((id) => reg.get(id).type === 'manifestation').map(node),
      artifacts: ids.filter((id) => reg.get(id).type === 'artifact').map((id) => {
        const a = reg.get(id);
        return { ...node(id), sha256: a.record.sha256, bytes: a.record.bytes, sourceCommit: a.record.provenance.sourceCommit,
          validReceipts: receipts.filter((r) => r.artifactId === id && r.valid).length };
      }),
    };
  });
  const receipted = receipts.some((r) => r.valid);
  return {
    profile: GENOME_PROJECTION_PROFILE,
    consumer: 'AIFT-Genesis Living Genome (read-only ingestion by its owner); AIFT-Runtime runtime/living_genome.py',
    namespace: reg.namespace,
    journal: { path: journalPath ?? null, profile: 'aift.isbnative.registry.v1', head: reg.head(), entryCount: entries.length },
    authority: {
      trustAnchor: authority.trustAnchor,
      currentOwner: authority.currentOwner,
      pinStatus: pin?.status ?? null,
      keys: authority.keys.map(({ keyId, role, status }) => ({ keyId, role, status })),
    },
    publicationIdentityState: authority.trustAnchor === null ? 'provisional-candidate-no-authority' : receipted ? 'receipted' : 'authority-established-no-receipts',
    publications,
    layers: {
      observedSource: 'this journal at the head above',
      candidateRevision: 'recorded by the repository revision that contains this file',
      acceptedSource: 'not asserted by this projection',
      integratedMain: 'not asserted by this projection',
      runtimeAcceptance: 'not asserted by this projection',
      physicalAcceptance: 'not applicable to publication identity',
      productionCommissioning: 'not asserted by this projection',
    },
    boundaries: [
      'ISBNative identifiers are not ISBNs and are never encoded as ISBN or EAN.',
      'A receipt attests that an authorized owner key signed a statement about exact bytes; it is not proof of copyright, legal registration or publication quality.',
      'No private key material is part of this projection.',
    ],
  };
}
