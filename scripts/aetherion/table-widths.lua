-- LaTeX output only: give every table column a relative width so that pandoc emits
-- wrapping p{} columns. Without widths pandoc uses l columns, and wide tables run
-- past the right margin of the 6 x 9 in page, clipping their text (and hiding
-- indexed terms that sit in the clipped cells). Cell text is not altered.
local function textlen(blocks)
  return #pandoc.utils.stringify(blocks)
end

function Table(tbl)
  local ncol = #tbl.colspecs
  if ncol == 0 then return nil end
  local weights, longest = {}, {}
  for i = 1, ncol do weights[i] = 1; longest[i] = 0 end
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
        for w in pandoc.utils.stringify(cell.contents):gmatch('%S+') do
          if utf8.len(w) and utf8.len(w) > longest[i] then longest[i] = utf8.len(w) end
        end
      end
    end
  end
  local total = 0
  for i = 1, ncol do
    -- cap very wide columns; keep a floor for short ones
    weights[i] = math.min(math.max(weights[i], 2.2), 14)
    total = total + weights[i]
  end
  local frac = {}
  for i = 1, ncol do frac[i] = 0.92 * weights[i] / total end
  -- Floor: a column is at least as wide as a short word (up to 8 characters, which
  -- cannot be hyphenated well) on the 4.45 in text block. Longer words hyphenate.
  local floor, short, need = {}, 0, 0
  for i = 1, ncol do
    floor[i] = math.min((math.min(longest[i], 8) * 6.6 + 12) / 320, 0.92 / ncol)
    if frac[i] < floor[i] then need = need + floor[i] - frac[i] end
  end
  if need > 0 then
    local spare = 0
    for i = 1, ncol do if frac[i] > floor[i] then spare = spare + frac[i] - floor[i] end end
    for i = 1, ncol do
      if frac[i] < floor[i] then frac[i] = floor[i]
      elseif spare > 0 then frac[i] = frac[i] - (frac[i] - floor[i]) * math.min(1, need / spare) end
    end
  end
  local specs = {}
  for i = 1, ncol do
    specs[i] = { tbl.colspecs[i][1], frac[i] }
  end
  tbl.colspecs = specs
  return tbl
end
