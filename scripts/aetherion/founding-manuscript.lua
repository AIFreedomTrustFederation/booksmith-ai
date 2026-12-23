-- Founding manuscript (Part I): original-page anchors and short running heads.
--
-- manuscript/founding/part-i.md marks where each page of the original PDF begins, as an
-- empty span []{.origpage page="N"} inside the text or as the attribute origpage="N" on a
-- heading. This filter turns both into invisible anchors named founding-p<N>: in LaTeX a
-- hypertarget (a PDF named destination), in HTML and EPUB an empty span with that id.
-- The anchors let a citation of the original PDF page resolve to the typeset text without
-- printing page markers in the reading text.
local function marker(n)
  if FORMAT:match('latex') then
    return pandoc.RawInline('latex', '\\origpage{' .. n .. '}')
  end
  return pandoc.Span({ pandoc.Str('[orig. p. ' .. n .. ']') },
    pandoc.Attr('founding-p' .. n, { 'origpage' }, { title = 'Start of page ' .. n .. ' of the original PDF' }))
end

local function Span(el)
  if el.classes:includes('origpage') and el.attributes.page then
    return marker(el.attributes.page)
  end
end

local function first_inlines(b)
  if b.t == 'Para' or b.t == 'Plain' then return b.content end
  if (b.t == 'BulletList' or b.t == 'OrderedList') and #b.content > 0 and #b.content[1] > 0 then
    return first_inlines(b.content[1][1])
  end
  return nil
end

-- A heading's page anchor goes at the start of the first paragraph after it, never into
-- the heading itself (it would reach the table of contents and the running head) and never
-- as a separate block (it could allow a page break between heading and text).
local function Blocks(blocks)
  local pending = nil
  for _, b in ipairs(blocks) do
    if b.t == 'Header' and b.attributes.origpage then
      pending = b.attributes.origpage
      b.attributes.origpage = nil
    elseif pending then
      local inl = first_inlines(b)
      if inl then
        inl:insert(1, marker(pending))
        pending = nil
      end
    end
  end
  return blocks
end

-- Chapter titles of the founding manuscript are long; the running head carries a short
-- form ("The Founding Manuscript, Chapter 3", or "The Founding Manuscript" for the opening title chapter).
local seen_chapter = false
local function short_head(text)
  local n = text:match('^Chapter (%d+)')
  if n then return 'The Founding Manuscript, Chapter ' .. n end
  if not seen_chapter then return 'The Founding Manuscript' end
  if #text <= 48 then return nil end
  return text:sub(1, 45):gsub('%s+%S*$', '') .. '…'
end

-- The labels founding-text-start (after the manuscript's opening title) and founding-text-end
-- (after its last line) let scripts/aetherion/compare_part1.py find the typeset pages and compare
-- them with the original PDF.
local function chapter_marks(blocks)
  if not FORMAT:match('latex') then return blocks end
  local out = pandoc.Blocks({})
  local started = false
  for _, b in ipairs(blocks) do
    out:insert(b)
    if b.t == 'Header' and b.level == 1 then
      local short = short_head(pandoc.utils.stringify(b.content))
      seen_chapter = true
      if short then
        out:insert(pandoc.RawBlock('latex', '\\chaptermark{' .. short:gsub('[\\{}#$%%&_~^]', '') .. '}'))
      end
      if not started then
        out:insert(pandoc.RawBlock('latex', '\\label{founding-text-start}'))
        started = true
      end
    end
  end
  out:insert(pandoc.RawBlock('latex', '\\label{founding-text-end}'))
  return out
end

return { { Span = Span }, { Blocks = Blocks }, { Pandoc = function(doc) doc.blocks = chapter_marks(doc.blocks); return doc end } }
