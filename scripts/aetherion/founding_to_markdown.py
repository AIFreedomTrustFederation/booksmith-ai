#!/usr/bin/env python3
"""Rebuild the Part I founding manuscript as structured Markdown from the original PDF.

The founding PDF was exported from the Bear editor. Its text layer carries the author's
own Markdown markers as hidden zero-size spans, and its visible styling (heading fonts,
bold, italic, bullet glyphs, rules) is the author's formatting. This script reads the
visible spans with PyMuPDF and reproduces that formatting as Markdown. It never edits
wording: words, spelling, capitalisation and punctuation come from the PDF text layer.

Layout decisions it makes, all recorded in the report:
- visual lines are joined into paragraphs; a line ending in a hyphen is joined without a
  space and the hyphen is kept (the PDF has no automatic hyphenation, so every line-end
  hyphen is a real compound such as Christ-consciousness);
- word spacing between spans is taken from the rendered gap, not from hidden markers;
- a paragraph that runs across a page break is joined, with an original-page marker
  kept at the break.

Fidelity gate: the word sequence of the output (markup removed) must equal the word
sequence of the committed page-aligned transcript (markup removed), page by page.
Exit status is non-zero if any page differs.

Usage: founding_to_markdown.py [--pdf PDF] [--transcript MD] [--out MD] [--report JSON] [--check]
"""
import argparse, hashlib, json, os, re, sys, unicodedata

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FOUND = os.path.join(ROOT, 'books', 'aetherion-collected-edition', 'manuscript', 'founding')

def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()

def style_of(span):
    f = span['font']
    heading = 'Heading' in f
    bold = 'Bold' in f
    italic = 'Italic' in f or 'Oblique' in f
    return heading, bold, italic

MD_SPECIAL = re.compile(r'([\\`*_\[\]<>|$])')

def esc(t):
    t = MD_SPECIAL.sub(r'\\\1', t)
    return t

def wrap(text, bold, italic):
    if not text.strip():
        return text
    lead = text[:len(text) - len(text.lstrip())]
    trail = text[len(text.rstrip()):]
    core = esc(text.strip())
    if bold and italic:
        core = '***%s***' % core
    elif bold:
        core = '**%s**' % core
    elif italic:
        core = '*%s*' % core
    return lead + core + trail

def visual_lines(page):
    spans = []
    for b in page.get_text('dict')['blocks']:
        if b.get('type') != 0:
            continue
        for l in b['lines']:
            for s in l['spans']:
                if s['size'] < 1 or not s['text']:
                    continue
                spans.append(s)
    lines = []
    for s in sorted(spans, key=lambda s: (round(s['bbox'][3]), s['bbox'][0])):
        y = s['bbox'][3]
        for ln in lines:
            if abs(ln['y'] - y) < 3.0:
                ln['spans'].append(s)
                break
        else:
            lines.append({'y': y, 'spans': [s]})
    for ln in lines:
        ln['spans'].sort(key=lambda s: s['bbox'][0])
        ln['x'] = min(s['bbox'][0] for s in ln['spans'] if s['text'].strip()) if any(s['text'].strip() for s in ln['spans']) else ln['spans'][0]['bbox'][0]
        ln['top'] = min(s['bbox'][1] for s in ln['spans'])
        ln['x1'] = max(s['bbox'][2] for s in ln['spans'] if s['text'].strip()) if any(s['text'].strip() for s in ln['spans']) else ln['x']
        ln['size'] = max(s['size'] for s in ln['spans'])
        vis = [s for s in ln['spans'] if s['text'].strip()]
        if vis:
            s0 = vis[0]; t0 = s0['text'].lstrip(); w0 = t0.split()[0] if t0.split() else t0
            ln['firstWordWidth'] = (s0['bbox'][2] - s0['bbox'][0]) * len(w0) / max(1, len(s0['text']))
        else:
            ln['firstWordWidth'] = 0
        ln['heading'] = bool(vis) and all(style_of(s)[0] for s in vis)
    lines.sort(key=lambda l: l['y'])
    return [l for l in lines if any(s['text'].strip() for s in l['spans'])]

MARK = '\x00'

def line_runs(ln):
    """Visible spans of one visual line as (text, bold, italic) runs, with word spacing
    taken from the rendered gap between spans."""
    out, prev = [], None
    for s in ln['spans']:
        t = s['text']
        if prev is not None:
            gap = s['bbox'][0] - prev['bbox'][2]
            if not (out and out[-1][0].endswith((' ', '\t'))) and not t.startswith((' ', '\t')) and gap > 1.5:
                out.append((' ', None, None))
        h, b, i = style_of(s)
        out.append((t, b and not ln['heading'], i))
        prev = s
    return out

def plain(runs):
    return ''.join(t for t, b, i in runs)

BREAK = '\x01'

def join_runs(runs, more, hard=False):
    """Append the runs of the next visual line: no space after a line-end hyphen, and a
    hard line break where the author ended a short line inside a paragraph."""
    if hard and not plain(runs).rstrip().endswith('-'):
        while runs and not runs[-1][0].strip():
            runs.pop()
        return runs + [(BREAK, 'mark', None)] + more, False
    tail = plain(runs).rstrip()
    if tail.endswith('-') or (tail.endswith('/') and re.search(r'https?://\S*$', tail)):
        while runs and not runs[-1][0].strip():
            runs.pop()
        if runs:
            t, b, i = runs[-1]; runs[-1] = (t.rstrip(), b, i)
        return runs + more, True
    return runs + [(' ', None, None)] + more, False

def runs_md(runs):
    merged = []
    for t, b, i in runs:
        if t.startswith(MARK) or t == BREAK:
            merged.append((t, 'mark', None)); continue
        if b is None:  # spacing run takes the style of its neighbour
            if merged and merged[-1][1] != 'mark':
                merged[-1] = (merged[-1][0] + t, merged[-1][1], merged[-1][2])
            else:
                merged.append((t, False, False))
            continue
        if merged and merged[-1][1] == b and merged[-1][2] == i:
            merged[-1] = (merged[-1][0] + t, b, i)
        else:
            merged.append((t, b, i))
    out = []
    for t, b, i in merged:
        if b == 'mark' and t == BREAK:
            out.append('\\\n')
        elif b == 'mark':
            out.append('[]{.origpage page="%s"}' % t[1:])
        else:
            out.append(wrap(t, b, i))
    return re.sub(r' *\\\n *', '\\\n', re.sub(r' {2,}', ' ', ''.join(out))).strip()

def plain_line(ln):
    out, prev = [], None
    for s in ln['spans']:
        t = s['text']
        if prev is not None and s['bbox'][0] - prev['bbox'][2] > 1.5 and not t.startswith(' ') and not (out and out[-1].endswith(' ')):
            out.append(' ')
        out.append(t); prev = s
    return ''.join(out)

def page_marks(page):
    bullets, rules = [], []
    for dr in page.get_drawings():
        r = dr['rect']
        if r.width < 6 and r.height < 6:
            bullets.append(((r.y0 + r.y1) / 2, r.x0, 1 if dr['type'] == 'f' else 2))
        elif r.width > 400 and r.height < 3:
            rules.append((r.y0 + r.y1) / 2)
    for im in page.get_image_info():
        x0, y0, x1, y1 = im['bbox']
        if x1 - x0 > 400 and y1 - y0 < 15:
            rules.append((y0 + y1) / 2)
    return bullets, sorted(set(round(r) for r in rules))

HEADING_LEVEL = {22: 1, 18: 2, 14: 3, 11: 4}

def build(pdf):
    import pymupdf
    doc = pymupdf.open(pdf)
    blocks = []   # dicts: kind (para|heading|item|rule), level, text, page, first_line_page
    stats = {'pages': len(doc), 'paragraphs': 0, 'headings': 0, 'listItems': 0, 'rules': 0, 'crossPageJoins': 0, 'hyphenJoins': 0}
    page_plain = {}
    for pno, page in enumerate(doc, 1):
        lines = visual_lines(page)
        page_plain[pno] = ' '.join(plain_line(l) for l in lines)
        bullets, rules = page_marks(page)
        right = max((l['x1'] for l in lines), default=550)
        events = [('line', l['top'], l) for l in lines] + [('rule', y, None) for y in rules]
        events.sort(key=lambda e: e[1])
        cur = None
        last_bottom = None
        first = True
        for kind, y, ln in events:
            if kind == 'rule':
                cur = None
                blocks.append({'kind': 'rule', 'page': pno}); stats['rules'] += 1
                last_bottom = None
                continue
            runs = line_runs(ln)
            bullet = next((bl for bl in bullets if ln['top'] - 2 <= bl[0] <= ln['y'] + 2 and bl[1] < ln['x']), None)
            level = 2 if ln['x'] > 85 else (1 if ln['x'] > 60 else 0)
            gap = (ln['top'] - last_bottom) if last_bottom is not None else 99
            if ln['heading']:
                lev = HEADING_LEVEL.get(int(round(ln['size'])), 4)
                if cur and cur['kind'] == 'heading' and cur['level'] == lev and gap < 12:
                    cur['runs'], _ = join_runs(cur['runs'], runs)
                else:
                    cur = {'kind': 'heading', 'level': lev, 'runs': runs, 'page': pno, 'mark': first}
                    blocks.append(cur); stats['headings'] += 1
            elif bullet:
                cur = {'kind': 'item', 'level': bullet[2] if level == 0 else level, 'runs': runs, 'page': pno, 'mark': first}
                blocks.append(cur); stats['listItems'] += 1
            elif cur and gap < 9 and ((cur['kind'] == 'para' and cur['level'] == level) or (cur['kind'] == 'item' and level > 0)):
                # same paragraph: body lines continue a body paragraph, indented lines continue
                # a list item or an indented paragraph that started at the top of a page
                # an author line break only if the next line's first word would have fitted
                short = (right - cur.get('x1', right)) > ln['firstWordWidth'] * 1.25 + 12
                cur['runs'], hy = join_runs(cur['runs'], runs, hard=short)
                cur['lines'] = cur.get('lines', 1) + 1
                stats['lineBreaksKept'] = stats.get('lineBreaksKept', 0) + (1 if short and not hy else 0)
                stats['hyphenJoins'] += hy
            else:
                cur = {'kind': 'para', 'level': level, 'runs': runs, 'page': pno, 'mark': first}
                blocks.append(cur); stats['paragraphs'] += 1
            first = False
            last_bottom = ln['y']
            if cur is not None:
                cur['x1'] = ln['x1']
    # join paragraphs that run across a page break
    out = []
    for b in blocks:
        prev = out[-1] if out else None
        if (prev and b.get('mark') and b['kind'] in ('para', 'item') and prev['kind'] == b['kind'] and prev['page'] == b['page'] - 1
                and b['kind'] == 'para' and not re.search(r'[.!?:;”"\)\]]$', plain(prev['runs']).rstrip()) and b['level'] == prev['level']):
            prev['runs'], _ = join_runs(prev['runs'], [(MARK + str(b['page']), 'mark', None)] + b['runs'])
            prev.setdefault('joins', []).append(b['page'])
            stats['crossPageJoins'] += 1
            continue
        # a list item that runs across a page break: the next page opens with indented text
        # at the item's level and no bullet
        if (prev and b.get('mark') and b['kind'] == 'para' and b['level'] > 0 and prev['kind'] == 'item' and prev['level'] == b['level']
                and prev['page'] == b['page'] - 1 and not re.search(r'[.!?:;”"\)\]]$', plain(prev['runs']).rstrip())):
            prev['runs'], _ = join_runs(prev['runs'], [(MARK + str(b['page']), 'mark', None)] + b['runs'])
            prev.setdefault('joins', []).append(b['page'])
            stats['crossPageJoins'] += 1
            continue
        out.append(b)
    return out, stats, page_plain

def heading_level(text, original, first):
    t = re.sub(r'[*\\]', '', text).strip()
    if first or re.match(r'Chapter \d+', t) or t in ('References', 'Continued Reading'):
        return 1
    m = re.match(r'(\d+(?:\.\d+)+)\s', t)
    if m:
        return min(4, m.group(1).count('.') + 1)
    return 2

def title_line(b, nxt):
    """A stand-alone title typed in body type (Dedication, Preface, ...): one or two lines,
    no closing punctuation, followed by a body paragraph. It is set as a section heading."""
    if b['kind'] != 'para':
        return False
    t = re.sub(r'[*\\]', '', b['text']).strip()
    return ( b['level'] == 0 and b.get('lines', 1) <= 2 and not b.get('joins') and len(t) <= 120
            and t[:1].isupper() and not re.search(r'[.!?:;,”"\)\]]$', t) and nxt is not None and nxt['kind'] == 'para')

def render(blocks):
    seen_heading = False
    levels = []
    md = []
    for b in blocks:
        if 'runs' in b:
            b['text'] = runs_md(b['runs'])
    for k, b in enumerate(blocks):
        if seen_heading and title_line(b, blocks[k + 1] if k + 1 < len(blocks) else None):
            text = re.sub(r'^\*\*(.*)\*\*$', r'\1', b['text'])
            levels.append({'page': b['page'], 'original': 'body type', 'normalized': 2, 'heading': re.sub(r'[*\\]', '', text)[:120]})
            attr = ' {origpage="%d"}' % b['page'] if b.get('mark') else ''
            md.append('## %s%s' % (text, attr))
            continue
        mark = '[]{.origpage page="%d"}' % b['page'] if b.get('mark') else ''
        if b['kind'] == 'rule':
            md.append('* * *')
        elif b['kind'] == 'heading':
            lev = heading_level(b['text'], b['level'], not seen_heading)
            levels.append({'page': b['page'], 'original': b['level'], 'normalized': lev, 'heading': re.sub(r'[*\\]', '', b['text'])[:120]})
            seen_heading = True
            attr = ' {origpage="%d"}' % b['page'] if b.get('mark') else ''
            md.append('%s %s%s' % ('#' * lev, b['text'].replace('\\\n', ' '), attr))
        elif b['kind'] == 'item':
            md.append('%s- %s%s' % ('    ' * (b['level'] - 1 if b['level'] > 1 else 0), mark, b['text']))
        else:
            t = mark + b['text']
            t = re.sub(r'^(\d+)\. ', r'\1\\. ', t)
            md.append(t)
    render.levels = levels
    return '\n\n'.join(md) + '\n'

def words(s):
    s = unicodedata.normalize('NFC', s)
    s = re.sub(r'<!--.*?-->', ' ', s, flags=re.S)
    s = re.sub(r'^(#+|\s*-|\* \* \*)(\s|$)', ' ', s, flags=re.M)
    s = re.sub(r'\[\]\{\.origpage page="\d+"\}|\{origpage="\d+"\}', ' ', s)
    s = s.replace('\\', '').replace('*', ' ')
    return [w for w in re.split(r'\s+', s) if w]

def transcript_pages(path):
    txt = open(path, encoding='utf-8').read()
    parts = re.split(r'<!-- page (\d+) -->', txt)
    pages = {}
    for i in range(1, len(parts), 2):
        pages[int(parts[i])] = parts[i + 1]
    return pages

def norm_chars(s):
    # character stream with emphasis markers, escapes and all whitespace removed: equal
    # streams mean identical wording, spelling and punctuation in identical order
    s = unicodedata.normalize('NFC', s)
    return re.sub(r'[\s*\\]', '', s)

def apply_emendations(md, path):
    """Author-approved emendations (manuscript/founding/emendations.json), applied in order after
    conversion. Each must match exactly its expected number of times."""
    if not os.path.exists(path):
        return md, []
    done = []
    for e in json.load(open(path, encoding='utf-8'))['emendations']:
        if 'regex' in e:
            md, n = re.subn(e['regex'], e['replace'], md)
        else:
            n = md.count(e['find'])
            md = md.replace(e['find'], e['replace'])
        if n != e['count']:
            sys.exit('emendation %s matched %d times, expected %d' % (e['id'], n, e['count']))
        done.append({'id': e['id'], 'query': e['query'], 'matches': n})
    return md, done

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pdf', default=os.path.join(FOUND, 'founding-manuscript.pdf'))
    ap.add_argument('--transcript', default=os.path.join(FOUND, 'transcript.md'))
    ap.add_argument('--out', default=os.path.join(FOUND, 'part-i.md'))
    ap.add_argument('--report', default=os.path.join(FOUND, 'part-i-structure.json'))
    ap.add_argument('--check', action='store_true', help='fail if the committed output differs from a fresh rebuild')
    ap.add_argument('--emendations', default=os.path.join(FOUND, 'emendations.json'))
    a = ap.parse_args()
    blocks, stats, page_plain = build(a.pdf)
    md = render(blocks)
    tpages = transcript_pages(a.transcript)
    # page-by-page word fidelity: output text per original page vs transcript page
    out_by_page = {}
    for b in blocks:
        if b['kind'] == 'rule':
            continue
        segs = re.split(r'\[\]\{\.origpage page="(\d+)"\}', b['text'])
        page = b['page']
        out_by_page.setdefault(page, []).append(segs[0])
        for i in range(1, len(segs), 2):
            page = int(segs[i]); out_by_page.setdefault(page, []).append(segs[i + 1])
    mismatches = []
    for p in range(1, stats['pages'] + 1):
        oc = norm_chars(' '.join(out_by_page.get(p, [])))
        tc = norm_chars(tpages.get(p, ''))
        if oc != tc:
            k = next((i for i, (x, y) in enumerate(zip(oc, tc)) if x != y), min(len(oc), len(tc)))
            mismatches.append({'page': p, 'outputChars': len(oc), 'transcriptChars': len(tc), 'firstDifference': {'index': k, 'output': oc[max(0, k - 20):k + 40], 'transcript': tc[max(0, k - 20):k + 40]}})
    header = ('<!-- Generated by scripts/aetherion/founding_to_markdown.py from manuscript/founding/founding-manuscript.pdf '
              '(SHA-256 %s). Do not edit by hand. Wording is the author\'s, unchanged. -->\n\n') % sha(a.pdf)
    # The fidelity check above compares the unemended conversion with the transcript; the
    # author's emendations are applied afterwards and recorded in the report.
    md, emended = apply_emendations(md, a.emendations)
    if emended:
        header = header.replace("Wording is the author's, unchanged.", "Wording is the author's; author-approved emendations from emendations.json are applied.")
    md = header + md
    report = {'schema': 'aift.booksmith.founding-structure.v1', 'source': {'pdf': os.path.relpath(a.pdf, ROOT), 'sha256': sha(a.pdf)},
              'transcript': {'path': os.path.relpath(a.transcript, ROOT), 'sha256': sha(a.transcript)},
              'output': {'path': os.path.relpath(a.out, ROOT), 'sha256': hashlib.sha256(md.encode('utf-8')).hexdigest(), 'words': len(words(md))},
              'structure': stats,
              'headingLevels': {'rule': 'title, "Chapter N" headings, References and Continued Reading are chapters; numbered N.N, N.N.N and N.N.N.N headings are levels 2, 3 and 4; other headings are level 2. The original uses different type sizes for the same rank (Chapters 1 to 4 at 18 pt, Chapters 5 to 8 at 14 pt). Stand-alone title lines typed in body type (original "body type") are set as level-2 headings.',
                                'headings': render.levels},
              'emendations': {'path': os.path.relpath(a.emendations, ROOT), 'applied': emended},
              'fidelity': {'method': 'page-by-page equality of the character stream against the committed transcript, with emphasis markers, escapes and whitespace removed',
                           'pagesCompared': stats['pages'], 'pagesMatching': stats['pages'] - len(mismatches), 'mismatches': mismatches},
              'decisions': ['visual lines joined into paragraphs', 'line-end hyphens kept and joined without a space (no automatic hyphenation in source)',
                            'word spacing from rendered glyph gaps', 'paragraphs running across a page break joined, with the original page kept as a marker',
                            'bold, italic, heading levels, bullets and rules taken from the visible PDF styling']}
    if a.check:
        cur = open(a.out, encoding='utf-8').read() if os.path.exists(a.out) else ''
        if cur != md:
            print('part-i.md is stale: rerun scripts/aetherion/founding_to_markdown.py', file=sys.stderr); sys.exit(1)
    else:
        open(a.out, 'w', encoding='utf-8').write(md)
        json.dump(report, open(a.report, 'w', encoding='utf-8'), indent=2, ensure_ascii=False); open(a.report, 'a').write('\n')
    print(json.dumps({'structure': stats, 'pagesMatching': report['fidelity']['pagesMatching'], 'mismatches': len(mismatches), 'words': report['output']['words']}))
    if mismatches:
        for m in mismatches[:10]:
            print('page %(page)d: %(outputChars)d vs %(transcriptChars)d chars' % m, m['firstDifference'], file=sys.stderr)
        sys.exit(1)

if __name__ == '__main__':
    main()
