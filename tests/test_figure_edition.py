import hashlib
import importlib.util
import json
import tempfile
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("edition", Path(__file__).parents[1] / "scripts/figure-edition-v1.py")
edition = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edition)
SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Circle</title><desc>A circle.</desc><circle r="4" cx="5" cy="5"/></svg>'

class FigureEditionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)
        self.registry = self.root / "registry.json"
        self.svg = self.root / "example.svg"
        self.svg.write_text(SVG, encoding="utf-8")
        self.entry = {
            "id": "DEMO-001", "title": "A circle", "caption": "A symbolic sample.", "description": "A geometric circle.",
            "classification": "symbolic", "provenance": {"kind": "original", "source": "Test fixture."}, "asset": self.svg.name,
        }

    def data(self, *entries):
        return {"schemaVersion": "1.0", "slug": "sample", "version": "1.0.0", "figures": list(entries) or [self.entry]}

    def test_duplicates_and_paths_fail_before_render(self):
        for rows in [(self.entry, self.entry), ({**self.entry, "asset": "../outside.svg"},)]:
            with self.assertRaises(ValueError):
                edition.resolve_records(self.data(*rows), self.root)

    def test_active_and_external_sources_are_rejected(self):
        for payload in ['<script/>', '<image href="file:///etc/hosts"/>', '<path style="fill:url(https://example.com/x)"/>', '<path fill="u&#114;l(https://example.com/x)"/>']:
            self.svg.write_text(SVG.replace("<circle", payload + "<circle"), encoding="utf-8")
            with self.assertRaises(ValueError):
                edition.resolve_records(self.data(), self.root)

    def test_canonical_raster_digest_is_pinned(self):
        self.svg.rename(self.root / "canonical.webp")
        entry = {**self.entry, "asset": "canonical.webp", "provenance": {"kind": "canonical-raster", "source": "Canonical source.", "sha256": "bad"}}
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            edition.resolve_records(self.data(entry), self.root)
        entry["provenance"]["sha256"] = hashlib.sha256((self.root / "canonical.webp").read_bytes()).hexdigest()
        self.assertEqual(len(edition.resolve_records(self.data(entry), self.root)), 1)

    def test_export_hashes_derivatives_without_overwriting_an_edition(self):
        self.registry.write_text(json.dumps(self.data()), encoding="utf-8")

        def render(args, profile):
            dest = Path(args[2].split("=", 1)[1])
            if dest.suffix == ".pdf":
                dest.write_bytes(b"%PDF-1.4\n")
            else:
                from PIL import Image
                Image.new("RGB", (2, 2)).save(dest)

        output = self.root / "rendered"
        with patch.object(edition, "command", side_effect=render):
            self.assertEqual(edition.export(self.registry, output), 1)
        asset = json.loads((output / "figure-registry.json").read_text())["figures"][0]
        for fmt, name in asset["renditions"].items():
            self.assertEqual(asset["renditionSha256"][fmt], edition.sha(output / name))
        with self.assertRaisesRegex(ValueError, "new output"):
            edition.export(self.registry, output)

    @unittest.skipUnless(shutil.which("inkscape"), "Inkscape not installed")
    def test_real_renderer_geometry_and_dpi(self):
        from PIL import Image
        self.registry.write_text(json.dumps(self.data()), encoding="utf-8")
        output = self.root / "real"
        edition.export(self.registry, output)
        with Image.open(output / "png" / "DEMO-001.png") as image:
            self.assertEqual(image.width, 2400)
            self.assertAlmostEqual(image.info["dpi"][0], 300, places=0)
        self.assertGreater((output / "pdf" / "DEMO-001.pdf").stat().st_size, 100)

if __name__ == "__main__":
    unittest.main()
