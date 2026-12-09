#!/usr/bin/env python3
"""Build a diagnostic companion; machine proposals never authorize release."""
import argparse
from collections import Counter
import hashlib
import html
import importlib.util
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

spec = importlib.util.spec_from_file_location("queue", Path(__file__).with_name("mathml-review-queue.py"))
queue = importlib.util.module_from_spec(spec)
spec.loader.exec_module(queue)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def assemble(inventory, report_path, output):
    raw = inventory.read_bytes()
    doc = raw.decode("utf-8")
    report = json.loads(report_path.read_text())
    if report.get("schema") != "aift.mathml-review-queue.v1" or report.get("inventorySha256") != sha(raw):
        raise ValueError("Review queue is not bound to this inventory")
    matches = list(queue.BLOCK.finditer(doc))
    slots = len(re.findall(r"<math\b[^>]*>\s*</math>", doc, re.I))
    if not matches or len(matches) != slots or report.get("slots") != slots or report.get("parsed") != slots:
        raise ValueError("Incomplete formula inventory")
    records = {}
    validation_errors = []
    for entry in report["entries"]:
        key = entry["checksum"]
        if not re.fullmatch(r"[0-9A-F]{32}", key) or key in records:
            raise ValueError("Invalid or duplicate review checksum")
        try:
            if entry["status"] != "PROPOSED":
                raise ValueError("Unresolved conversion: " + key)
            data = (report_path.parent / (key + ".mml")).read_bytes()
            if sha(data) != entry.get("mathmlSha256"):
                raise ValueError("Changed MathML: " + key)
            fragment = data.decode("utf-8")
            if not queue.MATH.fullmatch(fragment) or re.search(r"<!|<\?", fragment):
                raise ValueError("Invalid MathML fragment: " + key)
            node = ET.fromstring(fragment)
            if node.tag != queue.NS + "math" or not list(node):
                raise ValueError("Empty MathML: " + key)
            for child in node.iter():
                if not child.tag.startswith(queue.NS) or child.tag in (queue.NS + "merror", queue.NS + "annotation-xml"):
                    raise ValueError("Unexpected MathML element: " + key)
                for attr, value in child.attrib.items():
                    local = attr.rsplit("}", 1)[-1].lower()
                    if local == "style":
                        # Pandoc adds this redundant CSS to aligned MathML table cells.
                        # Permit static alignment and the matching zero-padding side emitted
                        # by texmath for alternating right/left alignment arrays.
                        match = re.fullmatch(r"\s*text-align\s*:\s*(left|center|right)(?:\s*;\s*padding-(left|right)\s*:\s*0)?\s*;?\s*", value)
                        if (attr != "style" or child.tag != queue.NS + "mtd"
                                or not match or child.get("columnalign") != match[1]
                                or (match[2] is not None and match[2] != match[1])):
                            raise ValueError(f"Unsafe MathML style on {child.tag}: {key}; columnalign={child.get('columnalign')!r}; style={value[:200]!r}")
                    elif local in ("href", "src") or local.startswith("on") or attr == "{http://www.w3.org/XML/1998/namespace}base":
                        raise ValueError(f"Unsafe MathML attribute {attr}: {key}")
        except (ValueError, OSError, ET.ParseError) as exc:
            validation_errors.append(f"{key}: {exc}")
            continue
        records[key] = (entry, fragment)
    if validation_errors:
        raise ValueError(f"{len(validation_errors)} MathML fragments failed validation:\n" + "\n".join(validation_errors))
    counts = Counter()
    for match in matches:
        tex, key, _ = match.groups()
        key = key.upper()
        if key not in records or records[key][0]["tex"] != html.unescape(tex).strip():
            raise ValueError("Missing or mismatched TeX source: " + key)
        counts[key] += 1
    if set(counts) != set(records) or report.get("uniqueFormulas") != len(counts) or report.get("proposed") != len(counts) or report.get("needsSpecialist") != 0:
        raise ValueError("Formula coverage mismatch")
    # Keep the original inventory's checksum and TeX fields exactly as emitted.
    pieces = []
    cursor = 0
    for match in matches:
        start, end = match.span(3)
        pieces.extend([doc[cursor:start], records[match[2].upper()][1]])
        cursor = end
    pieces.append(doc[cursor:])
    companion = "".join(pieces).encode("utf-8")
    with output.open("xb") as f:
        f.write(companion)
    return {"schema": "aift.mathml-companion.v1", "status": "DIAGNOSTIC_READY",
            "inventorySha256": sha(raw), "reviewReportSha256": sha(report_path.read_bytes()),
            "companionSha256": sha(companion), "slots": slots,
            "uniqueFormulas": len(counts), "semanticAcceptance": False,
            "releaseAuthorized": False, "occurrences": dict(counts)}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("inventory", type=Path)
    parser.add_argument("review_report", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = assemble(args.inventory, args.review_report, args.output)
    evidence = args.output.with_suffix(".manifest.json")
    with evidence.open("x") as f:
        json.dump(result, f, indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k != "occurrences"}, indent=2))

if __name__ == "__main__":
    main()
