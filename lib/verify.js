import { checkAnswer, solveLinear, format, parseNumber, eq, normalize } from "./math.js";
import { solveTable } from "./tables.js";

export const STATUS = { OK: "VERIFIED", REVIEW: "NEEDS_REVIEW", NO: "UNVERIFIED" };

export const canon = a => (Array.isArray(a) ? a : [a]).map(x => {
  const n = parseNumber(x);
  return n ? format(n) : normalize(x).replace(/[\u0591-\u05c7]/g, "").replace(/\s+/g, " ").replace(/[.!]$/, "").toLowerCase();
}).sort().join("|");

/** Answers computed purely from the DOM text/table, with no AI involved. */
export function solveLocally(fields) {
  const out = new Map(), conflicts = new Set(), seen = new Set();
  for (const f of fields) {
    if (f.table && !seen.has(f.table.id)) {
      seen.add(f.table.id);
      const t = solveTable(f.table.grid);
      if (!t) continue;
      t.conflicts.forEach(x => conflicts.add(x));
      t.answers.forEach((answer, field) => out.set(field, { field, answer, status: STATUS.OK, reason: "חושב מהטבלה ונבדק מול כל השורות והעמודות." }));
    }
    if (out.has(f.field) || f.table || !["text", "number"].includes(f.kind)) continue;
    const line = normalize(f.line || "");
    // Only a line that is wholly math, with exactly one blank, is trusted.
    if ((line.match(/▢/g) || []).length !== 1 || !/^[\d\s()+\-*/^=.√%▢]+$/.test(line) || !line.includes("=")) continue;
    const x = solveLinear(line, "▢");
    if (x) out.set(f.field, { field: f.field, answer: format(x), status: STATUS.OK, reason: `חושב במנוע המדויק מתוך: ${line}` });
  }
  return { answers: out, conflicts };
}

const sameCheck = (a, b) => {
  if (!a || !b || a.kind !== b.kind) return false;
  const k = a.kind === "arithmetic" ? "expression" : "equation";
  const clean = s => normalize(s).replace(/\s+/g, "").replace(/=\??$/, "");
  return clean(a[k]) === clean(b[k]);
};

// The exercise must appear whole in the page text, not as part of a longer one.
export function inSource(check, source) {
  const squash = s => normalize(s).replace(/\s+/g, "");
  const want = squash(check.expression ?? check.equation).replace(/=\??$/, ""), src = squash(source);
  for (let i = src.indexOf(want); want && i >= 0; i = src.indexOf(want, i + 1))
    if (!/[\d.+\-*/^(]$/.test(src.slice(0, i)) && !/^[\d.+\-*/^)]/.test(src.slice(i + want.length))) return true;
  return false;
}

/** solved/verified are independent model passes; the verifier never sees the solver's answer. */
export function judge(field, solved, verified, { imageMissing = false, hasImages = false, skipped = false } = {}) {
  if (!solved) return { field: field.field, answer: "", status: STATUS.NO, reason: "לא התקבלה תשובה." };
  const base = { field: field.field, answer: solved.answer, reason: solved.reason || "" };
  if (field.options?.length) {
    const allowed = new Set(field.options.map(o => canon(o)));
    const picks = Array.isArray(solved.answer) ? solved.answer : [solved.answer];
    if (!picks.length || !picks.every(p => allowed.has(canon(p))))
      return { ...base, status: STATUS.NO, note: "התשובה אינה אחת מהאפשרויות." };
  }
  const a = checkAnswer(solved.check, solved.answer);
  const b = verified ? checkAnswer(verified.check, solved.answer) : null;
  if (a === false || b === false) return { ...base, status: STATUS.REVIEW, conflict: true, note: "המנוע המתמטי מצא סתירה." };
  // The exercise is the only one on the field's own line and the engine confirms it: no second call needed.
  const line = field.line || "";
  if (a === true && !imageMissing && !line.includes("▯") && inSource(solved.check, line))
    return { ...base, status: STATUS.OK, note: `המנוע אימת מול השורה בדף: ${solved.check.expression ?? solved.check.equation}` };
  if (skipped) return { ...base, status: STATUS.NO, note: "לא בוצעה בדיקה שנייה (מצב חיסכון)." };
  if (!verified) return { ...base, status: STATUS.NO, note: "בדיקה שנייה לא התקבלה." };
  if (canon(solved.answer) !== canon(verified.answer))
    return { ...base, status: STATUS.REVIEW, conflict: true, note: `שתי הבדיקות חלוקות (הבודק: ${[].concat(verified.answer).join(", ")}).` };
  if (imageMissing) return { ...base, status: STATUS.REVIEW, note: "התמונה לא נקראה." };
  if (a === true && b === true && sameCheck(solved.check, verified.check)) {
    const shown = solved.check.expression ?? solved.check.equation;
    if (inSource(solved.check, `${field.line || ""}\n${field.question || ""}`))
      return { ...base, status: STATUS.OK, note: `המנוע אימת: ${shown}` };
    if (hasImages) return { ...base, status: STATUS.OK, note: `שני תמלולים מהתמונה זהים והמנוע אימת: ${shown} (השווה למקור).` };
    return { ...base, status: STATUS.REVIEW, note: `החישוב ${shown} נכון, אך הוסק ע״י המודל ולא מופיע בדף.` };
  }
  return { ...base, status: STATUS.REVIEW, note: "שתי הבדיקות מסכימות, אך אין הוכחה מתמטית." };
}
