"""Fail-closed original-figure coverage gate. Private inventories stay local."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import tempfile
import unittest

SHA = re.compile(r"[0-9a-f]{64}\Z")

def digest(root, record):
    if not isinstance(record, dict):
        raise ValueError("missing asset record")
    name, expected = record.get("path"), record.get("sha256")
    if not isinstance(name, str) or not isinstance(expected, str) or not SHA.fullmatch(expected):
        raise ValueError("asset requires path and SHA-256")
    rel = Path(name)
    p = (root / rel).resolve()
    if rel.is_absolute() or not p.is_relative_to(root) or not p.is_file():
        raise ValueError("missing or out-of-root asset")
    if p.stat().st_size == 0 or hashlib.sha256(p.read_bytes()).hexdigest() != expected:
        raise ValueError("empty or modified asset")
    return p

def nonempty(value):
    return isinstance(value, str) and bool(value.strip())

def audit(inventory, root):
    errors = []
    if not isinstance(inventory, dict):
        return ["inventory must be an object"]
    if inventory.get("schemaVersion") != "1.0":
        errors.append("unsupported inventory version")
    if inventory.get("sourceCoverageComplete") is not True or not nonempty(inventory.get("coverageReview")):
        errors.append("source coverage is incomplete or not reviewed")
    expected = inventory.get("expectedIds")
    rows = inventory.get("figures")
    if not isinstance(expected, list) or not expected or not all(nonempty(x) for x in expected) or len(set(expected)) != len(expected):
        return errors + ["invalid expected ID inventory"]
    if not isinstance(rows, list):
        return errors + ["missing figure records"]
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or not nonempty(row.get("id")):
            errors.append("invalid figure record")
            continue
        key = row["id"]
        if key in seen:
            errors.append(f"{key}: duplicate")
        seen.add(key)
        if key not in expected:
            errors.append(f"{key}: unexpected ID")
        if row.get("status") != "original-verified":
            errors.append(f"{key}: original not verified")
            continue
        for field in ("sourceLocator", "caption", "description", "placement", "reviewEvidence"):
            if not nonempty(row.get(field)):
                errors.append(f"{key}: missing {field}")
        for field in ("source", "print"):
            try:
                digest(root, row.get(field))
            except (OSError, ValueError) as error:
                errors.append(f"{key}: {field}: {error}")
        if type(row.get("interactive")) is not bool:
            errors.append(f"{key}: interactive classification missing")
        elif row["interactive"]:
            for field in ("interactiveSource", "representativeState"):
                try:
                    digest(root, row.get(field))
                except (OSError, ValueError) as error:
                    errors.append(f"{key}: {field}: {error}")
            if not nonempty(row.get("interactionReview")):
                errors.append(f"{key}: interaction review missing")
    errors.extend(f"{key}: missing record" for key in sorted(set(expected) - seen))
    return errors

class GateTests(unittest.TestCase):
    def test_gate(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "source.svg").write_bytes(b"<svg/>")
            asset = {"path": "source.svg", "sha256": hashlib.sha256(b"<svg/>").hexdigest()}
            row = dict(id="DEMO-001", status="original-verified", sourceLocator="fixture",
                       caption="Caption", description="Description", placement="Page 1",
                       reviewEvidence="Synthetic review", source=asset, print=asset, interactive=False)
            registry = dict(schemaVersion="1.0", expectedIds=["DEMO-001"], figures=[row],
                            sourceCoverageComplete=True, coverageReview="Synthetic inventory review")
            self.assertEqual(audit(registry, root), [])
            self.assertTrue(audit({**registry, "sourceCoverageComplete": False}, root))
            self.assertTrue(audit({**registry, "expectedIds": ["DEMO-001", "DEMO-002"]}, root))
            self.assertTrue(audit({**registry, "figures": [row, row]}, root))
            self.assertTrue(audit({**registry, "figures": [{**row, "status": "reconstructed"}]}, root))
            self.assertTrue(audit({**registry, "figures": [{**row, "interactive": True}]}, root))
            self.assertTrue(audit({**registry, "figures": [{**row, "source": {**asset, "path": "../escape"}}]}, root))
            (root / "source.svg").write_bytes(b"changed")
            self.assertTrue(audit(registry, root))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", nargs="?", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(GateTests))
        return 0 if result.wasSuccessful() else 1
    if args.inventory is None:
        parser.error("inventory required")
    try:
        p = args.inventory.resolve()
        errors = audit(json.loads(p.read_text(encoding="utf-8")), p.parent)
    except (OSError, ValueError) as error:
        errors = [str(error)]
    print(json.dumps({"status": "FAIL" if errors else "PASS", "errors": errors}, indent=2))
    return 1 if errors else 0

if __name__ == "__main__":
    raise SystemExit(main())
