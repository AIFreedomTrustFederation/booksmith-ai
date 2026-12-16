#!/usr/bin/env bash
# Standing rule: the founding manuscript is preserved for provenance, but its
# text is withheld from the printed candidate until the founder confirms the
# text and the rights. Fail only if the build would use a transcript stored in
# the repository tree; the committed PDF/transcript themselves remain available.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
F="$ROOT/books/aetherion-collected-edition/manuscript/founding"
case "${FOUNDING_TRANSCRIPT:-}" in
  "$F"/*) echo "Part I withheld: FOUNDING_TRANSCRIPT points inside the repository tree; use an external box-local transcript" >&2; exit 1 ;;
esac
if grep -q 'manuscript/founding/transcript.md' scripts/aetherion/build_collected_edition.py; then
  if ! grep -q 'committed_transcript = os.path.join' scripts/aetherion/build_collected_edition.py; then
    echo "Part I withheld: build has a default transcript path" >&2; exit 1
  fi
fi
exit 0
