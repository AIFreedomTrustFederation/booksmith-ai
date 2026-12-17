#!/usr/bin/env node
// Constrain longtable column declarations in generated LaTeX.
//
// Usage:
//   node scripts/publishing/constrain-latex-tables.mjs <generated-dir>
//   node scripts/publishing/constrain-latex-tables.mjs <generated-dir> --check
//
// --check is used by acceptance: it fails if any longtable still has an
// unwrapped l/c/r column. Normal builds rewrite the generated files atomically.
import { constrainDirectory } from './bookforge-layout.mjs';

const dir = process.argv[2];
const check = process.argv.includes('--check');
if (!dir) {
  console.error('usage: constrain-latex-tables.mjs <generated-dir> [--check]');
  process.exit(64);
}

const result = constrainDirectory(dir, { check });
if (check) {
  if (result.blocked.length > 0) {
    console.error(`Unrestricted longtable columns in ${result.blocked.length} file(s):`);
    for (const b of result.blocked) console.error(`  ${b.file}: ${b.unrestricted}`);
    process.exit(1);
  }
  console.log(`Table layout OK: ${result.files} generated files, no unrestricted columns`);
} else {
  console.log(`Table layout: ${result.changed.length} file(s) changed; ${result.files} scanned`);
  for (const c of result.changed) console.log(`  ${c.file}: ${c.unrestricted} table(s) constrained`);
}