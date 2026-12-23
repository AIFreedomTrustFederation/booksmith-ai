// BookForge table layout planner.
//
// The collected edition's LaTeX contains longtable column specs such as
// @{}ll@{} and @{}lll@{}. A bare "l" column does not wrap; a long term or URL
// then pushes the table past the text block and clips the page. This module
// replaces unrestricted columns with p{} columns whose widths sum to the
// available text width, and audits generated LaTeX for any remaining
// unrestricted column.
import { writeFileSync, renameSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const TABLE_OPEN = /\\begin\{longtable\}(\[[^\]]*\])?\{((?:[^{}]|\{[^{}]*\})*)\}/g;
const COLUMN = /[lcrXpb]/g;
const PICTOGRAPHS = [
  ['🛠', '[tool]'], ['✅', '[ok]'], ['❌', '[fail]'], ['⬜', '[todo]'],
  ['📜', '[document]'], ['🧾', '[receipt]'], ['🟡', '[pending]'],
  ['⚠', '[warning]'],
];

export function sanitizePictographs(text) {
  let out = String(text);
  for (const [glyph, label] of PICTOGRAPHS) out = out.split(glyph).join(label);
  return out.replace(/\uFE0F/g, '').replace(/\u200D/g, '');
}

const WIDTH_SETS = {
  1: [1],
  2: [0.24, 0.76],
  3: [0.18, 0.28, 0.54],
  4: [0.16, 0.20, 0.28, 0.36],
  5: [0.14, 0.18, 0.22, 0.24, 0.22],
  6: [0.12, 0.16, 0.20, 0.22, 0.18, 0.18],
};

function columnCount(spec) {
  return (spec.match(COLUMN) || []).length;
}

function widthsFor(count) {
  return WIDTH_SETS[count] || Array.from({ length: count }, (_, i) => 1 / count);
}

export function constrainedColumnSpec(spec) {
  const count = columnCount(spec);
  if (count === 0) return spec;
  // If the source already uses explicit p/X columns, preserve it but verify
  // that every column is a wrapping column. The caller audits the result.
  if (!/[lcr]/.test(spec) && /[pX]/.test(spec)) return spec;
  const widths = widthsFor(count);
  const sum = widths.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 1) > 1e-9) throw new Error(`WIDTH_SUM_${sum}`);
  return '@{}' + widths
    .map((w) => `p{${w.toFixed(2)}\\textwidth}`)
    .join('') + '@{}';
}

const VERBATIM = /\\begin\{verbatim\}([\s\S]*?)\\end\{verbatim\}/g;

function splitCodeLine(line, max) {
  const indent = line.match(/^\s*/)[0];
  let best = -1;
  for (let i = max; i < line.length - 1; i += 1) {
    if (line[i] === ' ') {
      best = i;
      if (i > Math.floor(max * 1.4)) break;
    }
  }
  if (best < 0) return line;
  return `${line.slice(0, best)}\n${indent}${line.slice(best + 1)}`;
}

function wrapCodeBlocks(latex) {
  return latex.replace(VERBATIM, (match, body) => {
    const lines = body.split('\n');
    if (lines.every((line) => line.length <= 100)) return match;
    return `\\begin{verbatim}${lines.map((line) => (line.length > 100 ? splitCodeLine(line, 100) : line)).join('\n')}\\end{verbatim}`;
  });
}

export function constrainLatexTables(latex) {
  return wrapCodeBlocks(sanitizePictographs(latex).replace(TABLE_OPEN, (match, position, spec) => {
    const next = constrainedColumnSpec(spec);
    return `\\begin{longtable}${position || ''}{${next}}`;
  }));
}

export function auditLatexTables(latex) {
  const tables = [];
  let unrestricted = 0;
  let index = 0;
  for (const match of latex.matchAll(TABLE_OPEN)) {
    index += 1;
    const [, position = '', spec] = match;
    const count = columnCount(spec);
    const badColumns = (spec.match(/[lcr]/g) || []).length;
    if (badColumns > 0) unrestricted += 1;
    tables.push({
      index,
      position: position.trim(),
      spec,
      columns: count,
      unrestrictedColumns: badColumns,
      constrained: badColumns === 0,
    });
  }
  return { tables, unrestricted, total: tables.length };
}

export function constrainDirectory(dir, { check = false } = {}) {
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.tex'))
    .map((e) => path.join(dir, e.name))
    .sort();
  const changed = [];
  const blocked = [];
  for (const file of files) {
    const before = readFileSync(file, 'utf8');
    const audit = auditLatexTables(before);
    if (check) {
      if (audit.unrestricted > 0) blocked.push({ file, unrestricted: audit.unrestricted });
      continue;
    }
    const after = constrainLatexTables(before);
    if (after === before) continue;
    const tmp = `${file}.tmp-${process.pid}`;
    writeFileSync(tmp, after);
    renameSync(tmp, file);
    changed.push({ file, tables: audit.total, unrestricted: audit.unrestricted });
  }
  return { files: files.length, changed, blocked, check };
}