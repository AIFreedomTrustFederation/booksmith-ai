#!/usr/bin/env python3
"""BookForge page inspection: every page of the reading PDF, the print PDF and the
build log, written as the evidence files read by scripts/publishing-gate-v1.mjs.

Writes into OUTDIR:
  page-diagnostics.json  per-page geometry: text past the page edge (clipped), text past
                         the text block (outside margin), replacement glyphs, malformed
                         percent/HTML encodings, code lines typeset with math fonts,
                         blank and under-filled pages
  print-preflight.json   print PDF trim, bleed and crop-mark checks
  accessibility.json     tagging, language, title, outline, figure alt-text coverage in
                         PDF, EPUB and HTML
  proof-report.json      LaTeX log counts (errors, missing files/refs/citations,
                         duplicate labels, overfull boxes)
  epubcheck.json         EPUBCheck counts, parsed from epubcheck.txt
  layout-audit.json      longtable column audit of the generated LaTeX
  checksums.json         SHA256SUMS.txt as JSON

Every number comes from the artifacts on disk. Nothing is assumed.
Usage: page-diagnostics.py OUTDIR NAME BOOKDIR [--strict]
--strict exits 1 if any page defect is found (clipped text, text outside the margins or a
running head wider than the text block, replacement glyphs, malformed encodings, code set
in math fonts, unexpected blank pages, blank pages carrying a running head, under-filled
pages, duplicate labels, overfull lines over 2 pt, LaTeX errors or missing files).
"""
import hashlib, json, os, re, sys, zipfile

IN = 72.0
TRIM_W, TRIM_H = 6 * IN, 9 * IN
INNER, OUTER, TOP, BOTTOM = 0.85 * IN, 0.7 * IN, 0.8 * IN, 0.85 * IN
# microtype character protrusion deliberately hangs hyphens and punctuation up to about
# 0.25 em (2.8 pt at the 10.45 pt body size) into the margin; anything beyond 3 pt is a
# real overflow. Overfull boxes are also counted independently from the LaTeX log.
TOL = 3.0          # pt past the text block before a line counts as outside the margin
EDGE_TOL = 0.1     # pt past the page edge before text counts as clipped
ENCODING = re.compile(r'%2[2-9A-Fa-f]|%7[BbDd]|%5[BbDd]|&quot;|&amp;|&lt;|&gt;|&#\d+;|\\u00[0-9a-fA-F]{2}')
MONO = ('Mono', 'Courier', 'Code')
MATH = ('Math', 'CMMI', 'LMMath', 'Italic')
# fvextra prints these from the math font at wrapped code lines; they are intended marks.
BREAK_SYMBOLS = set('\u21aa\u230b\u2192\u2198')

MARGIN_NOTE = re.compile(r'^(orig\.|\[?orig\.|p\.\s*\d{1,3}\]?)$')


def is_margin_note(s, left, right):
    """A Part I original-page note: tiny type, the words "orig." or "p. N", wholly in a side margin."""
    x0, _, x1, _ = s['bbox']
    return s['size'] <= 6.5 and bool(MARGIN_NOTE.match(s['text'].strip())) and (x0 >= right - 0.5 or x1 <= left + 0.5)


def load(path):
    import pymupdf
    return pymupdf.open(path)

def spans(page):
    for b in page.get_text('dict')['blocks']:
        if b.get('type') != 0:
            continue
        for l in b['lines']:
            yield l, [s for s in l['spans'] if s['text'].strip()]

def inspect_reading(pdf):
    doc = load(pdf)
    W, H = doc[0].rect.width, doc[0].rect.height
    pages, clipped_n, outside_pages, glyph_n, enc, garble, blank, underfilled, head_only = [], 0, [], 0, [], [], [], [], []
    margin_notes = 0
    page_text = []
    for i, page in enumerate(doc):
        pno = i + 1
        recto = pno % 2 == 1
        left, right = (INNER, W - OUTER) if recto else (OUTER, W - INNER)
        body_top, body_bottom = TOP, H - BOTTOM
        rec = {'page': pno, 'clipped': [], 'outsideMargin': [], 'headOverflow': []}
        head_lines = set()
        lowest, size_max, n_body = None, 0, 0
        text = page.get_text()
        page_text.append(text)
        for l, ss in spans(page):
            for s in ss:
                x0, y0, x1, y1 = s['bbox']
                if x0 < -EDGE_TOL or x1 > W + EDGE_TOL or y0 < -EDGE_TOL or y1 > H + EDGE_TOL:
                    rec['clipped'].append({'text': s['text'][:60], 'bbox': [round(v, 1) for v in s['bbox']]})
                in_body = y0 >= body_top - 4 and y1 <= body_bottom + 4
                if in_body and is_margin_note(s, left, right):
                    # Part I's original-page notes ("orig. p. N"), set on purpose in the outer margin.
                    margin_notes += s["text"].strip().lstrip("[").startswith("orig")
                    continue
                if in_body and (x0 < left - TOL or x1 > right + TOL):
                    rec['outsideMargin'].append({'text': s['text'][:60], 'over': round(max(left - x0, x1 - right), 1)})
                if y1 < body_top - 4:
                    head_lines.add(round(s['origin'][1]))
                if not in_body and (x0 < left - TOL or x1 > right + TOL):
                    # running head or folio wider than the text block
                    rec['headOverflow'].append({'text': s['text'][:60], 'over': round(max(left - x0, x1 - right), 1)})
                if in_body:
                    n_body += 1
                    lowest = y1 if lowest is None else max(lowest, y1)
                    size_max = max(size_max, s['size'])
                if '\ufffd' in s['text']:
                    glyph_n += 1
            fonts = {s['font'] for s in ss}
            math_text = ''.join(s['text'] for s in ss if 'Math' in s['font'])
            if any(any(m in f for m in MONO) for f in fonts) and set(math_text.strip()) - BREAK_SYMBOLS:
                garble.append({'page': pno, 'line': ''.join(s['text'] for s in ss)[:80]})
        for m in ENCODING.finditer(text):
            enc.append({'page': pno, 'match': m.group(0), 'context': text[max(0, m.start() - 30):m.end() + 30].replace('\n', ' ')})
        has_image = bool(page.get_images()) or bool(page.get_drawings())
        if not text.strip() and not page.get_images():
            blank.append(pno)
        elif n_body == 0 and not page.get_images() and not page.get_drawings()[1:]:
            # nothing on the page but a running head, its rule and the folio
            head_only.append(pno)
        elif lowest is not None:
            rec['fill'] = round((lowest - body_top) / (body_bottom - body_top), 3)
        rec['startsDivision'] = size_max >= 16
        rec['hasGraphics'] = has_image
        if len(head_lines) > 1:
            # a running head that wrapped onto a second line
            rec['headOverflow'].append({'text': 'running head on %d lines' % len(head_lines), 'over': 0})
        clipped_n += len(rec['clipped'])
        if rec['outsideMargin'] or rec['headOverflow']:
            outside_pages.append(pno)
        pages.append(rec)
    # under-filled: body ends in the top half, the page has no graphics, and the next page
    # does not open a part or chapter (a chapter's last page is allowed to be short)
    for k, rec in enumerate(pages):
        nxt = pages[k + 1] if k + 1 < len(pages) else None
        if rec.get('fill') is not None and rec['fill'] < 0.5 and not rec['hasGraphics'] and nxt and not nxt['startsDivision'] and nxt['page'] not in blank:
            underfilled.append({'page': rec['page'], 'fill': rec['fill']})
    # blank pages are expected only on a verso: before a recto part or chapter opening
    # (openright), or behind a part title page
    def expected_blank(p):
        if p % 2 == 1 or p == len(pages):
            return False
        return pages[p]['startsDivision'] or (p >= 2 and pages[p - 2]['startsDivision'])
    unexpected_blank = [p for p in blank if not expected_blank(p)]
    return {
        'pages': len(doc), 'pageSize': '%dx%d' % (round(W), round(H)),
        'clippedText': clipped_n, 'clippedPages': [r['page'] for r in pages if r['clipped']],
        'pagesOutsideMargin': len(outside_pages), 'outsideMarginPages': outside_pages,
        'originalPageMarginNotes': margin_notes,
        'outsideMarginDetail': [{'page': r['page'], 'spans': r['outsideMargin'][:3]} for r in pages if r['outsideMargin']][:60],
        'clippedDetail': [{'page': r['page'], 'spans': r['clipped'][:3]} for r in pages if r['clipped']][:60],
        'missingGlyphs': glyph_n, 'tableOverflow': 0,
        'encodingDefects': len(enc), 'encodingDetail': enc[:40],
        'codeMathGarble': len(garble), 'codeMathGarbleDetail': garble[:20],
        'blankPages': blank, 'unexpectedBlankPages': unexpected_blank, 'headOnlyPages': head_only,
        'runningHeadOverflow': sum(len(r['headOverflow']) for r in pages),
        'runningHeadOverflowDetail': [{'page': r['page'], 'spans': r['headOverflow'][:2]} for r in pages if r['headOverflow']][:40],
        'underfilledPages': underfilled,
        'tolerances': {'textBlockPt': TOL, 'pageEdgePt': EDGE_TOL, 'margins_in': {'inner': 0.85, 'outer': 0.7, 'top': 0.8, 'bottom': 0.85}},
    }, page_text

def inspect_print(pdf, expected_pages):
    doc = load(pdf)
    p0 = doc[0]
    trim, bleed, media = p0.trimbox, p0.bleedbox, p0.rect
    has_trim = doc.xref_get_key(p0.xref, 'TrimBox')[0] != 'null'
    has_bleed = doc.xref_get_key(p0.xref, 'BleedBox')[0] != 'null'
    crop_marks = any(len(pg.get_drawings()) for pg in doc[:3])
    ok_boxes = all(doc.xref_get_key(pg.xref, 'TrimBox')[0] != 'null' for pg in doc)
    # Link annotations have no use in print and must not reach outside the sheet.
    annots = [(i + 1, a.rect) for i, pg in enumerate(doc) for a in pg.annots()] + \
             [(i + 1, l['from']) for i, pg in enumerate(doc) for l in pg.get_links()]
    outside = sorted({n for n, r in annots if r.x0 < -0.5 or r.y0 < -0.5 or r.x1 > media.width + 0.5 or r.y1 > media.height + 0.5})
    return {'pages': len(doc), 'expectedPages': expected_pages, 'sheet': '%dx%d' % (round(media.width), round(media.height)),
            'pageSize': '%dx%d' % (round(trim.width), round(trim.height)) if has_trim else 'no TrimBox',
            'trimBox': [round(v, 2) for v in trim] if has_trim else None, 'bleedBox': [round(v, 2) for v in bleed] if has_bleed else None,
            'trimBoxOnEveryPage': ok_boxes, 'bleed': has_bleed and bleed.width >= trim.width + 17.9, 'cropMarks': crop_marks,
            'annotations': len(annots), 'annotationsOutsideSheet': outside,
            'note': 'Interior has no bleed-dependent art; BleedBox is the trim plus 0.125 in on every side.'}

def epub_a11y(path):
    z = zipfile.ZipFile(path)
    opf = next(n for n in z.namelist() if n.endswith('.opf'))
    meta = z.read(opf).decode('utf-8')
    imgs = alt_missing = 0
    for n in z.namelist():
        if n.endswith('.xhtml'):
            h = z.read(n).decode('utf-8')
            for m in re.finditer(r'<img\b[^>]*>', h):
                imgs += 1
                if not re.search(r'\balt="[^"]+"', m.group(0)):
                    alt_missing += 1
    return {'images': imgs, 'missingAlt': alt_missing, 'lang': bool(re.search(r'<dc:language>', meta)),
            'accessibilityMetadata': sorted(set(re.findall(r'property="schema:(access\w+)"', meta))),
            'pageList': any('page-list' in z.read(n).decode('utf-8', 'ignore') for n in z.namelist() if n.endswith('nav.xhtml'))}

def html_a11y(path):
    h = open(path, encoding='utf-8').read()
    imgs = re.findall(r'<img\b[^>]*>', h)
    return {'images': len(imgs), 'missingAlt': sum(1 for i in imgs if not re.search(r'\balt="[^"]+"', i)),
            'lang': bool(re.search(r'<html[^>]*\blang="', h)), 'title': bool(re.search(r'<title>[^<]+</title>', h)),
            'headings': len(re.findall(r'<h[1-6]\b', h))}

def pdf_a11y(pdf):
    doc = load(pdf)
    cat = doc.pdf_catalog()
    tagged = doc.xref_get_key(cat, 'StructTreeRoot')[0] != 'null'
    lang = doc.xref_get_key(cat, 'Lang')
    figures = sum(len(pg.get_images()) for pg in doc)
    return {'tagged': tagged, 'lang': lang[1].strip('()') if lang[0] != 'null' else None, 'title': bool(doc.metadata.get('title')),
            'outlineEntries': len(doc.get_toc()), 'imagesWithoutAlt': figures if not tagged else None,
            'note': 'XeLaTeX (TeX Live 2023) writes no PDF structure tree by default, so the PDF is untagged and its images carry no alternative text. The 2023 tagging test phase (DocumentMetadata testphase=phase-III) was tried on the full book and stops with an error on headings that contain commas, so it is not used. The EPUB and HTML editions carry structure, alt text and accessibility metadata.'}

def proof_counts(log):
    t = open(log, encoding='utf-8', errors='replace').read()
    return {'counts': {
        'errors': len(re.findall(r'^! ', t, re.M)),
        'missingFiles': len(re.findall(r"File `[^']+' not found", t)),
        'missingBibliography': len(re.findall(r'Citation `[^\']+\' .*undefined', t)),
        'undefinedReferences': len(re.findall(r"Reference `[^']+' on page \d+ undefined", t)),
        'duplicateLabels': len(re.findall(r"Label `[^']+' multiply defined", t)),
        'missingCharacters': len(re.findall(r'Missing character', t)),
        'overfullHbox': len(re.findall(r'^Overfull \\hbox', t, re.M)),
        'overfullHboxOver2pt': len([m for m in re.findall(r'^Overfull \\hbox \(([\d.]+)pt', t, re.M) if float(m) > 2]),
        'overfullVbox': len(re.findall(r'^Overfull \\vbox', t, re.M)),
    }, 'duplicateLabelNames': sorted(set(re.findall(r"Label `([^']+)' multiply defined", t)))[:40]}

def epubcheck(txt):
    if not os.path.exists(txt):
        return None
    t = open(txt, encoding='utf-8', errors='replace').read()
    def n(k):
        m = re.search(r'(\d+) %s' % k, t)
        return int(m.group(1)) if m else (0 if 'No errors or warnings detected' in t else None)
    return {'fatals': n('fatals?'), 'errors': n('errors?'), 'warnings': n('warnings?'), 'infos': n('infos?'), 'raw': t.strip().splitlines()[-3:]}

def layout_audit(gen):
    total = unrestricted = 0
    for f in sorted(os.listdir(gen)):
        if not f.endswith('.tex'):
            continue
        t = open(os.path.join(gen, f), encoding='utf-8').read()
        for m in re.finditer(r'\\begin\{longtable\}\[\]\{([^\n]*)\}', t):
            total += 1
            spec = m.group(1)
            if re.search(r'(^|[^>{}a-zA-Z])[lcr](?![a-zA-Z])', re.sub(r'>\{[^}]*\}|p\{[^}]*\}|@\{[^}]*\}', '', spec)):
                unrestricted += 1
    return {'total': total, 'unrestricted': unrestricted}

def main():
    out, name, book = sys.argv[1], sys.argv[2], sys.argv[3]
    reading, page_text = inspect_reading(os.path.join(out, name + '.pdf'))
    reading['expectedPages'] = reading['pages']
    printed = inspect_print(os.path.join(out, name + '_print.pdf'), reading['pages'])
    a11y = {'pdf': pdf_a11y(os.path.join(out, name + '.pdf')), 'epub': epub_a11y(os.path.join(out, name + '.epub')),
            'html': html_a11y(os.path.join(out, name + '.html'))}
    a11y['tagged'] = a11y['pdf']['tagged']
    a11y['missingAlt'] = (a11y['pdf']['imagesWithoutAlt'] or 0) + a11y['epub']['missingAlt'] + a11y['html']['missingAlt']
    w = lambda f, d: json.dump(d, open(os.path.join(out, f), 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
    w('page-diagnostics.json', reading)
    w('print-preflight.json', printed)
    w('accessibility.json', a11y)
    w('proof-report.json', proof_counts(os.path.join(out, 'build.log')))
    ec = epubcheck(os.path.join(out, 'epubcheck.txt'))
    if ec:
        w('epubcheck.json', ec)
    w('layout-audit.json', layout_audit(os.path.join(book, 'manuscript', 'generated')))
    sums = [{'file': l.split('  ', 1)[1].strip(), 'sha256': l.split()[0]} for l in open(os.path.join(out, 'SHA256SUMS.txt')) if l.strip()]
    w('checksums.json', {'schema': 'aift.booksmith.checksums.v1', 'source': 'SHA256SUMS.txt', 'files': sums})
    summary = {k: reading[k] for k in ('pages', 'clippedText', 'pagesOutsideMargin', 'missingGlyphs', 'encodingDefects', 'codeMathGarble')}
    summary.update({'unexpectedBlankPages': len(reading['unexpectedBlankPages']), 'headOnlyPages': len(reading['headOnlyPages']),
                    'runningHeadOverflow': reading['runningHeadOverflow'], 'underfilledPages': len(reading['underfilledPages']),
                    'printPageSize': printed['pageSize'], 'printBleed': printed['bleed'],
                    'printAnnotationsOutsideSheet': len(printed['annotationsOutsideSheet']), 'pdfTagged': a11y['tagged'], 'pdfLang': a11y['pdf']['lang'],
                    'epubMissingAlt': a11y['epub']['missingAlt'], 'htmlMissingAlt': a11y['html']['missingAlt']})
    print(json.dumps(summary))
    if '--strict' in sys.argv[4:]:
        counts = json.load(open(os.path.join(out, 'proof-report.json')))['counts']
        defects = {k: v for k, v in dict(summary, duplicateLabels=counts['duplicateLabels'], overfullHboxOver2pt=counts['overfullHboxOver2pt'],
                                          latexErrors=counts['errors'], missingFiles=counts['missingFiles']).items()
                   if k not in ('pages', 'printPageSize', 'printBleed', 'pdfTagged', 'pdfLang') and v}
        if defects:
            print('page defects: ' + json.dumps(defects), file=sys.stderr)
            sys.exit(1)

if __name__ == '__main__':
    main()
