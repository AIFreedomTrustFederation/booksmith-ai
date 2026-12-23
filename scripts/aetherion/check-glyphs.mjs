#!/usr/bin/env node
// Fail if any generated LaTeX file still contains a pictograph or emoji code point
// that the edition's text fonts (TeX Gyre, DejaVu) do not provide.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
if (!dir) { console.error('usage: check-glyphs.mjs <generated-dir>'); process.exit(64); }
const bad = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F\u200D]/u;
let failures = 0;
for (const name of readdirSync(dir).filter((n) => n.endsWith('.tex')).sort()) {
  const lines = readFileSync(path.join(dir, name), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const m = line.match(bad);
    if (m) { failures += 1; console.error(name + ':' + (i + 1) + ': unsupported glyph U+' + m[0].codePointAt(0).toString(16).toUpperCase()); }
  });
}
if (failures) { console.error('glyph check failed: ' + failures + ' line(s)'); process.exit(1); }
console.log('glyph check OK: no unsupported pictographs in generated LaTeX');
