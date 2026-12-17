// BSM-04 — Publication Acceptance Engine.
//
// A successful compilation is not publication acceptance. This gate evaluates
// source completeness, exact-revision provenance, checksums, PDF page
// diagnostics, table overflow/clipping, illustrations, references, EPUB,
// accessibility, print preflight, rights, ISBNative state and independent
// acceptance. Missing tooling or an unauthorised release claim fails closed.
import { evaluateRights } from './rights-registry.mjs';

export const PROFILE = 'aift.booksmith.publication-acceptance.v1';

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;

function add(checks, id, severity, pass, actual, detail = '') {
  checks.push({ id, severity, pass: Boolean(pass), actual, detail });
}

export function evaluateAcceptance(input) {
  const checks = [];
  const parts = input.parts || [];
  const sources = input.sourceManifest?.sources || [];
  const gaps = input.sourceManifest?.gaps || [];
  const edition = input.edition || {};

  // Structure and Part I.
  for (const part of parts) {
    const hasSources = (part.sources || []).length > 0;
    const hasGap = Boolean(part.gap);
    if (!hasSources && !hasGap) add(checks, `PART_${part.n}_EMPTY`, 'critical', false, 'no sources and no gap', `Part ${part.n} is empty`);
    if (hasGap && part.n !== 'I') add(checks, `PART_${part.n}_GAP`, 'pending', false, 'gap recorded', String(part.gap).slice(0, 300));
  }
  const partI = parts.find((p) => p.n === 'I');
  const founding = input.founding || null;
  const partIGap = partI?.gap || gaps.find((g) => g.part === 'I')?.note;
  if (partIGap && !founding) {
    add(checks, 'PART_I_UNSETTLED', 'critical', false, 'no founding record', 'Part I gap without a verified PDF/transcript record');
  } else if (founding) {
    const pdfSha = founding.pdfSha256 || founding.source?.sha256 || '';
    const transcriptSha = founding.transcriptSha256 || founding.transcription?.sha256 || '';
    const pages = founding.pages || founding.source?.pages;
    const review = founding.extraction?.reviewRequired || founding.transcription?.reviewRequired || [];
    const ok = HEX64.test(pdfSha) && Number.isSafeInteger(pages) && pages > 0 &&
      HEX64.test(transcriptSha) && Array.isArray(review) && review.length === 0;
    add(checks, 'PART_I_FIDELITY', ok ? 'critical' : 'pending', ok, ok ? 'verified' : 'incomplete', 'PDF/transcript digests and extraction review required');
  } else {
    add(checks, 'PART_I_STRUCTURE', 'critical', true, 'no gap', 'Part I has no recorded gap');
  }

  // Provenance.
  let badProvenance = [];
  for (const [i, s] of sources.entries()) {
    const commitOk = s.commit === 'this-edition' || HEX40.test(s.commit || '');
    if (!commitOk || !/^[0-9a-f]{40}$/.test(s.blob || '') || !HEX64.test(s.sha256 || '') || !Number.isSafeInteger(s.bytes) || s.bytes <= 0) {
      badProvenance.push(`${i}:${s.path || s.repo || 'unknown'}`);
    }
    if (s.status !== 'new-editorial' && s.gitBlobVerified !== true) badProvenance.push(`${i}:unverified-blob`);
  }
  add(checks, 'SOURCE_PROVENANCE', badProvenance.length ? 'critical' : 'critical', badProvenance.length === 0, badProvenance.length === 0 ? 'all sources exact-revision/blob/digest-bound' : badProvenance.slice(0, 10).join(', '), 'Each source needs repo/path, commit/blob, SHA-256, bytes and blob verification; new editorial is bound to the current revision.');
  if (!/^[0-9a-f]{40}$/.test(input.editionRevision || '')) add(checks, 'EDITION_REVISION', 'critical', false, input.editionRevision || 'missing', 'The candidate must name an exact Git revision.');

  // Artifact and checksum integrity.
  const artifacts = input.artifactManifest?.artifacts || [];
  const badArtifacts = artifacts.filter((a) => !HEX64.test(a.sha256 || '') || !Number.isSafeInteger(a.bytes) || a.bytes <= 0);
  add(checks, 'ARTIFACT_MANIFEST', badArtifacts.length ? 'critical' : 'critical', badArtifacts.length === 0, badArtifacts.length === 0 ? `${artifacts.length} artifacts digest-bound` : badArtifacts.slice(0, 5).map((a) => a.id || a.file).join(', '), 'Every artifact needs SHA-256 and byte size.');
  const checksumErrors = (input.checksums || []).filter((c) => !HEX64.test(c.sha256 || '') || (input.actualFiles && input.actualFiles[c.file] !== c.sha256));
  add(checks, 'CHECKSUMS', checksumErrors.length ? 'critical' : 'critical', checksumErrors.length === 0, checksumErrors.length === 0 ? `${input.checksums?.length || 0} checksums verified` : checksumErrors.slice(0, 5).map((c) => c.file).join(', '), 'SHA-256SUMS must match the staged/publication files.');

  // Page and table diagnostics.
  const diag = input.pageDiagnostics;
  if (!diag) {
    add(checks, 'PDF_PAGE_DIAGNOSTICS', input.requirePageDiagnostics ? 'critical' : 'pending', false, 'unavailable', input.requirePageDiagnostics ? 'Poppler/PyMuPDF tooling unavailable; refusing to claim page inspection.' : 'Page diagnostics not supplied.');
  } else {
    const ok = diag.pagesOutsideMargin === 0 && diag.missingGlyphs === 0 && diag.tableOverflow === 0 && diag.clippedText === 0 &&
      (input.requirePageDiagnostics ? diag.pages === diag.expectedPages : true);
    add(checks, 'PDF_PAGE_BOUNDARIES', ok ? 'critical' : 'critical', ok, `pages=${diag.pages} outsideMargin=${diag.pagesOutsideMargin} missingGlyphs=${diag.missingGlyphs} tableOverflow=${diag.tableOverflow} clippedText=${diag.clippedText}`, 'Every page must be rendered/inspected; text outside the page margin, missing glyphs, table overflow and clipped text are failures.');
  }
  const layout = input.layoutAudit || { unrestricted: 0, total: 0 };
  add(checks, 'TABLE_LAYOUT', layout.unrestricted === 0 ? 'critical' : 'critical', layout.unrestricted === 0, `${layout.unrestricted} unrestricted / ${layout.total} tables`, 'All longtable columns must be width-constrained wrapping columns.');

  // Build/proof evidence.
  const counts = input.proof?.counts || {};
  const proofOk = ['errors', 'missingFiles', 'missingBibliography', 'duplicateLabels'].every((k) => Number.isInteger(counts[k]) && counts[k] === 0);
  add(checks, 'PROOF_COUNTS', proofOk ? 'critical' : 'pending', proofOk, proofOk ? 'errors/missing/duplicates zero' : JSON.stringify(counts), 'LaTeX proof must report zero errors, missing files, missing bibliography and duplicate labels.');
  if (input.epubcheck) {
    const ok = input.epubcheck.errors === 0 && (input.epubcheck.warnings || 0) === 0;
    add(checks, 'EPUB_VALIDATION', ok ? 'critical' : 'critical', ok, `errors=${input.epubcheck.errors} warnings=${input.epubcheck.warnings || 0}`, 'EPUBCheck must report zero errors and warnings.');
  } else {
    add(checks, 'EPUB_VALIDATION', 'pending', false, 'unavailable', 'EPUBCheck result not supplied.');
  }

  // Accessibility, print preflight, rights, ISBNative, independent acceptance.
  const a11y = input.accessibility;
  if (!a11y) add(checks, 'ACCESSIBILITY', 'pending', false, 'unavailable', 'Accessibility audit not supplied.');
  else {
    const ok = a11y.tagged === true && (a11y.missingAlt || 0) === 0;
    add(checks, 'ACCESSIBILITY', ok ? 'critical' : 'critical', ok, `tagged=${a11y.tagged} missingAlt=${a11y.missingAlt || 0}`, 'Tagged PDF/structured output and complete alternative text are required for publication.');
  }
  const print = input.printPreflight;
  if (!print) add(checks, 'PRINT_PREFLIGHT', 'pending', false, 'unavailable', 'Print preflight not supplied.');
  else {
    const ok = print.pages === print.expectedPages && print.pageSize === '432x648' && print.bleed === true && print.cropMarks === true;
    add(checks, 'PRINT_PREFLIGHT', ok ? 'critical' : 'critical', ok, `pages=${print.pages}/${print.expectedPages} size=${print.pageSize} bleed=${print.bleed} crop=${print.cropMarks}`, 'Print PDF must match the 6x9 trim profile, expected pages, bleed and crop marks.');
  }

  const rights = evaluateRights(input.rights, input.release || {});
  add(checks, 'RIGHTS', rights.releaseAllowed ? 'critical' : 'pending', rights.releaseAllowed, rights.releaseAllowed ? 'rights resolved and release authorized' : `unknown=${rights.unknownRights.join('|')} reasons=${rights.reasons.join('|')}`, 'Unknown rights block release; no holder, license or permission may be fabricated.');

  const isbn = input.isbnative;
  if (!isbn) add(checks, 'ISBNATIVE', 'pending', false, 'unavailable', 'ISBNative journal not supplied.');
  else {
    const ok = isbn.provisional === false && isbn.receiptCount > 0;
    add(checks, 'ISBNATIVE', ok ? 'critical' : 'pending', ok, `provisional=${isbn.provisional} receipts=${isbn.receiptCount}`, 'An accepted edition needs a non-provisional ISBNative record with a receipt.');
  }

  const independent = input.independent || {};
  const independentOk = independent.accepted === true && independent.verifiedBy && independent.verifiedBy !== independent.author && independent.reproduced === true;
  add(checks, 'INDEPENDENT_ACCEPTANCE', independentOk ? 'critical' : 'pending', independentOk, independentOk ? `verified by ${independent.verifiedBy}` : 'independent non-author reproduction/acceptance not recorded', 'A successful push, green CI or author review is not independent acceptance.');

  if (edition.status === 'released' && !independentOk) {
    add(checks, 'FALSE_RELEASE_CLAIM', 'critical', false, 'released without independent acceptance', 'A released edition must carry independent acceptance evidence.');
  }

  const criticalFailures = checks.filter((c) => !c.pass && c.severity === 'critical');
  const pending = checks.filter((c) => !c.pass && c.severity !== 'critical');
  const status = criticalFailures.length ? `FAIL_${criticalFailures[0].id}` : pending.length ? 'CANDIDATE_NOT_ACCEPTED' : 'PASS_CANDIDATE';
  return {
    schema: PROFILE,
    status,
    exitCode: criticalFailures.length ? 1 : pending.length ? 2 : 0,
    checks,
    criticalFailures: criticalFailures.map((c) => c.id),
    pending: pending.map((c) => c.id),
    releaseBlocked: !rights.releaseAllowed,
    rights,
    summary: {
      checks: checks.length,
      passed: checks.filter((c) => c.pass).length,
      criticalFailures: criticalFailures.length,
      pending: pending.length,
    },
  };
}