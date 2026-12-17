#!/usr/bin/env python3
"""Audit PDF Formula /AF streams, not just compiler output or catalog attachments."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

NS = "http://www.w3.org/1998/Math/MathML"

def normalize_tex_annotation(text):
    """Ignore only delimiter spaces on the observed outer AMS environments.

    Do not rewrite the environment name, its contents, or interior whitespace.
    """
    match = re.fullmatch(r"(\\begin) *\{(aligned|gathered)\}(.*)(\\end) *\{\2\}", text, re.S)
    if match:
        return match[1] + "{" + match[2] + "}" + match[3] + match[4] + "{" + match[2] + "}"
    return text

def fingerprint(data, *, strict=False):
    root = ET.fromstring(data)
    if root.tag != "{" + NS + "}math":
        raise ValueError("Not a MathML root")
    # Compare parsed XML, ignoring formatting-only whitespace between elements.
    # Preserve nonempty token text and every attribute.
    def shape(node):
        text = node.text if node.text and node.text.strip() else ""
        if (not strict and node.tag == "{" + NS + "}annotation"
                and node.attrib == {"encoding": "application/x-tex"} and not list(node)):
            text = normalize_tex_annotation(text)
        return [node.tag, sorted(node.attrib.items()), text,
                [[shape(ch), ch.tail if ch.tail and ch.tail.strip() else ""] for ch in node]]
    return hashlib.sha256(json.dumps(shape(root), ensure_ascii=False).encode()).hexdigest()

def expected_counts(queue_path, manifest_path, details=None):
    queue = json.loads(queue_path.read_text())
    manifest = json.loads(manifest_path.read_text())
    if manifest["reviewReportSha256"] != hashlib.sha256(queue_path.read_bytes()).hexdigest():
        raise ValueError("Queue digest mismatch")
    result = Counter()
    keys = set()
    for entry in queue["entries"]:
        key = entry["checksum"]
        if not re.fullmatch(r"[0-9A-F]{32}", key) or key in keys or entry["status"] != "PROPOSED":
            raise ValueError("Invalid proposal")
        keys.add(key)
        data = (queue_path.parent / (key + ".mml")).read_bytes()
        if hashlib.sha256(data).hexdigest() != entry["mathmlSha256"]:
            raise ValueError("Fragment digest mismatch")
        n = manifest["occurrences"][key]
        if type(n) is not int or n < 1:
            raise ValueError("Invalid occurrence count")
        fp = fingerprint(data)
        result[fp] += n
        if details is not None:
            details.setdefault(fp, []).append({"checksum": key, "tex": entry["tex"], "occurrences": n,
                                               "xml": data.decode("utf-8"), "strictFingerprint": fingerprint(data, strict=True)})
    if keys != set(manifest["occurrences"]) or sum(result.values()) != manifest["slots"]:
        raise ValueError("Manifest coverage mismatch")
    return result

def inspect(pdf, details=None):
    from pypdf import PdfReader
    from pypdf.generic import ArrayObject, DictionaryObject
    reader = PdfReader(pdf, strict=True)
    root = reader.trailer["/Root"]["/StructTreeRoot"]
    expected_tag = "/Formula"
    visited = set()
    actual = Counter()
    total = missing = multiple = 0
    def walk(ref):
        nonlocal total, missing, multiple
        node = ref.get_object() if hasattr(ref, "get_object") else ref
        if isinstance(node, ArrayObject):
            for item in node:
                walk(item)
            return
        if not isinstance(node, DictionaryObject):
            return
        ident = getattr(node, "indirect_reference", None)
        key = (ident.idnum, ident.generation) if ident else id(node)
        if key in visited:
            raise ValueError("Repeated or cyclic structure node")
        visited.add(key)
        if str(node.get("/S", "")) == expected_tag:
            total += 1
            found = []
            af = node.get("/AF")
            if af is not None:
                af = af.get_object()
                if not isinstance(af, ArrayObject):
                    raise ValueError("Invalid Formula /AF array")
                for ref in af:
                    spec = ref.get_object()
                    name = str(spec.get("/UF", spec.get("/F", "")))
                    if not re.search(r"mathml.*\.(xml|mml)$", name, re.I):
                        continue
                    ef = spec["/EF"]
                    stream = ef.get("/UF", ef.get("/F"))
                    if stream is None:
                        raise ValueError("Missing embedded MathML stream")
                    data = stream.get_object().get_data()
                    fp = fingerprint(data)
                    found.append(fp)
                    if details is not None:
                        details.setdefault(fp, []).append({"formulaOrdinal": total,
                            "structureObject": ident.idnum if ident else None,
                            "attachment": name, "xml": data.decode("utf-8"),
                            "strictFingerprint": fingerprint(data, strict=True)})
            if len(found) == 1:
                actual[found[0]] += 1
            elif not found:
                missing += 1
            else:
                multiple += 1
        if "/K" in node:
            walk(node["/K"])
    walk(root["/K"])
    return actual, {"formulaTags": total, "missingMathML": missing, "multipleMathML": multiple}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("queue", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path, help="Write a separate audit report")
    args = parser.parse_args()
    report = {"schema": "aift.pdf-mathml-embedding.v1", "status": "FAIL",
              "semanticAcceptance": False, "standardConformanceVerified": False,
              "releaseAuthorized": False}
    try:
        expected_details, actual_details = {}, {}
        expected = expected_counts(args.queue, args.manifest, expected_details)
        actual, stats = inspect(args.pdf, actual_details)
        report.update(stats)
        strict_expected = Counter()
        strict_actual = Counter()
        for fp, entries in expected_details.items():
            for entry in entries:
                strict_expected[entry.get("strictFingerprint", fp)] += entry["occurrences"]
        for fp, entries in actual_details.items():
            for entry in entries:
                strict_actual[entry.get("strictFingerprint", fp)] += 1
        report["comparisonPolicy"] = "xml-exact-except-outer-ams-annotation-delimiter-spaces-v1"
        report["strictMatchedOccurrences"] = sum((strict_expected & strict_actual).values())
        report["normalizedMatchedOccurrences"] = sum((expected & actual).values())
        report["additionalMatchesAfterNormalization"] = report["normalizedMatchedOccurrences"] - report["strictMatchedOccurrences"]
        report.update({"pdfSha256": hashlib.sha256(args.pdf.read_bytes()).hexdigest(),
                       "expectedOccurrences": sum(expected.values()),
                       "matchedOccurrences": sum((expected & actual).values()),
                       "unmatchedExpected": sum((expected - actual).values()),
                       "unexpectedEmbedded": sum((actual - expected).values())})
        if (expected == actual and stats["formulaTags"] == sum(expected.values())
                and not stats["missingMathML"] and not stats["multipleMathML"]):
            report["status"] = "EMBEDDING_COVERAGE_PASS"
        else:
            report["error"] = "Formula attachment coverage or parsed XML differs"
            report["unmatchedExpectedDetails"] = [
                {"fingerprint": fp, "unmatchedCount": count, "candidates": expected_details[fp]}
                for fp, count in (expected - actual).items()]
            report["unexpectedEmbeddedDetails"] = [
                {"fingerprint": fp, "unexpectedCount": count, "candidates": actual_details[fp]}
                for fp, count in (actual - expected).items()]
    except Exception as exc:
        report["error"] = str(exc)
    output = args.output or args.pdf.with_name("mathml-embedding-audit.json")
    output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    return 0 if report["status"] == "EMBEDDING_COVERAGE_PASS" else 2

if __name__ == "__main__":
    sys.exit(main())
