#!/usr/bin/env python3
"""Compare inventory order with PDF structure order, not just attachment multisets.

A mismatch requires investigation (floats or other legitimate reordering may
change order). No semantic or accessibility-conformance approval is implied.
"""
import argparse
import hashlib
import html
import importlib.util
import json
from pathlib import Path
import sys

def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

audit = load("audit", "audit-pdf-mathml.py")
queue = load("queue", "mathml-review-queue.py")

def compare_order(expected, actual):
    differences = []
    for i in range(max(len(expected), len(actual))):
        e = expected[i] if i < len(expected) else None
        a = actual[i] if i < len(actual) else None
        if e is None or a is None or e["fingerprint"] != a["fingerprint"] or a["formulaOrdinal"] != i+1:
            differences.append({"ordinal": i+1, "expected": e, "actual": a})
    return differences

def verify(pdf, inventory, review, manifest):
    raw = inventory.read_bytes()
    m = json.loads(manifest.read_text())
    q = json.loads(review.read_text())
    digest = hashlib.sha256(raw).hexdigest()
    if m["inventorySha256"] != digest or q["inventorySha256"] != digest:
        raise ValueError("Inventory digest mismatch")
    expected_details, actual_details = {}, {}
    expected_counts = audit.expected_counts(review, manifest, expected_details)
    actual_counts, stats = audit.inspect(pdf, actual_details)
    if expected_counts != actual_counts or stats["missingMathML"] or stats["multipleMathML"]:
        raise ValueError("Attachment coverage failed")
    by_key = {e["checksum"]: (fp, e["tex"]) for fp, entries in expected_details.items() for e in entries}
    expected = []
    for match in queue.BLOCK.finditer(raw.decode("utf-8")):
        tex, key, _ = match.groups()
        key = key.upper()
        fp, source = by_key[key]
        if html.unescape(tex).strip() != source:
            raise ValueError("Inventory source mismatch: "+key)
        expected.append({"checksum": key, "fingerprint": fp, "tex": source})
    actual = sorted([{"fingerprint": fp, "formulaOrdinal": e["formulaOrdinal"],
                      "attachment": e["attachment"], "structureObject": e["structureObject"]}
                     for fp, entries in actual_details.items() for e in entries],
                    key=lambda e: e["formulaOrdinal"])
    if len(expected) != m["slots"] or len(actual) != stats["formulaTags"]:
        raise ValueError("Occurrence coverage mismatch")
    differences = compare_order(expected, actual)
    return {"status":"ORDERED_ASSOCIATION_PASS" if not differences else "ORDER_REVIEW_REQUIRED",
            "pdfSha256":hashlib.sha256(pdf.read_bytes()).hexdigest(),
            "inventorySha256":digest,"expectedOccurrences":len(expected),
            "actualOccurrences":len(actual),"orderedMatches":len(expected)-len(differences) if len(expected)==len(actual) else None,
            "differences":differences}

def main():
    p = argparse.ArgumentParser()
    for arg in ("pdf","inventory","review","manifest","output"):
        p.add_argument(arg,type=Path)
    args = p.parse_args()
    result = {"schema":"aift.mathml-occurrence-audit.v1","semanticAcceptance":False,
              "standardConformanceVerified":False,"releaseAuthorized":False}
    try:
        result.update(verify(args.pdf,args.inventory,args.review,args.manifest))
    except Exception as exc:
        result.update(status="FAIL",error=str(exc))
    with args.output.open("x") as f:
        json.dump(result,f,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="differences"},indent=2))
    if result.get("differences"):
        print(json.dumps(result["differences"][:8],indent=2))
    print("Evidence:",args.output)
    return 0 if result["status"]=="ORDERED_ASSOCIATION_PASS" else 2

if __name__ == "__main__":
    sys.exit(main())
