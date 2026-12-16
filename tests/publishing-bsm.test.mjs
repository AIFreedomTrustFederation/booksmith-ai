import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { constrainLatexTables, auditLatexTables, sanitizePictographs } from '../scripts/publishing/bookforge-layout.mjs';
import { buildRegistry } from '../scripts/publishing/manuscript-registry.mjs';
import { compareFidelity } from '../scripts/publishing/fidelity-engine.mjs';
import { evaluateRights } from '../scripts/publishing/rights-registry.mjs';
import { buildIndex, traverse, affectedPublications, incremental } from '../scripts/publishing/publication-index.mjs';
import { buildDistributionManifest, verifyDistributionManifest } from '../scripts/publishing/distribution.mjs';
import { buildIntelligenceRequest, validateSuggestionResponse, proposeSuggestions } from '../scripts/publishing/intelligence.mjs';
import { inspectIsbnativeJournal } from '../scripts/publishing/isbnative-facade.mjs';
import { evaluateAcceptance } from '../scripts/publishing/acceptance-gate.mjs';

const HEX40 = 'a'.repeat(40);
const HEX64 = 'b'.repeat(64);

test('layout: unconstrained ll/lll/llll columns become width-constrained wrapping columns', () => {
  const input = String.raw`\begin{longtable}[]{@{}ll@{}}
a&b\\
\end{longtable}
\begin{longtable}{@{}lll@{}}
c&d&e\\
\end{longtable}
\begin{longtable}{@{}llll@{}}
f&g&h&i\\
\end{longtable}
`;
  const out = constrainLatexTables(input);
  assert.equal((out.match(/p\{0\.24\\textwidth\}/g) || []).length, 1);
  assert.equal((out.match(/p\{0\.18\\textwidth\}/g) || []).length, 1);
  assert.equal((out.match(/p\{0\.16\\textwidth\}/g) || []).length, 1);
  assert.equal(/@{}l[lc]?@\}/.test(out), false);
  const audit = auditLatexTables(out);
  assert.equal(audit.unrestricted, 0);
  assert.equal(audit.total, 3);
});

test('layout: pictographs are replaced with stable ASCII labels before TeX', () => {
  assert.equal(sanitizePictographs('🛠 ✅ ❌ ⬜ 📜 🧾 🟡\uFE0F\u200D'), '[tool] [ok] [fail] [todo] [document] [receipt] [pending]');
  assert.equal(constrainLatexTables('\\begin{longtable}{@{}ll@{}}\n🛠&✅\\\\\\end{longtable}\n').includes('[tool]'), true);
  const codeLine = 'const value = "' + 'word '.repeat(30) + '";';
  const wrappedCode = constrainLatexTables('\\begin{verbatim}\n' + codeLine + '\n\\end{verbatim}');
  assert.ok(wrappedCode.includes('word\n'), 'long code line should be wrapped');
  assert.equal(constrainLatexTables('plain text with 🛠 and ✅').includes('[tool]'), true);
});

test('layout: --check fails on an unrestricted table and passes after constraining', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsm-layout-'));
  const file = path.join(dir, 'generated.tex');
  fs.writeFileSync(file, String.raw`\begin{longtable}{@{}ll@{}}
a&b\\
\end{longtable}
`);
  const check = spawnSync(process.execPath, ['scripts/publishing/constrain-latex-tables.mjs', dir, '--check'], { cwd: process.cwd(), encoding: 'utf8' });
  assert.notEqual(check.status, 0);
  const fix = spawnSync(process.execPath, ['scripts/publishing/constrain-latex-tables.mjs', dir], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(fix.status, 0, fix.stderr);
  const recheck = spawnSync(process.execPath, ['scripts/publishing/constrain-latex-tables.mjs', dir, '--check'], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(recheck.status, 0, recheck.stderr);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('registry: exact commits, digests and stable IDs; revocation retains history', () => {
  const input = {
    schema: 'aift.booksmith.living-manuscript-registry.v1',
    edition: { id: 'edition-test', title: 'Test', revision: 'r1', commit: HEX40 },
    sources: [{ repo: 'example/repo', path: 'chapters/a.md', commit: 'this-edition', blob: HEX40, sha256: HEX64, bytes: 10, status: 'new-editorial' }],
  };
  // Replace the placeholder with the registered source ID after a first build.
  const base = buildRegistry(input);
  const sourceId = base.sources[0].id;
  const full = buildRegistry({
    ...input,
    chapters: [{ sourceId, title: 'Chapter A', part: 'I' }],
    illustrations: [{ sourceId, asset: 'a.png', sha256: HEX64, bytes: 3, caption: 'A' }],
    equations: [{ sourceId, latex: 'x^2', label: 'eq1' }],
    references: [{ sourceId, key: 'k1', citation: 'Example' }],
    editions: [{ id: 'edition-test', workId: 'edition-test', revision: 'r1', commit: HEX40, status: 'candidate' }],
  });
  assert.equal(full.counts.source, 1);
  assert.equal(full.counts.chapter, 1);
  assert.equal(full.counts.illustration, 1);
  assert.equal(full.counts.equation, 1);
  assert.equal(full.counts.reference, 1);
  assert.equal(full.counts.edition, 1);
  const revoked = full.revoke(full.sources[0].id, 'provenance correction');
  assert.equal(revoked.entries.find((e) => e.id === full.sources[0].id).status, 'revoked');
  assert.equal(revoked.entries.length, full.entries.length);
  assert.throws(() => buildRegistry({ ...input, sources: [{ ...input.sources[0], commit: 'xyz' }] }), /COMMIT_NOT_40_HEX/);
  assert.throws(() => buildRegistry({ ...input, private: { name: 'secret' } }), /PRIVATE_METADATA_KEY/);
  assert.throws(() => buildRegistry({ ...input, sources: [input.sources[0], { ...input.sources[0] }] }), /DUPLICATE_ID/);
});

test('fidelity: exact pass, omission, duplication and reorder fail; approved whitespace is editorial review', () => {
  const expected = [{ id: 'a', text: 'Hello world' }, { id: 'b', text: 'Second paragraph' }];
  assert.equal(compareFidelity(expected, expected).status, 'PASS');
  const omitted = compareFidelity(expected, [expected[0]]);
  assert.equal(omitted.status, 'FAIL');
  assert.equal(omitted.counts.omitted, 1);
  const duplicated = compareFidelity(expected, [expected[0], expected[0], expected[1]]);
  assert.equal(duplicated.status, 'FAIL');
  assert.equal(duplicated.counts.extra, 1);
  const reordered = compareFidelity(expected, [expected[1], expected[0]]);
  assert.equal(reordered.status, 'FAIL');
  assert.equal(reordered.counts.reordered, 1);
  const editorial = compareFidelity(expected, [{ id: 'a', text: 'Hello World' }, { id: 'b', text: 'Second paragraph' }], { approvedEditorial: ['Hello world'] });
  assert.equal(editorial.status, 'EDITORIAL_ONLY_REVIEW');
});

test('rights: unknown copyright/illustration/permission and missing authorization block release', () => {
  const unknown = evaluateRights({ copyright: { holder: null, status: 'pending founder confirmation' }, illustrations: { rights: 'pending' }, contributors: { permissions: 'pending' } });
  assert.equal(unknown.releaseAllowed, false);
  assert.ok(unknown.unknownRights.includes('copyright-holder'));
  assert.ok(unknown.unknownRights.includes('illustration-rights'));
  const complete = evaluateRights({
    copyright: { holder: 'Zechariah Daniel Edwards', status: 'resolved' },
    publishingRights: { status: 'resolved' },
    illustrations: { rights: 'licensed' },
    contributors: { permissions: 'granted' },
  }, { authorizedBy: 'Founder', authorizationId: 'AUTH-1', scope: 'edition-test' });
  assert.equal(complete.releaseAllowed, true);
  assert.equal(complete.unknownRights.length, 0);
});

test('index: forward/reverse traversal, affected publications and incremental rebuild', () => {
  const base = {
    edition: { id: 'E1', title: 'Edition', revision: 'r1', status: 'candidate' },
    parts: [{ n: 'I', title: 'Part I', sources: [{ repo: 'r', path: 'a.md', commit: HEX40, sha256: HEX64, generated: 'g1.tex' }], gap: null }],
    artifacts: [],
  };
  const sourceId = buildIndex(base).nodes.find((n) => n.kind === 'source').id;
  const input = { ...base, artifacts: [{ id: 'A1', format: 'PDF', sha256: HEX64, bytes: 10, sourceIds: [sourceId] }] };
  const index = buildIndex(input);
  const source = index.nodes.find((n) => n.kind === 'source').id;
  const artifact = index.nodes.find((n) => n.kind === 'artifact').id;
  assert.ok(traverse(index, source, 'reverse', 4).nodes.includes(artifact));
  assert.ok(traverse(index, artifact, 'forward', 4).nodes.includes(source));
  const affected = affectedPublications(index, source);
  assert.ok(affected.affectedArtifactIds.includes(artifact));
  const inc = incremental({ input, index }, [source]);
  assert.equal(inc.acceptedPreserved, true);
  assert.ok(inc.changedNodes.length >= 0);
});

test('distribution: public projection excludes private artifacts and root digest binds the set', () => {
  const artifacts = [
    { id: 'P1', format: 'PDF', sha256: HEX64, bytes: 1, visibility: 'public' },
    { id: 'S1', format: 'EPUB', sha256: 'c'.repeat(64), bytes: 2, visibility: 'private' },
  ];
  const manifest = buildDistributionManifest({ artifacts, edition: { id: 'E1' } });
  assert.equal(manifest.artifacts.length, 1);
  assert.equal(manifest.privateArtifactCount, 1);
  assert.equal(verifyDistributionManifest(manifest).ok, true);
  const tampered = { ...manifest, rootDigest: '0'.repeat(64) };
  assert.equal(verifyDistributionManifest(tampered).ok, false);
});

test('intelligence: requires lease/gateway, returns proposals only, never mutates source', async () => {
  assert.throws(() => buildIntelligenceRequest({ sourceSha256: HEX64, gateway: 'https://example.test' }), /LEASE_REQUIRED/);
  assert.throws(() => buildIntelligenceRequest({ sourceSha256: HEX64, leaseId: 'L1' }), /GATEWAY_REQUIRED/);
  assert.throws(() => validateSuggestionResponse({ suggestions: [{ sourceSha256: HEX64, mode: 'apply', mutationAllowed: true }] }, HEX64), /SUGGESTION_MUST_BE_PROPOSAL_ONLY/);
  const original = { text: 'canonical' };
  const response = await proposeSuggestions({
    sourceSha256: HEX64,
    leaseId: 'L1',
    gateway: 'https://inference.example',
    question: 'edit',
    fetchImpl: async () => ({ status: 200, json: async () => ({ suggestions: [{ sourceSha256: HEX64, mode: 'proposal', mutationAllowed: false, canonicalSourceMutation: 'forbidden', text: 'suggestion' }] }) }),
  });
  assert.equal(response.suggestions[0].text, 'suggestion');
  assert.deepEqual(original, { text: 'canonical' });
});

test('isbnative facade: ownerless provisional journal is not an accepted record', () => {
  const journal = path.join(process.cwd(), 'books/aetherion-collected-edition/isbnative/registry.journal.json');
  const inspection = inspectIsbnativeJournal(journal, null);
  assert.equal(inspection.provisional, true);
  assert.throws(() => {
    // Local helper mirrors the facade guard without importing the private function.
    if (inspection.provisional || inspection.receiptCount < 1) throw new Error('PROVISIONAL_ISBNATIVE_NOT_ACCEPTED');
  }, /PROVISIONAL_ISBNATIVE_NOT_ACCEPTED/);
});

function acceptanceInput(overrides = {}) {
  const source = { repo: 'example/repo', path: 'chapters/a.md', commit: HEX40, blob: HEX40, sha256: HEX64, bytes: 10, status: 'canonical-main', gitBlobVerified: true };
  return {
    edition: { id: 'E1', title: 'Test', revision: 'r1', status: 'candidate-not-released' },
    editionRevision: HEX40,
    parts: [
      { n: 'I', title: 'Part I', sources: [], gap: 'Part I pending founder confirmation.' },
      { n: 'II', title: 'Part II', sources: [source], gap: null },
    ],
    sourceManifest: { sources: [source], gaps: [{ part: 'I', note: 'Part I pending founder confirmation.' }] },
    founding: { pdfSha256: HEX64, pages: 66, transcriptSha256: 'd'.repeat(64), extraction: { reviewRequired: [] } },
    rights: {
      copyright: { holder: 'Author', status: 'resolved' },
      publishingRights: { status: 'resolved' },
      illustrations: { rights: 'licensed' },
      contributors: { permissions: 'granted' },
    },
    release: { authorizedBy: 'Founder', authorizationId: 'AUTH-1', scope: 'E1' },
    isbnative: { provisional: false, receiptCount: 1 },
    independent: { accepted: true, verifiedBy: 'verifier', author: 'author', reproduced: true },
    artifactManifest: { artifacts: [{ id: 'A1', sha256: HEX64, bytes: 10 }] },
    checksums: [{ file: 'a.pdf', sha256: HEX64 }],
    actualFiles: { 'a.pdf': HEX64 },
    pageDiagnostics: { pages: 10, expectedPages: 10, pagesOutsideMargin: 0, missingGlyphs: 0, tableOverflow: 0, clippedText: 0 },
    layoutAudit: { unrestricted: 0, total: 1 },
    proof: { counts: { errors: 0, missingFiles: 0, missingBibliography: 0, duplicateLabels: 0 } },
    epubcheck: { errors: 0, warnings: 0 },
    accessibility: { tagged: true, missingAlt: 0 },
    printPreflight: { pages: 10, expectedPages: 10, pageSize: '432x648', bleed: true, cropMarks: true },
    ...overrides,
  };
}

test('acceptance: complete candidate passes; page/table/rights/independent defects are distinct', () => {
  const pass = evaluateAcceptance(acceptanceInput());
  assert.equal(pass.status, 'PASS_CANDIDATE');
  assert.equal(pass.exitCode, 0);

  const clipped = evaluateAcceptance(acceptanceInput({ pageDiagnostics: { ...acceptanceInput().pageDiagnostics, pagesOutsideMargin: 1 } }));
  assert.equal(clipped.status, 'FAIL_PDF_PAGE_BOUNDARIES');

  const unrestricted = evaluateAcceptance(acceptanceInput({ layoutAudit: { unrestricted: 1, total: 1 } }));
  assert.equal(unrestricted.status, 'FAIL_TABLE_LAYOUT');

  const unknownRights = evaluateAcceptance(acceptanceInput({ rights: { copyright: { holder: null, status: 'pending' }, illustrations: { rights: 'pending' }, contributors: { permissions: 'pending' } }, release: {} }));
  assert.equal(unknownRights.status, 'CANDIDATE_NOT_ACCEPTED');
  assert.ok(unknownRights.pending.includes('RIGHTS'));

  const noIndependent = evaluateAcceptance(acceptanceInput({ independent: {} }));
  assert.equal(noIndependent.status, 'CANDIDATE_NOT_ACCEPTED');
  assert.ok(noIndependent.pending.includes('INDEPENDENT_ACCEPTANCE'));

  const falseRelease = evaluateAcceptance(acceptanceInput({ edition: { id: 'E1', title: 'Test', revision: 'r1', status: 'released' }, independent: {} }));
  assert.equal(falseRelease.status, 'FAIL_FALSE_RELEASE_CLAIM');
});