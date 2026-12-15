#!/usr/bin/env bash
# Booksmith (BookForge profile) build for the Aetherion collected edition.
# Verifies sources, regenerates LaTeX from verbatim Markdown, compiles with
# XeLaTeX (no shell escape), builds EPUB, and writes SHA-256 digests.
# Usage: scripts/aetherion/build-collected-edition.sh [OUTDIR]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BOOK="$ROOT/books/aetherion-collected-edition"
OUT="$BOOK/proof-artifacts"
if [ "$#" -ge 1 ]; then OUT="$1"; fi
mkdir -p "$OUT"
cd "$ROOT"
# Reproducible timestamps: pin PDF dates and IDs to the last commit time.
export SOURCE_DATE_EPOCH="$(git log -1 --format=%ct 2>/dev/null || echo 1765843200)"
export FORCE_SOURCE_DATE=1
python3 scripts/aetherion/build_collected_edition.py --epub "$OUT/Aetherion_Second_Genesis_Collected_Proof.epub"
cd "$BOOK/manuscript"
rm -f main.aux main.toc main.lof main.out main.xdv main.fdb_latexmk main.fls
latexmk -xelatex -interaction=nonstopmode -halt-on-error -file-line-error main.tex
cp main.pdf "$OUT/Aetherion_Second_Genesis_Collected_Proof.pdf"
cp main.log "$OUT/build.log"
cp "$BOOK/source-manifest.json" "$BOOK/edition.json" "$OUT/"
if grep -q 'Missing character' main.log; then echo 'missing glyphs in build log' >&2; exit 1; fi
cd "$OUT"
pdfinfo Aetherion_Second_Genesis_Collected_Proof.pdf > pdfinfo.txt
pdffonts Aetherion_Second_Genesis_Collected_Proof.pdf > pdffonts.txt
if awk 'NR>2 && $(NF-4)=="no"' pdffonts.txt | grep -q .; then echo 'non-embedded font' >&2; exit 1; fi
if [ -f /usr/share/java/epubcheck.jar ] && command -v java >/dev/null 2>&1; then java -jar /usr/share/java/epubcheck.jar Aetherion_Second_Genesis_Collected_Proof.epub > epubcheck.txt 2>&1 || { cat epubcheck.txt >&2; exit 1; }; fi
{ xelatex --version | head -1; pandoc --version | head -1; } > toolchain.txt
sha256sum Aetherion_Second_Genesis_Collected_Proof.pdf Aetherion_Second_Genesis_Collected_Proof.epub source-manifest.json edition.json > SHA256SUMS.txt
cat SHA256SUMS.txt
grep Pages pdfinfo.txt
