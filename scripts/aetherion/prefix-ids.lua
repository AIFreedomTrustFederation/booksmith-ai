-- Give every identifier in one source a per-source prefix, so LaTeX labels and PDF
-- destinations are unique across the collected edition. pandoc's --id-prefix applies to
-- HTML-family writers only; without this, headings such as "Abstract" or "Aetherion"
-- that occur in several sources produce multiply defined labels.
-- The prefix comes from the metadata field aetherion-id-prefix.
local prefix = nil

local function set_prefix(meta)
  if meta['aetherion-id-prefix'] then
    prefix = pandoc.utils.stringify(meta['aetherion-id-prefix']) .. '-'
  end
end

local function ident(el)
  if prefix and el.identifier and el.identifier ~= '' and el.identifier:sub(1, #prefix) ~= prefix then
    el.identifier = prefix .. el.identifier
    return el
  end
end

local function link(el)
  if prefix and el.target:sub(1, 1) == '#' and #el.target > 1 and el.target:sub(2, #prefix + 1) ~= prefix then
    el.target = '#' .. prefix .. el.target:sub(2)
    return el
  end
end

return {
  { Meta = set_prefix },
  { Header = ident, Div = ident, Span = ident, CodeBlock = ident, Figure = ident, Table = ident, Image = ident, Link = link },
}
