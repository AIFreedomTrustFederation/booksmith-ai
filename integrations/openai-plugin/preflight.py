#!/usr/bin/env python3
"""Read-only anonymous production probe; never sends credentials or author data."""
import argparse
import json
import re
import urllib.request
import urllib.error
from html.parser import HTMLParser
from urllib.parse import urlsplit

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
    url="https://booksmith.aifreedomtrust.com/mcp/booksmith"
    try:
        status,headers,body=fetch(url,json.dumps({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"release-preflight","version":"2.0"}}}).encode(),
            {"Content-Type":"application/json","Accept":"application/json, text/event-stream"})
        challenge=headers.get("WWW-Authenticate","")
        results[url]={"status":status,"bearer_challenge":challenge.lower().startswith("bearer"),"resource_metadata_advertised":"resource_metadata=" in challenge.lower(),
                      "accepted":status==401 and challenge.lower().startswith("bearer") and "resource_metadata=" in challenge.lower()}
    except Exception as exc:
        results[url]={"accepted":False,"error":type(exc).__name__+": "+str(exc)[:300]}
    report={"kind":"anonymous-live-preflight","accepted":all(x["accepted"] for x in results.values()),"checks":results,
            "limitation":"Does not establish legal adoption, OAuth login, private support delivery, reviewer test results or OpenAI approval."}
    with open(args.output,"w",encoding="utf-8") as out: json.dump(report,out,indent=2)
    print(json.dumps(report,indent=2))
    return 0 if report["accepted"] else 1
if __name__=="__main__":
    raise SystemExit(main())
