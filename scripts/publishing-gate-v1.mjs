#!/usr/bin/env node
// BSM-01..10 acceptance entrypoint.
//
// Reads the candidate's manifests/artifacts and evaluates the publication
// gate. It never mutates source and never treats a build as acceptance.
import fs, { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { evaluateAcceptance } from './publishing/acceptance-gate.mjs';
import { inspectIsbnativeJournal } from './publishing/isbnative-facade.mjs';
import { auditLatexTables } from './publishing/bookforge-layout.mjs';

const ROOT = process.cwd();
const args = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}
const flag = (name) => args.includes(name);
const book = path.resolve(ROOT, arg('--book', 'books/aetherion-collected-edition'));
const artifactsDir = path.resolve(ROOT, arg('--artifacts-dir', path.join(book, 'proof-artifacts')));
const outJson = path.resolve(ROOT, arg('--out', path.join(book, 'acceptance/publication-acceptance.json')));
const outMd = path.resolve(ROOT, arg('--out-md', path.join(book, 'acceptance/publication-acceptance.md')));
const requirePageDiagnostics = flag('--require-page-diagnostics');

const readJson = (file, fallback = null) => (fs.existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const readFileSyncSafe = (file) => (fs.existsSync(file) ? readFileSync(file) : null);
const readBinary = (file) => (fs.existsSync(file) ? readFileSync(file) : null);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const parts = JSON.parse(readFileSync(path.join(book, 'parts.json'), 'utf8')).parts;
const sourceManifest = JSON.parse(readFileSync(path.join(book, 'source-manifest.json'), 'utf8'));
const edition = JSON.parse(readFileSync(path.join(book, 'edition.json'), 'utf8'));
const rights = JSON.parse(readFileSync(path.join(book, 'rights-manifest.json'), 'utf8'));
const founding = readJson(path.join(book, 'founding.json'));
const isbnative = readJson(path.join(book, 'isbnative/registry.journal.json'));
const isbnativeInspection = isbnative ? inspectIsbnativeJournal(path.join(book, 'isbnative/registry.journal.json')) : null;
const artifactManifest = readJson(path.join(artifactsDir, 'artifact-manifest.json'));
const checksums = readJson(path.join(artifactsDir, 'checksums.json')) || null;
const pageDiagnostics = readJson(path.join(artifactsDir, 'page-diagnostics.json'));
const layoutAudit = readJson(path.join(artifactsDir, 'layout-audit.json'));
const proof = readJson(path.join(artifactsDir, 'proof-report.json'));
const epubcheck = readJson(path.join(artifactsDir, 'epubcheck.json'));
const accessibility = readJson(path.join(artifactsDir, 'accessibility.json'));
const printPreflight = readJson(path.join(artifactsDir, 'print-preflight.json'));
const independent = readJson(path.join(artifactsDir, 'independent-acceptance.json'));

let actualFiles = null;
if (checksums && fs.existsSync(artifactsDir)) {
  actualFiles = {};
  for (const c of checksums.files || []) {
    const p = path.join(artifactsDir, c.file);
    if (fs.existsSync(p)) actualFiles[c.file] = sha256(readBinary(p) || Buffer.alloc(0));
  }
}

const generated = path.join(book, 'manuscript/generated');
let layoutAuditFallback = { unrestricted: 0, total: 0 };
if (fs.existsSync(generated)) {
  let total = 0;
  let unrestricted = 0;
  for (const entry of fs.readdirSync(generated).filter((f) => f.endsWith('.tex'))) {
    const audit = auditLatexTables(fs.readFileSync(path.join(generated, entry), 'utf8'));
    total += audit.total;
    unrestricted += audit.unrestricted;
  }
  layoutAuditFallback = { unrestricted, total };
}

const result = evaluateAcceptance({
  book,
  edition: { ...edition, status: edition.status || 'candidate-not-released' },
  editionRevision: arg('--revision', process.env.AETHERION_REVISION || ''),
  parts,
  sourceManifest,
  founding,
  rights,
  isbnative: isbnativeInspection,
  artifactManifest,
  checksums: checksums?.files || [],
  actualFiles,
  pageDiagnostics,
  layoutAudit: layoutAudit || layoutAuditFallback,
  proof,
  epubcheck,
  accessibility,
  printPreflight,
  independent,
  requirePageDiagnostics,
  release: {},
});

fs.mkdirSync(path.dirname(outJson), { recursive: true });
fs.writeFileSync(outJson, JSON.stringify(result, null, 2) + '\n');
const lines = [
  '# Publication Acceptance Gate',
    '',
    `Status: **${result.status}**`,
    `Exit code: ${result.exitCode}`,
    `Release blocked: ${result.releaseBlocked}`,
    '',
    '| Check | Severity | Result | Actual |',
    '|---|---:|---:|---|',
    ...result.checks.map((c) => `| ${c.id} | ${c.severity} | ${c.pass ? 'PASS' : 'FAIL/PENDING'} | ${String(c.actual).replace(/\|/g, '\\|')} |`),
    '',
];
fs.writeFileSync(outMd, lines.join('\n'));
console.log(`${result.status} (${result.exitCode}); ${result.summary.passed}/${result.summary.checks} checks passed`);
console.log(`Wrote ${path.relative(ROOT, outJson)}`);
process.exit(result.exitCode);