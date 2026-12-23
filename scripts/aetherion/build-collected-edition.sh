#!/usr/bin/env bash
# Booksmith (BookForge profile) build for the Aetherion collected edition.
# Verifies sources, regenerates LaTeX from verbatim Markdown, then compiles (no shell
# escape). The reading PDF is tagged (PDF 2.0 structure tree, language, alternative text):
# manuscript/tagged.tex under LuaLaTeX. The print PDF places those same pages on the print
# sheet (6x9 trim, crop marks; manuscript/print.tex, XeLaTeX). It also builds the
# full-wrap cover (front, spine, back), the EPUB (epubcheck), the
# interactive HTML, the illustration library and the LaTeX source archive, and writes
# SHA-256 digests and page counts, then inspects every page (scripts/publishing/page-diagnostics.py)
# and writes the evidence files read by the publication acceptance gate.
# Part I (the founding manuscript) is typeset from manuscript/founding/part-i.md.
# Usage: scripts/aetherion/build-collected-edition.sh [OUTDIR]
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
rm -rf "$OUT/illustrations"
# Part I must be the current conversion of the founding PDF (needs PyMuPDF; skipped if absent).
if python3 -c 'import pymupdf' 2>/dev/null; then python3 scripts/aetherion/founding_to_markdown.py --check; else echo 'PyMuPDF not installed: Part I freshness check skipped' >&2; fi
python3 scripts/aetherion/build_collected_edition.py --epub "$OUT/$N.epub" --html "$OUT/$N.html" --library "$OUT/illustrations"
node scripts/aetherion/check-glyphs.mjs "$BOOK/manuscript/generated"
cd "$BOOK/manuscript"
rm -f tagged.aux tagged.toc tagged.lof tagged.out tagged.fdb_latexmk tagged.fls tagged.idx tagged.ind tagged.ilg main.aux main.toc main.lof main.out main.xdv main.fdb_latexmk main.fls main.idx main.ind main.ilg print.aux print.toc print.lof print.out print.xdv print.fdb_latexmk print.fls print.idx print.ind print.ilg
latexmk -lualatex -interaction=nonstopmode -halt-on-error -file-line-error tagged.tex
latexmk -xelatex -interaction=nonstopmode -halt-on-error -file-line-error print.tex
PAGES=$(pdfinfo tagged.pdf | awk '/^Pages:/{print $2}')
for i in 1 2; do xelatex -interaction=nonstopmode -halt-on-error "\def\pagecount{$PAGES}\input{cover.tex}" >/dev/null; done
cp tagged.pdf "$OUT/$N.pdf"; cp print.pdf "$OUT/${N}_print.pdf"; cp cover.pdf "$OUT/${N}_cover_wrap.pdf"
cp tagged.log "$OUT/build.log"
if grep -q 'Missing character' tagged.log; then echo 'missing glyphs in build log' >&2; exit 1; fi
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
  --exclude='__pycache__' --exclude='*.pyc' \
  --exclude='manuscript/main.pdf' --exclude='manuscript/tagged.pdf' --exclude='manuscript/print.pdf' --exclude='manuscript/cover.pdf' --exclude='manuscript/local' --exclude='proof-artifacts' \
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
{ lualatex --version | head -1; xelatex --version | head -1; pandoc --version | head -1; pdftoppm -v 2>&1 | head -1; } > toolchain.txt
python3 - "$N" <<'PY'
import hashlib, json, os, subprocess, sys
n = sys.argv[1]
def pages(p):
    return int([l.split()[1] for l in subprocess.check_output(['pdfinfo', p]).decode().splitlines() if l.startswith('Pages:')][0])
files = [n + '.pdf', n + '_print.pdf', n + '_cover_wrap.pdf', n + '_cover_front.png', n + '_cover_spine.png', n + '_cover_back.png', n + '.epub', n + '.html', n + '_LaTeX_source.tar.gz', 'illustrations/illustrations.json']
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
# Inspect every page of the reading and print PDFs and write the acceptance evidence files
# (page-diagnostics, print-preflight, accessibility, proof-report, epubcheck, layout-audit,
# checksums). Needs PyMuPDF. AETHERION_STRICT=1 fails the build on any page defect.
cd "$ROOT"
if python3 -c 'import pymupdf' 2>/dev/null; then
  python3 scripts/publishing/page-diagnostics.py "$OUT" "$N" "$BOOK" ${AETHERION_STRICT:+--strict}
else
  echo 'PyMuPDF not installed: page diagnostics skipped' >&2
fi
# Independent check of the typeset Part I against the original founding PDF (needs pypdf):
# the printed pages of the founding manuscript must contain every character of the original.
if python3 -c 'import pypdf' 2>/dev/null; then
  python3 scripts/aetherion/compare_part1.py --pdf "$OUT/$N.pdf" --aux "$BOOK/manuscript/tagged.aux" \
    --original "$BOOK/manuscript/founding/founding-manuscript.pdf" --out "$OUT/part1-comparison.json"
else
  echo 'pypdf not installed: Part I comparison skipped' >&2
fi
