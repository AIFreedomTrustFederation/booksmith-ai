"""Unit tests for the tagged-PDF checks in scripts/publishing/page-diagnostics.py.

Each test writes a small PDF by hand (catalog, structure tree, ParentTree, one image
XObject) and checks what pdf_a11y() reports. Needs PyMuPDF.
Run: python3 -m unittest discover -s tests -p 'test_page_diagnostics*.py' -v
"""
import importlib.util
import os
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = importlib.util.spec_from_file_location('page_diagnostics', os.path.join(ROOT, 'scripts', 'publishing', 'page-diagnostics.py'))
pd = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pd)

IMAGE = b'<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\xff\nendstream'


def stream(data):
    return b'<< /Length %d >>\nstream\n' % len(data) + data + b'\nendstream'


def write_pdf(objects):
    """objects: {number: body bytes}; object 1 is the catalog. Returns a file path."""
    out = bytearray(b'%PDF-1.7\n')
    offsets = {}
    for num in sorted(objects):
        offsets[num] = len(out)
        out += b'%d 0 obj\n' % num + objects[num] + b'\nendobj\n'
    xref = len(out)
    size = max(objects) + 1
    out += b'xref\n0 %d\n0000000000 65535 f \n' % size
    for num in range(1, size):
        out += (b'%010d 00000 n \n' % offsets[num]) if num in offsets else b'0000000000 65535 f \n'
    out += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (size, xref)
    fd, path = tempfile.mkstemp(suffix='.pdf')
    with os.fdopen(fd, 'wb') as f:
        f.write(bytes(out))
    return path


def tagged_pdf(content, figure=b'/Alt (A grey dot)', parent_entry=b'[7 0 R]', extra_pages=()):
    """One page drawing /Im1 per `content`; the Figure element 7 owns MCID 0."""
    kids = [b'3 0 R'] + [b'%d 0 R' % (20 + i) for i in range(len(extra_pages))]
    objs = {
        1: b'<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 5 0 R /MarkInfo << /Marked true >> /Lang (en-US) >>',
        2: b'<< /Type /Pages /Kids [' + b' '.join(kids) + b'] /Count %d >>' % len(kids),
        3: b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 6 0 R /StructParents 0 >>',
        4: IMAGE,
        5: b'<< /Type /StructTreeRoot /K [7 0 R] /ParentTree 8 0 R >>',
        6: stream(content),
        7: b'<< /Type /StructElem /S /Figure /P 5 0 R /Pg 3 0 R /K 0 ' + figure + b' >>',
        8: b'<< /Nums [0 ' + parent_entry + b'] >>',
    }
    for i, (sp, data) in enumerate(extra_pages):
        objs[20 + i] = b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents %d 0 R /StructParents %d >>' % (40 + i, sp)
        objs[40 + i] = stream(data)
    return write_pdf(objs)


FIGURE = b'/Figure << /MCID 0 >> BDC q 100 0 0 100 50 50 cm /Im1 Do Q EMC'


class TaggedGraphicsTest(unittest.TestCase):
    def run_a11y(self, path):
        try:
            return pd.pdf_a11y(path)
        finally:
            os.unlink(path)

    def test_figure_with_alt_is_covered(self):
        r = self.run_a11y(tagged_pdf(FIGURE))
        self.assertTrue(r['tagged'])
        self.assertTrue(r['marked'])
        self.assertEqual((r['graphicsDrawn'], r['graphicsWithAlt'], r['graphicsWithoutAlt']), (1, 1, 0))
        self.assertEqual(r['figureElementsWithoutAlt'], 0)
        self.assertEqual(r['parentTreeMismatches'], 0)
        self.assertEqual(r['imagesWithoutAlt'], 0)

    def test_figure_without_alt_counts_twice(self):
        r = self.run_a11y(tagged_pdf(FIGURE, figure=b''))
        self.assertEqual(r['graphicsWithoutAlt'], 1)
        self.assertEqual(r['figureElementsWithoutAlt'], 1)
        self.assertEqual(r['imagesWithoutAlt'], 2)
        self.assertEqual(r['graphics'], [{'page': 1, 'xobject': 'Im1', 'status': 'missing'}])

    def test_actual_text_counts_as_alternative(self):
        r = self.run_a11y(tagged_pdf(FIGURE, figure=b'/ActualText (dot)'))
        self.assertEqual(r['imagesWithoutAlt'], 0)

    def test_untagged_draw_is_missing_and_artifact_is_not(self):
        content = FIGURE + b'\nq 10 0 0 10 0 0 cm /Im1 Do Q\n/Artifact BMC q 10 0 0 10 0 0 cm /Im1 Do Q EMC'
        r = self.run_a11y(tagged_pdf(content))
        self.assertEqual((r['graphicsDrawn'], r['graphicsWithAlt'], r['graphicsAsArtifact'], r['graphicsWithoutAlt']), (3, 1, 1, 1))

    def test_do_inside_a_string_is_not_a_draw(self):
        content = FIGURE + b'\nBT (not drawn: /Im1 Do \\) still a string) Tj ET'
        r = self.run_a11y(tagged_pdf(content))
        self.assertEqual(r['graphicsDrawn'], 1)

    def test_parent_tree_collision_is_reported(self):
        # The page's key maps to a structure element (as a link annotation's would), not to
        # an array of marked-content parents: the page's content is not tied to the tree.
        r = self.run_a11y(tagged_pdf(FIGURE, parent_entry=b'7 0 R'))
        self.assertEqual(r['parentTreeMismatches'], 1)
        self.assertEqual(r['pagesWithParentTreeMismatch'], [1])
        self.assertEqual(r['graphicsWithoutAlt'], 1)

    def test_page_without_marked_content_needs_no_entry(self):
        r = self.run_a11y(tagged_pdf(FIGURE, extra_pages=[(1, b'q Q')]))
        self.assertEqual(r['parentTreeMismatches'], 0)

    def test_page_with_marked_content_but_no_entry_is_reported(self):
        r = self.run_a11y(tagged_pdf(FIGURE, extra_pages=[(1, b'/P << /MCID 0 >> BDC EMC')]))
        self.assertEqual(r['pagesWithParentTreeMismatch'], [2])

    def test_untagged_pdf_counts_every_image(self):
        objs = {
            1: b'<< /Type /Catalog /Pages 2 0 R >>',
            2: b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            3: b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',
            4: IMAGE,
            5: stream(b'q 100 0 0 100 50 50 cm /Im1 Do Q'),
        }
        r = self.run_a11y(write_pdf(objs))
        self.assertFalse(r['tagged'])
        self.assertEqual(r['imagesWithoutAlt'], 1)


class VisibleGlyphTest(unittest.TestCase):
    def test_trailing_space_glyph_is_not_measured(self):
        import pymupdf
        doc = pymupdf.open()
        page = doc.new_page(width=200, height=200)
        page.insert_text((20, 100), 'word   ', fontname='helv', fontsize=12)
        whole = [s['bbox'][2] for b in page.get_text('dict')['blocks'] for l in b['lines'] for s in l['spans']]
        visible = [s['bbox'][2] for _, ss in pd.spans(page) for s in ss]
        self.assertEqual(len(visible), 1)
        self.assertLess(visible[0] + 5, max(whole))


if __name__ == '__main__':
    unittest.main()
