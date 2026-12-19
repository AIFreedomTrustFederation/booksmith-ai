-- Break long unbreakable tokens in prose, table cells and inline code.
--
-- Hashes, URLs, paths and long identifiers can exceed the 6x9 text block even when
-- every table column is width-constrained. seqsplit provides break points without
-- changing the canonical source. Code blocks are deliberately not touched: their
-- layout is controlled by the fvextra Verbatim wrapper.
--
-- Ordinary words are NOT split. seqsplit puts stretchable glue between letters, so
-- applying it to words letter-spaces them on loose lines ("r e b u i l d") and lets a
-- word break with no hyphen ("reconstructe d"). Words, including hyphenated compounds,
-- are left to TeX hyphenation. Only tokens that hyphenation cannot break are split:
-- tokens of 16 or more characters that contain a digit, path or URL punctuation, an
-- underscore or an equals sign, and long CamelCase identifiers such as
-- AIFreedomTrustFederation. They break after their separators first (prose_token).
local MIN_PROSE = 16
local MIN_CODE = 20

local function core_of(s)
  return (s:gsub('^[%(%[%{"\'`]+', ''):gsub('[%.,;:!%?%)%]%}"\'`]+$', ''))
end

local function is_word(core)
  return core:match("^[%a][%a'%-]*$") ~= nil
end

local function camel_identifier(core)
  if core:find('%-') then return false end
  local _, caps = core:sub(2):gsub('%u', '')
  return caps >= 2
end

local function needs_split(s, min)
  if #s < min or s:match('%s') then return false end
  -- ASCII only: words with accented or non-Latin letters are always prose.
  if s:match('[\128-\255]') then return false end
  local core = core_of(s)
  if #core < min then return false end
  if is_word(core) then return camel_identifier(core) end
  return true
end

local ESC = {
  ['\\'] = '\\textbackslash{}', ['{'] = '\\{', ['}'] = '\\}', ['#'] = '\\#', ['$'] = '\\$',
  ['%'] = '\\%', ['&'] = '\\&', ['_'] = '\\_', ['~'] = '\\textasciitilde{}', ['^'] = '\\textasciicircum{}',
}

local function tex_escape(s)
  return (s:gsub('[\\{}#$%%&_~^]', ESC))
end

-- A prose token that needs splitting breaks after its separators (/ _ . - =), so paths and
-- repository names wrap at a logical point (AIFT-Genesis/ | civilization/ | TREE_OF_LIFE.md);
-- only separator-free runs of MIN_PROSE or more characters (hashes, AIFreedomTrustFederation)
-- get seqsplit. table-widths.lua counts the remaining runs as unbreakable.
local function prose_token(w)
  local out = {}
  for seg, sep in w:gmatch('([^/_%.%-=]*)([/_%.%-=]?)') do
    if seg == '' and sep == '' then break end
    if #seg >= MIN_PROSE then
      out[#out + 1] = '\\seqsplit{' .. tex_escape(seg) .. '}'
    else
      out[#out + 1] = tex_escape(seg)
    end
    if sep ~= '' then out[#out + 1] = tex_escape(sep) .. '\\allowbreak{}' end
  end
  -- no break at the end, or between consecutive separators (https://, __)
  local res = table.concat(out):gsub('\\allowbreak{}$', '')
  res = res:gsub('\\allowbreak{}([/%.%-=])', '%1'):gsub('\\allowbreak{}(\\_)', '%1')
  return res
end

local function Str(el)
  if needs_split(el.text, MIN_PROSE) then
    return pandoc.RawInline('tex', prose_token(el.text))
  end
  return nil
end

-- Inline code: break identifiers and paths after their separators (. / _ : - =), so
-- state.discovered or ops/cortex/serve.py can wrap at a logical point; separator-free runs
-- of MIN_CODE or more characters (hashes) get seqsplit. Short code is left alone.
local MIN_CODE_BREAK = 10

local function code_word(w)
  if w:match('[\128-\255]') or #w < MIN_CODE_BREAK then return tex_escape(w), false end
  local out, changed = {}, false
  for seg, sep in w:gmatch('([^%./_:%-=]*)([%./_:%-=]?)') do
    if seg == '' and sep == '' then break end
    if #seg >= MIN_CODE then
      out[#out + 1] = '\\seqsplit{' .. tex_escape(seg) .. '}'; changed = true
    else
      out[#out + 1] = tex_escape(seg)
    end
    if sep ~= '' then
      out[#out + 1] = tex_escape(sep) .. '\\allowbreak{}'; changed = true
    end
  end
  -- no break after a trailing separator
  local res = table.concat(out):gsub('\\allowbreak{}$', '')
  return res, changed
end

local function Code(el)
  local parts, any = {}, false
  for sp, w in el.text:gmatch('(%s*)(%S+)') do
    local t, changed = code_word(w)
    parts[#parts + 1] = (sp ~= '' and '\\ ' or '') .. t
    any = any or changed
  end
  if not any then return nil end
  return pandoc.RawInline('tex', '\\texttt{' .. table.concat(parts) .. '}')
end

if FORMAT ~= 'latex' then
  return {}
end

-- Skip headings: seqsplit is fragile inside sectioning commands and PDF bookmarks.
return { { traverse = 'topdown', Header = function(el) return el, false end, Str = Str, Code = Code } }
