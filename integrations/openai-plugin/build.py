#!/usr/bin/env python3
"""Deterministic portable package builder; no credentials or placeholder production URLs."""
import argparse
import hashlib
import io
import ipaddress
import re
import json
import pathlib
import struct
import zipfile
import zlib
from urllib.parse import urlsplit

ROOT = pathlib.Path(__file__).resolve().parent
FLAGS = ("legal_adopted", "public_urls_verified", "oauth_verified",
         "review_cases_verified", "demo_verified", "tool_annotations_verified")
ALLOWED = set(FLAGS) | {"mcp_url", "authorization_url", "token_url",
    "client_mode", "client_id", "registration_url", "demo_recording_url",
    "token_endpoint_auth_method", "resource", "base_scopes"}
SCOPES = ("booksmith:read", "booksmith:write", "booksmith:export")

def https(value, *, fixture=False):
    if not isinstance(value, str) or not value or len(value) > 1024:
        raise ValueError("Missing or invalid HTTPS URL")
    p = urlsplit(value)
    if (p.scheme != "https" or not p.hostname or p.username or p.password
        or p.fragment or p.query or p.hostname == "localhost"
        or p.hostname.endswith((".localhost", ".test", ".invalid", ".example"))
        or any(c.isspace() for c in value)):
        raise ValueError("Require an actual public HTTPS URL without credentials, query or fragment")
    host = p.hostname.rstrip(".").lower()
    if "." not in host or (not fixture and any(host == x or host.endswith("."+x) for x in ("example.com","example.net","example.org"))):
        raise ValueError("Public hostname required; example hosts are test-only")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if not ip.is_global:
            raise ValueError("Private or reserved IP not allowed")
    return value

def validate_listing(interface, review):
    for key, limit in (("displayName",30),("shortDescription",30),("longDescription",4000),("developerName",80)):
        value = interface.get(key)
        if not isinstance(value,str) or not value.strip() or len(value)>limit:
            raise ValueError("Invalid listing field: "+key)
    prompts = interface.get("defaultPrompt",[])
    if not isinstance(prompts,list) or len(prompts)>3 or any(not isinstance(p,str) or not p.strip() or len(p)>128 for p in prompts) or len(set(prompts))!=len(prompts):
        raise ValueError("Invalid starter prompts")
    caps = interface.get("capabilities",[])
    if not isinstance(caps,list) or len(caps)>20 or any(not isinstance(p,str) or not p.strip() or len(p)>120 for p in caps):
        raise ValueError("Invalid capability labels")
    for key in ("brandColor","brandColorDark"):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}",interface.get(key,"")):
            raise ValueError("Invalid brand color")
    def luminance(h):
        rgb = [int(h[i:i+2],16)/255 for i in (1,3,5)]
        rgb = [v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
        return sum(x*y for x,y in zip(rgb,(.2126,.7152,.0722)))
    for key,bg in (("brandColor","#ffffff"),("brandColorDark","#212121")):
        a,b = sorted((luminance(interface[key]),luminance(bg)))
        if (b+.05)/(a+.05)<2:
            raise ValueError("Insufficient brand color contrast")
    for group,count in (("positive",5),("negative",3)):
        cases=review["test_cases"][group]
        if len(cases)!=count or len({x["prompt"] for x in cases})!=count:
            raise ValueError("Incorrect or duplicate review cases")
        for case in cases:
            for key in ("description","prompt","expected_behavior") + (("tools_triggered",) if group=="positive" else ()):
                if not isinstance(case.get(key),str) or not case[key].strip() or len(case[key])>4000:
                    raise ValueError("Invalid review case "+key)
            if group=="positive" and any(not re.fullmatch(r"booksmith\.[a-z_]+",n.strip()) for n in case["tools_triggered"].split(",")):
                raise ValueError("Unexpected review tool name")
    if review.get("commerce") is not False:
        raise ValueError("Commerce is not supported")

def png():
    # Original geometric open-book mark: green field, ivory pages, gold spine.
    size = 512
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            color = (33, 75, 61)
            if 90 <= x <= 246 and 132 + (x-90)//6 <= y <= 355 + (x-90)//6:
                color = (247, 243, 224)
            if 266 <= x <= 422 and 158 - (x-266)//6 <= y <= 381 - (x-266)//6:
                color = (247, 243, 224)
            if 249 <= x <= 262 and 162 <= y <= 381:
                color = (229, 189, 103)
            if ((120 <= x <= 218 and any(abs(y-(b+(x-90)//6))<=2 for b in (205,235,265,295)))
                or (294 <= x <= 392 and any(abs(y-(b-(x-266)//6))<=2 for b in (231,261,291,321)))):
                color = (99, 120, 104)
            row.extend(color)
        rows.append(row)
    def chunk(t, data):
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t+data)&0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR",struct.pack(">IIBBBBB",size,size,8,2,0,0,0))
            + chunk(b"IDAT",zlib.compress(b"".join(rows),9)) + chunk(b"IEND",b""))

def build(config, *, fixture=False):
    if set(config) - ALLOWED:
        raise ValueError("Unexpected config keys; never supply secrets or credentials")
    missing = [key for key in FLAGS if config.get(key) is not True]
    if missing:
        raise ValueError("Unverified release gates: " + ", ".join(missing))
    manifest = json.loads((ROOT/"plugin.json").read_text(encoding="utf-8"))
    ext = manifest["extensions"]["com.openai"]
    interface = ext["interface"]
    for key in ("websiteURL","supportURL","privacyPolicyURL","termsOfServiceURL"):
        https(interface[key])
    for key in ("displayName","shortDescription"):
        if not 0 < len(interface[key]) <= 30:
            raise ValueError("Listing field too long: "+key)
    if interface["category"] != "Creativity":
        raise ValueError("Booksmith category must be Creativity")
    review = ext["review"]
    validate_listing(interface, review)
    if len(review["test_cases"]["positive"]) != 5 or len(review["test_cases"]["negative"]) != 3:
        raise ValueError("Exactly five positive and three negative cases required")
    review["demo_recording_url"] = https(config.get("demo_recording_url"),fixture=fixture)
    mode = config.get("client_mode")
    if mode not in {"provided","dcr","cimd"}:
        raise ValueError("Unsupported OAuth client mode")
    auth = {"type":"oauth","authorizationUrl":https(config.get("authorization_url"),fixture=fixture),
            "tokenUrl":https(config.get("token_url"),fixture=fixture),"client":{"mode":mode}}
    if mode == "provided":
        cid = config.get("client_id")
        if not isinstance(cid,str) or not cid.strip() or len(cid)>1024:
            raise ValueError("Registered public client ID required")
        auth["client"]["clientId"] = cid
    if mode == "dcr":
        auth["registrationUrl"] = https(config.get("registration_url"),fixture=fixture)
    if mode == "provided":
        method = config.get("token_endpoint_auth_method","none")
        if method not in {"none","client_secret_basic","client_secret_post","private_key_jwt"}:
            raise ValueError("Unsupported token endpoint authentication method")
        auth["client"]["tokenEndpointAuthMethod"] = method
    elif "client_id" in config or "token_endpoint_auth_method" in config:
        raise ValueError("Client settings do not match selected mode")
    if mode != "dcr" and "registration_url" in config:
        raise ValueError("Registration URL only belongs to DCR")
    resource = https(config.get("resource",config.get("mcp_url")),fixture=fixture)
    if resource != config.get("mcp_url"):
        raise ValueError("Resource must match the commissioned MCP endpoint")
    scopes = config.get("base_scopes",list(SCOPES))
    if not isinstance(scopes,list) or len(scopes)!=len(SCOPES) or set(scopes)!=set(SCOPES):
        raise ValueError("Expected only the three Booksmith workspace scopes")
    auth["resource"] = resource
    auth["baseScopes"] = scopes
    mcp = {"$schema":"https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
           "mcpServers":{"booksmith":{"type":"streamable-http","url":https(config.get("mcp_url"),fixture=fixture),
           "extensions":{"com.openai":{"auth":auth}}}}}
    def encode(obj):
        return (json.dumps(obj,indent=2,ensure_ascii=False,sort_keys=True)+"\n").encode()
    files = {"plugin.json":encode(manifest),"mcp.json":encode(mcp),"assets/icon.png":png()}
    for rel in ("skills/booksmith-writing-studio/SKILL.md",
                "skills/booksmith-writing-studio/references/project-record.md"):
        p = ROOT/rel
        if p.is_symlink():
            raise ValueError("Symlinks forbidden")
        files[rel] = p.read_bytes()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for name,data in sorted(files.items()):
            info = zipfile.ZipInfo(name,(2020,1,1,0,0,0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info,data)
    return buffer.getvalue()

def self_test():
    try:
        build({})
    except ValueError:
        pass
    else:
        raise AssertionError("missing evidence must block")
    # Synthetic fixture only; bytes never written or offered for submission.
    cfg = dict.fromkeys(FLAGS, True)
    cfg.update(mcp_url="https://fixture.example.org/mcp",authorization_url="https://fixture.example.org/authorize",
               token_url="https://fixture.example.org/token",registration_url="https://fixture.example.org/register",
               demo_recording_url="https://fixture.example.org/demo",client_mode="dcr")
    data = build(cfg,fixture=True)
    assert data == build(cfg,fixture=True)
    try:
        build(cfg)
    except ValueError:
        pass
    else:
        raise AssertionError('fixture host accepted for production')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert z.testzip() is None
        assert len(z.namelist()) == 5
        assert json.loads(z.read("mcp.json"))["mcpServers"]["booksmith"]["extensions"]["com.openai"]["auth"]["type"] == "oauth"
        assert z.read("assets/icon.png").startswith(b"\x89PNG")
    for bad in ({**cfg,"client_secret":"no"}, {**cfg,"mcp_url":"http://localhost"},
                {**cfg,"client_mode":"provided"}, {**cfg,"demo_verified":False}):
        try:
            build(bad,fixture=True)
        except ValueError:
            continue
        raise AssertionError("unsafe or incomplete config accepted")
    for mode in ("provided","cimd"):
        variant = {k:v for k,v in cfg.items() if k!="registration_url"}
        variant["client_mode"] = mode
        if mode=="provided":
            variant["client_id"]="synthetic-public-client"
        with zipfile.ZipFile(io.BytesIO(build(variant,fixture=True))) as z:
            assert z.testzip() is None
    print("Offline package checks passed (synthetic fixture, no production claims).")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test",action="store_true")
    parser.add_argument("--config",type=pathlib.Path)
    parser.add_argument("--output",type=pathlib.Path)
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not args.config or not args.output:
        parser.error("--config and --output required")
    try:
        data = build(json.loads(args.config.read_text(encoding="utf-8")))
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_bytes(data)
    print(f"{args.output}: sha256={hashlib.sha256(data).hexdigest()}")

if __name__ == "__main__":
    main()
