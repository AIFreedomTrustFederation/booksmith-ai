#!/usr/bin/env bash
set -uo pipefail
umask 077
slug="${1:-towards-a-unified-reality}"
[[ "$slug" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ ]] || exit 64
root="$(git rev-parse --show-toplevel)" || exit 1
sha="$(git -C "$root" rev-parse HEAD)" || exit 1
evidence="$(mktemp -d "$HOME/booksmith-acceptance.XXXXXXXX")" || exit 1
work="$evidence/workspace"
mkdir -p "$work" "$evidence/logs"
git -C "$root" archive "$sha" | tar -x -C "$work" || exit 1
cd "$work" || exit 1
export NEXT_TELEMETRY_DISABLED=1 TZ=UTC FORCE_SOURCE_DATE=1
export SOURCE_DATE_EPOCH="$(git -C "$root" show -s --format=%ct "$sha")"
printf '%s\n' "$sha" > "$evidence/source-commit"
printf 'check\tstatus\n' > "$evidence/results.tsv"
failed=0
run() {
  local name="$1"; shift
  printf '\n== %s ==\n' "$name"
  "$@" >"$evidence/logs/$name.log" 2>&1
  local rc=$?
  printf '%s\t%s\n' "$name" "$rc" >> "$evidence/results.tsv"
  if ((rc)); then failed=1; tail -n 12 "$evidence/logs/$name.log"; fi
  printf 'exit=%s\n' "$rc"
  return "$rc"
}
skip() { printf '%s\tBLOCKED\n' "$1" >> "$evidence/results.tsv"; failed=1; }
for tool in node npm latexmk xelatex lualatex pdflatex bibtex biber pandoc pdfinfo pdftotext pdffonts; do
  run "tool-$tool" command -v "$tool" || :
done
prepare_dependencies() {
  if [[ -n "${BOOKSMITH_REUSE_DEPS:-}" ]]; then
    local previous
    previous="$(cd "$BOOKSMITH_REUSE_DEPS" && pwd -P)" || return 1
    [[ -d "$previous/node_modules" ]] || return 1
    cmp -s package.json "$previous/package.json" || { echo "Package manifest changed; fresh install required"; return 1; }
    cmp -s package-lock.json "$previous/package-lock.json" || { echo "Lockfile changed; fresh install required"; return 1; }
    awk -F '\t' '$1=="dependencies" && $2=="0"{ok=1} END{exit !ok}' "$previous/../results.tsv" || return 1
    ln -s "$previous/node_modules" node_modules || return 1
    echo "Reused dependencies from $previous (matching manifests and recorded successful installation)"
  else
    npm ci --ignore-scripts --no-audit --no-fund
  fi
}
if run dependencies prepare_dependencies; then
  run regressions node --test tests/scholarly-gate.test.mjs tests/pdf-quality.test.mjs tests/latex-renderer.test.mjs || :
  run mathml-regressions python3 -m unittest discover -s tests -p test_mathml_review_queue.py -v || :
  run registry npm run registry:build || :
  run library npm run validate:library:v2 || :
  run lint npm run lint || :
  run runtime node scripts/runtime/smoke-test.mjs || :
  if run render npm run render:latex -- "$slug"; then
    run integrity node scripts/validate-latex-integrity.mjs "$slug" || :
    run figures node scripts/figure-registry-v1.mjs "$slug" || :
    run bibliography node scripts/bibliography-audit-v2.mjs "$slug" || :
    run scholarly-review-queue node scripts/scholarly-review-queue.mjs "$slug" || :
    run scholarly-preflight node scripts/scholarly-gate.mjs "$slug" --preflight || :
    run reproducibility node scripts/reproducible-publication-build.mjs "$slug" || :
    pdf="books/$slug/exports/pdf"
    if [[ -s "$pdf/main.pdf" && -s "$pdf/main.log" ]]; then
      run proof node scripts/proof-report.mjs "$slug" || :
      run pdf-quality node scripts/pdf-quality.mjs "$slug" || :
      run fonts pdffonts "$pdf/main.pdf" || :
      run metadata pdfinfo "$pdf/main.pdf" || :
      run references node scripts/reference-intelligence-v1.mjs "$slug" || :
      run figure-assets node scripts/figure-asset-audit-v1.mjs "$slug" || :
      run figure-intelligence node scripts/figure-intelligence-v1.mjs "$slug" || :
      run quality node scripts/quality-gate.mjs "$slug" || :
      run publication node scripts/publication-gate-v2.mjs "$slug" || :
      run packet node scripts/build-publishing-packet.mjs "$slug" || :
      if [[ "${BOOKSMITH_TAGGED_PROBE:-0}" == 1 ]]; then
        run tagged-candidate node scripts/tagged-pdf-probe.mjs "$slug" || :
      fi
    else
      for check in proof pdf-quality fonts metadata references figure-assets figure-intelligence quality publication packet; do skip "$check"; done
    fi
  else
    for check in integrity figures bibliography scholarly-preflight reproducibility proof pdf-quality publication packet; do skip "$check"; done
  fi
else
  skip regressions; skip render; skip publication
fi
printf '\nEvidence: %s\n' "$evidence"
cat "$evidence/results.tsv"
printf 'Human scholarly, accessibility, visual and release review required.\n'
exit "$failed"
