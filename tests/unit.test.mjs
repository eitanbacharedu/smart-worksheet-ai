import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, format, checkAnswer, solveLinear, parseNumber } from "../lib/math.js";
import { solveTable } from "../lib/tables.js";
import { solveLocally, judge } from "../lib/verify.js";
import { callGroq, parseJson, redact } from "../lib/groq.js";
import { analyze, SOLVER } from "../lib/analyze.js";

const v = e => format(evaluate(e));
test("arithmetic and notation", () => {
  for (const [e, r] of [["2 × (-6)", "-12"], ["(−1) × 3", "-3"], ["(-2)·(-18)", "36"], ["1/3+1/6", "0.5"], ["0.1+0.2", "0.3"],
    ["3²-√16", "5"], ["-3^2", "-9"], ["(-3)^2", "9"], ["25% * 80", "20"], ["1 1/2 + ½", "2"], ["12 : 4", "3"], ["3 x 4", "12"], ["1,000+1", "1001"], ["1/3", "1/3"]]) assert.equal(v(e), r, e);
  assert.equal(format(parseNumber("x = −5")), "-5");
  for (const bad of ["1/0", "√2", "alert(1)", "2++*", "מ-80"]) assert.throws(() => evaluate(bad), bad);
});
test("equations and substitution", () => {
  assert.equal(format(solveLinear("2x+3=7", "x")), "2");
  assert.equal(format(solveLinear("▢ × 3 = -3", "▢")), "-1");
  const q = { kind: "equation", equation: "x^2-5x+6=0" };
  assert.equal(checkAnswer(q, "2, 3"), true);
  assert.equal(checkAnswer(q, "2"), null);
  assert.equal(checkAnswer(q, "4"), false);
  assert.equal(checkAnswer({ kind: "arithmetic", expression: "2*(-6)" }, "12"), false);
});

const cell = (text, field = null) => ({ text, field });
test("user's multiplication table, rows and columns", () => {
  const rows = ["2", "-1", "-2"], cols = ["-6", "3", "-18"];
  let n = 0;
  const g = [[cell("×"), ...cols.map(c => cell(c))], ...rows.map(r => [cell(r), ...cols.map(() => cell("", ++n))])];
  const t = solveTable(g);
  assert.deepEqual([...t.answers.values()], ["-12", "6", "-36", "6", "-3", "18", "12", "-6", "36"]);
});
test("table with missing headers is derived from cells", () => {
  const g = [[cell("×"), cell("-6"), cell("", 1), cell("-18")],
    [cell("", 2), cell("-12"), cell("6"), cell("", 3)],
    [cell("-1"), cell("", 4), cell("-3"), cell("", 5)],
    [cell("-2"), cell("", 6), cell("", 7), cell("36")]];
  assert.deepEqual(Object.fromEntries(solveTable(g).answers), { 1: "3", 2: "2", 3: "-36", 4: "6", 5: "18", 6: "12", 7: "-6" });
});
test("contradicting table is flagged, unknown layout is left alone", () => {
  const t = solveTable([[cell("×"), cell("-6"), cell("3")], [cell("2"), cell("12"), cell("", 1)]]);
  assert.equal(t.consistent, false);
  assert.equal(t.answers.size, 0);
  assert.equal(solveTable([[cell("שם"), cell("גיל")], [cell("דנה"), cell("", 1)]]), null);
});
test("local line solving does not guess from prose", () => {
  const f = (field, line) => ({ field, kind: "text", line });
  const r = solveLocally([f(1, "2 × (-6) = ▢"), f(2, "(-1) × ▢ = -3"), f(3, "כמה זה 2+2 = ▢"), f(4, "▢")]);
  assert.deepEqual([...r.answers].map(([k, x]) => [k, x.answer]), [[1, "-12"], [2, "3"]]);
});
test("status rules", () => {
  const f = { field: 1, options: [], question: "חשב: 2 × (-6) = , וגם 2+3 =" };
  const s = (answer, expression) => ({ answer, check: expression ? { kind: "arithmetic", expression } : { kind: "none" } });
  assert.equal(judge(f, s("-12", "2*(-6)"), s("-12", "2 × (−6)")).status, "VERIFIED");
  assert.equal(judge(f, s("12", "2*6"), s("-12", "2*(-6)")).status, "NEEDS_REVIEW"); // misread sign
  assert.equal(judge(f, s("9", "4+5"), s("9", "4+5")).status, "NEEDS_REVIEW"); // inferred, not on page
  assert.equal(judge(f, s("9", "4+5"), s("9", "4+5"), { hasImages: true }).status, "VERIFIED");
  assert.equal(judge(f, s("פריז"), s("פריז")).status, "NEEDS_REVIEW");
  assert.equal(judge(f, s("5", "2+3"), undefined).status, "UNVERIFIED");
  assert.equal(judge({ field: 1, options: ["כן", "לא"] }, s("אולי"), s("אולי")).status, "UNVERIFIED");
});

const res = (status, body, headers = {}) => ({ ok: status < 300, status, headers: { get: k => headers[k] ?? null }, json: async () => body });
const ok = c => res(200, { choices: [{ message: { content: c } }] });
const base = { key: "gsk_test", model: "qwen/qwen3.8-27b", system: "s", content: "c", sleep: async () => {} };
test("API: fenced JSON and request shape", async () => {
  let body;
  const r = await callGroq({ ...base, fetchFn: async (_, o) => { body = JSON.parse(o.body); return ok('```json\n{"answers":[]}\n```'); } });
  assert.deepEqual(r, { answers: [] });
  assert.equal(body.reasoning_format, "hidden");
  assert.deepEqual(parseJson('<think>{x}</think>{"a":1}'), { a: 1 });
});
test("API: retries are bounded; 401 is not retried; keys redacted", async () => {
  let n = 0;
  await assert.rejects(callGroq({ ...base, fetchFn: async () => { n++; throw new TypeError("net"); } }), /להתחבר/); assert.equal(n, 3);
  n = 0;
  await assert.rejects(callGroq({ ...base, fetchFn: async () => { n++; return res(503, {}); } }), /503/); assert.equal(n, 3);
  n = 0;
  await assert.rejects(callGroq({ ...base, fetchFn: async () => { n++; return res(401, {}); } }), /מפתח/); assert.equal(n, 1);
  n = 0;
  assert.ok(await callGroq({ ...base, fetchFn: async () => ++n === 1 ? res(429, {}, { "retry-after": "2" }) : ok("{}") }));
  assert.equal(redact("bad gsk_abc123"), "bad gsk_***");
});
test("API: timeout", async () => {
  await assert.rejects(callGroq({ ...base, timeoutMs: 5, fetchFn: (_, o) => new Promise((_, j) => o.signal.addEventListener("abort", () => j(new Error("a")))) }), /זמן/);
});
test("analyze: conflict triggers one re-solve; verifier never sees answers", async () => {
  const calls = [];
  const a = (answer) => ({ answers: [{ field: 1, answer, check: { kind: "arithmetic", expression: "2*(-6)" } }] });
  const queue = [a("12"), a("-12"), a("-12")];
  const r = await analyze({ fields: [{ field: 1, kind: "text", line: "", question: "2*(-6)", options: [] }], pageText: "p", key: "k", model: "m",
    call: async x => { calls.push(x); return queue.shift(); } });
  assert.equal(calls.length, 3);
  assert.ok(calls[0].system === SOLVER && !calls[1].content[0].text.includes('"answer"'));
  assert.equal(r.answers[0].status, "VERIFIED");
});
test("analyze: API failure gives UNVERIFIED, local math still works without a key", async () => {
  const fields = [{ field: 1, kind: "text", line: "2*3=▢" }, { field: 2, kind: "text", line: "" }];
  const r = await analyze({ fields, pageText: "", key: "", model: "m" });
  assert.deepEqual(r.answers.map(x => x.status), ["VERIFIED", "UNVERIFIED"]);
  assert.equal(r.errors.length, 1);
});
test("API: Groq JSON validation failure recovers", async () => {
  const bodies = [];
  const bad = () => res(400, { error: { code: "json_validate_failed", message: "Failed to validate JSON.", failed_generation: "" } });
  const run = replies => callGroq({ ...base, fetchFn: async (_, o) => { bodies.push(JSON.parse(o.body)); return replies.shift(); } });
  assert.deepEqual(await run([bad(), bad(), ok('{"a":1}')]), { a: 1 });
  assert.deepEqual(bodies.map(b => [!!b.response_format, b.reasoning_effort]), [[true, "low"], [false, "low"], [false, "none"]]);
  await assert.rejects(run([bad(), bad(), bad()]), /3 ניסיונות/);
  assert.deepEqual(await run([res(400, { error: { code: "json_validate_failed", failed_generation: 'x {"a":2} y' } })]), { a: 2 });
  assert.deepEqual(parseJson(String.raw`{"r":"\frac{1}{2} \( x \)","n":"a\nb"}`), { r: String.raw`\frac{1}{2} \( x \)`, n: "a\nb" });
});
test("rate limit waits don't use up attempts", async () => {
  const waits = [], replies = [1, 2, 3, 4].map(() => res(429, {}, { "retry-after": "10" }));
  assert.deepEqual(await callGroq({ ...base, onWait: s => waits.push(s), fetchFn: async () => replies.shift() || ok('{"a":1}') }), { a: 1 });
  assert.equal(waits.length, 4);
  await assert.rejects(callGroq({ ...base, fetchFn: async () => res(429, {}, { "retry-after": "600" }) }), /מגבלת/);
});
test("economy mode: one call unless math needs proof", async () => {
  const count = async (field, answer, doubleCheck) => {
    let n = 0;
    const r = await analyze({ fields: [field], pageText: "", key: "k", model: "m", doubleCheck, call: async () => { n++; return { answers: [answer] }; } });
    return [n, r.answers[0].status];
  };
  const text = { field: 1, kind: "text", line: "", options: [] };
  const word = { field: 1, answer: "פריז", check: { kind: "none" } };
  assert.deepEqual(await count(text, word, false), [1, "UNVERIFIED"]);
  assert.deepEqual(await count(text, word, true), [2, "NEEDS_REVIEW"]);
  assert.deepEqual(await count({ ...text, line: "חשב 7*8 ▢" }, { field: 1, answer: "56", check: { kind: "arithmetic", expression: "7*8" } }, false), [1, "VERIFIED"]);
});
