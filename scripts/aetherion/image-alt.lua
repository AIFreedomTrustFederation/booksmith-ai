-- LaTeX only: give every image its Markdown description as alternative text. pandoc's
-- LaTeX writer drops the description; tagged builds (tagged-support.tex) write it to the
-- PDF structure tree as /Alt. graphicx ignores the alt key in untagged builds.
if FORMAT ~= 'latex' then
  return {}
end

local ESC = {
  ['\\'] = '\\textbackslash{}', ['{'] = '\\{', ['}'] = '\\}', ['#'] = '\\#', ['$'] = '\\$',
  ['%'] = '\\%', ['&'] = '\\&', ['_'] = '\\_', ['~'] = '\\textasciitilde{}', ['^'] = '\\textasciicircum{}',
}

function Image(el)
  local alt = pandoc.utils.stringify(el.caption)
  if alt == '' then return nil end
  alt = alt:gsub('[\\{}#$%%&_~^]', ESC)
  return { pandoc.RawInline('latex', '{\\setkeys{Gin}{alt={' .. alt .. '}}'), el, pandoc.RawInline('latex', '}') }
end
