import json, shutil, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright

PAGE = """<!doctype html><html dir=rtl><meta charset=utf-8><body><main id=region-main><form id=f onsubmit="window.submitted=1;return false">
<div class=que><p>טבלת כפל</p><table border=1><tr><td>×</td><td>-6</td><td>3</td><td>-18</td></tr>
<tr><td>2</td><td><input type=text id=t1></td><td><input type=text id=t2></td><td><input type=text id=t3></td></tr></table></div>
<div class=que><p dir=ltr>(-1) × <input type=text id=line> = -3</p></div>
<div class=que><p>מהי בירת צרפת?</p><div class=answer>
<div><input type=radio name=q3 value="-1" class=x></div>
<div><input type=radio name=q3 value=0 id=r0><label for=r0><span class=answernumber>א. </span>לונדון</label></div>
<div><input type=radio name=q3 value=1 id=r1><label for=r1><span class=answernumber>ב. </span>פריז</label></div></div>
<input type=checkbox name="q3:1_:flagged" id=flag></div>
<div class=que><p>סמן מספרים זוגיים</p><div class=answer><label><input type=checkbox name=c0 id=c0>2</label><label><input type=checkbox name=c1 id=c1>3</label><label><input type=checkbox name=c2 id=c2>4</label></div></div>
<div class=que><p>בחר</p><select id=sel><option value="">בחר...</option><option value=a>חתול</option><option value=b>כלב</option></select></div>
<div class=que><p>איזו צורה בתמונה?</p><svg width=200 height=100><rect width=80 height=80 fill=red /></svg><input type=text id=img></div>
<input type=password id=pw><button type=submit>שלח</button></form></main></body></html>"""
REQ = []
ANS = {"מהי בירת": "פריז", "זוגיים": ["2", "4"], "בחר": "כלב", "צורה": "<img src=x onerror=window.pwned=1>"}
STUB = """<script>
const ev=()=>{const s=new Set();return{addListener:f=>s.add(f),removeListener:f=>s.delete(f),emit:(...a)=>[...s].forEach(f=>f(...a))}};
const connectors=ev(); window.CAPTURES=0;
window.chrome={storage:{local:{get:async()=>({groqKey:'gsk_test',doubleCheck:false}),setAccessLevel(){}}},
 tabs:{query:async()=>[{id:1}],captureVisibleTab:async()=>{CAPTURES++;const c=document.createElement('canvas');c.width=300;c.height=200;return c.toDataURL('image/jpeg')}},
 runtime:{id:'x',onConnect:connectors,onMessage:ev(),connect(){const a={name:'swa',onMessage:ev(),onDisconnect:ev()},b={name:'swa',onMessage:ev(),onDisconnect:ev(),sender:{id:'x',tab:{id:1,windowId:1}}};
  a.postMessage=m=>setTimeout(()=>b.onMessage.emit(structuredClone(m)));b.postMessage=m=>setTimeout(()=>a.onMessage.emit(structuredClone(m)));a.disconnect=()=>b.onDisconnect.emit();connectors.emit(b);return a}}};
</script><script type=module src=/ext/background.js></script>"""
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, body, ctype):
        self.send_response(200); self.send_header("Content-Type", ctype); self.end_headers(); self.wfile.write(body.encode())
    def do_GET(self):
        if self.path.startswith("/ext/"):
            t = open("../" + self.path[5:]).read().replace("https://api.groq.com/openai/v1/chat/completions", "/api")
            return self.send(t, "text/javascript; charset=utf-8")
        self.send(PAGE.replace("<body>", "<body>" + STUB) + "<script src=/ext/fields.js></script><script src=/ext/content.js></script>", "text/html; charset=utf-8")
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        REQ.append(body)
        text = body["messages"][1]["content"][0]["text"]
        fields = json.loads(text.split("שדות:\n")[1])
        out = [{"field": f["field"], "answer": a, "reason": "בדיקה", "check": {"kind": "none"}} for f in fields for k, a in ANS.items() if k in f["question"]]
        time.sleep(0.2)
        self.send(json.dumps({"choices": [{"message": {"content": json.dumps({"answers": out})}}]}), "application/json")
srv = ThreadingHTTPServer(("127.0.0.1", 8765), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    browser = p.chromium.launch(); page = browser.new_page(viewport={"width":900,"height":800}); errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8765/"); page.wait_for_timeout(500)
    page.locator("button.launch").click()
    page.get_by_text("אומתו").wait_for(timeout=20000)
    print("status:", page.locator("[role=status]").inner_text())
    for row in page.locator(".item").all(): print("  ", row.inner_text().replace("\n", " | ")[:150])
    imgs = [c for c in REQ[0]["messages"][1]["content"] if c["type"] == "image_url"]
    print("API calls:", len(REQ), "images:", len(imgs))
    state = "[...['t1','t2','t3','line','sel','img','pw']].map(i=>document.getElementById(i).value).concat([r1.checked,r0.checked,c0.checked,c1.checked,c2.checked,flag.checked,r1.value,!!window.submitted,!!window.pwned])"
    print("before fill:", page.evaluate(state))
    for box in page.locator(".item input").all():
        if box.is_enabled() and "צורה" not in box.locator("xpath=../..").inner_text(): box.check()
    page.get_by_text("מלא תשובות מסומנות").click()
    print("after fill: ", page.evaluate(state))
    print(page.locator("[role=status]").inner_text(), "page errors:", errors)
    page.locator(".panel").evaluate("e=>e.scrollTop=0"); page.wait_for_timeout(300); page.screenshot(path="/tmp/ui.png")
    print("captures:", page.evaluate("CAPTURES"))
    browser.close()
srv.shutdown()
