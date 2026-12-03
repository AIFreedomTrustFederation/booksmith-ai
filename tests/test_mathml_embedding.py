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

    def test_xml_fingerprint_preserves_tokens(self):
        first = b'<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>'
        second = b'<m:math xmlns:m="http://www.w3.org/1998/Math/MathML">\n <m:mi>x</m:mi>\n</m:math>'
        self.assertEqual(auditor.fingerprint(first), auditor.fingerprint(second))
        self.assertNotEqual(auditor.fingerprint(first), auditor.fingerprint(first.replace(b"x</mi>", b"y</mi>")))

if __name__ == "__main__":
    unittest.main()
