-- Publication-safe text filter.
--
-- The Forge tool-execution record contains pictographic status glyphs that the
-- 6x9 edition's DejaVu fonts do not carry. XeTeX treats an unavailable glyph
-- as a build failure. Replace pictographs with stable ASCII labels for the
-- PDF/EPUB/HTML manifestations. The canonical source file is unchanged; this
-- is an explicit, reversible typesetting transformation recorded in the build.
local replacements = {
  ['🛠'] = '[tool]',
  ['✅'] = '[ok]',
  ['❌'] = '[fail]',
  ['⬜'] = '[todo]',
  ['📜'] = '[document]',
  ['🧾'] = '[receipt]',
  ['🟡'] = '[pending]',
  ['️'] = '',  -- variation selector-16
  ['‍'] = '',  -- zero-width joiner
}

local function fix(s)
  for k, v in pairs(replacements) do
    s = s:gsub(k, v)
  end
  return s
end

function Text(el)
  el.text = fix(el.text)
  return el
end

function Code(el)
  el.text = fix(el.text)
  return el
end

function CodeBlock(el)
  el.text = fix(el.text)
  return el
end