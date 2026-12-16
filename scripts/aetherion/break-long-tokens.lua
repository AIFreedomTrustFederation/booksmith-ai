-- Break long unbreakable tokens in prose/table cells.
--
-- Hashes, URLs and long identifiers can exceed the 6x9 text block even when
-- every table column is width-constrained. seqsplit provides break points
-- without changing the canonical source. Code blocks are deliberately not
-- touched: their layout is controlled by the code wrapper.
local function is_long_token(s)
  if #s < 12 then return false end
  if s:match('%s') then return false end
  return s:match('^[%w_%-%=%+./:]+$') ~= nil
end

local function tex_escape(s)
  return (s:gsub('([\\{}%#$%&_~^])', '\\%1'))
end

function Str(el)
  if is_long_token(el.text) then
    return pandoc.RawInline('tex', '\\seqsplit{' .. tex_escape(el.text) .. '}')
  end
  return nil
end

-- Skip headings: seqsplit is fragile inside sectioning commands and PDF bookmarks.
return { { traverse = 'topdown', Header = function(el) return el, false end, Str = Str } }
