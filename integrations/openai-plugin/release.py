#!/usr/bin/env python3
"""Create an archive only after live preflight and operator-supplied evidence.
No passwords, tokens or secrets are accepted. Evidence declarations are not an audit.
"""
import argparse
import hashlib
import io
import json
import os
import pathlib
import re
import zipfile
from datetime import datetime, timezone

from build import FLAGS, build, https

MCP_URL = "https://booksmith.aifreedomtrust.com/mcp/booksmith"
REQUIRED_PROBES = {
    MCP_URL, "https://aifreedomtrust.com/privacy/",
    "https://aifreedomtrust.com/terms/", "https://aifreedomtrust.com/support/",
    "https://aifreedomtrust.com/accessibility/",
}
NAME = "booksmith-ai-connected-2.0.0.zip"
FILES = {
    "plugin.json", "mcp.json", "assets/icon.png",
    "skills/booksmith-writing-studio/SKILL.md",
    "skills/booksmith-writing-studio/references/project-record.md",
}

def digest(data):
    return hashlib.sha256(data).hexdigest()

def validate(config, evidence, report, source):
    if not re.fullmatch(r"[0-9a-f]{40}", source or ""):
        raise ValueError("Exact source commit required")
    if config.get("mcp_url") != MCP_URL:
        raise ValueError("Configured MCP URL must match the commissioned preflight target")
    if report.get("kind") != "anonymous-live-preflight" or report.get("accepted") is not True:
        raise ValueError("Live preflight not accepted")
    checks = report.get("checks", {})
    if not REQUIRED_PROBES.issubset(checks) or any(checks[u].get("accepted") is not True for u in REQUIRED_PROBES):
        raise ValueError("Missing or failed production probe")
    if evidence.get("package_source_sha") != source:
        raise ValueError("Evidence must bind to the exact package source commit")
    gateway = evidence.get("gateway_commit")
    if not isinstance(gateway, str) or not re.fullmatch(r"[0-9a-f]{40}", gateway):
        raise ValueError("Exact deployed gateway commit required")
    gates = evidence.get("gates", {})
    if set(gates) != set(FLAGS):
        raise ValueError("Provide evidence for every release gate")
    for gate in FLAGS:
        record = gates[gate]
        if set(record) != {"url", "sha256", "verified_at", "result"} or record.get("result") != "pass" or config.get(gate) is not True:
            raise ValueError("Incomplete release evidence: " + gate)
        https(record["url"])
        if not re.fullmatch(r"[0-9a-f]{64}", record["sha256"]):
            raise ValueError("Invalid evidence digest: " + gate)
        stamp = datetime.fromisoformat(record["verified_at"].replace("Z", "+00:00"))
        if stamp.tzinfo is None or stamp > datetime.now(timezone.utc):
            raise ValueError("Invalid verification timestamp: " + gate)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--preflight", type=pathlib.Path, required=True)
    p.add_argument("--output", type=pathlib.Path, required=True)
    a = p.parse_args()
    try:
        config = json.loads(os.environ["BOOKSMITH_RELEASE_CONFIG"])
        evidence = json.loads(os.environ["BOOKSMITH_RELEASE_EVIDENCE"])
        source = os.environ.get("GITHUB_SHA")
        preflight = a.preflight.read_bytes()
        validate(config, evidence, json.loads(preflight), source)
        archive = build(config)
        if archive != build(config):
            raise ValueError("Non-deterministic archive")
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            if z.testzip() is not None or set(z.namelist()) != FILES or len(z.namelist()) != len(FILES):
                raise ValueError("Archive contents mismatch")
        a.output.mkdir(parents=True, exist_ok=True)
        (a.output / NAME).write_bytes(archive)
        (a.output / "SHA256SUMS").write_text(f"{digest(archive)}  {NAME}\n", encoding="utf-8")
        receipt = {
            "source_commit": source, "gateway_commit_declared": evidence["gateway_commit"],
            "archive": NAME, "archive_sha256": digest(archive),
            "preflight_sha256": digest(preflight), "files": sorted(FILES),
            "evidence_digests_declared": {k: v["sha256"] for k, v in evidence["gates"].items()},
            "limitation": "Structural checks plus live anonymous preflight and operator evidence declarations; not OpenAI review or independent evidence verification.",
        }
        (a.output / "release-receipt.json").write_text(json.dumps(receipt, indent=2)+"\n", encoding="utf-8")
        print(f"Submission archive created: {NAME}, SHA256 {digest(archive)}")
    except (ValueError, KeyError, TypeError, OSError) as exc:
        p.exit(1, "Release blocked: missing or invalid configuration/evidence, or failed preflight.\n")

if __name__ == "__main__":
    main()
