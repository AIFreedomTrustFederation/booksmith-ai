-- Adds \index entries (LaTeX output only) for curated encyclopedia terms found in a paragraph.
-- Terms file: one "match<TAB>index-key" per line, from AETHERION_INDEX_TERMS. Text is never altered;
-- index commands are appended after the paragraph content. Figures are skipped. Each term is
-- indexed at most MAX times per document run so that very common words stay useful.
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
local function scan(el)
  if #terms == 0 then return nil end
  local txt = ' ' .. pandoc.utils.stringify(el) .. ' '
  local changed = false
  for _, tk in ipairs(terms) do
    if (used[tk.key] or 0) < MAX and txt:find(tk.pat) then
      el.content:insert(pandoc.RawInline('latex', '\\index{' .. tk.key .. '}'))
      used[tk.key] = (used[tk.key] or 0) + 1
      changed = true
    end
  end
  if changed then return el end
end
return { { traverse = 'topdown', Figure = function(el) return el, false end, Para = scan, Plain = scan } }
