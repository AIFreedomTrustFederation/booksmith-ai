-- Resolve repository-relative links in admitted sources against their original
-- repository at the recorded commit, so the collected edition never carries
-- dangling relative links. Link text is left unchanged.
local base = nil
function Meta(m)
  if m['source-base'] then base = pandoc.utils.stringify(m['source-base']) end
end
local function resolve(t)
  if base == nil or t == '' then return t end
  if t:match('^%a[%w+.-]*:') or t:sub(1, 1) == '#' then return t end
  local path, frag = t:match('^([^#]*)(#?.*)$')
  local parts = {}
  for seg in (base .. '/' .. path):gmatch('[^/]+') do
    if seg == '..' then table.remove(parts) elseif seg ~= '.' then table.insert(parts, seg) end
  end
  return 'https://github.com/AIFreedomTrustFederation/' .. table.concat(parts, '/') .. frag
end
function Link(l) l.target = resolve(l.target); return l end
-- Remote Federation illustration URLs are mapped to the byte-identical recovered assets
-- recorded in parts.json (AETHERION_FIGURE_DIR), so builds never fetch from the network.
local figdir = os.getenv('AETHERION_FIGURE_DIR')
function Image(img)
  local name = img.src:match('^https://raw%.githubusercontent%.com/AIFreedomTrustFederation/AI%-Freedom%-Trust/[^/]+/docs/images/aetherion/([%w%-]+%.png)$')
  if figdir and name then
    local p = figdir .. '/' .. name
    local f = io.open(p, 'rb')
    if f then f:close(); img.src = os.getenv('AETHERION_FIGURE_REF') and (os.getenv('AETHERION_FIGURE_REF') .. '/' .. name) or p; img.attributes.width = '100%' end
  end
  return img
end
return { { Meta = Meta }, { Link = Link, Image = Image } }
