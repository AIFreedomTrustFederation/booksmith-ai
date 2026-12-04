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

## Original-conversation recovery gate

For an original-figure edition, run a separate fail-closed coverage check before using the derivative exporter:

```bash
python3 scripts/original-figure-coverage-v1.py path/to/figure-recovery-registry.json
python3 scripts/original-figure-coverage-v1.py --self-test
```

The private recovery inventory must have schemaVersion "1.0", a unique and independently reconciled expectedIds list, sourceCoverageComplete: true, coverageReview documenting that review, and one figures entry per ID. Each entry needs status "original-verified", sourceLocator, caption, description, placement and reviewEvidence. Source and print records each contain a relative path and SHA-256. An explicit interactive boolean is required; interactive figures also need interactiveSource and representativeState path/hash records and interactionReview.

An incomplete inventory, missing original, reconstruction, absent review evidence, missing asset, modified bytes, or out-of-root path fails the check. A recovered print crop or DOM snapshot is not proof of original source identity. The gate tests record integrity and coverage against the supplied inventory; it does not independently authenticate the inventory, detect a visually blank image, execute interactive code, verify typesetting placement, or establish publication approval. Reviewers must inspect rendered figures, test interactions offline, reconcile every source message and upload, and verify final PDF placement. Do not render untrusted raw markup or publish private source assets.

The CI self-test exercises failure cases. For a specific original-figure publication, make the inventory command a required preflight in that publication's local build; the generic CI job does not have access to private inventories.
