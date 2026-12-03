# Living illustration editions

BookSmith's figure registry and asset ledger remain the authorities for ingestion, rights, approval, and review. The edition command adds a local derivatives step for already selected originals or reconstructions. It never sets approval, alters the book registry, publishes, or changes the source files.

## Registry and execution

Run with Python 3.10+, Inkscape, and Pillow. Pinned canonical raster editions additionally use PyMuPDF. Record renderer and font versions when reproducing an edition. The same inputs and versions preserve geometry and visual states; PDF bytes can vary across renderer versions.

```bash
python3 scripts/figure-edition-v1.py path/to/figure-registry.json --output path/to/new-edition
python3 -m unittest discover -s tests -p test_figure_edition.py
```

The registry has `schemaVersion: "1.0"`, `slug`, `version`, and a nonempty `figures` array. Each entry keeps the existing figure `id`, `title`, `caption`, and local `asset` path and adds a text `description`, `classification`, and `provenance: {kind, source}`. IDs are stable, for example `DEMO-001`. Classifications are `established-science`, `mathematics`, `hypothesis`, `symbolic`, or `architectural-proposal`. Provenance kinds are `original`, `recovered`, `reconstructed`, or `canonical-raster`; the latter additionally requires the exact source `sha256` and is never called vector. Optional `interactiveUrl` requires an HTTPS link; publishers must independently verify the page is the intended live implementation before adding it. For an unreleased lab, use an offline companion path or leave the URL absent.

The renderer accepts self-contained SVGs without external references. It emits unchanged SVG, vector PDF when the source permits, a 2,400-pixel-wide PNG with the selected DPI metadata, and a portable registry with SHA-256 digests. The raster exception keeps the unchanged original and uses its native pixel dimensions in PNG and the PDF container; no tracing or invented resolution. Place the PDF derivatives inside the book's normal asset tree before BookSmith's LaTeX export. Inline figure notes should include ID, class, caption, and the text description when practical. The same versioned registry can feed a website or offline index, excluding private source references before any public sharing. This tool does not publish a website or confer publication approval.
