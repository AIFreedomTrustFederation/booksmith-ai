#!/usr/bin/env python3
"""Typesetting model for the Part I founding manuscript (Booksmith / BookForge).

Reads the page-aligned transcription (books/aetherion-collected-edition/manuscript/founding/
transcript.md), which preserves the original PDF's line breaks, and rebuilds paragraphs for
typesetting without changing a single word or punctuation mark of the author's text.

Editorial conventions (documented in editorial/part-i-founding-note.md and printed in the book):

1. Line reflow. A line that ends with a space, a hyphen or an em dash, or whose successor starts
   with an em dash, continues the same paragraph. A line-end hyphen is kept as printed in the
   original and the next line is joined to it without a space (e.g. "Christ-" + "consciousness").
   A page that ends without terminal punctuation continues on the next page.
2. Headings. The manuscript title, "Chapter N" lines, "References", numbered section lines
   (1.1, 6.8.1.2 ...), lines the author set entirely between ** markers, and short plain lines
   without terminal punctuation are typeset as headings. Their words are unchanged.
3. Emphasis. The original PDF prints Markdown emphasis markers (** and *) as literal characters.
   Balanced markers inside a paragraph are typeset as bold or italic; unbalanced markers are kept
   as literal asterisks. In headings the markers are dropped, because the heading is already set
   in display type.
4. Original pagination. Each original page start is marked in the margin ("orig. p. N"), so every
   typeset passage can be traced to its page in the original PDF.

Every other character, including spelling, capitalisation, punctuation and quotation marks, is
reproduced exactly. All ASCII punctuation is backslash-escaped for pandoc so that no Markdown or
"smart" typography rule can alter it.
"""
import hashlib, re, sys, unicodedata

PAGE_RE = re.compile(r'<!-- page (\d+) -->\n')
TERMINAL = re.compile(r'[.!?;:”"’)\]]\**$')
NUMBERED = re.compile(r'^\**\s*\.?\d+(\.\d+)+\.?\s+\S')
CHAPTER = re.compile(r'^\**\s*Chapter\s+\d+\s*:', re.I)
BOLD_LINE = re.compile(r'^\s*\*\*[^*]+\*\*\s*$')
ASCII_PUNCT = set('!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~')


def read_pages(path):
    text = open(path, encoding='utf-8').read()
    parts = PAGE_RE.split(text)
    pages = [(int(parts[i]), parts[i + 1].rstrip('\n').split('\n')) for i in range(1, len(parts), 2)]
    numbers = [n for n, _ in pages]
    if numbers != list(range(1, len(pages) + 1)):
        raise ValueError('page markers are not 1..N in order: %r' % numbers[:5])
    return pages


def _continues(line, nxt, page_end):
    if nxt is None:
        return False
    s = nxt.lstrip()
    if not s:
        return False
    if NUMBERED.match(s) or CHAPTER.match(s) or BOLD_LINE.match(nxt):
        return False
    if line.endswith('  '):
        return False
    if line.endswith(' ') or line.endswith('-') or line.endswith('—') or s.startswith('—') or line.endswith('://'):
        return True
    stripped = line.rstrip()
    if page_end:
        if NUMBERED.match(stripped) or CHAPTER.match(stripped):
            return False
        if not TERMINAL.search(stripped):
            return True
        return s[:1].islower()
    return False


def _join(a, b):
    if a.endswith('-') or a.endswith('—') or b.startswith('—') or a.endswith('://'):
        return a + b
    if a.endswith(' '):
        return a.rstrip(' ') + ' ' + b
    return a + ' ' + b


def paragraphs(path):
    """Yield paragraphs as dicts: text (exact characters, spaces normalised only at joins),
    lines (number of source lines), pages (list of (page, char offset where that page starts))."""
    pages = read_pages(path)
    flat = []
    for n, lines in pages:
        for i, l in enumerate(lines):
            flat.append((n, l, i == len(lines) - 1))
    paras, cur = [], None
    for k, (n, line, page_end) in enumerate(flat):
        if not line.strip():
            if cur:
                paras.append(cur); cur = None
            continue
        if cur is None:
            cur = {'text': '', 'lines': 0, 'pages': [(n, 0)], 'first_page': n}
            cur['text'] = line
        else:
            if cur['pages'][-1][0] != n:
                joined = _join(cur['text'], line)
                cur['pages'].append((n, len(joined) - len(line)))
                cur['text'] = joined
            else:
                cur['text'] = _join(cur['text'], line)
        cur['lines'] += 1
        nxt = flat[k + 1][1] if k + 1 < len(flat) else None
        title_end = not paras and line.rstrip().endswith('.')
        if title_end or not _continues(line, nxt, page_end):
            paras.append(cur); cur = None
    if cur:
        paras.append(cur)
    for p in paras:
        p['text'] = p['text'].rstrip()
    return paras


def _plain(t):
    return t.replace('*', '').strip()


def classify(paras):
    in_refs = False
    for i, p in enumerate(paras):
        t = p['text'].strip()
        plain = _plain(t)
        level = 0
        if i == 0:
            level = 1
        elif CHAPTER.match(t):
            level = 1
        elif plain in ('References',):
            level = 1; in_refs = True
        elif NUMBERED.match(t) and len(plain) <= 140 and not re.search(r'[.!?]$', plain):
            depth = len(re.match(r'^\**\s*\.?(\d+(?:\.\d+)+)', t).group(1).split('.'))
            level = 2 if depth <= 2 else 3
        elif t.startswith('**') or t.startswith('*'):
            if (t.rstrip().endswith('**') and len(plain) <= 160 and '**' not in t.strip('*')[1:-1].replace('** ', '').strip()) or \
               (len(plain) <= 60 and t.startswith('**') and not TERMINAL.search(plain)):
                level = 2
        elif p['lines'] <= 2 and len(plain) <= 100 and not TERMINAL.search(plain) and not plain.endswith(',') and plain[:1].isupper() and not in_refs:
            level = 2
        elif in_refs and plain == 'Continued Reading':
            level = 2
        p['level'] = level
    return paras


def md_escape(s):
    return ''.join('\\' + c if c in ASCII_PUNCT else c for c in s)


def _emphasis(text):
    """Return text as pandoc Markdown: balanced ** pairs -> strong, balanced * pairs -> emphasis,
    everything else escaped literally."""
    tokens = re.split(r'(\*\*|\*)', text)
    strong = [i for i, tk in enumerate(tokens) if tk == '**']
    single = [i for i, tk in enumerate(tokens) if tk == '*']
    use = set()
    if len(strong) % 2 == 0:
        use |= set(strong)
    else:
        use |= set(strong[:-1])
    if len(single) % 2 == 0:
        use |= set(single)
    else:
        use |= set(single[:-1])
    out, open_strong, open_em = [], False, False
    for i, tk in enumerate(tokens):
        if i in use and tk == '**':
            out.append('</strong>' if open_strong else '<strong>'); open_strong = not open_strong
        elif i in use and tk == '*':
            out.append('</em>' if open_em else '<em>'); open_em = not open_em
        else:
            out.append(md_escape(tk))
    s = ''.join(out)
    # Emphasis spans may not start or end with whitespace in pandoc Markdown; move edge spaces outside.
    def span(tag, mark):
        nonlocal s
        pat = re.compile('<%s>(.*?)</%s>' % (tag, tag), re.S)
        def rep(m):
            inner = m.group(1)
            lead = inner[:len(inner) - len(inner.lstrip())]
            trail = inner[len(inner.rstrip()):]
            core = inner.strip()
            if not core:
                return lead + md_escape(mark) + md_escape(mark) + trail
            return '%s%s%s%s%s' % (lead, mark, core, mark, trail)
        s = pat.sub(rep, s)
    span('strong', '**'); span('em', '*')
    return s


def page_marker(n, target):
    if target == 'latex':
        return '`\\origpage{%d}`{=latex}' % n
    return '[\\[orig. p. %d\\]]{.origpage}' % n


def to_markdown(path, target='latex', heading_shift=0):
    """Pandoc Markdown for the whole manuscript. target 'latex' marks pages in the margin;
    target 'html' (EPUB/HTML) marks them inline as small bracketed spans."""
    paras = classify(paragraphs(path))
    out, pending, marked = [], [], set()
    for p in paras:
        # Only the start of an original page is marked: a page number that has already been
        # marked (a paragraph that merely continues on the same page) is not repeated.
        markers = [n for n, _ in p['pages'] if n not in marked]
        if p['level']:
            pending += markers
            marked.update(markers)
            title = md_escape(_plain(p['text']).replace('  ', ' '))
            out.append('%s %s\n' % ('#' * max(1, p['level'] + heading_shift), title))
            continue
        body = _emphasis_with_pages(p, target, pending, marked)
        pending = []
        out.append(body + '\n')
    return '\n'.join(out)


def _emphasis_with_pages(p, target, pending, marked):
    text = p['text']
    # Insert page markers at their character offsets (later pages first so offsets stay valid),
    # using a private-use sentinel that survives emphasis processing.
    marks = sorted([x for x in p['pages'][1:] if x[0] not in marked], key=lambda x: -x[1])
    for n, off in marks:
        text = text[:off] + '\ue000%d\ue001' % n + text[off:]
    md = _emphasis(text)
    md = re.sub('\ue000(\\d+)\ue001', lambda m: page_marker(int(m.group(1)), target), md)
    lead = list(pending)
    if p['pages'][0][0] not in marked:
        lead.append(p['pages'][0][0])
    seen, lead_marks = set(), []
    for n in lead:
        if n not in seen:
            seen.add(n); lead_marks.append(page_marker(n, target))
    marked.update(n for n, _ in p['pages'])
    return ''.join(lead_marks) + md


# ------------------------------------------------------------------ comparison helpers
def normalise_for_compare(text):
    """Character stream used to compare typeset output with the original: Unicode compatibility
    form, emphasis asterisks, hyphens and all whitespace removed. Words, letters, digits and every
    other punctuation mark must match exactly, in order."""
    t = unicodedata.normalize('NFKC', text)
    t = t.replace('­', '')
    t = re.sub(r'[\*\-‐‑‒]', '', t)
    return re.sub(r'\s+', '', t)


def words_for_compare(text):
    t = unicodedata.normalize('NFKC', text).replace('­', '')
    t = re.sub(r'-\s*\n\s*', '-', t)
    t = t.replace('*', '')
    return re.findall(r"[^\W_]+", t)


if __name__ == '__main__':
    path = sys.argv[1]
    if len(sys.argv) > 2 and sys.argv[2] == '--headings':
        for p in classify(paragraphs(path)):
            if p['level']:
                print(p['level'], p['first_page'], _plain(p['text'])[:110])
    else:
        sys.stdout.write(to_markdown(path, sys.argv[2] if len(sys.argv) > 2 else 'latex'))
