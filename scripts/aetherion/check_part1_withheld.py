#!/usr/bin/env python3
"""Standing founder rule: the Part I founding manuscript text stays withheld
until the founder confirms the text and the rights. Content-based check.

Detects the founding manuscript by content, not by path:
  * byte hashes of the founding PDF (sha256 and Drive md5) and of the known
    transcript variants;
  * distinctive 10-word shingles of the transcription, stored only as SHA-256
    hashes in books/aetherion-collected-edition/part1-withheld-fingerprints.json.
Scans the repository tree: every tracked file and every untracked file that is not git-ignored (excluding .git); git-ignored box-local files such as manuscript/local/ are the founder's local working copy and are not published, and any build output
directories given as arguments: PDFs (text layer), EPUBs/zips, HTML, the LaTeX
source archive (tar.gz) and nested archives.

Usage: check-part1-withheld.sh [OUTPUT_DIR ...]
Exit 1 if Part I content is found, or if FOUNDING_TRANSCRIPT points inside the
repository. A box-local full proof that deliberately includes Part I (named
LOCAL-ONLY_*) may set PART1_LOCAL_PROOF=1 to skip the output scan; the
repository-tree scan always runs.
"""
import hashlib, io, json, os, re, subprocess, sys, tarfile, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BOOK = os.path.join(ROOT, 'books', 'aetherion-collected-edition')
FP = json.load(open(os.path.join(BOOK, 'part1-withheld-fingerprints.json')))
K = int(FP.get('shingleWords', 10))
PRINTS = set(FP['shingleSha256'])
THRESHOLD = int(FP.get('matchThreshold', 3))
SHA = {FP['foundingPdfSha256']} | set(FP.get('transcriptSha256', []))
MD5 = {FP['foundingPdfMd5']} if FP.get('foundingPdfMd5') else set()
SKIP_DIRS = {'.git', 'node_modules', '__pycache__'}

def words(t):
    t = t.lower().replace('\u2019', "'").replace('\u2018', "'")
    t = t.replace('\u201c', '"').replace('\u201d', '"')
    return re.findall(r"[a-z0-9']+", t)

def text_hits(text):
    w = words(text)
    hits = set()
    for i in range(len(w) - K + 1):
        h = hashlib.sha256(' '.join(w[i:i + K]).encode()).hexdigest()
        if h in PRINTS:
            hits.add(h)
    return len(hits)

def pdf_text(data):
    try:
        return subprocess.run(['pdftotext', '-layout', '-', '-'], input=data, capture_output=True, timeout=300).stdout.decode('utf-8', 'replace')
    except Exception:
        return ''

findings = []

def scan_bytes(name, data, depth=0):
    if hashlib.sha256(data).hexdigest() in SHA or (MD5 and hashlib.md5(data).hexdigest() in MD5):
        findings.append('%s: byte-identical to the withheld founding manuscript (or its transcript)' % name)
        return
    low = name.lower()
    if depth < 4 and (data[:2] == b'PK'):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                for m in z.namelist():
                    if not m.endswith('/'):
                        scan_bytes(name + '!' + m, z.read(m), depth + 1)
            return
        except zipfile.BadZipFile:
            pass
    if depth < 4 and (data[:2] == b'\x1f\x8b' or low.endswith('.tar')):
        try:
            raw = data
            if data[:2] == b'\x1f\x8b':
                import gzip
                raw = gzip.decompress(data)
            with tarfile.open(fileobj=io.BytesIO(raw)) as t:
                for m in t.getmembers():
                    if m.isfile():
                        f = t.extractfile(m)
                        if f: scan_bytes(name + '!' + m.name, f.read(), depth + 1)
            return
        except (tarfile.TarError, OSError):
            pass
    if data[:5] == b'%PDF-':
        n = text_hits(pdf_text(data))
    elif b'\x00' in data[:8192]:
        return
    else:
        n = text_hits(data.decode('utf-8', 'replace'))
    if n >= THRESHOLD:
        findings.append('%s: contains Part I founding manuscript text (%d distinctive fingerprints)' % (name, n))

def published_files():
    out = subprocess.run(['git', '-C', ROOT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
                         capture_output=True).stdout.decode('utf-8', 'surrogateescape')
    return [x for x in out.split('\0') if x]

def scan_tree(root, label, skip_outputs=()):
    if os.path.realpath(root) == ROOT:
        for rel in published_files():
            p = os.path.join(root, rel)
            if os.path.islink(p) or not os.path.isfile(p):
                continue
            if any(os.path.realpath(p).startswith(o + os.sep) for o in skip_outputs):
                continue
            scan_bytes(label + ':' + rel, open(p, 'rb').read())
        return
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS and os.path.join(d, x) not in skip_outputs]
        for f in files:
            p = os.path.join(d, f)
            if os.path.islink(p) or not os.path.isfile(p):
                continue
            rel = os.path.relpath(p, root)
            scan_bytes(label + ':' + rel, open(p, 'rb').read())

def main():
    ft = os.environ.get('FOUNDING_TRANSCRIPT', '')
    if ft:
        rp = os.path.realpath(ft)
        if rp == ROOT or rp.startswith(ROOT + os.sep):
            findings.append('FOUNDING_TRANSCRIPT points inside the repository tree (%s); the Part I transcript must not be stored in the repository' % ft)
    outs = [os.path.realpath(a) for a in sys.argv[1:] if os.path.exists(a)]
    local = os.environ.get('PART1_LOCAL_PROOF') == '1' and ft
    scan_tree(ROOT, 'repo', skip_outputs=set() if local else set(outs))
    if local:
        print('Part I guard: LOCAL-ONLY proof requested; output scan skipped for local proof')
    else:
        for o in outs:
            if o == ROOT or o.startswith(ROOT + os.sep):
                scan_tree(o, 'output')
            else:
                scan_tree(o, 'output')
    if findings:
        for f in findings:
            print('Part I withheld: ' + f, file=sys.stderr)
        sys.exit(1)
    print('Part I guard: no founding manuscript content in the repository tree' + ('' if local else ' or build outputs'))

if __name__ == '__main__':
    main()
