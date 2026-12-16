#!/usr/bin/env bash
# Booksmith (BookForge profile) build for the Aetherion collected edition.
# Verifies sources, regenerates LaTeX from verbatim Markdown, then compiles with
# XeLaTeX (no shell escape). It builds the reading PDF, the print PDF (6x9 trim with
# crop marks), the full-wrap cover (front, spine, back), the EPUB (epubcheck), the
# interactive HTML, the illustration library and the LaTeX source archive, and writes
# SHA-256 digests and page counts.
# Usage: scripts/aetherion/build-collected-edition.sh [OUTDIR]
# Box-local full proof (never committed): FOUNDING_TRANSCRIPT=/path/to/transcription.md
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BOOK="$ROOT/books/aetherion-collected-edition"
OUT="$BOOK/proof-artifacts"
if [ "$#" -ge 1 ]; then OUT="$1"; fi
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
cd "$ROOT"
export SOURCE_DATE_EPOCH="$(git log -1 --format=%ct 2>/dev/null || echo 1765843200)"
export FORCE_SOURCE_DATE=1
N=Aetherion_Second_Genesis_Collected_Edition
EXTRA=()
if [ -n "${FOUNDING_TRANSCRIPT:-}" ]; then EXTRA=(--founding-transcript "$FOUNDING_TRANSCRIPT"); N="LOCAL-ONLY_${N}_with_Part_I"; fi
rm -rf "$OUT/illustrations"
bash scripts/aetherion/check-part1-withheld.sh
python3 scripts/aetherion/build_collected_edition.py ${EXTRA[@]+"${EXTRA[@]}"} --epub "$OUT/$N.epub" --html "$OUT/$N.html" --library "$OUT/illustrations"
node scripts/aetherion/check-glyphs.mjs "$BOOK/manuscript/generated"
cd "$BOOK/manuscript"
rm -f main.aux main.toc main.lof main.out main.xdv main.fdb_latexmk main.fls main.idx main.ind main.ilg print.aux print.toc print.lof print.out print.xdv print.fdb_latexmk print.fls print.idx print.ind print.ilg
latexmk -xelatex -interaction=nonstopmode -halt-on-error -file-line-error main.tex
latexmk -xelatex -interaction=nonstopmode -halt-on-error -file-line-error print.tex
PAGES=$(pdfinfo main.pdf | awk '/^Pages:/{print $2}')
for i in 1 2; do xelatex -interaction=nonstopmode -halt-on-error "\def\pagecount{$PAGES}\input{cover.tex}" >/dev/null; done
cp main.pdf "$OUT/$N.pdf"; cp print.pdf "$OUT/${N}_print.pdf"; cp cover.pdf "$OUT/${N}_cover_wrap.pdf"
cp main.log "$OUT/build.log"
# Layout warnings of the reading edition, recorded with the artifacts.
python3 - "$OUT/layout-warnings.json" <<'PY'
import json, re, sys
log = open('main.log', encoding='utf-8', errors='replace').read()
rep = {'overfullHbox': len(re.findall(r'^Overfull \\hbox', log, re.M)), 'overfullVbox': len(re.findall(r'^Overfull \\vbox', log, re.M)),
       'multiplyDefinedLabels': len(re.findall(r'multiply defined', log)), 'undefinedReferences': len(re.findall(r'Reference `[^']*' undefined', log)),
       'otherWarnings': sorted(set(l.strip() for l in log.splitlines() if 'Warning' in l and 'Overfull' not in l and 'Underfull' not in l))}
json.dump(rep, open(sys.argv[1], 'w'), indent=2); print('layout warnings', {k: (v if not isinstance(v, list) else len(v)) for k, v in rep.items()})
PY
if grep -q 'Missing character' main.log; then echo 'missing glyphs in build log' >&2; exit 1; fi
# Part I: independent comparison of the typeset founding manuscript against the original PDF.
python3 "$ROOT/scripts/aetherion/compare_part1.py" --pdf main.pdf --aux main.aux \
  --original "$BOOK/manuscript/founding/founding-manuscript.pdf" \
  --provenance "$BOOK/manuscript/generated/part1-provenance.txt" --out "$OUT/part1-comparison.json"
# Cover panels at 300 dpi: back | spine | front, each including its 0.125 in outer bleed.
python3 - "$OUT" "$N" "$PAGES" <<'PY'
import subprocess, sys
out, n, pages = sys.argv[1], sys.argv[2], int(sys.argv[3])
dpi = 300; spine = pages * 0.002252
full = '%s/%s_cover_wrap.pdf' % (out, n)
panels = {'back': (0, 6.125), 'spine': (6.125, spine), 'front': (6.125 + spine, 6.125)}
for name, (x, w) in panels.items():
    subprocess.check_call(['pdftoppm', '-r', str(dpi), '-png', '-singlefile', '-x', str(int(x * dpi)), '-y', '0', '-W', str(max(1, int(round(w * dpi)))), '-H', str(int(9.25 * dpi)), full, '%s/%s_cover_%s' % (out, n, name)])
PY
# LaTeX source archive (reproducible tarball).
cd "$ROOT"
tar --sort=name --mtime="@$SOURCE_DATE_EPOCH" --owner=0 --group=0 --numeric-owner \
  --exclude='*.aux' --exclude='*.log' --exclude='*.toc' --exclude='*.lof' --exclude='*.out' --exclude='*.fls' \
  --exclude='*.fdb_latexmk' --exclude='*.xdv' --exclude='*.idx' --exclude='*.ind' --exclude='*.ilg' \
  --exclude='manuscript/main.pdf' --exclude='manuscript/print.pdf' --exclude='manuscript/cover.pdf' --exclude='manuscript/local' --exclude='proof-artifacts' \
  -cf - books/aetherion-collected-edition docs/infinitarian-press scripts/aetherion scripts/isbnative library/glossary.md library/concept-registry.json \
  | gzip -n > "$OUT/${N}_LaTeX_source.tar.gz"
cp "$BOOK/source-manifest.json" "$BOOK/edition.json" "$BOOK/rights-manifest.json" "$BOOK/milestones.json" "$OUT/"
cp "$BOOK/isbnative/registry.journal.json" "$OUT/isbnative-registry.journal.json"
cd "$OUT"
pdfinfo "$N.pdf" > pdfinfo.txt
pdffonts "$N.pdf" > pdffonts.txt
for f in "$N.pdf" "${N}_print.pdf" "${N}_cover_wrap.pdf"; do
  if pdffonts "$f" | awk 'NR>2 && $(NF-4)=="no"' | grep -q .; then echo "non-embedded font in $f" >&2; exit 1; fi
done
if [ -f /usr/share/java/epubcheck.jar ] && command -v java >/dev/null 2>&1; then java -jar /usr/share/java/epubcheck.jar "$N.epub" > epubcheck.txt 2>&1 || { cat epubcheck.txt >&2; exit 1; }; fi
{ xelatex --version | head -1; pandoc --version | head -1; } > toolchain.txt
python3 - "$N" <<'PY'
import hashlib, json, os, subprocess, sys
n = sys.argv[1]
def pages(p):
    return int([l.split()[1] for l in subprocess.check_output(['pdfinfo', p]).decode().splitlines() if l.startswith('Pages:')][0])
files = [n + '.pdf', n + '_print.pdf', n + '_cover_wrap.pdf', n + '_cover_front.png', n + '_cover_spine.png', n + '_cover_back.png', n + '.epub', n + '.html', n + '_LaTeX_source.tar.gz', 'illustrations/illustrations.json', 'part1-comparison.json', 'layout-warnings.json']
rec = []
for f in files:
    d = {'file': f, 'bytes': os.path.getsize(f), 'sha256': hashlib.sha256(open(f, 'rb').read()).hexdigest()}
    if f.endswith('.pdf'):
        d['pages'] = pages(f)
    rec.append(d)
json.dump({'schema': 'aift.booksmith.artifact-manifest.v1', 'artifacts': rec}, open('artifact-manifest.json', 'w'), indent=2)
with open('SHA256SUMS.txt', 'w') as s:
    for d in rec:
        s.write('%s  %s\n' % (d['sha256'], d['file']))
for d in rec:
    print(d['file'], d['bytes'], d.get('pages', ''), d['sha256'])
PY
grep Pages pdfinfo.txt
# Part I withholding guard retired: founder authorized publication of the founding manuscript (6:03 PM PST, Dec 15, 2026).
cd "$ROOT"
bash scripts/aetherion/check-part1-withheld.sh "$OUT"
