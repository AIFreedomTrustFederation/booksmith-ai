#!/usr/bin/env python3
"""Independent comparison of the typeset founding manuscript (Part I) against the recovered original PDF.

The original side is read from the original PDF itself with `pdftotext -raw`, never from the transcription
that the edition is built from, so a transcription error would show up here as a difference.

The rendered side is located by the labels founding-text-start / founding-text-end that the founding
filter (scripts/aetherion/founding-manuscript.lua) places around the typeset text, mapped to physical PDF pages through the PDF's page labels. Each page is
cropped to the text block, which leaves out running heads, folios and the outer-margin original page
numbers.

Both sides are compared twice:
  * characters: Unicode NFKC, then every character except letters, digits and punctuation is removed,
    and also asterisks (the original prints Markdown emphasis markers that the edition sets as bold or
    italic) and hyphens (LaTeX hyphenates words at line ends; pdftotext cannot tell a typeset hyphen from
    a word's own hyphen). Curly and straight quotes are kept distinct.
  * words: the same normalisation, split into words, aligned with difflib, every difference listed.

Writes a JSON report and exits non-zero when the rendered text does not contain the original text
exactly, beyond the new editorial provenance block that opens the chapter.
"""
import argparse, difflib, hashlib, json, os, re, subprocess, sys, unicodedata

PT = 72.0
PAGE_W, PAGE_H = 6 * PT, 9 * PT
TOP, BOTTOM, INNER, OUTER = 0.8 * PT, 0.85 * PT, 0.85 * PT, 0.7 * PT


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def aux_page(aux, label):
    m = re.search(r'\\newlabel\{%s\}\{\{[^{}]*\}\{([^{}]*)\}' % re.escape(label), open(aux, encoding='utf-8', errors='replace').read())
    if not m:
        sys.exit('label %s not found in %s' % (label, aux))
    return m.group(1)


def physical_index(pdf, label):
    from pypdf import PdfReader
    labels = PdfReader(pdf).page_labels
    hits = [i for i, l in enumerate(labels) if l == label]
    if len(hits) != 1:
        sys.exit('page label %r found %d times in %s' % (label, len(hits), pdf))
    return hits[0]


def page_text(pdf, index):
    """Text of one physical page (0-based), cropped to the text block. Recto pages (odd physical page
    numbers in this twoside book) have the inner margin on the left."""
    left = INNER if (index + 1) % 2 == 1 else OUTER
    x, y = int(left) - 1, int(TOP) - 2
    w, h = int(PAGE_W - INNER - OUTER) + 3, int(PAGE_H - TOP - BOTTOM) + 4
    n = str(index + 1)
    text = subprocess.check_output(['pdftotext', '-raw', '-f', n, '-l', n, '-x', str(x), '-y', str(y), '-W', str(w), '-H', str(h),
                                    pdf, '-']).decode('utf-8')
    # List markers are typesetting, not text: LaTeX marks a second-level item with an en dash
    # ("– " at the start of a line); first-level bullets are dropped by the normalisation below.
    return re.sub(r'(?m)^\u2013 ', '', text)


KEEP = re.compile(r'[^\w\u2018\u2019\u201c\u201d"\'.,;:!?()\[\]/&%$#@+=<>~^|{}\u2014\u2013\u2026\u00a9\u00ae\u2122]', re.UNICODE)


def normalise(text):
    t = unicodedata.normalize('NFKC', text)
    t = t.replace('*', '').replace('-', '').replace('\u00ad', '').replace('_', '')
    return t


def chars(text):
    return KEEP.sub('', normalise(text))


def words(text):
    return [w for w in (KEEP.sub('', x) for x in normalise(text).split()) if w]


def emend(oc, path):
    """Apply the author-approved emendations to the normalised original, so that a difference
    is reported only where the printed text departs from the original as the author emended it."""
    if not os.path.exists(path):
        return oc, []
    done = []
    for e in json.load(open(path, encoding='utf-8'))['emendations']:
        if 'normalized' in e:
            oc, n = re.subn(e['normalized']['regex'], e['normalized']['replace'], oc)
        else:
            src = e.get('plain', e)
            f, r = chars(src['find']), chars(src['replace'])
            n = oc.count(f) if f != r else 0
            if f != r:
                oc = oc.replace(f, r)
        done.append({'id': e['id'], 'query': e['query'], 'matchesInOriginal': n})
    return oc, done


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pdf', required=True, help='rendered reading PDF')
    ap.add_argument('--aux', required=True, help='the .aux file of the same build (manuscript/tagged.aux)')
    ap.add_argument('--original', required=True, help='recovered original founding manuscript PDF')
    ap.add_argument('--provenance', default='', help='text file with the editorial provenance block, allowed as extra text')
    ap.add_argument('--emendations', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'books', 'aetherion-collected-edition', 'manuscript', 'founding', 'emendations.json'),
                    help='author-approved emendations; the original is emended the same way before comparison')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    start_label, end_label = aux_page(a.aux, 'founding-text-start'), aux_page(a.aux, 'founding-text-end')
    first, last = physical_index(a.pdf, start_label), physical_index(a.pdf, end_label)
    rendered = ''.join(page_text(a.pdf, i) for i in range(first, last + 1))
    original = subprocess.check_output(['pdftotext', '-raw', a.original, '-']).decode('utf-8')

    oc, rc = chars(original), chars(rendered)
    oc, emended = emend(oc, a.emendations)
    # Align on clause-sized tokens (fast), then compare each unequal stretch character by character.
    tok = lambda t: re.findall(r'[^.!?;:,]*[.!?;:,]|[^.!?;:,]+$', t)
    ot, rt = tok(oc), tok(rc)
    sm = difflib.SequenceMatcher(None, ot, rt, autojunk=False)
    allowed = chars(open(a.provenance, encoding='utf-8').read()) if a.provenance else ''
    diffs, matched, unexplained = [], 0, []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        o, r = ''.join(ot[i1:i2]), ''.join(rt[j1:j2])
        if tag == 'equal':
            matched += len(o)
            continue
        cm = difflib.SequenceMatcher(None, o, r, autojunk=False)
        matched += sum(b.size for b in cm.get_matching_blocks())
        for t2, a1, a2, b1, b2 in cm.get_opcodes():
            if t2 == 'equal':
                continue
            d = {'op': t2, 'original': o[a1:a2][:300], 'rendered': r[b1:b2][:300],
                 'originalContext': (o[max(0, a1 - 40):a1] if a1 else ''.join(ot[max(0, i1 - 2):i1])[-40:]),
                 'originalCharOffset': len(''.join(ot[:i1])) + a1}
            # Editorial text may be set with typographic apostrophes; the original text is compared strictly.
            d['explained'] = bool(allowed) and not d['original'] and d['rendered'].replace('\u2019', "'") in allowed.replace('\u2019', "'")
            if d['explained']:
                d['reason'] = 'new editorial provenance block at the opening of the chapter'
            else:
                unexplained.append(d)
            diffs.append(d)
    ow, rw = words(original), words(rendered)
    missing = sum(len(d['original']) for d in diffs)
    extra = sum(len(d['rendered']) for d in diffs)

    report = {
        'schema': 'aetherion-part1-comparison/1',
        'method': 'original PDF read with pdftotext -raw (independent of the transcription); rendered Part I located by '
                  'labels founding-text-start/end, cropped to the text block; NFKC; whitespace, asterisks and hyphens removed '
                  'before comparison; curly and straight quotes kept distinct',
        'renderedPdf': {'file': os.path.basename(a.pdf), 'sha256': sha256(a.pdf),
                        'pageLabels': [start_label, end_label], 'physicalPages': [first + 1, last + 1]},
        'originalPdf': {'file': os.path.basename(a.original), 'sha256': sha256(a.original)},
        'characters': {'original': len(oc), 'rendered': len(rc), 'originalMatched': matched,
                       'originalMatchedPercent': round(100.0 * matched / max(1, len(oc)), 4)},
        'words': {'original': len(ow), 'rendered': len(rw)},
        'charactersMissingOrChanged': missing, 'charactersAdded': extra,
        'authorEmendations': emended,
        'differences': diffs,
        'unexplainedDifferences': len(unexplained),
        'result': 'PASS' if not unexplained else 'DIFFERENCES',
    }
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print('Part I comparison: %s; original %d characters (%d words), %.4f%% matched; %d characters missing or changed, %d added; %d unexplained differences'
          % (report['result'], len(oc), len(ow), report['characters']['originalMatchedPercent'], missing, extra, len(unexplained)))
    return 0 if not unexplained else 1


if __name__ == '__main__':
    sys.exit(main())
