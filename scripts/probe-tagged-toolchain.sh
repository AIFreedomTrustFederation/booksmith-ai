#!/usr/bin/env bash
set -euo pipefail
umask 077
out="$(mktemp -d "$HOME/booksmith-tagged-toolchain.XXXXXXXX")"
echo "Evidence: $out"
command -v lualatex
lualatex --version | tee "$out/version.txt"
grep -qi 'LuaHBTeX' "$out/version.txt" || { echo "LuaLaTeX must invoke LuaHBTeX"; exit 2; }
cd "$out"
cat > main.tex <<'TEX'
\DocumentMetadata{lang=en-US,tagging=on}
\documentclass{article}
\usepackage{fontspec}
\usepackage{amsmath}
\usepackage{hyperref}
\hypersetup{pdftitle={Booksmith accessibility capability probe},pdfauthor={Booksmith test fixture}}
\begin{document}
\section{Capability probe}
This synthetic fixture checks tagged text and mathematics.
\[
a^2+b^2=c^2
\]
\end{document}
TEX
if ! latexmk -lualatex -interaction=nonstopmode -halt-on-error -file-line-error -latexoption=-no-shell-escape main.tex >compile.log 2>&1; then
  tail -n 80 compile.log
  exit 2
fi
pdfinfo main.pdf | tee metadata.txt
grep -Eq '^Tagged:[[:space:]]+yes' metadata.txt || exit 2
pdfinfo -struct main.pdf >structure.txt
test -s structure.txt
pdftotext main.pdf text.txt
grep -q 'synthetic fixture' text.txt
sha256sum main.pdf
echo "PASS: LuaHBTeX tagged PDF capability; PDF/UA conformance requires separate validation."
