import { analyze } from "./lib/analyze.js";
import { DEFAULT_MODEL, redact } from "./lib/groq.js";

// The API key is readable only by extension pages, never by content scripts.
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
const busy = new Set();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function capture(windowId) {
  const raw = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 92 });
  const bitmap = await createImageBitmap(await (await fetch(raw)).blob());
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return "data:image/jpeg;base64," + btoa(bin);
}

const BUILT_IN = ["liveworksheets.com", "topworksheets.com", "wizer.me", "cet.ac.il", "galim.org.il"];
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "SWA_SITE" || sender.id !== chrome.runtime.id) return;
  chrome.storage.local.get("sites").then(({ sites = [] }) =>
    reply([...BUILT_IN, ...sites].some(s => msg.host === s || msg.host.endsWith("." + s))));
  return true;
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "swa" || port.sender?.id !== chrome.runtime.id || !port.sender.tab) return;
  const tab = port.sender.tab, ctl = new AbortController(), images = [];
  let alive = true, imageError = false;
  const send = m => { if (alive) try { port.postMessage(m); } catch {} };
  port.onDisconnect.addListener(() => { alive = false; ctl.abort(); });
  port.onMessage.addListener(async msg => {
    if (msg.type === "capture") {
      try {
        const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
        if (active?.id !== tab.id) throw new Error("tab not active");
        await sleep(550); // Chrome allows about two captures per second.
        if (images.length < 3) images.push(await capture(tab.windowId));
      } catch (e) { imageError = true; console.warn("SWA capture failed:", e.message); }
      return send({ type: "captured" });
    }
    if (msg.type !== "analyze") return;
    if (busy.has(tab.id)) return send({ type: "error", error: "ניתוח כבר רץ בלשונית זו." });
    busy.add(tab.id);
    const ping = setInterval(() => send({ type: "ping" }), 20000);
    try {
      const { groqKey, model, doubleCheck } = await chrome.storage.local.get(["groqKey", "model", "doubleCheck"]);
      const result = await analyze({
        fields: msg.fields, pageText: String(msg.pageText || ""), images,
        imageMissing: msg.hasImages && (imageError || !images.length),
        doubleCheck: !!doubleCheck, key: groqKey, model: model || DEFAULT_MODEL, signal: ctl.signal,
        onProgress: text => send({ type: "progress", text })
      });
      send({ type: "done", ...result, imageFailed: msg.hasImages && (imageError || !images.length), images: images.length });
    } catch (e) {
      send({ type: "error", error: redact(e.message || e) });
    } finally {
      clearInterval(ping);
      busy.delete(tab.id);
    }
  });
});
