#!/usr/bin/env bash
# Standing founder rule: Part I founding manuscript text stays withheld until the
# founder confirms the text and the rights. Content-based guard; see the Python below.
set -euo pipefail
exec python3 "$(dirname "$0")/check_part1_withheld.py" "$@"
