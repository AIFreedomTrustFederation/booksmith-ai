import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys

spec = importlib.util.spec_from_file_location(
    "mathml_queue", Path(__file__).resolve().parents[1] / "scripts/mathml-review-queue.py")
queue = importlib.util.module_from_spec(spec)
spec.loader.exec_module(queue)

WARNING = 'proot warning: can\'t sanitize binding "/proc/self/fd/0": No such file or directory'
VALID_MATH = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>'

class MathMLQueueTests(unittest.TestCase):
    def test_exact_transport_warning_only(self):
        self.assertEqual(queue.split_diagnostics(WARNING), ([WARNING], []))
        transport, errors = queue.split_diagnostics(WARNING + "\n[WARNING] Could not convert TeX math")
        self.assertEqual(transport, [WARNING])
        self.assertEqual(errors, ["[WARNING] Could not convert TeX math"])
        self.assertEqual(queue.split_diagnostics(WARNING.replace("/0", "/9"))[0], [])

    def test_multiline_and_unicode_math(self):
        self.assertEqual(queue.unwrap(r"\begin {gather*}x\\y\end {gather*}"),
                         ("DisplayMath", r"\begin{gathered}x\\y\end{gathered}"))
        self.assertEqual(queue.unwrap(r"\begin {align*}x&=y\end {align*}"),
                         ("DisplayMath", r"\begin{aligned}x&=y\end{aligned}"))
        self.assertEqual(queue.normalize_body(r"\symcal M_P"),
                         (r"\mathcal M_P", ["symcal -> mathcal"]))
        self.assertEqual(queue.normalize_body(r"\symcalcustom"), (r"\symcalcustom", []))

    def test_conversion_transport_and_semantic_review(self):
        with tempfile.TemporaryDirectory() as temp:
            file = Path(temp) / "main-mathml-dummy.html"
            file.write_text("".join(
                f"<div><h2>Formula</h2><p>${letter}$</p><p>{key * 32}</p><math></math></div>"
                for letter, key in [("x", "A"), ("y", "B"), ("z", "C")]))
            responses = [
                (0, '{"pandoc-api-version":[1,23,1]}', WARNING),
                (0, VALID_MATH, WARNING),
                (0, VALID_MATH, WARNING + "\n[WARNING] Could not convert TeX math"),
                (1, VALID_MATH, WARNING),
            ]
            with patch.object(sys, "argv", ["queue", str(file)]), \
                 patch.object(queue, "invoke_pandoc", side_effect=responses), \
                 contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(queue.main(), 2)
            reports = list(Path(temp).glob("mathml-review-v2-*/report.json"))
            self.assertEqual(len(reports), 1)
            report = json.loads(reports[0].read_text())
            self.assertEqual(report["proposed"], 1)
            self.assertEqual(report["needsSpecialist"], 2)
            self.assertFalse(report["semanticAcceptance"])
            self.assertEqual(report["entries"][0]["transportWarnings"], [WARNING])
            self.assertEqual(report["entries"][0]["reviewStatus"], "pending")
            self.assertTrue((reports[0].parent / ("A"*32 + ".mml")).exists())
            self.assertFalse((Path(temp) / "main-mathml.html").exists())

if __name__ == "__main__":
    unittest.main()
