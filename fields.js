// DOM side: find answer fields, describe them, fill them. Never clicks buttons or submits.
(() => {
  const clean = s => String(s || "").replace(/\s+/g, " ").trim();
  const norm = s => clean(s).replace(/[\u200e\u200f\u2066-\u2069\u202a-\u202e\u0591-\u05c7]/g, "").replace(/[−–]/g, "-").toLowerCase();
  const visible = e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !e.disabled && !e.readOnly;
  };
  const SKIP_TYPES = ["hidden", "submit", "button", "reset", "image", "file", "password", "search", "email", "tel", "url", "color", "range"];
  const SELECTOR = 'input,textarea,select,[contenteditable="true"],[contenteditable=""]';
  const isAnswer = e => !(e.tagName === "INPUT" && SKIP_TYPES.includes(e.type))
    && !e.closest("header,nav,footer,[role=navigation],[role=search],.navbar,.drawer,.questionflag,.qtype_multichoice_clearchoice,#swa-host")
    && !/:flagged|sequencecheck/.test(e.name || "") && !(e.type === "radio" && e.value === "-1");

  // Text of a node with math images / MathJax kept and each control replaced.
  function textOf(node, target) {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1) return "";
    if (node === target) return " ▢ ";
    const tag = node.tagName.toLowerCase();
    if (tag === "script") return /math\/tex/.test(node.type) ? ` ${node.textContent} ` : "";
    if (tag === "style" || node.id === "swa-host") return "";
    if (node.matches(".MathJax,.MathJax_Preview,mjx-container mjx-math,.accesshide,.sr-only")) return "";
    if (tag === "img") return ` ${node.alt || "[תמונה]"} `;
    if (tag === "select" || tag === "input" || tag === "textarea") return " ▯ ";
    if (tag === "sup") return `^(${node.textContent})`;
    if (tag === "mfrac") return `(${textOf(node.children[0], target)})/(${textOf(node.children[1], target)})`;
    if (tag === "msup") return `${textOf(node.children[0], target)}^(${textOf(node.children[1], target)})`;
    if (tag === "msqrt") return `√(${node.textContent})`;
    const inner = [...node.childNodes].map(c => textOf(c, target)).join("");
    return /^(div|p|li|tr|br|h\d)$/.test(tag) ? `\n${inner}\n` : tag === "td" || tag === "th" ? ` ${inner} |` : inner;
  }
  const labelOf = e => {
    const byAria = (e.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean)[0];
    const label = byAria || e.labels?.[0] || e.closest("label") || e.nextElementSibling || e.parentElement;
    // Drop Moodle's "a." / "ב." option numbering.
    const copy = label.cloneNode(true);
    copy.querySelectorAll(".answernumber,input").forEach(n => n.remove());
    return clean(textOf(copy)).replace(/\s*[▯|]\s*/g, "") || e.value;
  };
  function lineOf(e) {
    const block = e.closest("p,li,td,label,.formulation,div") || e.parentElement;
    return textOf(block, e).split("\n").find(l => l.includes("▢"))?.trim().slice(0, 300) || "";
  }

  function collect() {
    let all = [...document.querySelectorAll(SELECTOR)].filter(e => isAnswer(e) && visible(e));
    if (all.some(e => e.closest(".que"))) all = all.filter(e => e.closest(".que"));
    const items = [], groups = new Map();
    for (const e of all) {
      if (e.type === "radio" || e.type === "checkbox") {
        const scope = e.closest(".que,fieldset,.question,form") || document.body;
        const key = e.type === "radio" && e.name ? `r:${e.name}` : `c:${e.closest(".answer,fieldset") ? "" : e.name}`;
        if (!groups.has(scope)) groups.set(scope, new Map());
        const m = groups.get(scope);
        if (!m.has(key)) { const item = { kind: e.type, elements: [] }; m.set(key, item); items.push(item); }
        m.get(key).elements.push(e);
      } else {
        const kind = e.tagName === "SELECT" ? "select" : e.type === "number" ? "number" : e.tagName === "INPUT" ? "text" : "open";
        items.push({ kind, elements: [e] });
      }
    }
    const tables = new Map();
    return items.slice(0, 80).map((item, i) => {
      const e = item.elements[0], field = i + 1;
      const box = e.closest(".que,fieldset,.question") || e.closest("table") || e.parentElement?.parentElement || e.parentElement;
      const r = e.getBoundingClientRect();
      const f = { field, kind: item.kind, elements: item.elements,
        question: clean(textOf(box, e)).slice(0, 700), line: lineOf(e),
        options: item.kind === "select" ? [...e.options].filter(o => o.value !== "" && !/^(choose|בחר)/i.test(o.text.trim()) && o.text.trim()).map(o => clean(o.text))
          : item.kind === "radio" || item.kind === "checkbox" ? item.elements.map(labelOf) : [],
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } };
      const table = e.closest("table");
      if (table && (item.kind === "text" || item.kind === "number")) {
        if (!tables.has(table)) tables.set(table, { id: tables.size + 1, grid: [...table.rows].map(row => [...row.cells].map(c => ({ el: c, text: clean(c.innerText), field: null }))) });
        const t = tables.get(table);
        for (const row of t.grid) for (const cell of row) if (cell.el.contains(e)) cell.field = cell.field == null ? field : -1;
        f.table = t;
      }
      return f;
    });
  }

  // Strip DOM references before messaging the background worker.
  const serialize = fields => fields.map(({ elements, table, ...f }) => ({ ...f,
    table: table ? { id: table.id, grid: table.grid.map(r => r.map(({ text, field }) => ({ text, field }))) } : undefined }));

  const fire = e => ["input", "change"].forEach(t => e.dispatchEvent(new Event(t, { bubbles: true })));
  function fill(f, answer) {
    if (!f || !f.elements.every(e => e.isConnected && !e.disabled && !e.readOnly)) return false;
    const e = f.elements[0];
    const picks = [].concat(answer).map(norm);
    if (f.kind === "radio" || f.kind === "checkbox") {
      const labels = f.elements.map(x => norm(labelOf(x)));
      if (!picks.length || !picks.every(p => labels.filter(l => l === p).length === 1)) return false;
      if (f.kind === "radio" && picks.length !== 1) return false;
      f.elements.forEach((x, i) => { const want = picks.includes(labels[i]); if (x.checked !== want && (f.kind === "checkbox" || want)) x.click(); });
      return f.elements.every((x, i) => x.checked === picks.includes(labels[i]));
    }
    const value = [].concat(answer).join(", ");
    if (f.kind === "select") {
      const o = [...e.options].find(x => norm(x.text) === norm(value)) || [...e.options].find(x => norm(x.value) === norm(value));
      if (!o) return false;
      e.value = o.value; fire(e); return e.value === o.value;
    }
    if (e.isContentEditable) { e.textContent = value; fire(e); return true; }
    let v = value;
    if (f.kind === "number") {
      const m = v.replace(/[−–]/g, "-").match(/^\s*(-?\d+)\s*\/\s*(\d+)\s*$/);
      if (m) { const q = m[1] / m[2]; if (String(q).length > 10) return false; v = String(q); }
      v = v.replace(/[−–]/g, "-").trim();
    }
    const proto = e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(e, v);
    fire(e);
    return e.value === v;
  }
  globalThis.SWAFields = { collect, serialize, fill };
})();
