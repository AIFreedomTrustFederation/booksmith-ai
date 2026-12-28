-- LaTeX output only: give every table column a relative width so that pandoc emits
-- wrapping p{} columns. Without widths pandoc uses l columns, and wide tables run
-- past the right margin of the 6 x 9 in page, clipping their text (and hiding
-- indexed terms that sit in the clipped cells). Cell text is not altered.
local function textlen(blocks)
  return #pandoc.utils.stringify(blocks)
end

-- Longest unbreakable piece of a cell, in characters. TeX hyphenates ordinary words, so
-- they count as at most 7 characters; CamelCase names (DreamWeaver) and words with digits
-- (Monolithic0de) cannot be hyphenated and count in full. Hyphenated compounds count by
-- segment. Tokens that break-long-tokens.lua splits (16+ ASCII characters, not a plain word,
-- or a long CamelCase identifier) break only after / _ . - =: their runs under 16
-- characters count in full, longer runs get seqsplit and do not count.
local MIN_PROSE = 16

local function core_of(s)
  return (s:gsub('^[%(%[%{"\'`]+', ''):gsub('[%.,;:!%?%)%]%}"\'`]+$', ''))
end

local function split_token(s)
  if #s < MIN_PROSE or s:match('%s') or s:match('[\128-\255]') then return false end
  local core = core_of(s)
  if #core < MIN_PROSE then return false end
  if core:match("^[%a][%a'%-]*$") then
    if core:find('%-') then return false end
    local _, caps = core:sub(2):gsub('%u', '')
    return caps >= 2
  end
  return true
end

local function longest_word(blocks)
  local best = 0
  pandoc.walk_block(pandoc.Div(blocks), {
    Str = function(el)
      if split_token(el.text) then
        for seg in core_of(el.text):gmatch('[^/_%.%-=]+') do
          local n = #seg < MIN_PROSE and #seg or 0
          if n > best then best = n end
        end
        return
      end
      for seg in el.text:gsub('[%p]+$', ''):gsub('^[%p]+', ''):gmatch('[^%-/]+') do
        local n = 0
        if seg:match('^%a+$') then
          n = seg:sub(2):match('%u') and #seg or math.min(#seg, 7)
        elseif seg:match('^[%w]+$') and seg:match('%a') then
          n = #seg
        end
        if n > best then best = n end
      end
    end,
    -- inline code breaks only after . / _ : - = (break-long-tokens.lua); a monospaced
    -- character is about 0.86 of an average text character
    Code = function(el)
      for seg in el.text:gmatch('[^%./_:%-=%s]+') do
        local n = math.ceil(math.min(#seg, 19) * 0.86)
        if n > best then best = n end
      end
    end,
  })
  return math.min(best, 16)
end

function Table(tbl)
  local ncol = #tbl.colspecs
  if ncol == 0 then return nil end
  local weights, words = {}, {}
  for i = 1, ncol do weights[i] = 1; words[i] = 0 end
  local rows = {}
  for _, r in ipairs(tbl.head.rows) do table.insert(rows, r) end
  for _, body in ipairs(tbl.bodies) do
    for _, r in ipairs(body.head) do table.insert(rows, r) end
    for _, r in ipairs(body.body) do table.insert(rows, r) end
  end
  for _, r in ipairs(tbl.foot.rows) do table.insert(rows, r) end
  for _, r in ipairs(rows) do
    for i, cell in ipairs(r.cells) do
      if i <= ncol and (cell.col_span or 1) == 1 then
        -- long cells count less than linearly so that one long cell does not starve others
        local l = math.sqrt(textlen(cell.contents) + 1)
        if l > weights[i] then weights[i] = l end
        local w = longest_word(cell.contents)
        if w > words[i] then words[i] = w end
      end
    end
  end
  local total = 0
  for i = 1, ncol do
    -- cap very wide columns; keep a floor for short ones
    weights[i] = math.min(math.max(weights[i], 2.2), 14)
    total = total + weights[i]
  end
  -- Floor: a column is at least as wide as its longest unbreakable word (about 6.2 pt a
  -- character in the 10 pt table type, of a 320 pt measure). Other columns give way.
  local frac, floor, fixed = {}, {}, {}
  local floor_sum = 0
  for i = 1, ncol do
    floor[i] = math.min(0.4, (words[i] * 6.2 + 8) / 320)
    floor_sum = floor_sum + floor[i]
  end
  if floor_sum > 0.92 then
    for i = 1, ncol do floor[i] = floor[i] * 0.92 / floor_sum end
  end
  -- water-filling: columns that would fall below their floor are fixed at it, and the
  -- remaining width is shared by the other columns in proportion to their weights
  for _ = 1, ncol do
    local room, wsum = 0.92, 0
    for i = 1, ncol do
      if fixed[i] then room = room - floor[i] else wsum = wsum + weights[i] end
    end
    local changed = false
    for i = 1, ncol do
      if fixed[i] then
        frac[i] = floor[i]
      else
        frac[i] = (wsum > 0) and room * weights[i] / wsum or 0
        if frac[i] < floor[i] then fixed[i] = true; changed = true end
      end
    end
    if not changed then break end
  end
  local specs = {}
  for i = 1, ncol do
    specs[i] = { tbl.colspecs[i][1], frac[i] }
  end
  tbl.colspecs = specs
  return tbl
end
