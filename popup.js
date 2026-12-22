const $ = id => document.getElementById(id);
const say = t => { $("status").textContent = t; };
const DEFAULT = "qwen/qwen3.8-27b";
chrome.storage.local.get(["groqKey", "model", "doubleCheck"], v => {
  $("double").checked = !!v.doubleCheck;
  // The saved key is never written back into the page.
  $("key").placeholder = v.groqKey ? "מפתח שמור (הקלד להחלפה)" : "gsk_...";
  $("model").value = v.model || DEFAULT;
});
$("save").onclick = async () => {
  const data = { model: $("model").value.trim() || DEFAULT };
  const key = $("key").value.trim();
  if (key) data.groqKey = key;
  await chrome.storage.local.set(data);
  $("key").value = "";
  if (key) $("key").placeholder = "מפתח שמור (הקלד להחלפה)";
  say("ההגדרות נשמרו.");
};
$("remove").onclick = async () => { await chrome.storage.local.remove("groqKey"); $("key").placeholder = "gsk_..."; say("המפתח נמחק."); };
$("images").onclick = async () => say(await chrome.permissions.request({ origins: ["<all_urls>"] }) ? "קריאת תמונות אושרה." : "ההרשאה לא אושרה.");
$("double").onchange = () => chrome.storage.local.set({ doubleCheck: $("double").checked });
$("always").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let url; try { url = new URL(tab.url); } catch {}
  if (!url || !/^https?:$/.test(url.protocol)) return say("אי אפשר להוסיף את הדף הזה.");
  const { sites = [] } = await chrome.storage.local.get("sites");
  await chrome.storage.local.set({ sites: [...new Set([...sites, url.hostname])] });
  await chrome.tabs.sendMessage(tab.id, { type: "SWA_SHOW" }).catch(() => {});
  say("האתר נוסף: " + url.hostname);
};
$("show").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try { await chrome.tabs.sendMessage(tab.id, { type: "SWA_SHOW" }); window.close(); }
  catch { say("אי אפשר להפעיל בדף הזה. נסה לרענן אותו."); }
};
