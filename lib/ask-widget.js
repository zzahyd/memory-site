/* =====================================================================
   站内问答机器人 · 挂件
   ---------------------------------------------------------------------
   用法：<script src="lib/ask-widget.js" defer></script>
   配置：改下面的 ASK_ENDPOINT 为 Supabase Edge Function 地址
   ===================================================================== */
(function () {
  "use strict";

  var ASK_ENDPOINT = window.ASK_ENDPOINT ||
    "https://clgkifcfjesvgmsvexkm.supabase.co/functions/v1/ask";
  var ASK_ANON = window.ASK_ANON ||
    "sb_publishable__hFsWHorCWwJrayab_9hzA_xD1W-4TP";
  var ACCENT = "#b08d57";
  var BRAND = "站内问答";

  if (window.__askWidgetLoaded) return;
  window.__askWidgetLoaded = true;

  /* ---------------- 样式 ---------------- */
  var css = [
    "#askFab{position:fixed;right:16px;bottom:72px;z-index:41;width:46px;height:46px;border-radius:50%;",
    "border:1px solid rgba(176,141,87,.45);background:rgba(255,255,255,.72);color:#8a6d3b;",
    "backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);cursor:pointer;",
    "display:flex;align-items:center;justify-content:center;font-size:19px;",
    "box-shadow:0 8px 26px rgba(58,58,74,.16);transition:transform .25s,background .25s}",
    "#askFab:hover{transform:translateY(-2px);background:rgba(255,255,255,.92)}",
    "#askPanel{position:fixed;right:16px;bottom:72px;z-index:42;width:min(380px,calc(100vw - 24px));",
    "max-height:min(560px,calc(100vh - 96px));display:none;flex-direction:column;",
    "background:rgba(252,250,246,.97);border:1px solid rgba(176,141,87,.30);border-radius:14px;",
    "box-shadow:0 18px 60px rgba(58,58,74,.20);overflow:hidden;",
    "font-family:'Kaiti SC','STKaiti','KaiTi','Songti SC',serif;color:#3a3540}",
    "#askPanel.show{display:flex}",
    "#askHead{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;",
    "border-bottom:1px solid rgba(176,141,87,.20);font-size:13px;letter-spacing:.18em;color:#8a6d3b}",
    "#askClose{border:0;background:transparent;color:#9a938a;font-size:16px;cursor:pointer;padding:2px 6px}",
    "#askBody{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;font-size:13.5px;line-height:1.75}",
    ".ask-msg{max-width:92%;padding:8px 11px;border-radius:10px;white-space:pre-wrap;word-break:break-word}",
    ".ask-me{align-self:flex-end;background:rgba(176,141,87,.16);border:1px solid rgba(176,141,87,.28)}",
    ".ask-bot{align-self:flex-start;background:rgba(0,0,0,.035);border:1px solid rgba(0,0,0,.06)}",
    ".ask-refs{align-self:flex-start;font-size:11px;color:#8d8578;margin-top:-4px}",
    ".ask-refs summary{cursor:pointer;outline:none}",
    ".ask-refs div{margin-top:4px;color:#9a938a;line-height:1.6}",
    "#askFoot{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(176,141,87,.20)}",
    "#askInput{flex:1;resize:none;height:38px;max-height:96px;padding:9px 10px;border-radius:9px;",
    "border:1px solid rgba(176,141,87,.25);background:rgba(255,255,255,.9);color:#3a3540;",
    "font-family:inherit;font-size:13.5px;line-height:1.4;outline:none}",
    "#askInput:focus{border-color:rgba(176,141,87,.55)}",
    "#askSend{border:1px solid rgba(176,141,87,.45);background:rgba(176,141,87,.14);color:#8a6d3b;",
    "border-radius:9px;padding:0 14px;font-family:inherit;font-size:13px;letter-spacing:.1em;cursor:pointer}",
    "#askSend:disabled{opacity:.45;cursor:default}",
    "@media(max-width:560px){#askPanel{right:8px;left:8px;width:auto;bottom:64px}#askFab{bottom:64px}}"
  ].join("");

  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  /* ---------------- 结构 ---------------- */
  var fab = document.createElement("button");
  fab.id = "askFab";
  fab.title = BRAND;
  fab.setAttribute("aria-label", BRAND);
  fab.textContent = "问";

  var panel = document.createElement("div");
  panel.id = "askPanel";
  panel.innerHTML = [
    '<div id="askHead"><span>' + BRAND + '</span><button id="askClose" aria-label="关闭">✕</button></div>',
    '<div id="askBody"></div>',
    '<div id="askFoot">',
    '<textarea id="askInput" placeholder="问问这个站、或者《南行》…"></textarea>',
    '<button id="askSend">发送</button>',
    "</div>"
  ].join("");

  function mount() {
    document.body.appendChild(fab);
    document.body.appendChild(panel);
    // 服务端没上线就先不露出来，免得点开就是报错
    fetch(ASK_ENDPOINT, { method: "OPTIONS" })
      .then(function (r) { if (!r.ok) fab.remove(); })
      .catch(function () { fab.remove(); });
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);

  var body = panel.querySelector("#askBody");
  var input = panel.querySelector("#askInput");
  var send = panel.querySelector("#askSend");
  var close = panel.querySelector("#askClose");

  function bubble(cls, text) {
    var d = document.createElement("div");
    d.className = "ask-msg " + cls;
    d.textContent = text;
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  var greeted = false;
  function openPanel() {
    panel.classList.add("show");
    fab.style.display = "none";
    if (!greeted) {
      greeted = true;
      bubble("ask-bot", "你可以问《南行》的剧情、人物、章节，或者这个站怎么用。");
    }
    setTimeout(function () { input.focus(); }, 60);
  }
  function closePanel() {
    panel.classList.remove("show");
    fab.style.display = "";
  }

  fab.addEventListener("click", openPanel);
  close.addEventListener("click", closePanel);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && panel.classList.contains("show")) closePanel();
  });

  var busy = false;
  async function ask() {
    var q = input.value.trim();
    if (!q || busy) return;
    busy = true;
    send.disabled = true;
    input.value = "";
    bubble("ask-me", q);
    var thinking = bubble("ask-bot", "……");

    try {
      var r = await fetch(ASK_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: ASK_ANON,
          Authorization: "Bearer " + ASK_ANON
        },
        body: JSON.stringify({ q: q })
      });
      var data = await r.json().catch(function () { return {}; });
      thinking.remove();

      if (!r.ok) {
        bubble("ask-bot", data.error || "问答暂时不可用，稍后再试。");
      } else {
        bubble("ask-bot", data.answer || "（没有回答）");
        if (data.refs && data.refs.length) {
          var wrap = document.createElement("details");
          wrap.className = "ask-refs";
          var sum = document.createElement("summary");
          sum.textContent = "参考了 " + data.refs.length + " 段原文";
          wrap.appendChild(sum);
          data.refs.forEach(function (ref) {
            var line = document.createElement("div");
            line.textContent = "【" + ref.idx + "】" + ref.src + "：" + ref.text;
            wrap.appendChild(line);
          });
          body.appendChild(wrap);
          body.scrollTop = body.scrollHeight;
        }
      }
    } catch (err) {
      thinking.remove();
      bubble("ask-bot", "网络没通，晚点再试试。");
    } finally {
      busy = false;
      send.disabled = false;
      input.focus();
    }
  }

  send.addEventListener("click", ask);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); }
  });
})();
