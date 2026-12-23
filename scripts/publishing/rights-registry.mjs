// BSM-06 — Publishing Rights Registry.
//
// Unknown rights remain unknown. A missing copyright holder, illustration
// rights, contributor permission or release authorization blocks release;
// the gate never fabricates a holder, license, trademark registration or
// permission.
export const PROFILE = 'aift.booksmith.rights-registry.v1';

export function evaluateRights(rights, release = {}) {
  const unknown = [];
  const reasons = [];
  const copyrightHolder = rights?.copyright?.holder ?? rights?.copyrightHolder ?? null;
  const copyrightStatus = rights?.copyright?.status ?? rights?.copyrightHolderStatus ?? 'unknown';
  if (!copyrightHolder) unknown.push('copyright-holder');
  if (copyrightStatus && /pending|unknown|not determined/i.test(String(copyrightStatus))) reasons.push(`copyright-status:${copyrightStatus}`);

  const illustrationRights = rights?.illustrations?.rights ?? rights?.illustrationRights ?? 'pending';
  if (/pending|unknown|not determined/i.test(String(illustrationRights))) unknown.push('illustration-rights');

  const contributorPermissions = rights?.contributors?.permissions ?? rights?.contributorPermissions ?? 'pending';
  if (/pending|unknown|not determined/i.test(String(contributorPermissions))) unknown.push('contributor-permissions');

  const publishingRights = rights?.publishingRights?.status ?? rights?.publishingRightsStatus ?? 'unknown';
  if (/pending|unknown|not determined/i.test(String(publishingRights))) reasons.push(`publishing-rights:${publishingRights}`);

  const authorized = Boolean(release?.authorizedBy && release?.authorizationId && release?.scope);
  if (!authorized) reasons.push('release-authorization-missing');

  const releaseAllowed = unknown.length === 0 && reasons.length === 0 && authorized;
  return {
    schema: PROFILE,
    releaseAllowed,
    unknownRights: [...new Set(unknown)],
    reasons: [...new Set(reasons)],
    copyrightHolder: copyrightHolder || null,
    illustrationRights: illustrationRights || null,
    contributorPermissions: contributorPermissions || null,
    release: {
      authorizedBy: release?.authorizedBy || null,
      authorizationId: release?.authorizationId || null,
      scope: release?.scope || null,
    },
    note: 'Unknown rights block release. This module records permissions; it does not create them.',
  };
}