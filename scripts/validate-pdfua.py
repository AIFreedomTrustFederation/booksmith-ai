#!/usr/bin/env python3
"""Local veraPDF PDF/UA-2 diagnostic; never grants publication approval."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024*1024), b""):
            h.update(block)
    return h.hexdigest()

def parse_report(data):
    if re.search(rb"<!\s*(DOCTYPE|ENTITY)", data, re.I):
        raise ValueError("Unexpected XML declaration")
    root = ET.fromstring(data)
    def local(e):
        return e.tag.rsplit("}",1)[-1]
    reports = [e for e in root.iter() if local(e) == "validationReport"]
    if len(reports) != 1:
        raise ValueError("Exactly one validation report required")
    report = reports[0]
    profile = report.get("profileName","")
    if not re.search(r"\bPDF/UA[- ]2\b",profile,re.I):
        raise ValueError("Expected PDF/UA-2 profile, got "+repr(profile))
    compliant = report.get("isCompliant")
    if compliant not in ("true","false"):
        raise ValueError("Missing compliance result")
    details = [e for e in report if local(e)=="details"]
    if len(details)!=1:
        raise ValueError("Missing validation details")
    counts = {}
    for key in ("passedRules","failedRules","passedChecks","failedChecks"):
        val = details[0].get(key,"")
        if not re.fullmatch(r"\d+",val):
            raise ValueError("Missing or invalid "+key)
        counts[key]=int(val)
    if counts["passedRules"]+counts["failedRules"]==0 or counts["passedChecks"]+counts["failedChecks"]==0:
        raise ValueError("No validation checks performed")
    if compliant=="true" and (counts["failedRules"] or counts["failedChecks"]):
        raise ValueError("Inconsistent compliance result")
    failures = []
    for rule in details[0].iter():
        if local(rule)=="rule" and rule.get("status")=="failed":
            failures.append({**rule.attrib,"description":" ".join(
                (e.text or "").strip() for e in rule if local(e)=="description")})
    return {"profile":profile,"machineChecksPassed":compliant=="true",
            "counts":counts,"failedRuleDetails":failures}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("pdf",type=Path)
    p.add_argument("evidence",type=Path,help="New evidence directory")
    p.add_argument("--expected-sha256",required=True)
    p.add_argument("--validator",default="verapdf")
    args=p.parse_args()
    args.evidence.mkdir(mode=0o700,parents=False,exist_ok=False)
    report={"schema":"aift.pdfua-machine-validation.v1","status":"VALIDATOR_ERROR",
            "machineChecksPassed":False,"semanticAcceptance":False,
            "humanAccessibilityReviewPassed":False,"standardConformanceVerified":False,
            "publicationAuthorized":False,"pdf":str(args.pdf.resolve())}
    raw=args.evidence/"verapdf.xml"
    try:
        before=sha(args.pdf)
        report["pdfSha256"]=before
        if before!=args.expected_sha256:
            raise ValueError("PDF digest mismatch")
        version=subprocess.run([args.validator,"--version"],capture_output=True,text=True,timeout=30)
        if version.returncode!=0 or not version.stdout.strip():
            raise ValueError("Cannot identify validator version")
        report["validatorVersion"]=version.stdout.strip()
        with raw.open("xb") as out, (args.evidence/"verapdf.stderr").open("xb") as err:
            proc=subprocess.run([args.validator,"--format","xml","--flavour","ua2",str(args.pdf.resolve())],
                                stdin=subprocess.DEVNULL,stdout=out,stderr=err,timeout=600)
        report["validatorExitStatus"]=proc.returncode
        report["rawReportSha256"]=sha(raw)
        if sha(args.pdf)!=before:
            raise ValueError("PDF changed during validation")
        parsed=parse_report(raw.read_bytes())
        if parsed["machineChecksPassed"] and proc.returncode!=0:
            raise ValueError("Validator exit status contradicts passing report")
        report.update(parsed)
        report["status"]="MACHINE_CHECKS_PASS_REVIEW_REQUIRED" if parsed["machineChecksPassed"] else "MACHINE_CHECKS_FAIL"
    except (OSError,ValueError,ET.ParseError,subprocess.SubprocessError) as exc:
        report["error"]=str(exc)
    finally:
        (args.evidence/"report.json").write_text(json.dumps(report,indent=2)+"\n")
        print(json.dumps(report,indent=2))
        print("Evidence:",args.evidence)
    return 0 if report["status"]=="MACHINE_CHECKS_PASS_REVIEW_REQUIRED" else 2

if __name__=="__main__":
    sys.exit(main())
