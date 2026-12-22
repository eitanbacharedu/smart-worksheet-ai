export const API_URL = "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const MAX_ATTEMPTS = 3;
export const redact = s => String(s).replace(/gsk_[A-Za-z0-9_-]+/g, "gsk_***");

export function parseJson(raw) {
  const t = String(raw).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("ה-AI החזיר מבנה תשובה לא תקין.");
  const body = t.slice(start, end + 1);
  // Second try: escape stray backslashes (LaTeX such as \frac or \( ).
  for (const s of [body, body.replace(/\\\\|\\(?=(?:frac|sqrt|times|cdot|div|text|left|right|neq|theta|beta)(?![a-zA-Z]))|\\(?!["\\/bfnrtu])/g, m => "\\\\")]) {
    try { return JSON.parse(s); } catch {}
  }
  throw new Error("ה-AI החזיר JSON שבור.");
}

export async function callGroq({ key, model, system, content, signal, fetchFn = fetch, url = API_URL,
  timeoutMs = 60000, maxTokens = 6000, onWait = () => {},
  sleep = (ms, sig) => new Promise(r => { const t = setTimeout(r, ms); sig?.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); }) }) {
  let waits = 0, waited = 0;
  let reasoning = /qwen/i.test(model);
  let lastError;
  let strict = true; // Groq-side JSON validation
  let fallbacks = 0;
  // Bad JSON or a cut-off answer: first drop Groq's validator, then also drop reasoning.
  const fallback = () => {
    if (fallbacks >= 2) return false;
    fallbacks++;
    if (strict) strict = false; else reasoning = false;
    return true;
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (signal?.aborted) throw new Error("הבקשה בוטלה.");
    const ctl = new AbortController();
    const cancel = () => ctl.abort();
    signal?.addEventListener("abort", cancel);
    const timer = setTimeout(cancel, timeoutMs);
    let wait = 1000 * attempt, res, data;
    try {
      res = await fetchFn(url, {
        method: "POST", signal: ctl.signal,
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, temperature: 0.2, max_completion_tokens: maxTokens,
          ...(strict ? { response_format: { type: "json_object" } } : {}),
          ...(reasoning ? { reasoning_effort: "low", reasoning_format: "hidden" }
            : /qwen/i.test(model) ? { reasoning_effort: "none" } : {}),
          messages: [{ role: "system", content: system }, { role: "user", content }]
        })
      });
      data = await res.json().catch(() => ({}));
    } catch (e) {
      if (signal?.aborted) throw new Error("הבקשה בוטלה.");
      lastError = new Error(ctl.signal.aborted ? "הבקשה ל-Groq חרגה מזמן ההמתנה." : "לא ניתן להתחבר ל-Groq. בדוק את החיבור לאינטרנט.");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
    if (res) {
      if (res.ok) {
        const choice = data?.choices?.[0];
        try {
          if (choice?.finish_reason === "length") throw new Error("תשובת המודל נקטעה. נסה עם פחות שאלות בדף.");
          if (!choice?.message?.content) throw new Error("המודל החזיר תשובה ריקה.");
          return parseJson(choice.message.content);
        } catch (e) {
          if (choice?.finish_reason === "length") maxTokens = 6000;
          if (!fallback()) throw e;
          attempt--; continue;
        }
      }
      const msg = redact(data?.error?.message || "");
      if (res.status === 401) throw new Error("מפתח Groq לא תקין או שפג תוקפו.");
      if (res.status === 400 && (data?.error?.code === "json_validate_failed" || /validate JSON|generate JSON/i.test(msg))) {
        try { return parseJson(data.error.failed_generation); } catch {}
        if (fallback()) { attempt--; continue; }
        throw new Error("המודל לא הצליח להחזיר תשובה תקינה גם אחרי 3 ניסיונות.");
      }
      if (res.status === 400 && reasoning && /reasoning/i.test(msg)) { reasoning = false; attempt--; continue; }
      if (res.status === 429) {
        const sec = Number(res.headers.get("retry-after")) || Number(msg.match(/try again in\s+([\d.]+)s/i)?.[1]) || 10;
        lastError = new Error(`מגבלת שימוש ב-Groq. נסה שוב בעוד ${Math.ceil(sec)} שניות, או בדוק את ה-Limits בחשבון.`);
        // Rate limits have their own budget: wait as asked instead of spending an attempt.
        if (sec > 60 || waits >= 5 || waited + sec > 150) throw lastError;
        waits++; waited += sec;
        onWait(Math.ceil(sec));
        await sleep(sec * 1000 + 500, signal);
        attempt--; continue;
      } else if (res.status >= 500) lastError = new Error(`שגיאת שרת ב-Groq (${res.status}).`);
      else throw new Error(`Groq דחה את הבקשה (${res.status}): ${msg}`);
    }
    if (attempt < MAX_ATTEMPTS) await sleep(wait, signal);
  }
  throw lastError;
}
