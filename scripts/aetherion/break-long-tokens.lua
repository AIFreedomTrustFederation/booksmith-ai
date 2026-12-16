-- Break long unbreakable tokens in prose, table cells and inline code.
--
-- Hashes, URLs, paths and long identifiers can exceed the 6x9 text block even when
-- every table column is width-constrained. seqsplit provides break points
-- without changing the canonical source. Ordinary words, including hyphenated
-- compounds, are left to TeX's own hyphenation, so they are never split at an
-- arbitrary letter without a hyphen. Code blocks are deliberately not touched:
-- their layout is controlled by the code wrapper.
local function is_long_token(s)
  if #s < 8 then return false end
  if s:match('%s') then return false end
  local core = s:gsub('[.,:;)]+$', '')
  if core:match('^[%w_%-%=%+./:]+$') == nil then return false end
  -- Plain words (letters with optional hyphens) are hyphenated by TeX.
  if core:match('^[%a%-]+$') and #core < 30 then return false end
  return true
end

local function tex_escape(s)
  return (s:gsub('([\\{}%#$%&_~^])', '\\%1'))
end

function Str(el)
  if is_long_token(el.text) then
    return pandoc.RawInline('tex', '\\seqsplit{' .. tex_escape(el.text) .. '}')
  end
  -- Hyphenated compounds (AI-Freedom-Trust, booksmith-ai): TeX does not hyphenate a word
  -- that already contains a hyphen; zero-width glue after each hyphen lets it hyphenate
  -- each component. The characters are unchanged.
  if #el.text >= 12 and el.text:match('^[%a]+%-[%a%-]*[%a][.,:;)]*$') then
    return pandoc.RawInline('tex', tex_escape(el.text):gsub('%-', '-\\hspace{0pt}'))
  end
  return nil
end

-- Inline code: long spans (hashes, paths, file names) get a break opportunity after
-- every character. Each character is escaped individually, so the text is unchanged.
local code_char = {
  ['\\'] = '\\textbackslash{}', ['{'] = '\\{', ['}'] = '\\}', ['#'] = '\\#', ['$'] = '\\$',
  ['%'] = '\\%', ['&'] = '\\&', ['_'] = '\\_', ['~'] = '\\textasciitilde{}', ['^'] = '\\textasciicircum{}',
  ["'"] = '\\textquotesingle{}', ['"'] = '\\textquotedbl{}', ['`'] = '\\textasciigrave{}',
  ['<'] = '\\textless{}', ['>'] = '\\textgreater{}', ['|'] = '\\textbar{}', ['-'] = '-{}', [' '] = '\\ ',
}
local function code_inline(el, min)
  if #el.text < min then return nil end
  local out = {}
  for _, cp in utf8.codes(el.text) do
    local ch = utf8.char(cp)
    table.insert(out, (code_char[ch] or ch) .. '\\allowbreak{}')
  end
  return pandoc.RawInline('tex', '\\texttt{' .. table.concat(out) .. '}')
end
function Code(el) return code_inline(el, 16) end

-- Table cells: TeX does not hyphenate the first word of a paragraph, and in a narrow
-- column most words are first on their line. A zero-width glue before each word lets
-- TeX hyphenate it normally.
local function cell_str(el)
  if is_long_token(el.text) then return Str(el) end
  if #el.text >= 6 and el.text:match('^[%a][%a%-]*[.,:;)]*$') then
    -- Coined compounds that hyphenation patterns do not know (DreamWeaver, Whiteshift):
    -- offer a hyphen at an internal capital and before -shift.
    -- Order matters: real hyphens first, then the discretionary hyphens (\\-) for coined words.
    local t = tex_escape(el.text):gsub('%-(%a)', '\\nobreak\\hspace{0pt}-\\hspace{0pt}%1')
    -- \\nobreak\\hspace{0pt} after a discretionary hyphen lets TeX hyphenate the next part too.
    t = t:gsub('(%l)(%u)', '%1\\-\\nobreak\\hspace{0pt}%2'):gsub('(%a)(shift)', '%1\\-\\nobreak\\hspace{0pt}%2')
    return pandoc.RawInline('tex', '\\hspace{0pt}' .. t)
  end
  return nil
end
function Table(t)
  return t:walk({ Str = cell_str, Code = function(el) return code_inline(el, 8) end }), false
end

-- Skip headings: seqsplit is fragile inside sectioning commands and PDF bookmarks.
return { { traverse = 'topdown', Header = function(el) return el, false end, Table = Table, Str = Str, Code = Code } }
