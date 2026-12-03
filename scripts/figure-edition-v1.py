"""Build edition derivatives from a BookSmith figure registry without approving or publishing them."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit

ID = re.compile(r"[A-Z]{2,12}-[0-9]{3,6}\Z")
CATEGORIES = {"established-science", "mathematics", "hypothesis", "symbolic", "architectural-proposal"}
KINDS = {"original", "recovered", "reconstructed", "canonical-raster"}
SVG_ELEMENTS = {"svg", "title", "desc", "defs", "g", "path", "rect", "circle", "ellipse", "line", "polygon", "polyline", "text", "tspan", "lineargradient", "radialgradient", "stop", "clippath", "mask", "pattern", "marker", "symbol", "use"}
SAFE_OUTPUT = {"id", "title", "caption", "description", "classification", "provenance", "interactiveUrl", "relatedExperience", "offlineCompanion"}
REF = re.compile(r"url\(\s*['\"]?([^)'\"]+)", re.I)

def local_file(root, name):
    if not isinstance(name, str) or Path(name).is_absolute():
        raise ValueError("Figure sources must be relative paths.")
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f"Missing or out-of-root source: {name}")
    return path

def validate_svg(path):
    data = path.read_text(encoding="utf-8")
    if re.search(r"<!DOCTYPE|<!ENTITY|@import", data, re.I):
        raise ValueError(f"DTD, entities and imported styles are unsupported: {path.name}")
    root = ET.fromstring(data)
    if root.tag != "{http://www.w3.org/2000/svg}svg" or len(root.get("viewBox", "").split()) != 4:
        raise ValueError(f"SVG must declare a viewBox: {path.name}")
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1].lower()
        if tag not in SVG_ELEMENTS:
            raise ValueError(f"Unsupported active element: {path.name}")
        for key, val in el.attrib.items():
            attr = key.rsplit("}", 1)[-1].lower()
            if attr == "style" or attr.startswith("on") or (attr in {"href", "src", "base"} and not val.startswith("#")):
                raise ValueError(f"External or active SVG references are not allowed: {path.name}")
            if "\\" in val or any(not value.strip().startswith("#") for value in REF.findall(val)):
                raise ValueError(f"External or active SVG references are not allowed: {path.name}")
        if (el.text and "@import" in el.text.lower()):
            raise ValueError(f"Imported SVG styles are not allowed: {path.name}")
    if any(not match.strip().startswith("#") for match in REF.findall(data)):
        raise ValueError(f"Only local SVG paint references are supported: {path.name}")

def required_text(record, field):
    if not isinstance(record, dict):
        raise ValueError(f"Expected an object for {field}.")
    value = record.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing {field} for {record.get('id', 'unknown figure')}.")
    return value

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def resolve_records(registry, registry_dir):
    if not isinstance(registry, dict) or registry.get("schemaVersion") != "1.0" or not isinstance(registry.get("figures"), list) or not registry["figures"]:
        raise ValueError("A nonempty BookSmith edition registry v1.0 is required.")
    required_text(registry, "slug")
    required_text(registry, "version")
    seen = set()
    records = []
    for row in registry["figures"]:
        key = required_text(row, "id")
        if not ID.fullmatch(key) or key in seen:
            raise ValueError(f"Invalid or duplicate figure ID: {key}")
        seen.add(key)
        for field in ("title", "caption", "description", "classification", "asset"):
            required_text(row, field)
        provenance = row.get("provenance") or {}
        kind = required_text(provenance, "kind")
        required_text(provenance, "source")
        if row["classification"] not in CATEGORIES or kind not in KINDS:
            raise ValueError(f"Invalid classification or provenance: {key}")
        if "interactiveUrl" in row:
            parsed = urlsplit(required_text(row, "interactiveUrl"))
            if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError(f"Interactive link must use HTTPS without credentials: {key}")
        asset = local_file(registry_dir, row["asset"])
        if kind == "canonical-raster":
            if asset.suffix.lower() not in {".webp", ".png", ".jpg", ".jpeg"}:
                raise ValueError(f"Canonical raster cannot be reclassified as vector: {key}")
            expected = required_text(provenance, "sha256")
            if expected != sha(asset):
                raise ValueError(f"Canonical artwork digest mismatch: {key}")
        elif asset.suffix.lower() == ".svg":
            validate_svg(asset)
        else:
            raise ValueError(f"Vector source must be a self-contained SVG: {key}")
        records.append((row, asset))
    return records

def command(args, profile):
    subprocess.run(args, check=True, timeout=45, env={
        **os.environ, "SOURCE_DATE_EPOCH": "946684800", "TZ": "UTC",
        "INKSCAPE_PROFILE_DIR": str(profile / "inkscape"), "XDG_CACHE_HOME": str(profile / "cache"),
    }, stdout=subprocess.DEVNULL)

def export(registry_path, output, dpi=300):
    if not isinstance(dpi, int) or not 72 <= dpi <= 1200:
        raise ValueError("--dpi must be between 72 and 1200")
    registry_path = registry_path.resolve()
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    records = resolve_records(registry, registry_path.parent)
    if output.exists():
        raise ValueError("Use a new output directory to preserve previous editions.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".figure-edition-", dir=output.parent) as tmp:
        profile = Path(tmp) / "profile"
        profile.mkdir()
        stage = Path(tmp) / "edition"
        for folder in ("svg", "pdf", "png", "source"):
            (stage / folder).mkdir(parents=True)
        built = []
        for row, source in records:
            key = row["id"]
            pdf = stage / "pdf" / f"{key}.pdf"
            png = stage / "png" / f"{key}.png"
            if row["provenance"]["kind"] == "canonical-raster":
                from PIL import Image
                original = stage / "source" / f"{key}{source.suffix}"
                shutil.copyfile(source, original)
                with Image.open(source) as photo:
                    pixels = photo.convert("RGBA")
                    pixels.save(png, dpi=(dpi, dpi))
                    # Preserve decoded RGB samples in a lossless Flate-compressed PDF.
                    import fitz
                    with fitz.open() as doc:
                        page = doc.new_page(width=pixels.width * 72 / dpi, height=pixels.height * 72 / dpi)
                        page.insert_image(page.rect, stream=png.read_bytes())
                        doc.set_metadata({"producer": "BookSmith figure edition v1"})
                        doc.save(pdf, deflate=True, no_new_id=True)
                assets = {"source": str(original.relative_to(stage)), "pdf": f"pdf/{key}.pdf", "png": f"png/{key}.png"}
                media = "canonical raster (no vector claim)"
            else:
                svg = stage / "svg" / f"{key}.svg"
                shutil.copyfile(source, svg)
                command(["inkscape", str(svg), f"--export-filename={pdf}"], profile)
                command(["inkscape", str(svg), f"--export-filename={png}", "--export-width=2400"], profile)
                from PIL import Image
                # Inkscape derives a DPI from arbitrary SVG viewBox units; normalize the metadata.
                with Image.open(png) as image:
                    image.load()
                    image.save(png, dpi=(dpi, dpi))
                assets = {"svg": f"svg/{key}.svg", "pdf": f"pdf/{key}.pdf", "png": f"png/{key}.png"}
                media = "vector"
            if not pdf.read_bytes().startswith(b"%PDF-") or not png.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError(f"Invalid derivative: {key}")
            built.append({
                **{key: value for key, value in row.items() if key in SAFE_OUTPUT}, "asset": assets.get("svg", assets.get("source")), "sourceSha256": sha(source),
                "renditions": assets, "renditionSha256": {fmt: sha(stage / name) for fmt, name in assets.items()},
                "media": media,
            })
        (stage / "figure-registry.json").write_text(json.dumps({**{key: registry[key] for key in ("schemaVersion", "slug", "version")}, "figures": built}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        stage.rename(output)
    return len(built)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("registry", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--dpi", type=int, default=300)
    args = parser.parse_args()
    if not 72 <= args.dpi <= 1200:
        parser.error("--dpi must be between 72 and 1200")
    try:
        print(f"Built {export(args.registry, args.output.resolve(), args.dpi)} BookSmith figure(s).")
    except (ValueError, TypeError, OSError, ImportError, ET.ParseError, subprocess.SubprocessError) as error:
        parser.exit(1, f"BookSmith figure export failed: {error}\n")

if __name__ == "__main__":
    main()
