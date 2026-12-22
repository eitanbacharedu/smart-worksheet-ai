// Operation tables (× or +): solve and cross-check every row and column locally.
import { parseNumber, format, eq, R, normalize } from "./math.js";

const OPS = { "*": "*", "x": "*", "X": "*", "+": "+" };

/** grid: [[{text, field|null}]]. Returns {answers: Map(field->string), conflicts: Set(field), consistent} or null. */
export function solveTable(grid) {
  if (!Array.isArray(grid) || grid.length < 2 || grid[0].length < 2) return null;
  const op = grid[0][0].field == null ? OPS[normalize(grid[0][0].text)] : null;
  const width = grid[0].length;
  if (!op || grid.some(r => r.length !== width)) return null;
  const vals = [];
  for (const row of grid) {
    const out = [];
    for (const cell of row) {
      if (cell === grid[0][0] || cell.field != null) out.push(null);
      else {
        const t = String(cell.text).trim();
        const n = t ? parseNumber(t) : null;
        if (t && !n) return null;
        out.push(n);
      }
    }
    vals.push(out);
  }
  const apply = (a, b) => op === "*" ? R(a.n * b.n, a.d * b.d) : R(a.n * b.d + b.n * a.d, a.d * b.d);
  const invert = (res, a) => {
    if (op === "+") return R(res.n * a.d - a.n * res.d, res.d * a.d);
    return a.n === 0n ? null : R(res.n * a.d, res.d * a.n);
  };
  for (let changed = true; changed;) {
    changed = false;
    for (let r = 1; r < grid.length; r++) for (let c = 1; c < width; c++) {
      const a = vals[r][0], b = vals[0][c], z = vals[r][c];
      let set = null;
      if (a && b && !z) set = [r, c, apply(a, b)];
      else if (a && z && !b) set = [0, c, invert(z, a)];
      else if (b && z && !a) set = [r, 0, invert(z, b)];
      if (set && set[2]) { vals[set[0]][set[1]] = set[2]; changed = true; }
    }
  }
  const bad = [];
  for (let r = 1; r < grid.length; r++) for (let c = 1; c < width; c++) {
    const a = vals[r][0], b = vals[0][c], z = vals[r][c];
    if (a && b && z && !eq(apply(a, b), z)) bad.push([r, c]);
  }
  const answers = new Map(), conflicts = new Set();
  grid.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.field == null) return;
    if (bad.length) conflicts.add(cell.field);
    else if (vals[r][c]) answers.set(cell.field, format(vals[r][c]));
  }));
  return { answers, conflicts, consistent: !bad.length };
}
