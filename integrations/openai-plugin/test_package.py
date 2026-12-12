"""Regression tests for OpenAI package rules and live OAuth discovery checks.
Offline and synthetic: nothing here is production evidence."""
import io
import json
import unittest
from unittest.mock import patch
import zipfile

import build
from build import AUTH_KEYS, CATEGORIES, FLAGS, build as build_zip, inspect_archive
from preflight import assess_discovery, challenge_params, as_metadata_url

MCP = "https://booksmith.aifreedomtrust.com/mcp/booksmith"
AS = "https://id.aifreedomtrust.com"

def fixture_config(**extra):
    cfg = dict.fromkeys(FLAGS, True)
    cfg.update(mcp_url="https://fixture.example.org/mcp", authorization_url="https://fixture.example.org/authorize",
               token_url="https://fixture.example.org/token", registration_url="https://fixture.example.org/register",
               demo_recording_url="https://fixture.example.org/demo", client_mode="dcr")
    cfg.update(extra)
    return cfg

def rezip(data, mutate):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = {n: z.read(n) for n in z.namelist()}
    mutate(files)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for n, b in sorted(files.items()):
            z.writestr(n, b)
    return out.getvalue()

class PackageRules(unittest.TestCase):
    def setUp(self):
        self.data = build_zip(fixture_config(), fixture=True)

    def test_auth_has_only_documented_fields(self):
        with zipfile.ZipFile(io.BytesIO(self.data)) as z:
            server = json.loads(z.read("mcp.json"))["mcpServers"]["booksmith"]
        auth = server["extensions"]["com.openai"]["auth"]
        self.assertLessEqual(set(auth), AUTH_KEYS)
        self.assertNotIn("headers", server)
        self.assertEqual(server["type"], "streamable-http")

    def test_listing_category_is_an_allowed_value(self):
        with zipfile.ZipFile(io.BytesIO(self.data)) as z:
            category = json.loads(z.read("plugin.json"))["extensions"]["com.openai"]["interface"]["category"]
        self.assertIn(category, CATEGORIES)

    def test_icons_square_and_in_range(self):
        summary = inspect_archive(self.data, fixture=True)
        self.assertIn("assets/icon.png", summary["files"])

    def test_deterministic(self):
        self.assertEqual(self.data, build_zip(fixture_config(), fixture=True))

    def test_rejects_hooks_and_app_manifests(self):
        for bad in ("hooks/hooks.json", ".app.json", ".codex-plugin/plugin.json"):
            data = rezip(self.data, lambda f: f.__setitem__(bad, b"{}"))
            with self.assertRaises(ValueError):
                inspect_archive(data, fixture=True)

    def test_rejects_undocumented_auth_field(self):
        def mutate(files):
            m = json.loads(files["mcp.json"])
            m["mcpServers"]["booksmith"]["extensions"]["com.openai"]["auth"]["baseScopes"] = ["x"]
            files["mcp.json"] = json.dumps(m).encode()
        with self.assertRaises(ValueError):
            inspect_archive(rezip(self.data, mutate), fixture=True)

    def test_rejects_missing_or_invalid_auth_values(self):
        def change(files, key, value):
            m = json.loads(files["mcp.json"])
            auth = m["mcpServers"]["booksmith"]["extensions"]["com.openai"]["auth"]
            if value is None:
                auth.pop(key, None)
            else:
                auth[key] = value
            files["mcp.json"] = json.dumps(m).encode()
        for key, value in (("authorizationUrl", None), ("tokenUrl", "http://fixture.example.org/token"),
                           ("registrationUrl", ""), ("client", {}), ("client", {"mode": "unknown"}),
                           ("client", {"mode": "dcr", "clientId": "unexpected"})):
            with self.subTest(key=key, value=value):
                with self.assertRaises(ValueError):
                    inspect_archive(rezip(self.data, lambda f: change(f, key, value)), fixture=True)

    def test_rejects_uncompressed_size_before_reading(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as z:
            z.writestr("oversized.txt", b"0" * (1024 * 1024))
        with patch.object(build, "MAX_ARCHIVE_BYTES", 128 * 1024):
            with patch.object(zipfile.ZipFile, "testzip", side_effect=AssertionError("decompressed before bounds")):
                with self.assertRaisesRegex(ValueError, "Uncompressed archive"):
                    inspect_archive(out.getvalue(), fixture=True)

    def test_rejects_reviewer_credentials_in_zip(self):
        def mutate(files):
            m = json.loads(files["plugin.json"])
            m["extensions"]["com.openai"]["review"]["test_credentials"] = {"username": "u"}
            files["plugin.json"] = json.dumps(m).encode()
        with self.assertRaises(ValueError):
            inspect_archive(rezip(self.data, mutate), fixture=True)

    def test_rejects_unsafe_paths(self):
        with self.assertRaises(ValueError):
            inspect_archive(rezip(self.data, lambda f: f.__setitem__("skills/../x", b"x")), fixture=True)

    def test_rejects_skill_without_frontmatter(self):
        with self.assertRaises(ValueError):
            inspect_archive(rezip(self.data, lambda f: f.__setitem__("skills/extra/SKILL.md", b"no header")), fixture=True)

    def test_rejects_non_square_icon(self):
        def mutate(files):
            png = bytearray(files["assets/icon.png"])
            png[20:24] = (256).to_bytes(4, "big")
            files["assets/icon.png"] = bytes(png)
        with self.assertRaises(ValueError):
            inspect_archive(rezip(self.data, mutate), fixture=True)

    def test_production_rejects_fixture_hosts(self):
        with self.assertRaises(ValueError):
            inspect_archive(self.data)

class DiscoveryRules(unittest.TestCase):
    def good(self):
        challenge = f'Bearer resource_metadata="https://booksmith.aifreedomtrust.com/.well-known/oauth-protected-resource/mcp/booksmith", scope="booksmith:read"'
        prm = {"resource": MCP, "authorization_servers": [AS],
               "scopes_supported": ["booksmith:read", "booksmith:write", "booksmith:export"]}
        asm = {"issuer": AS, "authorization_endpoint": AS + "/oauth/authorize", "token_endpoint": AS + "/oauth/token",
               "registration_endpoint": AS + "/oauth/register", "revocation_endpoint": AS + "/oauth/revoke",
               "code_challenge_methods_supported": ["S256"], "response_types_supported": ["code"],
               "grant_types_supported": ["authorization_code", "refresh_token"]}
        return challenge, prm, asm

    def test_conforming_metadata_accepted(self):
        ok, problems, ep = assess_discovery(MCP, *self.good())
        self.assertTrue(ok, problems)
        self.assertEqual(ep["token_endpoint"], AS + "/oauth/token")

    def test_current_production_shape_rejected(self):
        ok, problems, _ = assess_discovery(MCP, "", None, None)
        self.assertFalse(ok)
        self.assertIn("401 without a Bearer challenge", problems)

    def test_wrong_resource_or_extra_scope_rejected(self):
        c, prm, asm = self.good()
        for change in ({"resource": "https://booksmith.aifreedomtrust.com/"},
                       {"scopes_supported": prm["scopes_supported"] + ["federation:admin"]}):
            ok, _, _ = assess_discovery(MCP, c, {**prm, **change}, asm)
            self.assertFalse(ok)

    def test_pkce_plain_or_implicit_rejected(self):
        c, prm, asm = self.good()
        for change in ({"code_challenge_methods_supported": ["plain", "S256"]},
                       {"code_challenge_methods_supported": []},
                       {"grant_types_supported": ["authorization_code", "implicit"]},
                       {"issuer": "https://elsewhere.aifreedomtrust.com"},
                       {"token_endpoint": "https://evil.example.com/token"}):
            ok, _, _ = assess_discovery(MCP, c, prm, {**asm, **change})
            self.assertFalse(ok, change)

    def test_revocation_endpoint_must_be_federation_https(self):
        c, prm, asm = self.good()
        for bad in (None, "", 123, "http://id.aifreedomtrust.com/revoke",
                    "https://evil.example.com/revoke", "https://id.aifreedomtrust.com.evil.example.com/revoke",
                    "https://user@id.aifreedomtrust.com/revoke"):
            with self.subTest(revocation=bad):
                ok, problems, _ = assess_discovery(MCP, c, prm, {**asm, "revocation_endpoint": bad})
                self.assertFalse(ok)
                self.assertTrue(any("revocation_endpoint" in p for p in problems))

    def test_bearer_scheme_requires_exact_boundary(self):
        challenge, prm, asm = self.good()
        for scheme in ("BearerFake", "Bearer2", "Bearer=", "Basic", "Bearer-resource"):
            with self.subTest(scheme=scheme):
                bad = scheme + challenge[len("Bearer"):]
                self.assertIsNone(challenge_params(bad))
                self.assertFalse(assess_discovery(MCP, bad, prm, asm)[0])
        self.assertTrue(assess_discovery(MCP, "bEaReR" + challenge[len("Bearer"):], prm, asm)[0])

    def test_challenge_parsing_and_metadata_url(self):
        self.assertIsNone(challenge_params('Basic realm="x"'))
        self.assertEqual(challenge_params('Bearer resource_metadata="https://a.aifreedomtrust.com/m"')["resource_metadata"],
                         "https://a.aifreedomtrust.com/m")
        self.assertEqual(as_metadata_url("https://id.aifreedomtrust.com"),
                         "https://id.aifreedomtrust.com/.well-known/oauth-authorization-server")

if __name__ == "__main__":
    unittest.main()
