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
  local weights = {}
  for i = 1, ncol do weights[i] = 1 end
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
      end
    end
  end
  local total = 0
  for i = 1, ncol do
    -- cap very wide columns; keep a floor for short ones
    weights[i] = math.min(math.max(weights[i], 2.2), 14)
    total = total + weights[i]
  end
  local specs = {}
  for i = 1, ncol do
    specs[i] = { tbl.colspecs[i][1], 0.92 * weights[i] / total }
  end
  tbl.colspecs = specs
  return tbl
end
