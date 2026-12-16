// BSM-08 — Sovereign Publication Distribution manifest.
//
// Produces an immutable artifact manifest for Federation-native distribution.
// Private/unreleased artifacts are excluded from the public projection. This
// module does not deploy; it binds identities, digests and access scopes for a
// separately commissioned distribution authority.
import { createHash } from 'node:crypto';

export const PROFILE = 'aift.booksmith.sovereign-distribution.v1';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function buildDistributionManifest(input) {
  const publicOnly = input.publicOnly !== false;
  const artifacts = (input.artifacts || []).map((a, i) => {
    const visibility = a.visibility || (a.public === false ? 'private' : 'public');
    return {
      id: a.id,
      format: a.format,
      sha256: a.sha256,
      bytes: a.bytes,
      visibility,
      public: visibility === 'public',
      sourceRevision: a.sourceRevision || null,
      editionId: a.editionId || null,
      order: i,
    };
  });
  const publicArtifacts = artifacts.filter((a) => a.public);
  const privateArtifacts = artifacts.filter((a) => !a.public);
  const manifest = {
    schema: PROFILE,
    generatedFrom: input.generatedFrom || null,
    edition: input.edition || null,
    artifacts: publicOnly ? publicArtifacts : artifacts,
    publicArtifactCount: publicArtifacts.length,
    privateArtifactCount: privateArtifacts.length,
    privateExcludedFromPublicProjection: publicOnly,
    rootDigest: sha256(JSON.stringify(publicOnly ? publicArtifacts : artifacts)),
    note: 'Immutable manifest only; distribution, storage and promotion require a separate commissioned authority.',
  };
  return manifest;
}

export function verifyDistributionManifest(manifest) {
  const errors = [];
  const ids = new Set();
  for (const a of manifest.artifacts || []) {
    if (ids.has(a.id)) errors.push(`DUPLICATE_ID:${a.id}`);
    ids.add(a.id);
    if (!/^[0-9a-f]{64}$/.test(a.sha256 || '')) errors.push(`BAD_DIGEST:${a.id}`);
    if (!Number.isSafeInteger(a.bytes) || a.bytes <= 0) errors.push(`BAD_BYTES:${a.id}`);
    if (!['public', 'private'].includes(a.visibility)) errors.push(`BAD_VISIBILITY:${a.id}`);
  }
  if (manifest.publicArtifactCount !== (manifest.artifacts || []).filter((a) => a.visibility === 'public').length) {
    errors.push('PUBLIC_COUNT_MISMATCH');
  }
  const expectedRoot = sha256(JSON.stringify(manifest.artifacts || []));
  if (manifest.rootDigest !== expectedRoot) errors.push('ROOT_DIGEST_MISMATCH');
  return { ok: errors.length === 0, errors };
}