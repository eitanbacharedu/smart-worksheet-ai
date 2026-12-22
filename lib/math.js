// Exact rational arithmetic (BigInt). No eval, no floating point.
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
export function R(n, d = 1n) {
  if (d === 0n) throw new Error("division by zero");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
const add = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d);
const neg = a => R(-a.n, a.d);
const sub = (a, b) => add(a, neg(b));
const mul = (a, b) => R(a.n * b.n, a.d * b.d);
const div = (a, b) => R(a.n * b.d, a.d * b.n);
export const eq = (a, b) => a.n === b.n && a.d === b.d;
function isqrt(n) {
  if (n < 2n) return n;
  let x = n, y = (x + 1n) / 2n;
  while (y < x) { x = y; y = (x + n / x) / 2n; }
  return x;
}
function sqrt(a) {
  if (a.n < 0n) throw new Error("sqrt of negative");
  const n = isqrt(a.n), d = isqrt(a.d);
  if (n * n !== a.n || d * d !== a.d) throw new Error("irrational");
  return R(n, d);
}
function pow(a, e) {
  if (e.d !== 1n || e.n > 64n || e.n < -64n) throw new Error("unsupported exponent");
  let r = R(1n);
  for (let i = 0n; i < (e.n < 0n ? -e.n : e.n); i++) r = mul(r, a);
  return e.n < 0n ? div(R(1n), r) : r;
}

const SUP = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9 };
const FRAC = { "½": "(1/2)", "⅓": "(1/3)", "⅔": "(2/3)", "¼": "(1/4)", "¾": "(3/4)" };
export function normalize(s) {
  return String(s ?? "")
    .replace(/[\u200e\u200f\u061c\u2066-\u2069\u202a-\u202e]/g, "")
    .replace(/\u00a0/g, " ")
    // Hebrew prefix hyphen ("מ-80", "ל-5") is not a minus sign.
    .replace(/([\u0590-\u05ff])[-־](?=\d)/g, "$1 ")
    .replace(/[−–‒﹣－]/g, "-")
    .replace(/[×·∙⋅✕✖]/g, "*")
    .replace(/(?<=[\d)▢]\s*)[xX](?=\s*[\d(▢-]\s*)(?=\s)|(?<=[\d)▢]\s)[xX](?=\s[\d(▢-])/g, "*")
    .replace(/÷/g, "/")
    .replace(/(?<=[\d)▢])\s+:\s+(?=[\d(▢-])/g, "/")
    .replace(/(\d),(?=\d{3}(\D|$))/g, "$1")
    .replace(/(\d+)\s*([½⅓⅔¼¾])/g, (_, w, f) => `(${w}+${FRAC[f]})`)
    .replace(/[½⅓⅔¼¾]/g, f => FRAC[f])
    .replace(/(\d+)\s+(\d+)\/(\d+)/g, "($1+$2/$3)")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => "^" + [...m].map(c => SUP[c]).join(""))
    .trim();
}

export function evaluate(expression, vars = {}) {
  const src = normalize(expression);
  if (src.length > 200) throw new Error("too long");
  const tokens = src.match(/\d+(?:\.\d+)?|[a-zA-Z▢]|√|\S/g) || [];
  let i = 0;
  const peek = () => tokens[i];
  const expect = t => { if (tokens[i++] !== t) throw new Error("syntax"); };
  const startsAtom = t => t !== undefined && /^([a-zA-Z▢]|√|\()$/.test(t);
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") v = tokens[i++] === "+" ? add(v, term()) : sub(v, term());
    return v;
  }
  function term() {
    let v = unary();
    for (;;) {
      if (peek() === "*") { i++; v = mul(v, unary()); }
      else if (peek() === "/") { i++; v = div(v, unary()); }
      else if (startsAtom(peek())) v = mul(v, power());
      else return v;
    }
  }
  function unary() {
    if (peek() === "-") { i++; return neg(unary()); }
    if (peek() === "+") { i++; return unary(); }
    return power();
  }
  function power() {
    let v = atom();
    if (peek() === "%") { i++; v = div(v, R(100n)); }
    if (peek() === "^") { i++; v = pow(v, unary()); }
    return v;
  }
  function atom() {
    const t = tokens[i++];
    if (t === "(") { const v = expr(); expect(")"); return v; }
    if (t === "√") return sqrt(atom());
    if (/^\d/.test(t || "")) {
      const [w, f = ""] = t.split(".");
      return R(BigInt(w + f), 10n ** BigInt(f.length));
    }
    if (t && Object.hasOwn(vars, t)) return vars[t];
    throw new Error("syntax");
  }
  const v = expr();
  if (i !== tokens.length) throw new Error("syntax");
  return v;
}

export function parseNumber(s) {
  let t = normalize(s).replace(/^[a-zA-Z]\s*=\s*/, "");
  try { return evaluate(t); } catch { return null; }
}
export function format(r) {
  if (r.d === 1n) return String(r.n);
  let d = r.d, twos = 0, fives = 0;
  while (d % 2n === 0n) { d /= 2n; twos++; }
  while (d % 5n === 0n) { d /= 5n; fives++; }
  if (d !== 1n) return `${r.n}/${r.d}`;
  const k = Math.max(twos, fives);
  const scaled = (r.n < 0n ? -r.n : r.n) * 10n ** BigInt(k) / r.d;
  const str = String(scaled).padStart(k + 1, "0");
  return (r.n < 0n ? "-" : "") + str.slice(0, -k) + "." + str.slice(-k);
}

/** Solve a linear equation in one unknown. Returns null if not linear / not uniquely solvable. */
export function solveLinear(equation, v) {
  const sides = normalize(equation).split("=");
  if (sides.length !== 2) return null;
  try {
    const f = x => sub(evaluate(sides[0], { [v]: R(x) }), evaluate(sides[1], { [v]: R(x) }));
    const pts = [2n, 3n, 4n, 7n];
    const [a, b, c, d] = pts.map(f);
    const slope = sub(b, a);
    if (slope.n === 0n || !eq(sub(c, b), slope) || !eq(sub(d, c), mul(slope, R(3n)))) return null;
    return sub(R(2n), div(a, slope));
  } catch { return null; }
}

function variableOf(equation) {
  const found = new Set(normalize(equation).match(/[a-zA-Z▢]/g) || []);
  return found.size === 1 ? [...found][0] : null;
}

/** true = proven correct, false = proven wrong, null = engine cannot decide. */
export function checkAnswer(check, answer) {
  if (!check || typeof check !== "object") return null;
  try {
    if (check.kind === "arithmetic") {
      const want = evaluate(String(check.expression).replace(/=\s*[?▢_]*\s*$/, ""));
      const got = parseNumber(answer);
      return got ? eq(want, got) : null;
    }
    if (check.kind === "equation") {
      const equation = normalize(check.equation);
      const v = variableOf(equation);
      if (!v || equation.split("=").length !== 2) return null;
      const roots = String(answer).replace(/[a-zA-Z]\s*=/g, "").split(/\s*(?:,|;|או|\bor\b)\s*/).filter(Boolean).map(parseNumber);
      if (!roots.length || roots.some(r => !r)) return null;
      const [l, r] = equation.split("=");
      if (!roots.every(x => eq(evaluate(l, { [v]: x }), evaluate(r, { [v]: x })))) return false;
      const only = solveLinear(equation, v);
      if (only) return roots.every(x => eq(x, only));
      // Quadratic: two distinct verified roots means the solution set is complete.
      const f = x => sub(evaluate(l, { [v]: R(x) }), evaluate(r, { [v]: R(x) }));
      const y = [0n, 1n, 2n, 3n, 4n, 5n].map(f);
      const step = a => a.slice(1).map((x, i) => sub(x, a[i]));
      const third = step(step(step(y)));
      const distinct = new Set(roots.map(format)).size;
      return third.every(x => x.n === 0n) && distinct === 2 ? true : null;
    }
  } catch { return null; }
  return null;
}
