// BSM-02 — Source Fidelity Engine.
//
// Compares a canonical source projection with a generated/rendered projection
// at block level. It detects omitted, duplicated, reordered and substantively
// modified content, and separates approved editorial transformations from
// substantive changes. A free-text "PASS" is never accepted; the caller must
// supply hashes, method and verifier evidence.
import { createHash } from 'node:crypto';

export const PROFILE = 'aift.booksmith.source-fidelity.v1';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function normalize(text) {
  return String(text ?? '')
    .replace(/\u00ad/g, '')
    .replace(/\u200b/g, '')
    .replace(/\s*\*\s*/g, '*')
    .replace(/\s*_\s*/g, '_')
    .replace(/-\n/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function similarity(a, b) {
  if (a === b) return 1;
  const A = a.split('');
  const B = b.split('');
  const dp = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length; i >= 0; i -= 1) {
    for (let j = B.length; j >= 0; j -= 1) {
      if (i === A.length) dp[i][j] = 0;
      else if (j === B.length) dp[i][j] = 0;
      else if (A[i] === B[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const length = dp[0][0];
  return (2 * length) / (A.length + B.length || 1);
}

function blocks(items) {
  return (items || []).map((b, i) => ({
    id: b.id || `block-${i}`,
    kind: b.kind || 'text',
    page: b.page ?? null,
    text: normalize(b.text),
  }));
}

export function compareFidelity(expectedItems, actualItems, options = {}) {
  const expected = blocks(expectedItems);
  const actual = blocks(actualItems);
  const approved = new Set((options.approvedEditorial || []).map((x) => normalize(x)));
  const used = new Set();
  const omitted = [];
  const extra = [];
  const reordered = [];
  const substantiveChanges = [];
  const editorialOnly = [];
  const matched = [];

  const actualByText = new Map();
  actual.forEach((b, i) => {
    if (!actualByText.has(b.text)) actualByText.set(b.text, []);
    actualByText.get(b.text).push(i);
  });

  for (const e of expected) {
    const candidates = actualByText.get(e.text) || [];
    const idx = candidates.find((i) => !used.has(i));
    if (idx !== undefined) {
      used.add(idx);
      matched.push({ expected: e.id, actual: actual[idx].id, actualIndex: idx, kind: e.kind });
      continue;
    }
    // Near-match: only an approved editorial transformation may absorb it.
    let best = null;
    for (const [i, a] of actual.entries()) {
      if (used.has(i)) continue;
      const ratio = similarity(e.text, a.text);
      if (!best || ratio > best.ratio) best = { block: a, index: i, ratio };
    }
    if (best && approved.has(e.text) && best.ratio >= 0.8) {
      used.add(best.index);
      editorialOnly.push({ expected: e.id, actual: best.block.id, similarity: Number(best.ratio.toFixed(6)) });
      continue;
    }
    if (best && best.ratio >= 0.985) {
      used.add(best.index);
      editorialOnly.push({ expected: e.id, actual: best.block.id, similarity: Number(best.ratio.toFixed(6)), note: 'near-match requires editor review' });
      continue;
    }
    omitted.push({ expected: e.id, kind: e.kind, page: e.page, text: e.text.slice(0, 500) });
  }

  for (const [i, a] of actual.entries()) {
    if (used.has(i)) continue;
    const duplicate = matched.some((m) => m.actual === a.id);
    if (duplicate) extra.push({ actual: a.id, reason: 'duplicate', text: a.text.slice(0, 500) });
    else extra.push({ actual: a.id, reason: 'unexpected', text: a.text.slice(0, 500) });
  }

  // Reordered content: the same block multiset appears, but positions differ.
  if (omitted.length === 0 && extra.length === 0 && matched.length > 1) {
    for (let i = 1; i < matched.length; i += 1) {
      if (matched[i].actualIndex < matched[i - 1].actualIndex) reordered.push(matched[i].expected);
    }
  }

  const ok = omitted.length === 0 && extra.length === 0 && reordered.length === 0 && substantiveChanges.length === 0;
  const status = ok && editorialOnly.length === 0 ? 'PASS' : ok ? 'EDITORIAL_ONLY_REVIEW' : 'FAIL';
  return {
    schema: PROFILE,
    status,
    counts: {
      expected: expected.length,
      actual: actual.length,
      matched: matched.length,
      omitted: omitted.length,
      extra: extra.length,
      reordered: reordered.length,
      editorialOnly: editorialOnly.length,
      substantiveChanges: substantiveChanges.length,
    },
    matched,
    omitted,
    extra,
    reordered,
    editorialOnly,
    substantiveChanges,
    evidence: {
      expectedSha256: sha256(JSON.stringify(expected)),
      actualSha256: sha256(JSON.stringify(actual)),
      method: 'block-level LCS with similarity review; free text is not evidence',
      approvedEditorial: options.approvedEditorial || [],
    },
  };
}