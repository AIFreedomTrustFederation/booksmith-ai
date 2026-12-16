-- Adds \index entries (LaTeX output only) for curated encyclopedia terms found in a paragraph.
-- Terms file: one "match<TAB>index-key" per line, from AETHERION_INDEX_TERMS. Text is never altered.
-- The index command is inserted directly after the matched term (not at the end of the paragraph),
-- so a paragraph or table row that breaks across pages records the page where the term is printed.
-- Figures are skipped. Each term is indexed at most MAX times per document run.
local terms = {}
local MAX = 40
local path = os.getenv('AETHERION_INDEX_TERMS')
if path then
  for line in io.lines(path) do
    local t, k = line:match('^(.-)\t(.*)$')
    if t and #t > 0 then table.insert(terms, { pat = '[^%w]' .. t:gsub('[%^%$%(%)%%%.%[%]%*%+%-%?]', '%%%0') .. '[^%w]', key = k }) end
  end
end
local used = {}
-- flatten inlines to a text string, remembering for each character position the top-level inline index
local function flatten(inlines)
  local parts = { ' ' }
  local owner = { 0 }
  local len = 1
  for i, il in ipairs(inlines) do
    local s = pandoc.utils.stringify(il)
    if il.t == 'Space' or il.t == 'SoftBreak' or il.t == 'LineBreak' then s = ' ' end
    for c = 1, #s do
      len = len + 1
      parts[len] = s:sub(c, c)
      owner[len] = i
    end
  end
  len = len + 1; parts[len] = ' '; owner[len] = #inlines
  return table.concat(parts), owner
end
local function scan(el)
  if #terms == 0 then return nil end
  local txt, owner = flatten(el.content)
  local inserts = {}
  for _, tk in ipairs(terms) do
    if (used[tk.key] or 0) < MAX then
      local _, e = txt:find(tk.pat)
      if e then
        -- e is the trailing boundary character; the term ends at e-1
        local pos = owner[e - 1] or #el.content
        inserts[pos] = inserts[pos] or {}
        table.insert(inserts[pos], tk.key)
        used[tk.key] = (used[tk.key] or 0) + 1
      end
    end
  end
  local any = false
  local out = pandoc.List({})
  for i, il in ipairs(el.content) do
    out:insert(il)
    if inserts[i] then
      for _, k in ipairs(inserts[i]) do out:insert(pandoc.RawInline('latex', '\\index{' .. k .. '}')) end
      any = true
    end
  end
  if any then el.content = out; return el end
end
return { { traverse = 'topdown', Figure = function(el) return el, false end, Para = scan, Plain = scan } }
