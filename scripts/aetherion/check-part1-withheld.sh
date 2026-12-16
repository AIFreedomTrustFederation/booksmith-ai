#!/usr/bin/env bash
# Standing rule: the founding manuscript (Part I) text stays box-local until the founder
# confirms the text and the rights. Fail the build if the transcript or the original PDF
# is present in the repository tree, or if the build would typeset a transcript stored there.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
F="$ROOT/books/aetherion-collected-edition/manuscript/founding"
bad=0
for f in "$F/transcript.md" "$F/founding-manuscript.pdf"; do
  if [ -e "$f" ]; then echo "Part I withheld: $f must not be in the repository tree before founder confirmation" >&2; bad=1; fi
done
case "${FOUNDING_TRANSCRIPT:-}" in
  "$F"/*) echo "Part I withheld: FOUNDING_TRANSCRIPT points inside the repository tree" >&2; bad=1 ;;
esac
exit $bad
