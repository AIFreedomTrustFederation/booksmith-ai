#!/usr/bin/env python3
"""Booksmith / BookForge generator for the Aetherion collected edition.

Reads books/aetherion-collected-edition/parts.json, verifies every admitted source
and data file against its recorded Git blob and SHA-256, converts verbatim Markdown
to LaTeX with pandoc, and writes manuscript/generated/*.tex plus source-manifest.json.

The part structure (titles, colours, source mapping, diagram placement) comes only
from parts.json, so the edition can be re-mapped without code changes. Source wording
is never altered. New editorial chapters carry status "new-editorial" and are labelled
as such wherever they appear. Encyclopedia entries are generated verbatim from the
cited machine-readable sources; only their arrangement is editorial.

Usage: build_collected_edition.py [--verify-only] [--update-editorial-digests]
         [--founding-transcript PATH] [--epub OUT] [--html OUT] [--library DIR]
--founding-transcript is for box-local proofs only; it writes manuscript/local/,
which is git-ignored and never committed. The founder authorized publication of the founding manuscript on Dec 15, 2026 (6:03 PM PST) and directed that it stay in the repository. On Dec 16, 2026, the founder's publication and production directive ordered the founding manuscript integrated as Part I of a new, unreleased publication candidate; the default build typesets it from the page-aligned transcription (status "historical-original") with its original page numbers in the margin.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import founding_text  # noqa: E402  Part I typesetting model (reflow, headings, emphasis, original pagination)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BOOK = os.path.join(ROOT, 'books', 'aetherion-collected-edition')
MS = os.path.join(BOOK, 'manuscript')
GEN = os.path.join(MS, 'generated')
DIAG = os.path.join(MS, 'diagrams')
HERE = os.path.dirname(os.path.abspath(__file__))
LUA = os.path.join(HERE, 'resolve-links.lua')
INDEX_LUA = os.path.join(HERE, 'index-terms.lua')
TABLE_LUA = os.path.join(HERE, 'table-widths.lua')
BREAK_TOKENS_LUA = os.path.join(HERE, 'break-long-tokens.lua')
FOUNDING_JSON = os.path.join(BOOK, 'founding.json')
PARTS = os.path.join(BOOK, 'parts.json')
os.environ.setdefault('AETHERION_FIGURE_DIR', os.path.join(BOOK, 'assets', 'figures'))

def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()

def git_blob(p):
    data = open(p, 'rb').read()
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()

def tex_escape(s):
    rep = {'\\': r'\textbackslash{}', '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#', '_': r'\_', '{': r'\{', '}': r'\}', '~': r'\textasciitilde{}', '^': r'\textasciicircum{}'}
    return ''.join(rep.get(c, c) for c in s)

def all_sources(spec):
    return [s for p in spec['parts'] for s in p['sources']] + [spec['encyclopedia']] + list(spec.get('dataSources', {}).values())

def verify(spec):
    errors = []
    for s in all_sources(spec):
        p = os.path.join(ROOT, s['file'])
        if not os.path.isfile(p):
            errors.append('missing source ' + s['file']); continue
        if sha(p) != s['sha256']:
            errors.append('sha256 mismatch ' + s['file'])
        if git_blob(p) != s['blob']:
            errors.append('git blob mismatch ' + s['file'])
    for k, f in spec['figures'].items():
        p = os.path.join(ROOT, f['asset'])
        if not os.path.isfile(p) or sha(p) != f['assetSha256']:
            errors.append('figure asset mismatch ' + k)
        for d in f.get('details', []):
            p = os.path.join(ROOT, d['asset'])
            if not os.path.isfile(p) or sha(p) != d['assetSha256']:
                errors.append('figure detail asset mismatch ' + d['asset'])
    for k in spec.get('diagrams', {}):
        if not os.path.isfile(os.path.join(DIAG, k + '.tex')):
            errors.append('missing diagram ' + k)
    placed = {d['placement'].get('source') for d in spec.get('diagrams', {}).values()} - {None}
    paths = {s['path'] for p in spec['parts'] for s in p['sources']}
    for x in placed - paths:
        errors.append('diagram placed at unknown source ' + x)
    for part in spec['parts']:
        if part.get('recovery') and not os.path.isfile(os.path.join(ROOT, part['recovery'])):
            errors.append('missing recovery record ' + part['recovery'])
    return errors

def update_editorial_digests(spec):
    for s in all_sources(spec):
        if s['status'] == 'new-editorial':
            p = os.path.join(ROOT, s['file'])
            s['sha256'], s['blob'], s['bytes'] = sha(p), git_blob(p), os.path.getsize(p)
    with open(PARTS, 'w', encoding='utf-8') as f:
        json.dump(spec, f, indent=2, ensure_ascii=False); f.write('\n')

def link_args(s):
    if s['status'] in ('new-editorial', 'historical-original'):
        return []
    d = os.path.dirname(s['path'])
    base = '%s/blob/%s%s' % (s['repo'], s['commit'], ('/' + d) if d else '')
    return ['--lua-filter=' + LUA, '-M', 'source-base=' + base]

def strip_duplicate_source_heading(path, s):
    """For a new editorial chapter whose own top-level Markdown heading repeats the editorial chapter
    title, return a temporary Markdown file without that heading (source-level removal, independent of
    the LaTeX writer and pandoc version). Otherwise return the path unchanged."""
    if not s or s.get('status') != 'new-editorial':
        return path, None
    lines = open(path, encoding='utf-8').read().split('\n')
    k = next((i for i, l in enumerate(lines) if l.strip()), None)
    if k is None or not re.match(r'#{1,6}\s', lines[k]):
        return path, None
    h = lines[k].lstrip('#').strip().rstrip('#').strip()
    if not (norm_title(h) and norm_title(s['editorialTitle']).startswith(norm_title(h))):
        return path, None
    fd, tmp = tempfile.mkstemp(suffix='.md', prefix='aetherion-editorial-')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines[k + 1:]).lstrip('\n'))
    return tmp, tmp


CODE_EXTENSIONS = ('.sh', '.bash', '.json', '.py', '.js', '.mjs', '.go', '.ts', '.yml', '.yaml', '.toml')

def is_code_source(s):
    """Shell scripts, JSON and other code files are reproduced verbatim as one fenced code block,
    so Markdown/TeX parsing (e.g. $...$ math, autolinked URLs) never alters them."""
    return bool(s) and str(s.get('file', '')).lower().endswith(CODE_EXTENSIONS)

def fenced_code_copy(path):
    text = open(path, encoding='utf-8').read()
    longest = max([len(m) for m in re.findall(chr(96) + '+', text)] or [0])
    fence = chr(96) * max(3, longest + 1)
    lang = os.path.splitext(path)[1].lstrip('.').lower()
    fd, tmp = tempfile.mkstemp(suffix='.md', prefix='aetherion-code-')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(fence + lang + chr(10) + text + ('' if text.endswith(chr(10)) else chr(10)) + fence + chr(10))
    return tmp

def is_historical_original(s):
    return bool(s) and s.get('status') == 'historical-original'

def founding_md_copy(path, target):
    fd, tmp = tempfile.mkstemp(suffix='.md', prefix='aetherion-founding-')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(founding_text.to_markdown(path, target))
    return tmp

def pandoc_tex(path, prefix, s, shift=1, fmt='gfm+tex_math_dollars-raw_html', division='chapter'):
    if is_historical_original(s):
        tmp = founding_md_copy(path, 'latex')
        try:
            return _pandoc_tex(tmp, prefix, s, 0, 'markdown-smart-implicit_figures-auto_identifiers', division)
        finally:
            os.unlink(tmp)
    if is_code_source(s):
        code_tmp = fenced_code_copy(path)
        try:
            return _pandoc_tex(code_tmp, prefix, s, shift, fmt, division)
        finally:
            os.unlink(code_tmp)
    path, tmp = strip_duplicate_source_heading(path, s)
    try:
        return _pandoc_tex(path, prefix, s, shift, fmt, division)
    finally:
        if tmp:
            os.unlink(tmp)

def _pandoc_tex(path, prefix, s, shift=1, fmt='gfm+tex_math_dollars-raw_html', division='chapter'):
    args = ['pandoc', path, '--from=' + fmt, '--to=latex', '--wrap=preserve', '--shift-heading-level-by=%d' % shift,
            '--top-level-division=' + division, '--id-prefix=' + prefix + '-', '--no-highlight']
    args.append('--lua-filter=' + TABLE_LUA)
    # Index first: the index filter reads paragraph text, and break-long-tokens turns long words into raw \seqsplit{}.
    if os.environ.get('AETHERION_INDEX_TERMS'):
        args.append('--lua-filter=' + INDEX_LUA)
    args.append('--lua-filter=' + BREAK_TOKENS_LUA)
    env = dict(os.environ, AETHERION_FIGURE_REF='../assets/figures')
    tex = subprocess.check_output(args + (link_args(s) if s else []), env=env).decode('utf-8')
    return prefix_labels(tex, prefix)

def prefix_labels(tex, prefix):
    """Pandoc's LaTeX writer ignores --id-prefix, so identically named headings in different sources
    (for example two chapters with a heading "Abstract") produce duplicate labels. Prefix every label
    defined in this source, and the in-source links that point to it, with the source's own prefix."""
    labels = set(re.findall(r'\\label\{([^}]+)\}', tex)) | set(re.findall(r'\\hypertarget\{([^}]+)\}', tex))
    labels = {l for l in labels if not l.startswith(prefix + '-')}
    if not labels:
        return tex
    def sub(m):
        return m.group(1) + (prefix + '-' + m.group(2) if m.group(2) in labels else m.group(2)) + m.group(3)
    return re.sub(r'(\\(?:label|ref|pageref|autoref|hypertarget|hyperlink)\{|\\hyperref\[)([^}\]]+)([}\]])', sub, tex)

def figure_tex(spec, key):
    f = spec['figures'][key]
    cap = tex_escape(f['caption'])
    prov = tex_escape('Recovered original from %s/%s at commit %s (sha256 %s). Conceptual illustration, not evidence of deployed infrastructure. Rights: %s.' % (f['repo'], f['path'], f['commit'][:12], f['sha256'][:16], f['rights']))
    asset = os.path.relpath(os.path.join(ROOT, f['asset']), MS).replace(os.sep, '/')
    return ('\\begin{figure}[p]\\centering\n\\includegraphics[width=\\linewidth,height=0.78\\textheight,keepaspectratio]{%s}\n'
            '\\caption[%s]{%s. {\\footnotesize %s}}\\label{fig:%s}\n\\end{figure}\n') % (asset, cap, cap, prov, key) + figure_details_tex(spec, key)

def figure_details_tex(spec, key):
    f = spec['figures'][key]
    if not f.get('details'):
        return ''
    out = ['\\clearpage\n\\section*{Enlarged details: %s}\\addcontentsline{toc}{section}{Enlarged details: %s}\n' % (tex_escape(f['caption']), tex_escape(f['caption'])),
           '\\noindent{\\small %s}\\\\[6pt]\n' % tex_escape(f.get('detailsNote', ''))]
    for i, d in enumerate(f['details'], 1):
        asset = os.path.relpath(os.path.join(ROOT, d['asset']), MS).replace(os.sep, '/')
        out.append('\\noindent\\begin{minipage}{\\linewidth}\\centering\n{\\footnotesize\\textbf{Detail %d: %s}}\\\\[2pt]\n'
                   '\\includegraphics[width=\\linewidth,height=0.8\\textheight]{%s}\n\\end{minipage}\\par\\medskip\n' % (i, tex_escape(d['label']), asset))
    return ''.join(out)

def figure_details_md(spec, key):
    f = spec['figures'][key]
    if not f.get('details'):
        return []
    out = ['**Enlarged details: %s.** %s\n' % (f['caption'], f.get('detailsNote', ''))]
    for i, d in enumerate(f['details'], 1):
        out.append('![Detail %d: %s. Cropped from %s.](%s)\n' % (i, d['label'], f['caption'], os.path.join(ROOT, d['asset'])))
    return out

def diagram_tex(spec, key):
    d = spec['diagrams'][key]
    cap = tex_escape(d['caption'])
    return ('\\begin{figure}[htbp]\\centering\n\\fitdiagram{diagrams/%s.tex}\n'
            '\\caption[%s]{%s. {\\footnotesize New vector diagram drawn for this edition. Basis: %s.}}\\label{fig:%s}\n\\end{figure}\n') % (key, cap, cap, tex_escape(d['basis']), key)

def diagrams_at(spec, **where):
    k, v = next(iter(where.items()))
    return [key for key, d in spec.get('diagrams', {}).items() if d['placement'].get(k) == v]

STATUS = {'historical-original': 'historical original writing (2024), reproduced verbatim from the page-aligned transcription of the original PDF',
          'canonical-main': 'canonical, default branch', 'candidate-branch-unmerged': 'candidate, unmerged branch',
          'historical-edition': 'historical edition, preserved verbatim', 'new-editorial': 'new editorial chapter for this edition'}

def norm_title(t):
    return re.sub(r'[^0-9a-z]+', '', re.sub(r'\\[a-zA-Z]+|[{}$]', '', t).lower())

def drop_duplicate_heading(tex, title):
    """A new editorial chapter's own top-level heading repeats the editorial chapter title; drop it."""
    m = re.match(r'\s*\\section\{((?:[^{}]|\{[^{}]*\})*)\}\\label\{[^}]*\}\s*', tex)
    if m and norm_title(m.group(1)) and norm_title(title).startswith(norm_title(m.group(1))):
        return tex[m.end():]
    return tex

def founding_record():
    return json.load(open(FOUNDING_JSON, encoding='utf-8'))

def provenance_tex(s):
    if is_historical_original(s):
        d = founding_record()
        return ('\\begin{provenance}\\textbf{Historical original writing (%d).} The founding manuscript by %s, reproduced verbatim. '
                'It is not editorial text and has not been modernised or corrected. Its scientific, technological, governance and theological statements are the author\'s '
                'ideas and hypotheses as written in %d. They are preserved as historical record and are not claims of verified implementation or established science.\\\\\n'
                'Original PDF: %d pages, SHA-256 \\texttt{\\seqsplit{%s}}\\\\\n'
                'Page-aligned transcription: \\texttt{%s}, SHA-256 \\texttt{\\seqsplit{%s}}\\\\\n'
                'Original page numbers are given in the margin. Typesetting conventions are set out in the editorial note that opens this part.\\end{provenance}\n') % (
            d['year'], tex_escape(d['author']), d['year'], d['source']['pages'], d['source']['sha256'], tex_escape(s['path']), s['sha256'])
    if s['status'] == 'new-editorial':
        return ('\\begin{provenance}\\textbf{New editorial chapter.} Written for this collected edition; it is not a historical manuscript and is not verbatim source text. '
                'Every statement cites a repository path at a recorded commit.\\\\\nFile \\texttt{%s}, SHA-256 \\texttt{\\seqsplit{%s}}\\end{provenance}\n') % (tex_escape(s['path']), s['sha256'])
    return ('\\begin{provenance}\\textbf{Source.} AIFreedomTrustFederation/%s, \\texttt{%s}\\\\\n'
            'Branch %s, commit \\texttt{%s}, Git blob \\texttt{%s}\\\\\n'
            'SHA-256 \\texttt{\\seqsplit{%s}}\\\\\nStatus: %s. Text reproduced verbatim; headings shifted one level beneath the editorial chapter title.\\end{provenance}\n') % (
        tex_escape(s['repo']), tex_escape(s['path']), tex_escape(s.get('branch', 'main')), s['commit'][:12], s['blob'][:12], s['sha256'], tex_escape(STATUS.get(s['status'], s['status'])))

def provenance_md(s):
    if is_historical_original(s):
        d = founding_record()
        return ('> **Historical original writing (%d).** The founding manuscript by %s, reproduced verbatim; not editorial text, not modernised or corrected. '
                'Its scientific, technological, governance and theological statements are the author\'s ideas and hypotheses as written in %d, preserved as historical record, '
                'not claims of verified implementation or established science. Original PDF: %d pages, SHA-256 %s. Transcription %s, SHA-256 %s. '
                'Original page numbers appear in brackets.\n') % (d['year'], d['author'], d['year'], d['source']['pages'], d['source']['sha256'], s['path'], s['sha256'])
    if s['status'] == 'new-editorial':
        return '> **New editorial chapter.** Written for this collected edition; not a historical manuscript and not verbatim source text. File %s, SHA-256 %s.\n' % (s['path'], s['sha256'])
    return '> **Source.** AIFreedomTrustFederation/%s, %s, branch %s, commit %s, SHA-256 %s. Status: %s. Text reproduced verbatim.\n' % (
        s['repo'], s['path'], s.get('branch', 'main'), s['commit'][:12], s['sha256'], STATUS.get(s['status'], s['status']))

# ---------------------------------------------------------------- encyclopedia
def load_data(spec, key):
    return json.load(open(os.path.join(ROOT, spec['dataSources'][key]['file']), encoding='utf-8'))

def find_source(spec, path):
    for p in spec['parts']:
        for s in p['sources']:
            if s['path'] == path:
                return s

def natives(spec):
    s = find_source(spec, 'docs/aetherion-flight-paper-post-quantum-sovereign-network.md')
    text = open(os.path.join(ROOT, s['file']), encoding='utf-8').read()
    m = re.search(r'\| Native \| Bounded responsibility \|\n\|[- |]+\|\n((?:\|.*\|\n)+)', text)
    rows = [[c.strip() for c in line.strip().strip('|').split('|')] for line in m.group(1).splitlines()]
    assert len(rows) == 12, 'expected twelve Natives'
    return s, rows

def spectral_shifts(spec):
    s = find_source(spec, 'docs/aetherion-flight-paper-post-quantum-sovereign-network.md')
    text = open(os.path.join(ROOT, s['file']), encoding='utf-8').read()
    return re.findall(r'([A-Z][a-z]+shift) \(([^)]+)\)', text)

def idx(label):
    if re.search(r'[#$%&_{}~^\\"!@|]', label):
        return ''
    return '`\\index{%s}`{=latex}' % label

def cite(ds):
    return '%s %s, commit %s' % (ds['repo'], ds['path'], ds['commit'][:12])

def encyclopedia_md(spec):
    tree = load_data(spec, 'treeManifest')
    tokens = load_data(spec, 'livingSpectrumTokens')
    concepts = json.load(open(os.path.join(ROOT, 'library', 'concept-registry.json'), encoding='utf-8'))
    fp, rows = natives(spec)
    ds = spec['dataSources']
    out = ['# How to read this encyclopedia\n',
           '*Editorial note (new for this edition).* Every entry below is reproduced verbatim from the machine-readable source named under its section heading. Only the arrangement, the grouping and the cross-references to figures are editorial. '
           'The epistemic class attached to each Tree of Emergence entry is the source\'s own classification. It separates empirical, research, doctrinal, engineering and aspirational statements, and none of them is upgraded here.\n']
    out.append('# The Twelve Biozoegraphic Natives\n\n*Source: AI-Freedom-Trust %s, commit %s, Native table. See the figure "The twelve Biozoegraphic Natives".*\n' % (fp['path'], fp['commit'][:12]))
    for name, resp in rows:
        out.append('## %s\n\n%s%s\n' % (name, idx(name), resp))
    out.append('# The Spectral Shifts\n\n*Source: the same Flight Paper, section on the Living Spectrum. The source states: "These are not physical laws, security metrics or rankings of people." See the figure "The eight symbolic spectral shifts".*\n')
    for name, meaning in spectral_shifts(spec):
        out.append('## %s\n\n%s%s\n' % (name, idx(name), meaning))
    out.append('# Living Spectrum Phases\n\n*Source: %s (contract %s). See the figure "Living Spectrum circulation stops".*\n' % (cite(ds['livingSpectrumTokens']), tokens.get('contract', '')))
    for ph in tokens['phases']:
        out.append('## %s\n\n%s%s. Pigment %s.%s\n' % (ph['name'], idx(ph['name']), ph['role'], ph['pigment'], ' Transitional colour.' if ph.get('transitional') else ''))
    out.append('# Epistemic Classes\n\n*Source: %s, epistemicClasses.*\n' % cite(ds['treeManifest']))
    for k, v in tree['epistemicClasses'].items():
        out.append('## %s\n\n%s\n' % (v['label'], v['definition']))
    out.append('# The Tree of Emergence: %d Nodes\n\n*Source: %s, nodes. Grouped by the source\'s own domains.*\n' % (len(tree['nodes']), cite(ds['treeManifest'])))
    classes = tree['epistemicClasses']
    for dom in tree['domains']:
        nodes = [n for n in tree['nodes'] if n['domain'] == dom]
        if not nodes:
            continue
        out.append('## Domain: %s\n' % dom)
        for n in nodes:
            meta = n.get('metadata', {})
            extra = ''.join(' *%s:* %s.' % (label, meta[k].rstrip('.')) for k, label in (('claimBoundary', 'Claim boundary'), ('evidenceBoundary', 'Evidence boundary')) if isinstance(meta.get(k), str))
            out.append('### %s\n\n%s%s\n\n*Epistemic class:* %s. *Status:* %s.%s\n' % (n['label'], idx(n['label']), n['description'], classes.get(n['epistemicClass'], {}).get('label', n['epistemicClass']), n['status'], extra))
    out.append('# Federation Library Concepts\n\n*Source: booksmith-ai library/concept-registry.json (registry %s, version %s). The registry records the domain and related library volumes of each concept. It does not define them.*\n' % (concepts.get('registryId', ''), concepts.get('version', '')))
    for c in concepts['concepts']:
        out.append('## %s\n\n%s*Domain:* %s. *Related library volumes:* %s.\n' % (c['label'], idx(c['label']), c['domain'], ', '.join(c.get('relatedBooks', []))))
    return '\n'.join(out)

COMPONENTS = ['Aetherion', 'AIFT-OS', 'AIFT-Runtime', 'AIFT-Forge', 'AIFT-Genesis', 'Monolithic0de', 'Mysterion', 'Sovereign Cloud', 'CircleUnchain',
              'Biozoe', 'Biozoegraphics', 'Living Spectrum', 'Holographic Trust', 'Infinitarian Press', 'ISBNative', 'Booksmith AI', 'BookForge', 'Federation Nervous System',
              'Universal Federation Artifact Gateway', 'Tree of Emergence', 'Tree of Life', 'Living Atlas', 'Energence', 'NovaNexis']

def index_terms(spec):
    tree = load_data(spec, 'treeManifest'); tokens = load_data(spec, 'livingSpectrumTokens')
    concepts = json.load(open(os.path.join(ROOT, 'library', 'concept-registry.json'), encoding='utf-8'))
    gl = re.findall(r'^### (.+)$', open(os.path.join(ROOT, spec['encyclopedia']['file']), encoding='utf-8').read(), re.M)
    terms = COMPONENTS + [r[0] for r in natives(spec)[1]] + [n for n, _ in spectral_shifts(spec)] + [p['name'] for p in tokens['phases']] + \
        [n['label'] for n in tree['nodes']] + [c['label'] for c in concepts['concepts']] + gl
    seen, out = set(), []
    for t in terms:
        t = t.strip()
        if t and t not in seen and len(t) > 3 and not re.search(r'[#$%&_{}~^\\"!@|\t]', t):
            seen.add(t); out.append('%s\t%s' % (t, t))
    return out

# ---------------------------------------------------------------- appendices
def bibliography_md(spec):
    out = ['*Sources admitted to this edition, by part. Each entry names the repository, path and commit; the full Git blob and SHA-256 are in source-manifest.json.*\n']
    for part in spec['parts']:
        out.append('## Part %s: %s\n' % (part['n'], part['title']))
        if part.get('recovery'):
            rec = json.load(open(os.path.join(ROOT, part['recovery']), encoding='utf-8'))
            src = rec['source']
            out.append('- Edwards, Zechariah Daniel (2024). *%s.* Unpublished manuscript, PDF, %d pages, %d bytes, SHA-256 %s. Recovered from the original file and preserved in the repository; publication authorized by the founder on Dec 15, 2026 (6:03 PM PST).\n' % (rec['title'], src['pages'], src['bytes'], src['sha256']))
        for s in part['sources']:
            if s['status'] == 'new-editorial':
                out.append('- *%s.* New editorial chapter, this edition (%s).\n' % (s['editorialTitle'], s['path']))
            elif s['status'] == 'historical-original':
                out.append('- Page-aligned transcription of the founding manuscript, typeset in full as Part I. AIFreedomTrustFederation/%s, %s, commit %s, SHA-256 %s.\n' % (s['repo'], s['path'], s['commit'][:12], s['sha256']))
            else:
                out.append('- *%s.* AIFreedomTrustFederation/%s, %s, commit %s (%s).\n' % (s['editorialTitle'], s['repo'], s['path'], s['commit'][:12], STATUS.get(s['status'], s['status'])))
    out.append('## Data sources and reference material\n')
    for k, s in spec.get('dataSources', {}).items():
        out.append('- *%s.* AIFreedomTrustFederation/%s, %s, commit %s.\n' % (s['editorialTitle'], s['repo'], s['path'], s['commit'][:12]))
    e = spec['encyclopedia']
    out.append('- *Federation Library Glossary.* AIFreedomTrustFederation/booksmith-ai, %s, commit %s.\n' % (e['path'], e['commit'][:12]))
    out.append('- *Federation Library concept registry.* AIFreedomTrustFederation/booksmith-ai, library/concept-registry.json.\n')
    return '\n'.join(out)

def identity_md(spec):
    j = json.load(open(os.path.join(BOOK, 'isbnative', 'registry.journal.json'), encoding='utf-8'))
    rights = json.load(open(os.path.join(BOOK, 'rights-manifest.json'), encoding='utf-8'))
    out = ['*This appendix reproduces the candidate publication identity and the rights manifest. Both are subject to founder confirmation of legal rights. No ISBN has been assigned, purchased or registered. ISBNative identifiers are separate from ISBN and are never encoded as ISBN or EAN.*\n',
           '## ISBNative candidate identifiers\n', 'Registry profile %s, namespace %s, journal revision %d, head `%s`. No owner key, so no publication receipts exist yet.\n' % (j['profile'], j['namespace'], j['head']['revision'], j['head']['previous']),
           '']
    for e in j['entries']:
        r = e['record']
        fp = (' fingerprint `%s`' % r['sha256'][:16]) if r.get('sha256') else ''
        out.append('- `%s`: %s (Native: %s)%s' % (r.get('id', ''), e['kind'], e['native'], fp))
    out.append('\n## Rights manifest (summary)\n')
    for k in ('authorship', 'copyright', 'publishingRights', 'production'):
        v = rights.get(k)
        if isinstance(v, dict):
            out.append('- **%s:** %s (%s)' % (k, v.get('statement', ''), v.get('status', '')))
    out.append('\nThe complete manifest, including contributor credits and third-party licences, is in books/aetherion-collected-edition/rights-manifest.json.\n')
    return '\n'.join(out)

def md_to_tex(md, prefix, shift=0):
    tmp = tempfile.NamedTemporaryFile('w', suffix='.md', delete=False, encoding='utf-8'); tmp.write(md); tmp.close()
    try:
        return pandoc_tex(tmp.name, prefix, None, shift=shift, fmt='markdown-implicit_figures', division='section')
    finally:
        os.unlink(tmp.name)

# ---------------------------------------------------------------- diagrams (SVG/PDF/PNG)
def render_diagrams(spec, outdir):
    os.makedirs(outdir, exist_ok=True)
    env = dict(os.environ, TEXINPUTS=DIAG + os.pathsep + MS + os.pathsep)
    tmp = tempfile.mkdtemp(prefix='aetherion-diagrams-')
    out = {}
    for key in spec.get('diagrams', {}):
        subprocess.check_call(['xelatex', '-interaction=nonstopmode', '-halt-on-error', '-jobname=' + key, '\\def\\diagram{%s}\\input{standalone-wrapper.tex}' % key],
                              cwd=tmp, env=env, stdout=subprocess.DEVNULL)
        pdf = os.path.join(outdir, key + '.pdf'); shutil.copy(os.path.join(tmp, key + '.pdf'), pdf)
        subprocess.check_call(['pdftocairo', '-svg', pdf, os.path.join(outdir, key + '.svg')])
        subprocess.check_call(['pdftoppm', '-r', '200', '-png', '-singlefile', pdf, os.path.join(outdir, key)])
        out[key] = os.path.join(outdir, key + '.svg')
    shutil.rmtree(tmp, ignore_errors=True)
    return out

# ---------------------------------------------------------------- EPUB / HTML
EPUB_CSS = """body { font-family: serif; line-height: 1.5; color: #070A12; }
h1 { color: #00852C; text-align: center; border-bottom: 2px solid #2F6BFF; padding-bottom: .3em; }
h2 { color: #24118F; } h3, h4 { color: #070A12; }
blockquote { font-size: .85em; color: #3a4256; border-left: 3px solid #00852C; padding-left: .6em; margin-left: 0; }
.gap { color: #B00020; font-weight: bold; }
.origpage { font-family: sans-serif; font-size: .7em; color: #6b7280; white-space: nowrap; }
figure { text-align: center; margin: 1.5em 0; } figure img { max-width: 100%; height: auto; }
figcaption { font-size: .85em; color: #3a4256; }
table { border-collapse: collapse; font-size: .85em; } td, th { border: 1px solid #c8cedb; padding: .2em .4em; vertical-align: top; }
code, pre { font-family: monospace; font-size: .85em; } pre { white-space: pre-wrap; }
"""

HTML_EXTRA = """<style>
@media (min-width: 1100px) { body { max-width: 52em; margin-left: 24em; } nav#TOC { position: fixed; top: 0; left: 0; width: 21em; height: 100vh; overflow-y: auto; padding: 1em; box-sizing: border-box; background: #F5F8FF; border-right: 2px solid #00852C; font-size: .85em; } }
nav#TOC input { width: 100%; margin-bottom: .6em; padding: .3em; }
</style>
<script>
document.addEventListener('DOMContentLoaded', function () {
  var nav = document.getElementById('TOC'); if (!nav) return;
  var box = document.createElement('input'); box.type = 'search'; box.placeholder = 'Filter contents'; box.setAttribute('aria-label', 'Filter table of contents');
  nav.insertBefore(box, nav.firstChild);
  box.addEventListener('input', function () {
    var q = box.value.toLowerCase();
    nav.querySelectorAll('li').forEach(function (li) { li.style.display = !q || li.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
  });
});
</script>
"""

def source_md(s, shift):
    src_path = os.path.join(ROOT, s['file'])
    if is_historical_original(s):
        tmp = founding_md_copy(src_path, 'html')
        try:
            return subprocess.check_output(['pandoc', tmp, '--from=markdown-smart-implicit_figures', '--to=markdown-raw_html-raw_attribute-smart',
                                            '--shift-heading-level-by=%d' % (shift - 1), '--wrap=preserve']).decode('utf-8')
        finally:
            os.unlink(tmp)
    code_tmp = fenced_code_copy(src_path) if is_code_source(s) else None
    md = subprocess.check_output(['pandoc', code_tmp or src_path, '--from=gfm+tex_math_dollars-raw_html', '--to=markdown-raw_html-raw_attribute',
                                    '--shift-heading-level-by=%d' % shift, '--wrap=preserve'] + link_args(s)).decode('utf-8')
    if code_tmp:
        os.unlink(code_tmp)
    if s['status'] == 'new-editorial':
        lines = md.split('\n')
        k = next((i for i, l in enumerate(lines) if l.strip()), None)
        if k is not None and lines[k].startswith('#') and norm_title(lines[k].lstrip('#')) and norm_title(s['editorialTitle']).startswith(norm_title(lines[k].lstrip('#'))):
            md = '\n'.join(lines[k + 1:]).lstrip('\n')
    return md

def assemble_md(spec, svgs):
    def diag(key):
        d = spec['diagrams'][key]
        return '![%s. New vector diagram drawn for this edition. Basis: %s.](%s)\n' % (d['caption'], d['basis'], svgs[key])
    chunks = ['# About this edition\n', open(os.path.join(BOOK, 'editorial', 'edition-note.md'), encoding='utf-8').read()]
    chunks += [diag(k) for k in diagrams_at(spec, front=True)]
    for part in spec['parts']:
        chunks.append('# Part %s: %s\n' % (part['n'], part['title']))
        if part.get('gap'):
            chunks.append('**%s** %s\n' % ('Coverage gap.' if not part['sources'] else 'Coverage note.', part['gap']))
        for key in part.get('figures', []):
            f = spec['figures'][key]
            chunks.append('![%s. Recovered original from %s/%s at commit %s; conceptual illustration; rights pending verification.](%s)\n' % (f['caption'], f['repo'], f['path'], f['commit'][:12], os.path.join(ROOT, f['asset'])))
            chunks += figure_details_md(spec, key)
        for s in part['sources']:
            if is_historical_original(s):
                md = source_md(s, 2)
                first, _, rest = md.partition('\n')
                chunks.append('%s\n\n%s\n%s\n' % (first, provenance_md(s), rest))
                continue
            chunks.append('## %s\n\n%s\n%s\n' % (s['editorialTitle'], provenance_md(s), source_md(s, 2)))
            chunks += [diag(k) for k in diagrams_at(spec, source=s['path'])]
    chunks.append('# Appendix A: Illustrated Encyclopedia\n')
    chunks.append(re.sub(r'^(#+) ', lambda m: '#' * (len(m.group(1)) + 1) + ' ', encyclopedia_md(spec), flags=re.M))
    chunks.append('# Appendix B: Federation Library Glossary\n\n%s\n%s\n' % (provenance_md(spec['encyclopedia']), source_md(spec['encyclopedia'], 1)))
    chunks.append('# Appendix C: Publication Identity and Rights\n\n%s\n' % identity_md(spec))
    chunks += [diag(k) for k in diagrams_at(spec, appendix='identity')]
    chunks.append('# Appendix D: Source Bibliography\n\n%s\n' % bibliography_md(spec))
    return '\n\n'.join(chunks)

def metadata_yaml(tmp):
    ed = json.load(open(os.path.join(BOOK, 'edition.json'), encoding='utf-8'))
    meta = os.path.join(tmp, 'meta.yaml')
    open(meta, 'w', encoding='utf-8').write(
        '---\ntitle: "%s"\nsubtitle: "%s"\ncreator:\n- role: aut\n  text: "%s"\ncontributor:\n- role: pbl\n  text: "%s"\npublisher: "%s"\nlang: en\ndate: "%s"\n'
        'identifier:\n- scheme: URN\n  text: urn:uuid:f42ca2aa-48d2-430e-ac4a-33a427ba39ab\nrights: "%s"\n---\n' % (
            ed['work']['title'], ed['work']['subtitle'], ed['work']['author'], ed['work']['originatingInstitution'], ed['publisher']['imprint'], ed['edition']['date'], ed['rights']['metadataNotice']))
    return meta

def build_epub(spec, out_path, svgs):
    tmp = tempfile.mkdtemp(prefix='aetherion-epub-')
    src = os.path.join(tmp, 'aetherion.md'); open(src, 'w', encoding='utf-8').write(assemble_md(spec, svgs))
    css = os.path.join(tmp, 'press.css'); open(css, 'w').write(EPUB_CSS)
    subprocess.check_call(['pandoc', metadata_yaml(tmp), src, '--from=markdown', '--to=epub3', '--toc', '--toc-depth=2', '--split-level=2', '--css=' + css,
        '--epub-cover-image=' + os.path.join(BOOK, 'assets', 'infinitarian-emblem.png'), '--resource-path=' + ROOT, '-o', out_path])

def build_html(spec, out_path, svgs):
    tmp = tempfile.mkdtemp(prefix='aetherion-html-')
    src = os.path.join(tmp, 'aetherion.md'); open(src, 'w', encoding='utf-8').write(assemble_md(spec, svgs))
    css = os.path.join(tmp, 'press.css'); open(css, 'w').write(EPUB_CSS)
    extra = os.path.join(tmp, 'extra.html'); open(extra, 'w').write(HTML_EXTRA)
    subprocess.check_call(['pandoc', metadata_yaml(tmp), src, '--from=markdown', '--to=html5', '--standalone', '--embed-resources', '--toc', '--toc-depth=2',
        '--section-divs', '--css=' + css, '--include-in-header=' + extra, '--mathml', '--resource-path=' + ROOT, '-o', out_path])

def build_library(spec, outdir, svgs):
    rec = os.path.join(outdir, 'recovered'); os.makedirs(rec, exist_ok=True)
    reg = {'schema': 'aift.booksmith.illustration-library.v1', 'diagrams': [], 'recovered': []}
    for key, d in spec.get('diagrams', {}).items():
        reg['diagrams'].append(dict(d, key=key, kind='new-vector-diagram', source='books/aetherion-collected-edition/manuscript/diagrams/%s.tex' % key,
                                    files={ext: {'file': 'diagrams/%s.%s' % (key, ext), 'sha256': sha(os.path.join(outdir, 'diagrams', key + '.' + ext))} for ext in ('svg', 'pdf', 'png')}))
    for key, f in spec['figures'].items():
        dst = os.path.join(rec, os.path.basename(f['asset'])); shutil.copy(os.path.join(ROOT, f['asset']), dst)
        reg['recovered'].append(dict(f, key=key, kind='recovered-original', libraryFile='recovered/' + os.path.basename(f['asset'])))
    json.dump(reg, open(os.path.join(outdir, 'illustrations.json'), 'w', encoding='utf-8'), indent=2, ensure_ascii=False)

def toc_md(spec):
    st = spec.get('structure', {})
    kind = {'historical-original': 'HISTORICAL ORIGINAL (2024), verbatim', 'new-editorial': 'NEW EDITORIAL', 'canonical-main': 'verbatim', 'candidate-branch-unmerged': 'verbatim (unmerged candidate)', 'historical-edition': 'verbatim (historical edition)'}
    out = ['# Aetherion: Table of Contents for Founder Review', '',
           '**Structure status: %s.** %s' % (st.get('status', 'provisional'), st.get('note', '')), '',
           'This file is generated from BTparts.jsonBT by BTscripts/aetherion/build_collected_edition.pyBT. Do not edit it by hand.',
           'To re-map the edition, edit BTparts[].titleBT, the order of BTparts[]BT and BTparts[].sourcesBT, then rebuild.', '',
           '## Front matter', '', '- Title page, copyright and identity page (publishing identity subject to founder confirmation of legal rights)',
           '- Contents', '- Editorial Note, with the diagram %s' % ', '.join('"%s"' % spec['diagrams'][k]['caption'] for k in diagrams_at(spec, front=True)), '']
    tv = te = 0
    for part in spec['parts']:
        out.append('## Part %s: %s' % (part['n'], part['title']))
        out.append('')
        if part.get('recovery'):
            if any(x['status'] == 'historical-original' for x in part['sources']):
                out.append('- **Founding manuscript:** recovered, verified and typeset in full as historical original writing (recovery record BT%sBT). Publication authorized by the founder on Dec 15, 2026 (6:03 PM PST); integration as Part I directed on Dec 16, 2026. The part title remains provisional.' % part['recovery'])
            else:
                out.append('- **Founding manuscript:** recovered and verified, not typeset in this build (BT%sBT).' % part['recovery'])
        for i, s in enumerate(part['sources'], 1):
            k = kind.get(s['status'], s['status'])
            if s['status'] == 'new-editorial':
                te += 1
                out.append('%d. **%s**: %s, BT%sBT' % (i, s['editorialTitle'], k, s['path']))
            else:
                tv += 1
                out.append('%d. **%s**: %s, %s BT%sBT @ BT%sBT' % (i, s['editorialTitle'], k, s['repo'], s['path'], s['commit'][:12]))
            for d in diagrams_at(spec, source=s['path']):
                out.append('   - Diagram (new vector): %s' % spec['diagrams'][d]['caption'])
        for f in part.get('figures', []):
            out.append('- Recovered illustration: %s' % spec['figures'][f]['caption'])
        if part.get('gap'):
            out.append('- *%s* %s' % ('Coverage gap.' if not part['sources'] else 'Coverage note.', part['gap']))
        out.append('')
    out += ['## Appendices', '', '- A. Illustrated Encyclopedia (entries reproduced verbatim from the Flight Paper Native table, the Living Spectrum tokens, the Tree of Emergence manifest and the library concept registry; the arrangement is editorial)',
            '- B. Federation Library Glossary (verbatim)', '- C. Publication Identity and Rights (ISBNative candidate journal and rights manifest), with the diagram "%s"' % spec['diagrams']['isbnative-hierarchy']['caption'],
            '- D. Source Bibliography', '- E. Register of Figures', '- F. Source and Provenance Register', '- Index', '',
            '**Coverage:** %d verbatim source chapters and %d new editorial chapter(s), plus the Part I founding manuscript, which may be published and stays in the repository.' % (tv, te), '']
    return '\n'.join(out).replace('BT', '`')

def constrain_tables():
    try:
        subprocess.check_call(['node', 'scripts/publishing/constrain-latex-tables.mjs', GEN], cwd=ROOT)
    except FileNotFoundError:
        print('node is required to constrain longtable columns', file=sys.stderr)
        sys.exit(1)

def founding_provenance(box_local=False):
    p = FOUNDING_JSON
    if not os.path.isfile(p):
        return ('\\begin{provenance}\\textbf{Recovered founding manuscript.} Page-aligned transcription recovered from the original PDF; '
                'publication authorized by the founder on Dec 15, 2026 (6:03 PM PST).\\end{provenance}\n')
    d = json.load(open(p, encoding='utf-8'))
    label = 'Recovered founding manuscript (box-local proof only).'
    return ('\\begin{provenance}\\textbf{%s} Transcribed page by page from the original PDF, SHA-256 %s, %d pages; '
            'transcription SHA-256 %s. Publication authorized by the founder on Dec 15, 2026 (6:03 PM PST).\\end{provenance}\n') % (
        label, d['source']['sha256'], d['source']['pages'], d['transcription']['sha256'])

def founding_chapter_tex(tex, s):
    """Part I: the manuscript's own title is its opening chapter heading. Give it a short running
    head, put the provenance block directly under it, and bracket the original text with labels
    that compare_part1.py uses to find the typeset pages."""
    # The original prints straight double quotes in places; with TeX ligatures a bare " would be set
    # as a closing curly quote, so set it explicitly as a straight quote.
    tex = tex.replace('"', '\\textquotedbl{}')
    m = re.search(r'\\chapter\{', tex)
    if not m:
        raise SystemExit('founding manuscript produced no opening chapter')
    j, depth = m.end(), 1
    while depth:
        depth += {'{': 1, '}': -1}.get(tex[j], 0); j += 1
    title = tex[m.end():j - 1]
    head = '\\chapter[%s]{%s}\\chaptermark{%s}' % (title, title, tex_escape(s.get('runningHead', 'The Founding Manuscript')))
    rest = tex[j:]
    lab = re.match(r'(\\label\{[^}]*\})?\}?', rest)
    k = lab.end() if lab else 0
    prov = provenance_tex(s)
    # Plain text of the provenance block, which compare_part1.py accepts as the one addition to the original text.
    plain = re.sub(r'\\(?:begin|end)\{provenance\}|\\(?:textbf|texttt|seqsplit)\{|[{}]|\\\\', ' ', prov)
    open(os.path.join(GEN, 'part1-provenance.txt'), 'w', encoding='utf-8').write(re.sub(r'\s+', ' ', plain).strip() + '\n')
    return tex[:m.start()] + head + rest[:k] + '\n' + prov + '\\label{founding-text-start}\n' + rest[k:] + '\n\\label{founding-text-end}\n'

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--verify-only', action='store_true')
    ap.add_argument('--update-editorial-digests', action='store_true')
    ap.add_argument('--founding-transcript')
    ap.add_argument('--epub'); ap.add_argument('--html'); ap.add_argument('--library')
    a = ap.parse_args()
    spec = json.load(open(PARTS, encoding='utf-8'))
    if a.update_editorial_digests:
        update_editorial_digests(spec); print('updated new-editorial digests'); return
    errs = verify(spec)
    if errs:
        print('\n'.join(errs), file=sys.stderr); sys.exit(1)
    print('verified %d sources, %d figures, %d diagrams' % (len(all_sources(spec)), len(spec['figures']), len(spec.get('diagrams', {}))))
    if a.verify_only:
        return
    os.makedirs(GEN, exist_ok=True)
    terms = os.path.join(GEN, 'index-terms.tsv')
    open(terms, 'w', encoding='utf-8').write('\n'.join(index_terms(spec)) + '\n')
    os.environ['AETHERION_INDEX_TERMS'] = terms
    body = []
    manifest = {'schema': 'aift.booksmith.source-manifest.v1', 'edition': 'Second Genesis Collected Research Edition (candidate)', 'structure': spec.get('structure'),
                'sources': [], 'dataSources': spec.get('dataSources', {}), 'figures': spec['figures'], 'diagrams': spec.get('diagrams', {}), 'identity': spec['identity'], 'gaps': []}
    for part in spec['parts']:
        n = part['n']
        body.append('\\colorlet{partaccent}{ls-%s}\n\\part{%s}\n' % (part['color'], tex_escape(part['title'])))
        if n == 'I' and a.founding_transcript:
            loc = os.path.join(MS, 'local'); os.makedirs(loc, exist_ok=True)
            tex = pandoc_tex(a.founding_transcript, 'founding', None, shift=-1, fmt='markdown-implicit_figures')
            box_local = os.environ.get('AETHERION_BOX_LOCAL') == '1'
            open(os.path.join(loc, 'founding-transcript.tex'), 'w', encoding='utf-8').write(
                founding_provenance(box_local) + tex)
            body.append('\\input{local/founding-transcript.tex}\n')
        elif part.get('gap') and not part['sources']:
            gap = tex_escape(part['gap'])
            gap = re.sub(r'(^|[\s(])"', r"\1XXOPENXX", gap)
            gap = gap.replace('"', "''").replace('XXOPENXX', "``")
            gap = re.sub(r'(?<![0-9a-f])([0-9a-f]{64})(?![0-9a-f])', r'\\texttt{\\seqsplit{\1}}', gap)
            body.append('\\chapter*{%s}\\addcontentsline{toc}{chapter}{%s}\n\\begin{gapnotice}%s\\end{gapnotice}\n' % (
                tex_escape(part['title']), 'Recovery record' if part.get('recovery') else 'Coverage gap', gap))
        for key in part.get('figures', []):
            body.append(figure_tex(spec, key))
        for i, s in enumerate(part['sources'], 1):
            prefix = 'p%s-%d' % (n.lower(), i)
            fn = '%s.tex' % prefix
            tex = pandoc_tex(os.path.join(ROOT, s['file']), prefix, s)
            if s['status'] == 'new-editorial':
                tex = drop_duplicate_heading(tex, s['editorialTitle'])
            if is_historical_original(s):
                tex = founding_chapter_tex(tex, s)
                open(os.path.join(GEN, fn), 'w', encoding='utf-8').write(tex)
                body.append('\\input{generated/%s}\n' % fn)
                manifest['sources'].append(dict(s, part=n, generated='books/aetherion-collected-edition/manuscript/generated/' + fn))
                continue
            open(os.path.join(GEN, fn), 'w', encoding='utf-8').write(tex)
            body.append('\\chapter{%s}\n%s\\input{generated/%s}\n' % (tex_escape(s['editorialTitle']), provenance_tex(s), fn))
            body += [diagram_tex(spec, k) for k in diagrams_at(spec, source=s['path'])]
            manifest['sources'].append(dict(s, part=n, generated='books/aetherion-collected-edition/manuscript/generated/' + fn))
        if part.get('gap') and part['sources']:
            body.append('\\begin{gapnotice}%s\\end{gapnotice}\n' % tex_escape(part['gap']))
        if part.get('gap'):
            manifest['gaps'].append({'part': n, 'note': part['gap']})
    open(os.path.join(GEN, 'parts.tex'), 'w', encoding='utf-8').write('\n'.join(body))
    open(os.path.join(GEN, 'structure.tex'), 'w', encoding='utf-8').write(''.join(diagram_tex(spec, k) for k in diagrams_at(spec, front=True)))
    open(os.path.join(GEN, 'encyclopedia.tex'), 'w', encoding='utf-8').write(md_to_tex(encyclopedia_md(spec), 'enc'))
    e = spec['encyclopedia']
    open(os.path.join(GEN, 'glossary.tex'), 'w', encoding='utf-8').write(provenance_tex(e) + pandoc_tex(os.path.join(ROOT, e['file']), 'gl', e))
    open(os.path.join(GEN, 'identity.tex'), 'w', encoding='utf-8').write(md_to_tex(identity_md(spec), 'id', shift=0) + ''.join(diagram_tex(spec, k) for k in diagrams_at(spec, appendix='identity')))
    open(os.path.join(GEN, 'bibliography.tex'), 'w', encoding='utf-8').write(md_to_tex(bibliography_md(spec), 'bib', shift=-1))
    constrain_tables()
    manifest['encyclopedia'] = e
    manifest['generator'] = {'pandoc': subprocess.check_output(['pandoc', '--version']).decode().splitlines()[0]}
    json.dump(manifest, open(os.path.join(BOOK, 'source-manifest.json'), 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
    open(os.path.join(BOOK, 'TOC-FOR-FOUNDER-REVIEW.md'), 'w', encoding='utf-8').write(toc_md(spec))
    print('generated', len(manifest['sources']), 'chapters')
    svgs = None
    if a.epub or a.html or a.library:
        ddir = os.path.join(a.library, 'diagrams') if a.library else tempfile.mkdtemp(prefix='aetherion-svg-')
        svgs = render_diagrams(spec, ddir)
    if a.library:
        build_library(spec, a.library, svgs); print('library', a.library)
    if a.epub:
        build_epub(spec, a.epub, svgs); print('epub', a.epub)
    if a.html:
        build_html(spec, a.html, svgs); print('html', a.html)

if __name__ == '__main__':
    main()
