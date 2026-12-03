#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ $# != 3 && $# != 4 ]]; then
  echo "Usage: bash scripts/accept-mathml-embedding.sh SLUG INVENTORY_REPORT QUEUE_REPORT [NEW_EVIDENCE_DIR]" >&2
  exit 2
fi
slug="$1"
[[ "$slug" =~ ^[A-Za-z0-9][A-Za-z0-9_-]*$ ]] || exit 2
inventory_report="$(realpath "$2")"
queue="$(realpath "$3")"
cd "$(dirname "$0")/.."
pdf="$PWD/books/$slug/exports/pdf"
if [[ $# == 4 ]]; then
  out="$(realpath -m "$4")"
  mkdir "$out"
else
  out="$(mktemp -d "$HOME/booksmith-mathml-embedding.XXXXXXXX")"
fi
echo "Evidence: $out"
export TZ=UTC FORCE_SOURCE_DATE=1
export SOURCE_DATE_EPOCH="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sourceDateEpoch"])' "$pdf/booksmith-reproducible-build.json")"
python3 -c 'import pypdf; print("pypdf:",pypdf.__version__)'
node --check scripts/tagged-pdf-probe.mjs
python3 -m unittest discover -s tests -p 'test_mathml*.py' -v 2>&1 | tee "$out/regressions.log"
inventory="$(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); assert r["status"]=="FORMULA_INVENTORY_READY"; print(r["formulaInventory"])' "$inventory_report")"
echo "========== ASSEMBLY PREFLIGHT =========="
if ! python3 scripts/assemble-mathml-candidate.py "$inventory" "$queue" "$out/main-mathml.html" 2>&1 | tee "$out/assembly.log"; then
  printf '%s\n' '{"schema":"aift.accessible-publication-test.v1","status":"ASSEMBLY_FAILED","candidateBuildsPassed":false,"byteIdenticalBuilds":false,"embeddingCoveragePassed":false,"semanticAcceptance":false,"pdfUAConformanceVerified":false,"publicationAuthorized":false}' > "$out/acceptance-report.json"
  echo "Complete assembly diagnostics: $out/assembly.log"
  exit 2
fi
echo "========== CANDIDATE BUILDS =========="
for run in first second; do
  status=0
  report="$out/$run.json"
  node scripts/tagged-pdf-probe.mjs "$slug" --external-mathml "$inventory_report" "$queue" --report-file "$report" 2>&1 | tee "$out/$run.log" || status=$?
  if [[ ! -s "$report" ]]; then
    echo "Candidate failed to produce fresh evidence; exit=$status" >&2
    break
  fi
  build="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["work"])' "$report")"
  if [[ ! -s "$build/main.pdf" ]]; then
    echo "Candidate exit=$status"
    if [[ -f "$build/compile.console.log" ]]; then tail -n 80 "$build/compile.console.log"; fi
    break
  fi
  audit_status=0
  python3 scripts/audit-pdf-mathml.py "$build/main.pdf" "$queue" "$build/main-mathml.manifest.json" || audit_status=$?
  if [[ -f "$build/mathml-embedding-audit.json" ]]; then
    cp "$build/mathml-embedding-audit.json" "$out/$run-embedding.json"
  fi
  if [[ "$audit_status" != 0 ]] || ! python3 -c 'import json,sys; sys.exit(json.load(open(sys.argv[1])).get("status")!="EXTERNAL_MATHML_CANDIDATE")' "$report"; then
    echo "First unresolved candidate or audit; preserve evidence and avoid duplicate compilation."
    break
  fi
  # Verify actual structure order before doing the next expensive compilation.
  if ! python3 scripts/audit-mathml-occurrences.py "$build/main.pdf" "$inventory" "$queue" "$build/main-mathml.manifest.json" "$out/$run-occurrences.json"; then
    echo "Ordered formula verification requires correction."
    break
  fi
  # One formal validation suffices for two byte-identical artifacts.
  if [[ "$run" == first && "${BOOKSMITH_VALIDATE_PDFUA:-0}" == 1 ]]; then
    expected="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["pdfSha256"])' "$report")"
    if ! python3 scripts/validate-pdfua.py "$build/main.pdf" "$out/pdfua" --expected-sha256 "$expected"; then
      echo "PDF/UA-2 machine validation requires correction."
      break
    fi
  fi
done
python3 - "$out" <<'PY'
import json
from pathlib import Path
import sys
root = Path(sys.argv[1])
def read(name):
    f = root/name
    return json.loads(f.read_text()) if f.exists() else {}
builds = [read(f"{n}.json") for n in ("first","second")]
audits = [read(f"{n}-embedding.json") for n in ("first","second")]
passed = all(r.get("status") == "EXTERNAL_MATHML_CANDIDATE" for r in builds)
import hashlib
import os
import subprocess
def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def same_field(name):
    return bool(builds[0].get(name) and builds[0].get(name) == builds[1].get(name))
paths = [Path(r["work"])/"main.pdf" if r.get("work") else None for r in builds]
verified = all(p is not None and p.is_file() and digest(p) == b.get("pdfSha256") == a.get("pdfSha256")
               for p,b,a in zip(paths,builds,audits))
independent = bool(all(paths) and paths[0].resolve() != paths[1].resolve())
same = bool(verified and independent and digest(paths[0]) == digest(paths[1]))
inputs = (same_field("sourceDigest") and same_field("candidateSourceDigest")
          and same_field("reproducibilityProfile")
          and bool(builds[0].get("companion",{}).get("companionSha256"))
          and builds[0]["companion"]["companionSha256"] == builds[1].get("companion",{}).get("companionSha256"))
quality = all(b.get("quality",{}).get("status") == "PASS" for b in builds)
if verified and not same:
    subprocess.run([sys.executable,"scripts/compare-pdf-builds.py",str(paths[0]),str(paths[1]),str(root/"pdf-build-differences.json")],check=False,timeout=300)
covered = all(a.get("status") == "EMBEDDING_COVERAGE_PASS" and a.get("pdfSha256") == b.get("pdfSha256") for a,b in zip(audits,builds))
ordered = all(read(f"{n}-occurrences.json").get("status") == "ORDERED_ASSOCIATION_PASS"
              and read(f"{n}-occurrences.json").get("pdfSha256") == b.get("pdfSha256")
              for n,b in zip(("first","second"),builds))
ua_requested = os.environ.get("BOOKSMITH_VALIDATE_PDFUA") == "1"
ua = read("pdfua/report.json")
ua_pass = (ua.get("status") == "MACHINE_CHECKS_PASS_REVIEW_REQUIRED"
           and ua.get("pdfSha256") == builds[0].get("pdfSha256"))
report = {"schema":"aift.accessible-publication-test.v1",
          "orderedAssociationPassed":ordered,"pdfUAMachineValidationRequested":ua_requested,
          "pdfUAMachineChecksPassed":ua_pass,"pdfUAMachineEvidence":ua if ua_requested else None,"candidateBuildsPassed":passed,
          "byteIdenticalBuilds":same,"embeddingCoveragePassed":covered,
          "artifactHashesVerified":verified,"independentBuildDirectories":independent,
          "identicalEffectiveInputs":inputs,"pdfQualityPassed":quality,
          "semanticAcceptance":False,"pdfUAConformanceVerified":False,"publicationAuthorized":False,
          "builds":[{k:r.get(k) for k in ("status","work","pdfSha256","compilerMathMLWarningCount","error")} for r in builds],
          "audits":audits}
(root/"acceptance-report.json").write_text(json.dumps(report,indent=2)+"\n")
print(json.dumps(report,indent=2))
print("Evidence:",root)
sys.exit(0 if passed and same and covered and inputs and quality and ordered and (not ua_requested or ua_pass) else 2)
PY
