import copy
import unittest
from release import validate, REQUIRED_PROBES, MCP_URL
from build import FLAGS

class ReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.source = "a"*40
        self.config = {**dict.fromkeys(FLAGS,True),"mcp_url":MCP_URL,"client_mode":"dcr",
                       "authorization_url":"https://id.aifreedomtrust.com/oauth/authorize",
                       "token_url":"https://id.aifreedomtrust.com/oauth/token",
                       "registration_url":"https://id.aifreedomtrust.com/oauth/register"}
        self.report = {"kind":"anonymous-live-preflight","accepted":True,
                       "checks":{url:{"accepted":True} for url in REQUIRED_PROBES}}
        self.report["checks"]["oauth_discovery"]["endpoints"] = {
            "authorization_endpoint":"https://id.aifreedomtrust.com/oauth/authorize",
            "token_endpoint":"https://id.aifreedomtrust.com/oauth/token",
            "registration_endpoint":"https://id.aifreedomtrust.com/oauth/register",
            "client_id_metadata_document_supported":False,
            "scopes_supported":["booksmith:export","booksmith:read","booksmith:write"]}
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

    def test_config_must_match_deployed_authorization_server(self):
        self.config["token_url"]="https://id.aifreedomtrust.com/other/token"
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_dcr_requires_advertised_registration_endpoint(self):
        self.report["checks"]["oauth_discovery"]["endpoints"]["registration_endpoint"]=None
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_cimd_requires_server_support(self):
        self.config["client_mode"]="cimd"
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)
        self.report["checks"]["oauth_discovery"]["endpoints"]["client_id_metadata_document_supported"]=True
        validate(self.config,self.evidence,self.report,self.source)

    def test_scope_drift_rejected(self):
        self.report["checks"]["oauth_discovery"]["endpoints"]["scopes_supported"]=["booksmith:read","booksmith:write","booksmith:export","federation:admin"]
        with self.assertRaises(ValueError):
            validate(self.config,self.evidence,self.report,self.source)

    def test_missing_discovery_or_website_probe_rejected(self):
        for key in ("oauth_discovery","https://booksmith.aifreedomtrust.com/"):
            report={**self.report,"checks":{k:v for k,v in self.report["checks"].items() if k!=key}}
            with self.assertRaises(ValueError):
                validate(self.config,self.evidence,report,self.source)

if __name__=="__main__":
    unittest.main()
