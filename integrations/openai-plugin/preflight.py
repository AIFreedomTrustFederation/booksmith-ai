#!/usr/bin/env python3
"""Read-only anonymous production probe; never sends credentials or author data."""
import argparse
import json
import re
import urllib.request
import urllib.error
from html.parser import HTMLParser
from urllib.parse import urlsplit

MCP_URL = "https://booksmith.aifreedomtrust.com/mcp/booksmith"
WEBSITE_URL = "https://booksmith.aifreedomtrust.com/"
SCOPES = {"booksmith:read", "booksmith:write", "booksmith:export"}
PAGES = {
    "https://aifreedomtrust.com/privacy/": "privacy",
    "https://aifreedomtrust.com/terms/": "terms",
    "https://aifreedomtrust.com/support/": "support",
    "https://aifreedomtrust.com/accessibility/": "accessibility",
}
LIMIT = 2 * 1024 * 1024

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.titles=[]
        self.in_title=False
        self.main=False
        self.links=[]
    def handle_starttag(self, tag, attrs):
        if tag=="title": self.in_title=True
        if tag=="main": self.main=True
        if tag=="a": self.links.append(dict(attrs).get("href",""))
    def handle_endtag(self,tag):
        if tag=="title": self.in_title=False
    def handle_data(self,data):
        if self.in_title: self.titles.append(data)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def fetch(url, data=None, headers=None):
    request=urllib.request.Request(url,data=data,headers={"User-Agent":"Booksmith-Release-Preflight/2.0",**(headers or {})})
    opener=urllib.request.build_opener(NoRedirect())
    try:
        response=opener.open(request,timeout=15)
    except urllib.error.HTTPError as e:
        response=e
    with response:
        content=response.read(LIMIT+1)
        if len(content)>LIMIT: raise ValueError("response exceeds bounded limit")
        return response.status,response.headers,content

def check_page(url,needle):
    status,headers,data=fetch(url)
    body=data.decode("utf-8",errors="replace")
    page=Page()
    page.feed(body)
    title=" ".join(page.titles)
    if status!=200 or "text/html" not in headers.get("Content-Type","").lower() or needle not in title.lower() or not page.main:
        raise ValueError("unexpected page status, title or main landmark")
    if re.search(r"just a moment|cf-chl-|checking your browser",body,re.I):
        raise ValueError("challenge interstitial")
    holds = ["not yet adopted","policy candidate","proposed terms require","confidential support channel is not yet confirmed"]
    found = [h for h in holds if h in body.lower()]
    return {"status":status,"title":title,"draft_markers":found,"accepted":not found}

def _https_same_or_sub(url, apex="aifreedomtrust.com"):
    p = urlsplit(url or "")
    host = (p.hostname or "").lower()
    return p.scheme == "https" and not p.username and not p.password and (host == apex or host.endswith("." + apex))

def challenge_params(header):
    """Parse a Bearer WWW-Authenticate challenge into lowercase key -> value."""
    match = re.match(r"^Bearer(?:[ \t]+|$)", header, re.IGNORECASE)
    if match is None:
        return None
    return {k.lower(): v for k, v in re.findall(r'([A-Za-z_]+)="([^"]*)"', header[match.end():])}

def assess_discovery(mcp_url, challenge, prm, asm):
    """Pure check of RFC 9728 protected-resource metadata (prm) and RFC 8414
    authorization-server metadata (asm) against the Booksmith release contract.
    Returns (accepted, findings, endpoints)."""
    problems = []
    params = challenge_params(challenge or "")
    if params is None:
        problems.append("401 without a Bearer challenge")
        params = {}
    if not _https_same_or_sub(params.get("resource_metadata")):
        problems.append("resource_metadata missing or not a Federation HTTPS URL")
    prm = prm if isinstance(prm, dict) else {}
    asm = asm if isinstance(asm, dict) else {}
    if prm.get("resource") != mcp_url:
        problems.append("protected-resource 'resource' does not equal the MCP URL")
    servers = prm.get("authorization_servers") or []
    if len(servers) != 1 or not _https_same_or_sub(servers[0]):
        problems.append("expected exactly one Federation HTTPS authorization server")
    if set(prm.get("scopes_supported") or []) != SCOPES:
        problems.append("scopes_supported must be exactly booksmith:read, booksmith:write, booksmith:export")
    if servers and asm.get("issuer") != servers[0]:
        problems.append("authorization-server issuer does not match protected-resource metadata")
    for key in ("authorization_endpoint", "token_endpoint"):
        if not _https_same_or_sub(asm.get(key)):
            problems.append(key + " missing or not a Federation HTTPS URL")
    if "S256" not in (asm.get("code_challenge_methods_supported") or []):
        problems.append("PKCE S256 not advertised")
    if "plain" in (asm.get("code_challenge_methods_supported") or []):
        problems.append("PKCE plain must not be offered")
    if "code" not in (asm.get("response_types_supported") or []):
        problems.append("authorization code response type not advertised")
    grants = set(asm.get("grant_types_supported") or ["authorization_code"])
    if "authorization_code" not in grants or "implicit" in grants or "password" in grants:
        problems.append("grant types must include authorization_code and exclude implicit/password")
    if asm.get("registration_endpoint") and not _https_same_or_sub(asm["registration_endpoint"]):
        problems.append("registration_endpoint not a Federation HTTPS URL")
    revocation = asm.get("revocation_endpoint")
    if not isinstance(revocation, str) or not _https_same_or_sub(revocation):
        problems.append("revocation_endpoint missing or not a Federation HTTPS URL")
    endpoints = {k: asm.get(k) for k in ("issuer", "authorization_endpoint", "token_endpoint",
                 "registration_endpoint", "revocation_endpoint")}
    endpoints["client_id_metadata_document_supported"] = asm.get("client_id_metadata_document_supported") is True
    endpoints["scopes_supported"] = sorted(prm.get("scopes_supported") or [])
    return (not problems), problems, endpoints

def _get_json(url):
    status, headers, data = fetch(url, headers={"Accept": "application/json"})
    if status != 200 or "json" not in headers.get("Content-Type", "").lower():
        raise ValueError(f"{url} returned {status}")
    return json.loads(data.decode("utf-8"))

def as_metadata_url(issuer):
    p = urlsplit(issuer)
    path = p.path.rstrip("/")
    return f"https://{p.netloc}/.well-known/oauth-authorization-server{path}"

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",required=True)
    args=parser.parse_args()
    results={}
    for url,needle in PAGES.items():
        try:
            results[url]=check_page(url,needle)
        except Exception as exc:
            results[url]={"accepted":False,"error":type(exc).__name__+": "+str(exc)[:300]}
    url=MCP_URL
    try:
        status,headers,body=fetch(url,json.dumps({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"release-preflight","version":"2.0"}}}).encode(),
            {"Content-Type":"application/json","Accept":"application/json, text/event-stream"})
        challenge=headers.get("WWW-Authenticate","")
        params = challenge_params(challenge)
        advertised = params is not None and bool(params.get("resource_metadata"))
        results[url]={"status":status,"bearer_challenge":params is not None,"resource_metadata_advertised":advertised,
                      "accepted":status==401 and advertised}
    except Exception as exc:
        challenge=""
        results[url]={"accepted":False,"error":type(exc).__name__+": "+str(exc)[:300]}
    # OAuth discovery: bind the package's auth config to what production advertises.
    discovery={"accepted":False}
    try:
        params=challenge_params(challenge) or {}
        prm=asm=None
        if _https_same_or_sub(params.get("resource_metadata")):
            prm=_get_json(params["resource_metadata"])
            servers=prm.get("authorization_servers") or []
            if len(servers)==1 and _https_same_or_sub(servers[0]):
                asm=_get_json(as_metadata_url(servers[0]))
        ok,problems,endpoints=assess_discovery(MCP_URL,challenge,prm,asm)
        discovery={"accepted":ok,"problems":problems,"endpoints":endpoints}
    except Exception as exc:
        discovery={"accepted":False,"error":type(exc).__name__+": "+str(exc)[:300]}
    results["oauth_discovery"]=discovery
    # Listing websiteURL: anonymous, no challenge interstitial.
    try:
        status,headers,data=fetch(WEBSITE_URL)
        body=data.decode("utf-8",errors="replace")
        challenged=bool(re.search(r"just a moment|cf-chl-|checking your browser",body,re.I))
        results[WEBSITE_URL]={"status":status,"challenge":challenged,
            "accepted":status==200 and "text/html" in headers.get("Content-Type","").lower() and not challenged}
    except Exception as exc:
        results[WEBSITE_URL]={"accepted":False,"error":type(exc).__name__+": "+str(exc)[:300]}
    report={"kind":"anonymous-live-preflight","accepted":all(x["accepted"] for x in results.values()),"checks":results,
            "limitation":"Does not establish legal adoption, OAuth login, private support delivery, reviewer test results or OpenAI approval."}
    with open(args.output,"w",encoding="utf-8") as out: json.dump(report,out,indent=2)
    print(json.dumps(report,indent=2))
    return 0 if report["accepted"] else 1
if __name__=="__main__":
    raise SystemExit(main())
