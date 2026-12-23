import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

assembler = load("assembler", "assemble-mathml-candidate.py")
auditor = load("auditor", "audit-pdf-mathml.py")

class MathMLEmbeddingTests(unittest.TestCase):
    def test_exact_coverage_and_tampered_fragment(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            key = "A"*32
            inventory = root / "main-mathml-dummy.html"
            inventory.write_text(f"<div><h2>1</h2><p>$x$</p><p>{key}</p><math></math></div>"*2)
            fragment = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>'
            mml = root / (key + ".mml")
            mml.write_text(fragment)
            report = root / "report.json"
            report.write_text(json.dumps({"schema":"aift.mathml-review-queue.v1",
                "inventorySha256":hashlib.sha256(inventory.read_bytes()).hexdigest(),
                "slots":2,"parsed":2,"uniqueFormulas":1,"proposed":1,"needsSpecialist":0,
                "entries":[{"checksum":key,"tex":"$x$","status":"PROPOSED",
                            "mathmlSha256":hashlib.sha256(mml.read_bytes()).hexdigest()}]}))
            target = root / "main-mathml.html"
            manifest = assembler.assemble(inventory, report, target)
            self.assertEqual(target.read_text().count(fragment), 2)
            self.assertEqual(manifest["occurrences"], {key:2})
            self.assertFalse(manifest["semanticAcceptance"])
            with self.assertRaises(FileExistsError):
                assembler.assemble(inventory, report, target)
            mml.write_text(fragment.replace("x</mi>", "y</mi>"))
            with self.assertRaisesRegex(ValueError, "Changed MathML"):
                assembler.assemble(inventory, report, root/"bad.html")

    def test_static_alignment_allowed_but_active_content_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            key = "B"*32
            inventory = root / "main-mathml-dummy.html"
            inventory.write_text(f"<div><h2>1</h2><p>$x$</p><p>{key}</p><math></math></div>")
            report = root / "report.json"
            def attempt(attributes, suffix):
                fragment = ('<math xmlns="http://www.w3.org/1998/Math/MathML">'
                            '<mtable><mtr><mtd ' + attributes + '><mi>x</mi></mtd>'
                            '</mtr></mtable></math>')
                data = fragment.encode()
                (root/(key+".mml")).write_bytes(data)
                report.write_text(json.dumps({"schema":"aift.mathml-review-queue.v1",
                    "inventorySha256":hashlib.sha256(inventory.read_bytes()).hexdigest(),
                    "slots":1,"parsed":1,"uniqueFormulas":1,"proposed":1,"needsSpecialist":0,
                    "entries":[{"checksum":key,"tex":"$x$","status":"PROPOSED",
                                "mathmlSha256":hashlib.sha256(data).hexdigest()}]}))
                return assembler.assemble(inventory, report, root/(suffix+".html"))
            for alignment in ("left", "center", "right"):
                self.assertEqual(attempt(f'columnalign="{alignment}" style="text-align: {alignment}"', alignment)["slots"], 1)
            for alignment in ("left", "right"):
                self.assertEqual(attempt(f'columnalign="{alignment}" style="text-align: {alignment}; padding-{alignment}: 0"', "aligned-"+alignment)["slots"], 1)
            for i, attrs in enumerate([
                'columnalign="right" style="text-align: right; padding-right: 1"',
                'columnalign="right" style="text-align: right; padding-left: 0"',
                'columnalign="center" style="text-align: center; padding-left: 0"',
                'columnalign="left" style="text-align: left; padding-left: 0; color: red"',
                'columnalign="center" style="text-align: left"',
                'columnalign="center" style="text-align: center; background: url(https://example.org)"',
                'columnalign="center" style="text-align: center; color: red"',
                'style="text-align: center"',
                'href="https://example.org"',
                'src="https://example.org"',
                'onclick="alert(1)"',
                'xml:base="https://example.org"',
            ]):
                with self.subTest(attrs=attrs), self.assertRaisesRegex(ValueError, "Unsafe MathML"):
                    attempt(attrs, "bad"+str(i))

    def test_all_invalid_fragments_reported_before_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            inventory = root / "main-mathml-dummy.html"
            keys = ["C"*32, "D"*32]
            inventory.write_text("".join(f"<div><h2>1</h2><p>$x$</p><p>{key}</p><math></math></div>" for key in keys))
            entries = []
            for key in keys:
                data = b'<math xmlns="http://www.w3.org/1998/Math/MathML"><mi onclick="alert(1)">x</mi></math>'
                (root/(key+".mml")).write_bytes(data)
                entries.append({"checksum":key,"tex":"$x$","status":"PROPOSED","mathmlSha256":hashlib.sha256(data).hexdigest()})
            report = root/"report.json"
            report.write_text(json.dumps({"schema":"aift.mathml-review-queue.v1","inventorySha256":hashlib.sha256(inventory.read_bytes()).hexdigest(),"slots":2,"parsed":2,"uniqueFormulas":2,"proposed":2,"needsSpecialist":0,"entries":entries}))
            target = root/"main-mathml.html"
            with self.assertRaisesRegex(ValueError, "2 MathML fragments failed validation") as caught:
                assembler.assemble(inventory,report,target)
            for key in keys:
                self.assertIn(key,str(caught.exception))
            self.assertFalse(target.exists())

    def test_mismatch_report_preserves_source_and_attachment(self):
        from collections import Counter
        from unittest.mock import patch
        import contextlib
        import io
        import sys
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            pdf = root / "main.pdf"
            pdf.write_bytes(b"synthetic PDF placeholder")
            report = root / "diagnostics.json"
            def expected(queue_path, manifest_path, details):
                details["expected"] = [{"checksum":"A"*32, "tex":"$x$", "xml":"<mi>x</mi>", "occurrences":2}]
                return Counter({"expected":2})
            def actual(pdf_path, details):
                details["different"] = [{"formulaOrdinal":2,"attachment":"mathml.xml","xml":"<mi>y</mi>"}]
                return Counter({"expected":1,"different":1}), {"formulaTags":2,"missingMathML":0,"multipleMathML":0}
            with patch.object(auditor,"expected_counts",side_effect=expected), \
                 patch.object(auditor,"inspect",side_effect=actual), \
                 patch.object(sys,"argv",["audit",str(pdf),"queue.json","manifest.json","--output",str(report)]), \
                 contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(auditor.main(),2)
            result = json.loads(report.read_text())
            self.assertEqual(result["status"],"FAIL")
            self.assertEqual(result["matchedOccurrences"],1)
            self.assertEqual(result["unmatchedExpectedDetails"][0]["candidates"][0]["tex"],"$x$")
            self.assertEqual(result["unexpectedEmbeddedDetails"][0]["candidates"][0]["formulaOrdinal"],2)
            self.assertFalse((root/"mathml-embedding-audit.json").exists())

    def test_outer_ams_annotation_spacing_only(self):
        def xml(annotation, token="x", encoding="application/x-tex"):
            from xml.sax.saxutils import escape
            return (f'<math xmlns="http://www.w3.org/1998/Math/MathML"><semantics>'
                    f'<mi>{token}</mi><annotation encoding="{encoding}">'
                    f'{escape(annotation)}</annotation></semantics></math>').encode()
        for env in ("aligned", "gathered"):
            source = r"\begin{" + env + r"}x&=y\\z=2\end{" + env + "}"
            spaced = source.replace(r"\begin{", r"\begin {").replace(r"\end{", r"\end {")
            self.assertEqual(auditor.fingerprint(xml(source)), auditor.fingerprint(xml(spaced)))
            self.assertNotEqual(auditor.fingerprint(xml(source), strict=True),
                                auditor.fingerprint(xml(spaced), strict=True))
            for changed in (spaced.replace("z=2", "z=3"), spaced.replace("x&=y", "x &=y"),
                            spaced.replace(env, "matrix")):
                self.assertNotEqual(auditor.fingerprint(xml(source)), auditor.fingerprint(xml(changed)))
            self.assertNotEqual(auditor.fingerprint(xml(source)), auditor.fingerprint(xml(spaced, token="y")))
            self.assertNotEqual(auditor.fingerprint(xml(source, encoding="text/plain")),
                                auditor.fingerprint(xml(spaced, encoding="text/plain")))

    def test_ordered_associations_detect_swapped_equal_multisets(self):
        ordered = load("ordered", "audit-mathml-occurrences.py")
        expected = [{"fingerprint":"a"}, {"fingerprint":"b"}]
        actual = [{"fingerprint":"a","formulaOrdinal":1}, {"fingerprint":"b","formulaOrdinal":2}]
        self.assertEqual(ordered.compare_order(expected,actual), [])
        swapped = [{"fingerprint":"b","formulaOrdinal":1}, {"fingerprint":"a","formulaOrdinal":2}]
        self.assertEqual(len(ordered.compare_order(expected,swapped)), 2)
        self.assertEqual(len(ordered.compare_order(expected,actual[:1])), 1)
        self.assertEqual(len(ordered.compare_order(expected,[actual[0],{"fingerprint":"b","formulaOrdinal":1}])), 1)

    def test_xml_fingerprint_preserves_tokens(self):
        first = b'<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>'
        second = b'<m:math xmlns:m="http://www.w3.org/1998/Math/MathML">\n <m:mi>x</m:mi>\n</m:math>'
        self.assertEqual(auditor.fingerprint(first), auditor.fingerprint(second))
        self.assertNotEqual(auditor.fingerprint(first), auditor.fingerprint(first.replace(b"x</mi>", b"y</mi>")))

if __name__ == "__main__":
    unittest.main()
