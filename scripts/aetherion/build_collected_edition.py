#!/usr/bin/env python3
"""Booksmith / BookForge generator for the Aetherion collected edition.

Reads books/aetherion-collected-edition/parts.json, verifies every admitted
source against its recorded Git blob and SHA-256, converts the verbatim Markdown
to LaTeX with pandoc (headings shifted one level so each source sits under an
editorial chapter title), and writes manuscript/generated/*.tex plus
source-manifest.json. No source wording is altered. Missing sources fail the
build; parts without sources render an explicit coverage-gap notice.

Usage: build_collected_edition.py [--verify-only] [--founding-transcript PATH]
--founding-transcript is for box-local proofs only; its output is written to
manuscript/local/ which is git-ignored and never committed.
"""
import argparse, hashlib, json, os, re, subprocess, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BOOK = os.path.join(ROOT, 'books', 'aetherion-collected-edition')
GEN = os.path.join(BOOK, 'manuscript', 'generated')

def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()

def git_blob(p):
    data = open(p, 'rb').read()
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()

def tex_escape(s):
    rep = {'\\': r'\textbackslash{}', '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#', '_': r'\_', '{': r'\{', '}': r'\}', '~': r'\textasciitilde{}', '^': r'\textasciicircum{}'}
    return ''.join(rep.get(c, c) for c in s)

def verify(spec):
    errors = []
    entries = [s for p in spec['parts'] for s in p['sources']] + [spec['encyclopedia']]
    for s in entries:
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
    return errors

LUA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'resolve-links.lua')

def link_args(s):
    d = os.path.dirname(s['path'])
    base = '%s/blob/%s%s' % (s['repo'], s['commit'], ('/' + d) if d else '')
    return ['--lua-filter=' + LUA, '-M', 'source-base=' + base]

def pandoc_tex(path, prefix, s):
    out = subprocess.check_output(['pandoc', path, '--from=gfm+tex_math_dollars-raw_html', '--to=latex', '--wrap=preserve',
        '--shift-heading-level-by=1', '--top-level-division=chapter', '--id-prefix=' + prefix + '-', '--no-highlight'] + link_args(s))
    return out.decode('utf-8')

def figure_tex(spec, key):
    f = spec['figures'][key]
    cap = tex_escape(f['caption'])
    prov = tex_escape('Recovered original from %s/%s at commit %s (sha256 %s). Conceptual illustration, not evidence of deployed infrastructure. Rights: %s.' % (f['repo'], f['path'], f['commit'][:12], f['sha256'][:16], f['rights']))
    asset = os.path.relpath(os.path.join(ROOT, f['asset']), os.path.join(BOOK, 'manuscript')).replace(os.sep, '/')
    return ('\\begin{figure}[p]\\centering\n\\includegraphics[width=\\linewidth,height=0.78\\textheight,keepaspectratio]{%s}\n'
            '\\caption[%s]{%s. {\\footnotesize %s}}\\label{fig:%s}\n\\end{figure}\n') % (asset, cap, cap, prov, key)

def provenance_tex(s):
    status = {'canonical-main': 'canonical, default branch', 'candidate-branch-unmerged': 'candidate, unmerged branch', 'historical-edition': 'historical edition, preserved verbatim'}.get(s['status'], s['status'])
    return ('\\begin{provenance}\\textbf{Source.} AIFreedomTrustFederation/%s, \\texttt{%s}\\\\\n'
            'Branch %s, commit \\texttt{%s}, Git blob \\texttt{%s}\\\\\n'
            'SHA-256 \\texttt{\\seqsplit{%s}}\\\\\nStatus: %s. Text reproduced verbatim; headings shifted one level beneath the editorial chapter title.\\end{provenance}\n') % (
        tex_escape(s['repo']), tex_escape(s['path']), tex_escape(s.get('branch', 'main')), s['commit'][:12], s['blob'][:12], s['sha256'], tex_escape(status))


EPUB_CSS = """body { font-family: serif; line-height: 1.5; color: #070A12; }
h1 { color: #00852C; text-align: center; border-bottom: 2px solid #2F6BFF; padding-bottom: .3em; }
h2 { color: #24118F; } h3, h4 { color: #070A12; }
blockquote.provenance, .provenance { font-size: .8em; color: #3a4256; border-left: 3px solid #00852C; padding-left: .6em; }
.gap { color: #B00020; font-weight: bold; }
code, pre { font-family: monospace; font-size: .85em; }
"""

def build_epub(spec, out_path):
    import tempfile
    tmp = tempfile.mkdtemp(prefix='aetherion-epub-')
    chunks = []
    for part in spec['parts']:
        chunks.append('# Part %s: %s\n' % (part['n'], part['title']))
        if part.get('gap') and not part['sources']:
            chunks.append('**Coverage gap.** %s\n' % part['gap'])
        for s in part['sources']:
            md = subprocess.check_output(['pandoc', os.path.join(ROOT, s['file']), '--from=gfm+tex_math_dollars-raw_html', '--to=markdown-raw_html-raw_attribute', '--shift-heading-level-by=2', '--wrap=preserve'] + link_args(s)).decode('utf-8')
            chunks.append('## %s\n\n> **Source.** AIFreedomTrustFederation/%s, %s, branch %s, commit %s, SHA-256 %s. Status: %s. Text reproduced verbatim.\n\n%s\n' % (
                s['editorialTitle'], s['repo'], s['path'], s.get('branch', 'main'), s['commit'][:12], s['sha256'], s['status'], md))
        if part.get('gap') and part['sources']:
            chunks.append('**Coverage note.** %s\n' % part['gap'])
    e = spec['encyclopedia']
    md = subprocess.check_output(['pandoc', os.path.join(ROOT, e['file']), '--from=gfm', '--to=markdown-raw_html', '--shift-heading-level-by=1', '--wrap=preserve'] + link_args(e)).decode('utf-8')
    chunks.append('# Appendix: Illustrated Encyclopedia (Seed Edition)\n\n**Coverage gap.** No dedicated encyclopedia manuscript was found; this appendix reproduces the recovered Federation Library Glossary (booksmith-ai library/glossary.md, commit %s) verbatim.\n\n%s\n' % (e['commit'][:12], md))
    for k, f in spec['figures'].items():
        chunks.append('![%s. Recovered original from %s/%s at commit %s; conceptual illustration; rights pending verification.](%s)\n' % (f['caption'], f['repo'], f['path'], f['commit'][:12], os.path.join(ROOT, f['asset'])))
    src = os.path.join(tmp, 'aetherion.md'); open(src, 'w', encoding='utf-8').write('\n\n'.join(chunks))
    css = os.path.join(tmp, 'press.css'); open(css, 'w').write(EPUB_CSS)
    meta = os.path.join(tmp, 'meta.yaml')
    open(meta, 'w', encoding='utf-8').write('---\ntitle: "Aetherion: The Internet of Living Relationships"\nsubtitle: "Second Genesis Edition. Collected research proof, not released."\ncreator:\n- role: aut\n  text: AI Freedom Trust Federation\npublisher: "Infinitarian Press (claimed mark)"\nlang: en\ndate: 2026-12\nidentifier:\n- scheme: URN\n  text: urn:uuid:f42ca2aa-48d2-430e-ac4a-33a427ba39ab\nrights: "Copyright holder pending verification. No ISBN assigned. ISBNative identifier pending allocation."\n---\n')
    subprocess.check_call(['pandoc', meta, src, '--from=markdown', '--to=epub3', '--toc', '--toc-depth=2', '--split-level=2', '--css=' + css,
        '--epub-cover-image=' + os.path.join(BOOK, 'assets', 'infinitarian-emblem.png'), '--resource-path=' + ROOT, '-o', out_path])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--verify-only', action='store_true')
    ap.add_argument('--founding-transcript')
    ap.add_argument('--epub')
    a = ap.parse_args()
    spec = json.load(open(os.path.join(BOOK, 'parts.json'), encoding='utf-8'))
    errs = verify(spec)
    if errs:
        print('\n'.join(errs), file=sys.stderr); sys.exit(1)
    print('verified %d sources, %d figures' % (sum(len(p['sources']) for p in spec['parts']) + 1, len(spec['figures'])))
    if a.verify_only:
        return
    os.makedirs(GEN, exist_ok=True)
    body = []
    manifest = {'schema': 'aift.booksmith.source-manifest.v1', 'edition': 'Second Genesis Edition, collected research proof', 'sources': [], 'figures': spec['figures'], 'identity': spec['identity'], 'gaps': []}
    for part in spec['parts']:
        n = part['n']
        body.append('\\colorlet{partaccent}{ls-%s}\n\\part{%s}\n' % (part['color'], tex_escape(part['title'])))
        if n == 'I' and a.founding_transcript:
            body.append('\\input{local/founding-transcript.tex}\n')
        elif part.get('gap') and not part['sources']:
            body.append('\\chapter*{%s}\\addcontentsline{toc}{chapter}{Coverage gap}\n\\begin{gapnotice}%s\\end{gapnotice}\n' % (tex_escape(part['title']), tex_escape(part['gap'])))
        for key in part.get('figures', []):
            body.append(figure_tex(spec, key))
        for i, s in enumerate(part['sources'], 1):
            prefix = 'p%s-%d' % (n.lower(), i)
            fn = '%s.tex' % prefix
            tex = pandoc_tex(os.path.join(ROOT, s['file']), prefix, s)
            open(os.path.join(GEN, fn), 'w', encoding='utf-8').write(tex)
            body.append('\\chapter{%s}\n%s\\input{generated/%s}\n' % (tex_escape(s['editorialTitle']), provenance_tex(s), fn))
            manifest['sources'].append(dict(s, part=n, generated='books/aetherion-collected-edition/manuscript/generated/' + fn))
        if part.get('gap') and part['sources']:
            body.append('\\begin{gapnotice}%s\\end{gapnotice}\n' % tex_escape(part['gap']))
        if part.get('gap'):
            manifest['gaps'].append({'part': n, 'note': part['gap']})
    open(os.path.join(GEN, 'parts.tex'), 'w', encoding='utf-8').write('\n'.join(body))
    e = spec['encyclopedia']
    enc = pandoc_tex(os.path.join(ROOT, e['file']), 'enc', e)
    open(os.path.join(GEN, 'encyclopedia.tex'), 'w', encoding='utf-8').write(provenance_tex(e) + enc)
    manifest['encyclopedia'] = e
    manifest['generator'] = {'pandoc': subprocess.check_output(['pandoc', '--version']).decode().splitlines()[0]}
    json.dump(manifest, open(os.path.join(BOOK, 'source-manifest.json'), 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
    print('generated', len(manifest['sources']), 'chapters')
    if a.epub:
        build_epub(spec, a.epub)
        print('epub', a.epub)

if __name__ == '__main__':
    main()
