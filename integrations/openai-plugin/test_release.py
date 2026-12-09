import copy
import unittest
from release import validate, REQUIRED_PROBES, MCP_URL
from build import FLAGS

class ReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.source = "a"*40
        self.config = {**dict.fromkeys(FLAGS,True),"mcp_url":MCP_URL}
        self.report = {"kind":"anonymous-live-preflight","accepted":True,
                       "checks":{url:{"accepted":True} for url in REQUIRED_PROBES}}
        self.evidence = {"package_source_sha":self.source,"gateway_commit":"b"*40,
                         "gates":{key:{"url":"https://aifreedomtrust.com/evidence",
                             "sha256":"c"*64,"verified_at":"2026-01-01T00:00:00Z","result":"pass"} for key in FLAGS}}

    def test_structural_fixture_accepted(self):
        validate(self.config,self.evidence,self.report,self.source)

    def test_missing_gate_rejected(self):
        del self.evidence["gates"][FLAGS[0]]
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_unverified_flag_rejected(self):
        self.config[FLAGS[0]]=False
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_failed_preflight_rejected(self):
        self.report["checks"][MCP_URL]["accepted"]=False
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_wrong_commit_rejected(self):
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,"d"*40)

    def test_wrong_endpoint_rejected(self):
        self.config["mcp_url"]="https://aifreedomtrust.com/other"
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_example_evidence_rejected(self):
        self.evidence["gates"][FLAGS[0]]["url"]="https://example.org/evidence"
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_future_verification_rejected(self):
        self.evidence["gates"][FLAGS[0]]["verified_at"]="9999-01-01T00:00:00Z"
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

if __name__=="__main__":
    unittest.main()
