#!/usr/bin/env python3
"""Prepare MathML proposals from LaTeX's authoritative dummy inventory.
Never writes the active main-mathml.html, never asserts semantic approval.
"""
import hashlib
import html
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

BLOCK = re.compile(r"<div\b[^>]*>\s*<h2\b[^>]*>.*?</h2>\s*<p\b[^>]*>(.*?)</p>\s*<p\b[^>]*>\s*([0-9A-Fa-f]{32})\s*</p>\s*(<math\b[^>]*>\s*</math>)\s*</div>", re.S | re.I)
MATH = re.compile(r"<math\b[^>]*>.*?</math>", re.S)
NS = "{http://www.w3.org/1998/Math/MathML}"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def unwrap(source):
    s = source.strip()
    if s.startswith("$$") and s.endswith("$$"):
        return "DisplayMath", s[2:-2]
    if s.startswith("$") and s.endswith("$"):
        return "InlineMath", s[1:-1]
    if s.startswith(r"\(") and s.endswith(r"\)"):
        return "InlineMath", s[2:-2]
    if s.startswith(r"\[") and s.endswith(r"\]"):
        return "DisplayMath", s[2:-2]
    m = re.fullmatch(r"\\begin\s*\{(equation\*?)\}(.*)\\end\s*\{\1\}", s, re.S)
    if m:
        return "DisplayMath", m[2]
    # Do not guess how to normalize complex outer environments.
    raise ValueError("Unsupported outer math environment; specialist review required")

def main():
    source = Path(sys.argv[1]).resolve(strict=True)
    raw = source.read_bytes()
    doc = raw.decode("utf-8")
    output = source.parent / "mathml-review"
    output.mkdir(exist_ok=False)
    # Discover the installed Pandoc JSON AST version, rather than assuming one.
    blank = subprocess.run(["pandoc", "-f", "markdown", "-t", "json"],
                           input="", text=True, capture_output=True, timeout=30, check=True)
    api = json.loads(blank.stdout)["pandoc-api-version"]
    entries = list(BLOCK.finditer(doc))
    slots = len(re.findall(r"<math\b[^>]*>\s*</math>", doc, re.I))
    report = {"schema": "aift.mathml-review-queue.v1", "inventorySha256": digest(raw),
              "slots": slots, "parsed": len(entries), "status": "REVIEW_REQUIRED",
              "semanticAcceptance": False, "entries": []}
    if not entries or len(entries) != slots:
        report["error"] = "Inventory format or coverage mismatch"
        (output / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        return 2
    seen = {}
    fragments = {}
    for item in entries:
        tex, checksum, _ = item.groups()
        tex = html.unescape(tex).strip()
        checksum = checksum.upper()
        if checksum in seen and seen[checksum] != tex:
            raise ValueError("Conflicting source for checksum " + checksum)
        if checksum in seen:
            continue
        seen[checksum] = tex
        record = {"checksum": checksum, "tex": tex, "reviewStatus": "pending"}
        try:
            kind, body = unwrap(tex)
            ast = {"pandoc-api-version": api, "meta": {},
                   "blocks": [{"t": "Para", "c": [{"t": "Math", "c": [{"t": kind}, body]}]}]}
            proc = subprocess.run(["pandoc", "-f", "json", "-t", "html5", "--mathml"],
                                  input=json.dumps(ast), text=True, capture_output=True, timeout=30)
            matches = MATH.findall(proc.stdout)
            if proc.returncode or proc.stderr.strip() or len(matches) != 1:
                raise ValueError((proc.stderr.strip() or "No unique MathML output")[:500])
            fragment = matches[0]
            element = ET.fromstring(fragment)
            if element.tag != NS + "math" or not list(element):
                raise ValueError("Empty or invalid MathML root")
            if any(e.tag in (NS + "merror", NS + "annotation-xml") for e in element.iter()):
                raise ValueError("MathML contains error or unreviewed embedded markup")
            record.update({"status": "PROPOSED", "mathmlSha256": digest(fragment.encode())})
            (output / (checksum + ".mml")).write_text(fragment)
            fragments[checksum] = fragment
        except (ValueError, ET.ParseError, subprocess.SubprocessError) as exc:
            record.update({"status": "NEEDS_SPECIALIST", "reason": str(exc)})
        report["entries"].append(record)
    report["uniqueFormulas"] = len(seen)
    report["proposed"] = len(fragments)
    report["needsSpecialist"] = len(seen) - len(fragments)
    (output / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps({k:v for k,v in report.items() if k != "entries"}, indent=2))
    print("Evidence:", output)
    return 2  # Machine proposals are not accepted mathematics.

if __name__ == "__main__":
    sys.exit(main())
