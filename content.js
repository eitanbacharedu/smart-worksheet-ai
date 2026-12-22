(() => {
  if (window.__SWA30__) return;
  window.__SWA30__ = true;
  const { collect, serialize, fill } = globalThis.SWAFields;
  const host = location.hostname.toLowerCase();
  const supported = () => host.includes("moodle") || !!document.querySelector("body#page-mod-quiz-attempt,.que");
  let root, launcher, panel, port;

  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  // Isolate math runs as LTR so minus signs and equations are not reordered inside Hebrew.
  const bidi = s => String(s).replace(/[(\-−√]*[\d▢][\d\s()+\-−*×\/÷^=.√%▢]*[\d▢)%]/g, "\u2066$&\u2069");
  const CSS = `:host{all:initial}*{box-sizing:border-box;font-family:Arial,sans-serif}
  .launch{position:fixed;z-index:2147483647;bottom:18px;right:18px;background:#245fe5;color:#fff;border:0;border-radius:999px;padding:13px 18px;font-weight:bold;cursor:pointer;box-shadow:0 5px 20px #0004}
  .panel{position:fixed;z-index:2147483647;bottom:72px;right:18px;width:min(420px,calc(100vw - 36px));max-height:75vh;overflow:auto;background:#101827;color:#f4f7fb;border:1px solid #3b4d69;border-radius:14px;padding:14px;font-size:14px;direction:rtl;text-align:right;box-shadow:0 8px 35px #0007}
  button.act{background:#3477f6;color:#fff;border:0;border-radius:8px;padding:8px 12px;margin:4px 0 4px 6px;cursor:pointer}button:disabled{opacity:.5}
  .muted{color:#bac7d8;font-size:12px;line-height:1.5}.item{border-top:1px solid #34445c;padding:9px 0}.err{color:#ffaaaa;white-space:pre-line}
  .badge{font-size:11px;border-radius:6px;padding:2px 6px;direction:ltr;display:inline-block}.VERIFIED{background:#14532d}.NEEDS_REVIEW{background:#854d0e}.UNVERIFIED{background:#7f1d1d}
  .ans{font-weight:bold;unicode-bidi:plaintext;display:inline-block;margin:4px}`;

  function mount() {
    if (root) return;
    const holder = el("div", { id: "swa-host" });
    document.documentElement.append(holder);
    root = holder.attachShadow({ mode: "open" });
    launcher = el("button", { className: "launch", textContent: "✨ Smart AI – נתח ובדוק", onclick: () => panel ? close() : run() });
    root.append(el("style", { textContent: CSS }), launcher);
  }
  function close() {
    port?.disconnect(); port = null;
    panel?.remove(); panel = null;
  }
  const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));

  function visibleImages() {
    const area = document.querySelector("#region-main,[role=main],main,.worksheet") || document.body;
    return [...area.querySelectorAll("img,svg,canvas,video,[style*=background-image]")].filter(e => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return r.width >= 45 && r.height >= 25 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
    });
  }

  async function takeShots(myPort, images) {
    const start = { x: scrollX, y: scrollY }, positions = [];
    for (const img of images) {
      const top = Math.max(0, img.getBoundingClientRect().top + start.y - 80);
      const bottom = top + img.getBoundingClientRect().height;
      if (!positions.some(p => top >= p && bottom <= p + innerHeight)) positions.push(top);
    }
    positions.sort((a, b) => a - b);
    root.host.style.display = "none"; // keep our own panel out of the screenshot
    try {
      for (const y of positions.slice(0, 3)) {
        scrollTo(start.x, y);
        await paint();
        await new Promise(resolve => {
          const on = m => { if (m.type === "captured") { myPort.onMessage.removeListener(on); resolve(); } };
          myPort.onMessage.addListener(on);
          myPort.onDisconnect.addListener(resolve);
          myPort.postMessage({ type: "capture" });
        });
      }
    } finally {
      scrollTo(start.x, start.y);
      root.host.style.display = "";
    }
    return positions.length > 3;
  }

  async function run() {
    close();
    const status = el("div", { textContent: "מאתר שאלות..." }), list = el("div");
    const fillBtn = el("button", { className: "act", textContent: "מלא תשובות מסומנות", disabled: true });
    const again = el("button", { className: "act", textContent: "בדוק מחדש", disabled: true, onclick: run });
    status.setAttribute("role", "status");
    panel = el("div", { className: "panel", dir: "rtl" }, el("b", { textContent: "Smart Worksheet AI 3.0" }), status, list, fillBtn, again,
      el("button", { className: "act", textContent: "סגור", onclick: close }),
      el("div", { className: "muted", textContent: "התוסף לעולם לא שולח את הטופס. בדוק כל תשובה לפני הגשה." }));
    root.append(panel);
    const fields = collect();
    if (!fields.length) { status.textContent = "לא נמצאו שדות תשובה בדף."; again.disabled = false; return; }
    const images = visibleImages();
    const myPort = port = chrome.runtime.connect({ name: "swa" });
    let finished = false;
    myPort.onDisconnect.addListener(() => {
      if (!finished && port === myPort) { status.textContent = "החיבור לתוסף נותק. רענן את הדף ונסה שוב."; again.disabled = false; }
    });
    myPort.onMessage.addListener(m => {
      if (m.type === "progress") status.textContent = m.text;
      if (m.type === "error") { finished = true; status.className = "err"; status.textContent = m.error; again.disabled = false; }
      if (m.type === "done") { finished = true; show(m); }
    });
    const tooMany = images.length ? await takeShots(myPort, images) : false;
    if (port !== myPort) return;
    status.textContent = `נמצאו ${fields.length} שדות. מנתח...`;
    myPort.postMessage({ type: "analyze", fields: serialize(fields), hasImages: images.length > 0,
      pageText: (document.querySelector("#region-main,[role=main],main,.worksheet") || document.body).innerText });

    function show(m) {
      again.disabled = false;
      const count = s => m.answers.filter(a => a.status === s).length;
      status.textContent = `אומתו ${count("VERIFIED")} · לבדיקה ${count("NEEDS_REVIEW")} · לא אומתו ${count("UNVERIFIED")}`;
      const warnings = [...m.errors];
      if (m.imageFailed) warnings.push("צילום התמונות נכשל. אשר 'קריאת תמונות' בחלון התוסף ובדוק מחדש.");
      if (tooMany) warnings.push("יש יותר תמונות ממה שאפשר לשלוח (3 צילומים). חלקן לא נקראו.");
      if (warnings.length) status.append(el("div", { className: "err", textContent: warnings.join("\n") }));
      const boxes = m.answers.map(a => {
        const has = [].concat(a.answer).join("").trim() !== "";
        const box = el("input", { type: "checkbox", checked: has && a.status === "VERIFIED", disabled: !has });
        const text = el("span", { className: "ans", dir: "auto", textContent: has ? [].concat(a.answer).join(", ") : "—" });
        list.append(el("div", { className: "item" },
          el("label", {}, box, ` שדה ${a.field}: `, text, el("span", { className: "badge " + a.status, textContent: a.status })),
          el("div", { className: "muted", dir: "auto", textContent: bidi(fields[a.field - 1].question.slice(0, 120)) }),
          el("div", { className: "muted", dir: "auto", textContent: bidi([a.reason, a.note].filter(Boolean).join(" · ")) })));
        return box;
      });
      fillBtn.disabled = false;
      fillBtn.onclick = () => {
        let ok = 0; const failed = [];
        m.answers.forEach((a, i) => { if (boxes[i].checked) fill(fields[i], a.answer) ? ok++ : failed.push(a.field); });
        status.textContent = `מולאו ${ok} שדות.${failed.length ? " לא ניתן היה למלא: " + failed.join(", ") : ""} בדוק לפני שליחה.`;
      };
    }
  }

  chrome.runtime.onMessage.addListener(msg => { if (msg?.type === "SWA_SHOW") mount(); });
  if (supported()) mount();
  else chrome.runtime.sendMessage({ type: "SWA_SITE", host })?.then(yes => yes && mount()).catch(() => {});
})();
