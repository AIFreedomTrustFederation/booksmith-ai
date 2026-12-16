// BSM-01 — Living Manuscript Registry.
//
// Registers manuscripts, chapters, illustrations, equations, references and
// editions as versioned knowledge objects. Every source is bound to a
// repository, exact commit, Git blob, content digest, ownership/dependencies
// and admission status. Provenance revocation is a state transition, never a
// deletion of history.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

export const PROFILE = 'aift.booksmith.living-manuscript-registry.v1';
const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const PRIVATE_KEY = /^(private|privateName|privateRepo|privateHead|privateBranch|privatePath|privateDependency|redactedName|redactedHead|redactedPath)$/i;
const PRIVATE_PATH = /(^|\/)(private|\.private)(\/|$)/;

const rule = (ok, code) => { if (!ok) throw new Error(code); };

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function canonical(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') { rule(Number.isSafeInteger(value), 'NON_INTEGER'); return String(value); }
  if (typeof value === 'string') { rule(value === value.normalize('NFC'), 'NON_NFC'); return JSON.stringify(value); }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  rule(typeof value === 'object', 'TYPE');
  return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}

export function stableId(prefix, parts) {
  return `bsm:${prefix}:${sha256(canonical(parts)).slice(0, 32)}`;
}

function assertNoPrivateMetadata(value, root = '$') {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPrivateMetadata(v, `${root}[${i}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    rule(!PRIVATE_KEY.test(k), `PRIVATE_METADATA_KEY:${root}.${k}`);
    assertNoPrivateMetadata(v, `${root}.${k}`);
  }
  rule(!PRIVATE_PATH.test(root), `PRIVATE_PATH:${root}`);
}

function hex(value, label) {
  rule(typeof value === 'string' && HEX40.test(value), `${label}_NOT_40_HEX`);
  return value;
}

function sha(value, label) {
  rule(typeof value === 'string' && HEX64.test(value), `${label}_NOT_64_HEX`);
  return value;
}

function positiveInt(value, label) {
  rule(Number.isSafeInteger(value) && value > 0, `${label}_NOT_POSITIVE_INTEGER`);
  return value;
}

function resolveCommit(source, editionCommit) {
  if (source.commit === 'this-edition') {
    rule(typeof editionCommit === 'string' && HEX40.test(editionCommit), 'EDIT_COMMIT_REQUIRED');
    return { commit: editionCommit, commitMode: 'in-repo-current-revision' };
  }
  return { commit: hex(source.commit, 'COMMIT'), commitMode: 'exact-revision' };
}

export function buildRegistry(input) {
  rule(input && input.schema === PROFILE, 'SCHEMA');
  rule(input.edition && typeof input.edition.id === 'string' && input.edition.id.length > 0, 'EDITION_ID');
  rule(typeof input.edition?.commit === 'string' && HEX40.test(input.edition.commit), 'EDITION_COMMIT');
  assertNoPrivateMetadata(input);
  const editionCommit = input.edition.commit;
  const entries = [];
  const byId = new Map();
  const add = (kind, record, id) => {
    rule(!byId.has(id), `DUPLICATE_ID:${id}`);
    const entry = { id, kind, status: record.status || 'admitted', record };
    byId.set(id, entry);
    entries.push(entry);
  };

  const sources = [];
  for (const [i, s] of (input.sources || []).entries()) {
    rule(s.repo && typeof s.repo === 'string' && s.repo.length > 0, `SOURCE_${i}_REPO`);
    rule(s.path && typeof s.path === 'string' && s.path.length > 0, `SOURCE_${i}_PATH`);
    rule(!PRIVATE_PATH.test(s.path), `SOURCE_${i}_PRIVATE_PATH`);
    const { commit, commitMode } = resolveCommit(s, editionCommit);
    const blob = hex(s.blob, `SOURCE_${i}_BLOB`);
    const digest = sha(s.sha256, `SOURCE_${i}_SHA256`);
    positiveInt(s.bytes, `SOURCE_${i}_BYTES`);
    const id = stableId('source', { repo: s.repo, path: s.path, commit, sha256: digest, bytes: s.bytes });
    sources.push({ ...s, commit, blob, sha256: digest, bytes: s.bytes, commitMode, id });
    add('source', { ...s, commit, blob, sha256: digest, bytes: s.bytes, commitMode, id }, id);
  }
  const sourceIds = new Set(sources.map((s) => s.id));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const requireSource = (value, label) => {
    rule(typeof value === 'string' && sourceIds.has(value), `${label}_UNKNOWN_SOURCE:${value}`);
    return value;
  };

  const chapters = (input.chapters || []).map((c, i) => {
    requireSource(c.sourceId, `CHAPTER_${i}`);
    rule(c.title && typeof c.title === 'string', `CHAPTER_${i}_TITLE`);
    const id = stableId('chapter', { sourceId: c.sourceId, title: c.title, part: c.part || null, pageStart: c.pageStart || null });
    add('chapter', { ...c, id }, id);
    return id;
  });

  const illustrations = (input.illustrations || []).map((img, i) => {
    requireSource(img.sourceId, `ILLUSTRATION_${i}`);
    const digest = sha(img.sha256, `ILLUSTRATION_${i}_SHA256`);
    positiveInt(img.bytes, `ILLUSTRATION_${i}_BYTES`);
    const id = stableId('illustration', { sourceId: img.sourceId, asset: img.asset, sha256: digest, bytes: img.bytes });
    add('illustration', { ...img, sha256: digest, bytes: img.bytes, id }, id);
    return id;
  });

  const equations = (input.equations || []).map((eq, i) => {
    requireSource(eq.sourceId, `EQUATION_${i}`);
    rule(typeof eq.latex === 'string' && eq.latex.length > 0, `EQUATION_${i}_LATEX`);
    const id = stableId('equation', { sourceId: eq.sourceId, latex: eq.latex, label: eq.label || null });
    add('equation', { ...eq, id }, id);
    return id;
  });

  const references = (input.references || []).map((ref, i) => {
    requireSource(ref.sourceId, `REFERENCE_${i}`);
    rule(typeof ref.key === 'string' && ref.key.length > 0, `REFERENCE_${i}_KEY`);
    const id = stableId('reference', { sourceId: ref.sourceId, key: ref.key, citation: ref.citation || null });
    add('reference', { ...ref, id }, id);
    return id;
  });

  const editions = (input.editions || []).map((e, i) => {
    rule(e.id && typeof e.id === 'string', `EDITION_${i}_ID`);
    rule(typeof e.revision === 'string' && e.revision.length > 0, `EDITION_${i}_REVISION`);
    rule(HEX40.test(e.commit), `EDITION_${i}_COMMIT`);
    rule(e.status === 'candidate' || e.status === 'accepted' || e.status === 'released' || e.status === 'revoked', `EDITION_${i}_STATUS`);
    const id = stableId('edition', { workId: e.workId || e.id, revision: e.revision, commit: e.commit, status: e.status });
    add('edition', { ...e, id }, id);
    return id;
  });

  const counts = entries.reduce((a, e) => { a[e.kind] = (a[e.kind] || 0) + 1; return a; }, {});
  return Object.freeze({
    profile: PROFILE,
    edition: input.edition,
    entries: Object.freeze(entries),
    counts: Object.freeze(counts),
    sources: Object.freeze(sources),
    sourceById: Object.freeze(Object.fromEntries(sources.map((s) => [s.id, s]))),
    get: (id) => byId.get(id) || null,
    revoke(id, reason) {
      rule(typeof reason === 'string' && reason.length > 0, 'REVOKE_REASON');
      const entry = byId.get(id);
      rule(entry, 'UNKNOWN_ID');
      rule(entry.status !== 'revoked', 'ALREADY_REVOKED');
      const revoked = { ...entry, status: 'revoked', revokedReason: reason, revokedAt: new Date().toISOString() };
      const next = entries.map((e) => (e.id === id ? revoked : e));
      return Object.freeze({ ...input, entries: Object.freeze(next), counts: Object.freeze(next.reduce((a, e) => { a[e.kind] = (a[e.kind] || 0) + 1; return a; }, {})) });
    },
    toJSON() {
      return { schema: PROFILE, edition: this.edition, counts: this.counts, entries: this.entries };
    },
  });
}

export function loadRegistry(file) {
  return buildRegistry(JSON.parse(readFileSync(file, 'utf8')));
}

export function saveRegistry(file, registry) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(registry.toJSON(), null, 2) + '\n');
  renameSync(tmp, file);
}

export { existsSync };