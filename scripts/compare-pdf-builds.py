#!/usr/bin/env python3
"""Read-only diagnostics. No normalization or rewriting of the PDF artifacts."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET

from pypdf import PdfReader
from pypdf.generic import DictionaryObject, ArrayObject, IndirectObject, StreamObject

def sha(data):
    return hashlib.sha256(data).hexdigest()

def shape(obj):
    if isinstance(obj, IndirectObject):
        return ["ref", obj.idnum, obj.generation]
    if isinstance(obj, DictionaryObject):
        fields = {str(k): shape(v) for k, v in sorted(obj.items(), key=lambda kv: str(kv[0]))
                  if not isinstance(obj, StreamObject) or str(k) not in ("/Length", "/Filter", "/DecodeParms")}
        if isinstance(obj, StreamObject):
            fields["decodedStreamSha256"] = sha(obj.get_data())
        return fields
    if isinstance(obj, ArrayObject):
        return [shape(v) for v in obj]
    if isinstance(obj, bytes):
        return ["bytes", obj.hex()]
    return [type(obj).__name__, str(obj)]

def snapshot(path):
    reader = PdfReader(path, strict=True)
    root = reader.trailer["/Root"]
    objects = {}
    keys = {(int(num), int(gen)) for gen, entries in reader.xref.items()
            for num in entries if int(num) > 0 and int(gen) != 65535}
    keys.update((int(num), 0) for num in reader.xref_objStm)
    namespaces = []
    kinds = Counter()
    for num, gen in sorted(keys):
        obj = reader.get_object(IndirectObject(num, gen, reader))
        kind = str(obj.get("/Type", obj.get("/Subtype", "dictionary"))) if isinstance(obj, DictionaryObject) else type(obj).__name__
        if kind in ("/XRef", "/ObjStm"):
            continue  # Physical storage layout is reported separately by the raw hash.
        data = shape(obj)
        objects[f"{num}:{gen}"] = {"type": kind, "sha256": sha(json.dumps(data, sort_keys=True).encode())}
        kinds[kind] += 1
        if kind == "/Namespace":
            namespaces.append(str(obj.get("/NS")))
    metadata = root.get("/Metadata")
    xmp = metadata.get_object().get_data() if metadata is not None else b""
    xmp_fields = {}
    if xmp:
        for element in ET.fromstring(xmp).iter():
            if not list(element) and element.text and element.text.strip():
                xmp_fields.setdefault(element.tag, []).append(element.text)
    pages = []
    for page in reader.pages:
        content = page.get_contents()
        pages.append({"contentSha256": sha(content.get_data()) if content is not None else None,
                      "textSha256": sha(page.extract_text().encode("utf-8"))})
    return {"sha256": sha(path.read_bytes()), "bytes": path.stat().st_size,
            "trailerID": shape(reader.trailer.get("/ID")), "info": shape(reader.metadata or {}),
            "namespaces": sorted(namespaces), "xmpSha256": sha(xmp), "xmpFields": xmp_fields,
            "pages": pages, "objectKinds": dict(kinds), "objects": objects}

def compare(first, second):
    a, b = snapshot(first), snapshot(second)
    ao, bo = a.pop("objects"), b.pop("objects")
    differences = [{"object": key, "first": ao.get(key), "second": bo.get(key)}
                   for key in sorted(set(ao) | set(bo)) if ao.get(key) != bo.get(key)]
    changed_pages = [i + 1 for i in range(max(len(a["pages"]), len(b["pages"])))
                     if a["pages"][i:i+1] != b["pages"][i:i+1]]
    a.pop("pages")
    b.pop("pages")
    return {"schema":"aift.pdf-build-comparison.v1", "byteIdentical":a["sha256"] == b["sha256"],
            "first":a, "second":b, "differentPageContentOrText":changed_pages,
            "differentDecodedObjectCount":len(differences), "differentDecodedObjects":differences,
            "note":"Object numbers are compared directly; reordered objects may appear different. This is diagnostic evidence, not equivalence or release approval."}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = compare(args.first, args.second)
    with args.output.open("x") as f:
        json.dump(result,f,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k != "differentDecodedObjects"},indent=2))
    print("Full object differences:", args.output)

if __name__ == "__main__":
    main()
