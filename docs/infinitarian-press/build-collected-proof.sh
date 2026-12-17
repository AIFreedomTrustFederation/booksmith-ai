#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
files=(aetherion-genesis-whitepaper-alpha.md aetherion-flight-paper-post-quantum-sovereign-network.md v70-biozoegraphics-circleunchain-redshift.md standard-v0.1.md FDR-CIRCLEUNCHAIN-0001.md UXI-HOLOGRAPHIC-LIVING-SEEDS.md aetherion-circleunchain-biozoe-source-summary.md aetherion-flight-paper-original.md)
args=()
for f in "${files[@]}"; do
  test -s "sources/$f"
  args+=("sources/$f")
done
sha256sum "${args[@]}" > dist/source-sha256.txt
pandoc "${args[@]}" --from=markdown --standalone --toc --toc-depth=2 --top-level-division=chapter --pdf-engine=xelatex -V documentclass=book -V mainfont="DejaVu Serif" -V sansfont="DejaVu Sans" -V monofont="DejaVu Sans Mono" -V geometry:margin=25mm -V fontsize=11pt -V colorlinks=true -M title="Aetherion — The Internet of Living Relationships" -M subtitle="Second Genesis Edition | Collected source proof" -M author="AI Freedom Trust Federation" -M date="Infinitarian Press™ | December 2026" -o dist/Aetherion_Collected_Source_Proof.pdf
pdfinfo dist/Aetherion_Collected_Source_Proof.pdf > dist/pdfinfo.txt
sha256sum dist/Aetherion_Collected_Source_Proof.pdf > dist/artifact-sha256.txt
