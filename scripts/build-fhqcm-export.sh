#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SLUG="${1:-fhqcm}"
[[ "$SLUG" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ ]] || { echo "Invalid book slug" >&2; exit 1; }
EXPORT_DIR="$ROOT/books/$SLUG/exports/latex"
OUT_DIR="$ROOT/books/$SLUG/exports/pdf"
test -f "$EXPORT_DIR/main.tex"
mkdir -p "$OUT_DIR"
STAGE="$(mktemp -d "$OUT_DIR/.latex-build.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT
cd "$EXPORT_DIR"
# Preserve diagnostics even on failure; never promote an old PDF.
trap 'if [ -f "$STAGE/main.log" ]; then cp "$STAGE/main.log" "$OUT_DIR/last-build.log"; fi; rm -rf "$STAGE"' EXIT
ENGINE="${BOOKSMITH_LATEX_ENGINE:-xelatex}"
case "$ENGINE" in
  xelatex) MODE=-pdfxe ;;
  lualatex) MODE=-pdflua ;;
  pdflatex) MODE=-pdf ;;
  *) echo "Unsupported engine: $ENGINE" >&2; exit 1 ;;
esac
command -v "$ENGINE" >/dev/null || { echo "Missing $ENGINE" >&2; exit 1; }
command -v latexmk >/dev/null || { echo "Missing latexmk (required for bibliography and reference convergence)" >&2; exit 1; }
command -v pdfinfo >/dev/null || { echo "Missing pdfinfo" >&2; exit 1; }
latexmk -norc "$MODE" -interaction=nonstopmode -halt-on-error -file-line-error -outdir="$STAGE" main.tex
test -s "$STAGE/main.pdf"
pdfinfo "$STAGE/main.pdf" > "$STAGE/pdfinfo.txt"
grep -Eq '^Pages:[[:space:]]+[1-9][0-9]*' "$STAGE/pdfinfo.txt"
if grep -Eiq 'There were undefined (references|citations)|Citation .* undefined|Reference .* undefined|Missing character:' "$STAGE/main.log"; then
  echo "Unresolved references, citations or glyphs; refusing PDF promotion" >&2
  exit 1
fi
for f in "$STAGE"/main.* "$STAGE/pdfinfo.txt"; do
  [ -f "$f" ] || continue
  [ "$f" != "$STAGE/main.pdf" ] || continue
  cp "$f" "$OUT_DIR/"
done
mv -f "$STAGE/main.pdf" "$OUT_DIR/main.pdf"
echo "Verified fresh PDF: $OUT_DIR/main.pdf"
