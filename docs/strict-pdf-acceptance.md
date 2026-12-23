# Strict PDF publication acceptance

A successful compilation is not publication acceptance. This workstream must preserve draft compilation while rejecting publication-ready status when any mandatory check fails.

## Acceptance criteria

- Inspect final-pass TeX diagnostics; reject unresolved citations, references, missing glyphs, duplicate destinations and unresolved overfull boxes.
- Independently inspect the final PDF page geometry and content bounds; document limitations for vector graphics and raster content and require visual review where automated checks cannot establish correctness.
- Validate title, author, language, bookmarks and applicable accessibility requirements. Do not equate metadata or tagging alone with accessibility compliance.
- Bind all reports to the exact source digest and final PDF SHA-256; require two independent reproducible builds.
- Fail closed on missing verification tools or malformed reports. Preserve draft artifacts and diagnostics without authorizing release.
- Distinguish external quotations from author-defined terminology and illustrative statements; require verified source evidence and genuine editorial review.
- Add positive and negative regression fixtures for geometry, diagnostics, stale evidence and unavailable tools. Run exact-head CI before integration.

## Initial regression case

The local Towards a Unified Reality proof reported 161 pages, 43 overfull boxes, 115 underfull boxes and a duplicate PDF destination warning. Its bibliography audit passed but scholarly status remained DRAFT_ONLY. These are operator-supplied observations, not independently reproduced CI results.

No external publication or release authorization is implied by this workstream.
