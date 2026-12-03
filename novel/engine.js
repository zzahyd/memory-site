/* =====================================================================
   《南行》引擎 v3
   ---------------------------------------------------------------------
   数据：window.NOVEL（由 novel/build_script.py 生成）
        window.AUDIO_MANIFEST（可选，novel/audio/manifest.js）
        window.BG_IMAGES（可选，键 → 图片路径；没有就用墨底渐变）
   模型：chapters[cid].scenes[si].lines[li]
   存档：localStorage  nanxing_save_v2
   ===================================================================== */
(function () {
  "use strict";

  /* ---------------------------------------------------------------- 常量 */
  const SAVE_KEY = "nanxing_save_v4";
  const AUDIO_KEY = "nanxing_audio_muted";
  const SPEEDS = [46, 30, 15];
  const SPEED_LABELS = ["慢", "中", "快"];

  const $ = (id) => document.getElementById(id);

  /* ---------------------------------------------------------------- DOM */
  const titleScreen = $("titleScreen");
  const playScreen = $("playScreen");
  const textbox = $("textbox");
  const speakerEl = $("speaker");
  const lineEl = $("line");
  const contEl = $("cont");
  const sceneTag = $("sceneTag");
  const curtain = $("curtain");
  const toastEl = $("toast");
  const bgA = $("bgLayerA"), bgB = $("bgLayerB");
  const whiteVeil = $("whiteVeil");
  const flashVeil = $("flashVeil");
  const castChip = $("castChip");
  const logPanel = $("logPanel");
  const logBody = $("logBody");
  const chapterPanel = $("chapterPanel");
  const chapterBody = $("chapterBody");
  const placeTag = $("placeTag");
  const cgA = $("cgA"), cgB = $("cgB"), cgBlack = $("cgBlack");
  const pageTurn = $("pageTurn"), ptYear = $("ptYear"), ptPlace = $("ptPlace"), ptSeal = $("ptSeal");

  /* ---------------------------------------------------------------- 数据 */
  const NOVEL = window.NOVEL || null;
  const CHAPTERS = NOVEL ? NOVEL.meta.order.map(function (cid) {
    return { id: cid, name: NOVEL.chapters[cid].name,
             scenes: NOVEL.chapters[cid].scenes };
  }) : [];

  function chapterOf(cid) {
    return CHAPTERS.find(function (c) { return c.id === cid; });
  }

  /* ---------------------------------------------------------------- 状态 */
  let state = { cid: "prologue", si: 0, li: 0 };
  let mode = "title";                 // title | enter | play
  let speedIdx = 1;
  let typing = false, typeTimer = null, fullText = "";
  let autoPlay = false, autoTimer = null;
  let slowMode = false;
  let backlog = [];
  let seenChapters = {};              // cid → true（到达过）
  let bgShowing = 0;                  // 0 → bgA 在显示
  let busy = false;                   // 转场中：忽略点击
  let curBgKey = "";                  // 当前背景键（判断要不要切场）
  let skipCut = null;                 // 转场跳过回调

  /* ================================================================
     背景
     ================================================================ */
  const GRADS = [
    "radial-gradient(120% 90% at 78% 88%, rgba(176,141,87,0.16) 0%, rgba(176,141,87,0) 52%)," +
    "radial-gradient(90% 70% at 12% 8%, rgba(90,110,140,0.16) 0%, rgba(90,110,140,0) 55%)," +
    "linear-gradient(168deg,#0b0e14 0%,#10131a 42%,#14110d 100%)",
    "radial-gradient(110% 85% at 22% 82%, rgba(150,110,70,0.20) 0%, rgba(0,0,0,0) 56%)," +
    "linear-gradient(170deg,#0a0c11 0%,#12100c 55%,#0b0a08 100%)",
    "radial-gradient(120% 80% at 62% 78%, rgba(120,130,160,0.16) 0%, rgba(0,0,0,0) 60%)," +
    "linear-gradient(160deg,#0a0d13 0%,#0f1218 48%,#0a0a0c 100%)",
    "radial-gradient(100% 70% at 50% 30%, rgba(190,150,100,0.14) 0%, rgba(0,0,0,0) 62%)," +
    "linear-gradient(180deg,#0c0c10 0%,#13100c 60%,#090807 100%)"
  ];

  function hashStr(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  function setBg(scene) {
    const key = scene.bgKey || scene.id;
    const images = window.BG_IMAGES || {};
    const url = images[key];
    const next = bgShowing === 0 ? bgB : bgA;
    const prev = bgShowing === 0 ? bgA : bgB;

    if (url) {
      next.style.backgroundImage = "url('" + url + "')";
      next.style.backgroundSize = "cover";
      next.style.backgroundPosition = "center";
    } else {
      next.style.backgroundImage = GRADS[hashStr(key) % GRADS.length];
    }
    next.classList.add("on");
    prev.classList.remove("on");
    bgShowing = 1 - bgShowing;
  }

  /* ================================================================
     音频（文件没到位时全程静默，不报错）
     ================================================================ */
  const Audio2 = (function () {
    const M = window.AUDIO_MANIFEST || null;
    const missing = {};
    let muted = false;
    try { muted = localStorage.getItem(AUDIO_KEY) === "1"; } catch (e) {}

    let bgmA = null, bgmB = null, curBgm = null, curBgmKey = "", slot = 0;
    let amb = null, ambKey = "";
    let unlocked = false;

    function ensure(el) { return el; }

    function make(src, loop, vol) {
      if (!src) return null;
      const a = new Audio();
      a.src = src;
      a.loop = !!loop;
      a.volume = 0;
      a.preload = "auto";
      return a;
    }

    function fade(el, to, ms, done) {
      if (!el) { done && done(); return; }
      const from = el.volume, t0 = performance.now();
      (function step(now) {
        const k = Math.min(1, (now - t0) / ms);
        el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
        if (k < 1) requestAnimationFrame(step);
        else done && done();
      })(t0);
    }

    function has(kind, key) {
      return !!(M && M[kind] && M[kind][key] && M[kind][key].file);
    }

    function note(key) {
      if (missing[key]) return;
      missing[key] = 1;
      console.info("[audio] 缺少音频：" + key + "（静默跳过）");
    }

    function setBgm(key) {
      if (!M) return;
      if (!key) return;
      if (key === curBgmKey) return;
      if (!has("bgm", key)) { note(key); return; }
      const cfg = M.bgm[key];
      const next = slot === 0 ? bgmA : bgmB;
      const prev = slot === 0 ? bgmB : bgmA;

      const a = make(cfg.file, cfg.loop !== false, 0);
      a.volume = 0;
      const target = muted ? 0 : (cfg.gain || 0.5);
      a.play().then(function () {
        fade(a, target, 1200);
      }).catch(function () { note(key + "@autoplay"); });

      // 非循环曲：末尾淡出 → 空 gap → 再淡入重播
      if (cfg.loop === false) {
        const fadeOutAt = cfg.fadeOut || 3.0;
        const gap = cfg.gap || 10000;
        a.addEventListener("timeupdate", function () {
          if (!a.duration || a.dataset.fading) return;
          if (a.duration - a.currentTime <= fadeOutAt) {
            a.dataset.fading = "1";
            fade(a, 0, fadeOutAt * 1000);
          }
        });
        a.addEventListener("ended", function () {
          if (curBgm !== a) return;
          setTimeout(function () {
            if (curBgm !== a) return;
            try {
              a.currentTime = 0;
              delete a.dataset.fading;
              a.play().then(function () { fade(a, target, 2200); }).catch(function () {});
            } catch (e) {}
          }, gap);
        });
      }

      if (slot === 0) bgmA = a; else bgmB = a;
      slot = 1 - slot;

      if (prev) {
        fade(prev, 0, 1200, function () { try { prev.pause(); } catch (e) {} });
      }
      curBgm = a; curBgmKey = key;
      window.__novelAudio = { key: key, muted: muted, el: a };
    }

    /* ---------- 心跳：lub-dub，逐渐加重（现场合成） ---------- */
  let heartCtx = null, heartTimer = null, heartOn = false;

  function heartBeat(t0, gain) {
    const c = heartCtx;
    [0, 0.22].forEach(function (off, i) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(i === 0 ? 62 : 48, t0 + off);
      o.frequency.exponentialRampToValueAtTime(i === 0 ? 38 : 30, t0 + off + 0.16);
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(gain * (i === 0 ? 1 : 0.62), t0 + off + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + (i === 0 ? 0.2 : 0.16));
      o.connect(g).connect(c.destination);
      o.start(t0 + off); o.stop(t0 + off + 0.24);
    });
  }

  function heartStart(beats) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!heartCtx) heartCtx = new AC();
      if (heartCtx.state === "suspended") heartCtx.resume().catch(function () {});
      heartOn = true; window.__heart = true;
      const total = beats || 7;
      let n = 0;
      const tick = function () {
        if (!heartOn || n >= total) { heartOn = false; return; }
        const gain = 0.10 + (n / total) * 0.08;      // 逐渐加重
        heartBeat(heartCtx.currentTime + 0.05, gain);
        n++;
        heartTimer = setTimeout(tick, 1020 - n * 40); // 略微加快
      };
      tick();
    } catch (e) {}
  }

  function heartStop() {
    heartOn = false; window.__heart = false;
    if (heartTimer) { clearTimeout(heartTimer); heartTimer = null; }
  }

  /* ---------- 旅舍环境音：老板上下楼梯 + 偶尔收拾碗碟（现场合成） ---------- */
  let innCtx = null, innTimer = null, innOn = false;

  function innThump(t0, gain) {
    const c = innCtx;
    const len = Math.floor(c.sampleRate * 0.18);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const k = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 6);
    }
    const src = c.createBufferSource(); src.buffer = buf;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 480;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    src.connect(lp).connect(g).connect(c.destination);
    src.start(t0);

    const o = c.createOscillator(), og = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(120 + Math.random() * 40, t0);
    o.frequency.exponentialRampToValueAtTime(58, t0 + 0.16);
    og.gain.setValueAtTime(gain * 0.9, t0);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
    o.connect(og).connect(c.destination);
    o.start(t0); o.stop(t0 + 0.2);
  }

  function innClink(t0) {
    const c = innCtx;
    [1680, 2420].forEach(function (f, i) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.028 / (i + 1), t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      o.connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + 0.18);
    });
  }

  function innSchedule() {
    if (!innOn || !innCtx) return;
    const c = innCtx;
    const t0 = c.currentTime + 0.2;
    const r = Math.random();
    if (r < 0.62) {
      // 有人走楼梯：一串脚步，音量递减
      const steps = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < steps; i++) {
        innThump(t0 + i * (0.52 + Math.random() * 0.12), 0.05 * (1 - i / (steps + 2)));
      }
    } else {
      // 老板收拾家什：两声瓷响
      innClink(t0);
      if (Math.random() < 0.6) innClink(t0 + 0.18 + Math.random() * 0.2);
    }
    const wait = (6 + Math.random() * 9) * 1000;
    innTimer = setTimeout(innSchedule, wait);
  }

  function innStart() {
    if (innOn) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!innCtx) innCtx = new AC();
      innOn = true;
      window.__inn = true;
      if (innCtx.state === "suspended") innCtx.resume().catch(function () {});
      innTimer = setTimeout(innSchedule, 2500);
    } catch (e) {}
  }

  function innStop() {
    innOn = false; window.__inn = false;
    if (innTimer) { clearTimeout(innTimer); innTimer = null; }
  }

  function setAmb(key) {
    if (key === "inn") {
      if (Audio2 && Audio2.setAmbFile) Audio2.setAmbFile("drizzle-indoor");
      return;
    }
      if (!M) return;
      if (ambKey === (key || "")) return;
      if (amb) { const old = amb; amb = null; fade(old, 0, 700, function () { try { old.pause(); } catch (e) {} }); }
      ambKey = key || "";
      if (!key || !has("sfx", key)) return;
      const cfg = M.sfx[key];
      amb = make(cfg.file, true, 0);
      amb.loop = true;
      amb.play().then(function () { fade(amb, muted ? 0 : (cfg.gain || 0.28), 900); })
        .catch(function () {});
      window.__novelAmb = { key: key, muted: muted, el: amb };
    }

    function playFade(kind, toGain, ms) {
      if (!M || !has("sfx", kind)) { note(kind); return null; }
      const cfg = M.sfx[kind];
      const a = new Audio(cfg.file);
      a.loop = !!cfg.loop;
      a.volume = 0;
      a.play().then(function () { fade(a, muted ? 0 : (toGain || cfg.gain || 0.3), ms || 1200); })
        .catch(function () {});
      return a;
    }

    function play(kind, gain) {
      if (!M || !has("sfx", kind)) { note(kind); return; }
      const cfg = M.sfx[kind];
      const a = new Audio(cfg.file);
      a.volume = muted ? 0 : (typeof gain === "number" ? gain : (cfg.gain || 0.6));
      a.play().catch(function () {});
    }

    function duckAmb(to, ms) {
      if (!amb) return;
      const t = ms || 5000;
      const base = (M && ambKey && M.sfx[ambKey]) ? (M.sfx[ambKey].gain || 0.2) : 0.2;
      fade(amb, muted ? 0 : base * (to === undefined ? 0 : to), t);
    }

    function duck(to, ms) {
      const t = ms || 3000;
      if (!curBgm) return;
      // 目标是"该曲目正常音量的 to 倍"，避免刚起播就被压到听不见
      const cfg = (M && M.bgm && M.bgm[curBgmKey]) ? M.bgm[curBgmKey] : null;
      const base = cfg ? (cfg.gain || 0.5) : 0.5;
      const target = muted ? 0 : base * (to || 0.4);
      fade(curBgm, target, t);
    }

    function stopBgm(ms) {
      const t = ms || 800;
      [bgmA, bgmB].forEach(function (a) {
        if (a) fade(a, 0, t, function () { try { a.pause(); } catch (e) {} });
      });
      bgmA = null; bgmB = null; curBgm = null; curBgmKey = "";
      window.__novelAudio = null;
    }

    function stopAll(ms) {
      [bgmA, bgmB, amb].forEach(function (a) {
        if (a) fade(a, 0, ms || 800, function () { try { a.pause(); } catch (e) {} });
      });
      curBgm = null; curBgmKey = ""; amb = null; ambKey = "";
    }

    function setMuted(v) {
      muted = v;
      try { localStorage.setItem(AUDIO_KEY, v ? "1" : "0"); } catch (e) {}
      if (curBgm) curBgm.volume = v ? 0 : (M && M.bgm[curBgmKey] ? (M.bgm[curBgmKey].gain || 0.5) : 0.5);
      if (amb) amb.volume = v ? 0 : (M && M.sfx[ambKey] ? (M.sfx[ambKey].gain || 0.28) : 0.28);
      const b = $("btnAudio");
      if (b) { b.textContent = v ? "静" : "乐"; b.classList.toggle("off", v); }
    }

    function unlock() {
      if (unlocked) return;
      unlocked = true;
      if (curBgmKey) { const k = curBgmKey; curBgmKey = ""; setBgm(k); }
      if (ambKey) { const k = ambKey; ambKey = ""; setAmb(k); }
    }

    function current() { return curBgmKey || null; }

    function setAmbFile(key) { setAmb(key); }

    return { setBgm, setAmb, setAmbFile, play, stopAll, stopBgm, setMuted, unlock, current, duck,
             innStart: innStart, innStop: innStop,
             heartStart: heartStart, heartStop: heartStop, duckAmb: duckAmb,
             hasSfx: function (k) { return has("sfx", k); },
             playFade: playFade,
             isMuted: function () { return muted; },
             hasManifest: function () { return !!M; } };
  })();

  /* ================================================================
     工具
     ================================================================ */
  let toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1900);
  }

  function scene() {
    const ch = chapterOf(state.cid);
    return ch && ch.scenes[state.si];
  }
  function line() {
    const sc = scene();
    return sc && sc.lines[state.li];
  }
  function totalScreens() {
    let n = 0;
    CHAPTERS.forEach(function (c) { c.scenes.forEach(function (s) { n += s.lines.length; }); });
    return n;
  }
  function screensBefore(cid, si, li) {
    let n = 0;
    for (let i = 0; i < CHAPTERS.length; i++) {
      const c = CHAPTERS[i];
      if (c.id === cid) {
        for (let j = 0; j < si; j++) n += c.scenes[j].lines.length;
        return n + li;
      }
      c.scenes.forEach(function (s) { n += s.lines.length; });
    }
    return n;
  }
  function isDirective(ln) { return !!(ln && ln.fx); }

  /* ================================================================
     存档
     ================================================================ */
  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        cid: state.cid, si: state.si, li: state.li,
        speed: speedIdx, seen: Object.keys(seenChapters), ts: Date.now()
      }));
    } catch (e) {}
  }
  function readSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); }
    catch (e) { return null; }
  }
  function progressText(s) {
    if (!s) return "";
    const ch = chapterOf(s.cid);
    if (!ch) return "";
    let done = 0, total = 0;
    ch.scenes.forEach(function (sc, j) {
      if (j < s.si) done += sc.lines.length;
      else if (j === s.si) done += Math.min(s.li, sc.lines.length);
      total += sc.lines.length;
    });
    const pct = total ? Math.round(done / total * 100) : 0;
    return ch.name.split("：")[0] + " · " + pct + "%";
  }

  /* ================================================================
     封面
     ================================================================ */
  function refreshMenu() {
    const s = readSave();
    const btn = $("mLoad");
    if (!btn) return;
    const ok = !!(s && chapterOf(s.cid));
    btn.disabled = !ok;
    btn.textContent = ok ? "读档 · " + progressText(s) : "读档";
  }

  /* 片段选择：按幕分组，列出每一场的「地点 · 时间 · 屏数」，点任意一处即可跳过去 */
  function buildChapterPanel() {
    if (!chapterBody) return;
    chapterBody.innerHTML = "";
    const s = readSave();
    const seen = (s && s.seen) || Object.keys(seenChapters);
    const NUM = ["序", "一", "二", "三"];

    CHAPTERS.forEach(function (c, idx) {
      const head = document.createElement("div");
      head.className = "seg-act";
      head.innerHTML = "<span class='ci-no'>" + NUM[idx] + "</span>" +
        "<span class='ci-name'>" + c.name.replace(/^[^：]*：/, "").replace(/（[^）]*）/, "") + "</span>";
      chapterBody.appendChild(head);

      c.scenes.forEach(function (sc, si) {
        const read = seen.indexOf(c.id) >= 0;
        const b = document.createElement("button");
        b.className = "seg-item" + (read ? "" : " unread");
        b.type = "button";
        b.innerHTML =
          "<span class='seg-txt'>" +
            "<span class='seg-place'>" + (sc.place || "—") + "</span>" +
            "<span class='seg-when'>" + (sc.when || "") + " · " + sc.lines.length + " 屏</span>" +
          "</span>" +
          "<span class='seg-go'>→</span>";
        b.addEventListener("click", function () {
          hideChapterPanel();
          if (mode === "play") {
            state = { cid: c.id, si: si, li: 0 };
            curBgKey = "";
            applyScene();
            persist();
          } else {
            enterStory(c.id, si, 0);
          }
        });
        chapterBody.appendChild(b);
      });
    });
  }
  function showChapterPanel() { buildChapterPanel(); chapterPanel.classList.add("show"); }
  function hideChapterPanel() { chapterPanel.classList.remove("show"); }

  /* ================================================================
     过场
     ================================================================ */
  function enterStory(cid, si, li) {
    if (mode === "play") return;
    mode = "enter";
    curtain.classList.add("on");
    titleScreen.classList.add("out");
    setTimeout(function () {
      startChapter(cid, si, li, false);
      titleScreen.style.display = "none";
      playScreen.classList.add("show");
      document.body.classList.add("playing");
      curtain.classList.remove("on");
      mode = "play";
      Audio2.unlock();
    }, 560);
  }

  function newGame() {
    Audio2.stopAll(600);
    state = { cid: CHAPTERS[0].id, si: 0, li: 0 };
    enterStory(state.cid, 0, 0);
  }

  function backToTitle() {
    stopTyping(); stopAuto();
    hideLog(); hideChapterPanel();
    Audio2.setAmb(null);
    if (Audio2 && Audio2.innStop) Audio2.innStop();
    cgKey = "";
    if (cgA) cgA.classList.remove("on");
    if (cgB) cgB.classList.remove("on");
    if (cgBlack) cgBlack.classList.remove("on");
    mode = "title";
    curtain.classList.add("on");
    setTimeout(function () {
      playScreen.classList.remove("show");
      document.body.classList.remove("playing", "flashback", "tearblur", "whiteout",
                                      "memory-mode", "freeze", "cutting");
      titleScreen.style.display = "";
      titleScreen.classList.remove("out");
      curtain.classList.remove("on");
      mode = "title";
      refreshMenu();
      Audio2.stopAll(900);
    }, 420);
  }

  /* ================================================================
     章节 / 场景
     ================================================================ */
  function startChapter(cid, si, li, fromPanel) {
    const ch = chapterOf(cid);
    if (!ch) { toast("这一章还没有内容"); return; }
    state = { cid: cid, si: si || 0, li: li || 0 };
    seenChapters[cid] = true;
    curBgKey = "";
    if (!fromPanel && mode === "play") {
      // 章节内跳转（一般不用）
    }
    applyScene();
    persist();
  }

  /* ---------- CG：双图层交叉淡入；null = 纯黑占位 ---------- */
  let cgShowing = 0, cgKey = "__init__";   // 用哨兵值，保证第一次 setCg(null) 也会生效
  function setCg(path) {
    path = path || "";
    if (path === cgKey) return;
    cgKey = path;
    if (!path) {
      if (cgA) cgA.classList.remove("on");
      if (cgB) cgB.classList.remove("on");
      if (cgBlack) cgBlack.classList.add("on");
      return;
    }
    const next = cgShowing === 0 ? cgB : cgA;
    const prev = cgShowing === 0 ? cgA : cgB;
    if (next) {
      next.style.backgroundImage = 'url("' + path + '")';
      next.classList.add("on");
    }
    if (prev) prev.classList.remove("on");
    if (cgBlack) cgBlack.classList.remove("on");
    cgShowing = 1 - cgShowing;
  }

  function applyScene() {
    const sc = scene();
    if (!sc) { finishChapter(); return; }
    sceneTag.textContent = (chapterOf(state.cid) || {}).name || sc.name || "";
    placeTag.textContent = sc.place || "";

    const kind = sc.fx.indexOf("flashbackIn") >= 0 ? "in"
               : sc.fx.indexOf("flashbackOut") >= 0 ? "out" : null;
    if (kind) { curBgKey = sc.bgKey; transitionTo(kind, sc); return; }

    // 换地点：黑切 + 地点卡（时间跳转类用短版）
    if (curBgKey && sc.bgKey !== curBgKey) { runCut(sc); return; }

    curBgKey = sc.bgKey;
    paintScene(sc);
    renderLine(true);
  }

  /* 场景切换：黑场 → 地点卡 → 新场景淡入 */
  function runCut(sc) {
    const veil = $("cutVeil");
    const card = $("placeCard");
    const shortMode = (sc.cutMode === "short");
    const T = shortMode
      ? { black: 170, cardIn: 250, cardOut: 1050, end: 1300 }
      : { black: 300, cardIn: 420, cardOut: 1900, end: 2200 };

    busy = true;
    stopTyping();
    contEl.classList.remove("show");
    document.body.classList.add("cutting");

    if (card) {
      $("pcWhen").textContent = sc.when || "";
      $("pcPlace").textContent = sc.place || "";
      card.classList.remove("show");
    }
    if (veil) veil.classList.add("on");

    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    later(function () { paintScene(sc); }, T.black);                 // 黑里换景
    later(function () { if (card) card.classList.add("show"); }, T.cardIn);
    later(function () { if (card) card.classList.remove("show"); }, T.cardOut);
    later(function () { if (veil) veil.classList.remove("on"); }, T.cardOut + 60);

    const finish = function () {
      timers.forEach(clearTimeout);
      skipCut = null;
      curBgKey = sc.bgKey;
      if (card) card.classList.remove("show");
      if (veil) veil.classList.remove("on");
      document.body.classList.remove("cutting");
      busy = false;
      renderLine(true);
    };
    // 地点卡出来之后再允许跳过，避免连点把卡完全略过
    later(function () { skipCut = finish; }, T.cardIn + 260);
    later(finish, T.end);
  }

  /* 只负责"把画面摆好"：背景、滤镜、音轨 */
  /* ================================================================
     结尾：播「最终重逢」影片 → 渐白 → 完
     ================================================================ */
  let endTimers = [];
  function playEnding() {
    busy = true;
    stopTyping();
    contEl.classList.remove("show");
    document.body.classList.add("video-mode");
    if (Audio2) {
      Audio2.setAmb(null);
      Audio2.setBgm("reunion");     // 拥抱时《重逢》继续
    }

    const v = $("endVideo");
    const fin = $("finCard");
    if (!v) { finishChapter(); return; }

    endTimers.forEach(clearTimeout);
    endTimers = [];
    v.classList.remove("away");
    v.classList.add("on");
    if (!v.getAttribute("src")) v.setAttribute("src", "novel/video/reunion.mp4");
    v.load();
    try { v.currentTime = 0; } catch (e) {}
    v.muted = true;                  // 用游戏内《重逢》当伴奏，避免两条音乐打架
    v.volume = 0;
    v.play().catch(function () {});

    const toWhite = function () {
      endTimers.forEach(clearTimeout);
      endTimers = [];
      skipCut = null;
      const bv = $("whiteVeil");
      if (bv) bv.classList.add("on");
      document.body.classList.add("whiteout");
      v.classList.add("away");
      endTimers.push(setTimeout(function () {
        v.classList.remove("on", "away");
        try { v.pause(); } catch (e) {}
        if (fin) fin.classList.add("on");
        document.body.classList.remove("cutting");
        document.body.classList.remove("video-mode");
        busy = false;
        if (fin) fin.onclick = function () {
          fin.classList.remove("on");
          fin.onclick = null;
          const bv2 = $("whiteVeil");
          if (bv2) bv2.classList.remove("on");
          document.body.classList.remove("whiteout");
          document.body.classList.remove("playing");
          showEndCard(null);
        };
      }, 1600));
    };

    v.addEventListener("ended", toWhite, { once: true });
    // 播放中允许点击跳过（3 秒后）
    endTimers.push(setTimeout(function () { skipCut = toWhite; }, 3000));
    // 兜底：万一没触发 ended
    endTimers.push(setTimeout(function () {
      if (busy && document.getElementById("finCard") && !document.getElementById("finCard").classList.contains("on")) toWhite();
    }, 25000));
  }

  function paintScene(sc) {
    setBg(sc);
    setCg(sc.cg || null);
    if (sc.amb === "drizzle-indoor") Audio2.innStart(); else Audio2.innStop();
    slowMode = sc.fx.indexOf("slow") >= 0 || !!(line() && line().slow);
    if (sc.bgm) Audio2.setBgm(sc.bgm);
    else if ("bgm" in sc) Audio2.stopBgm(700);   // 场景明确留白
    else Audio2.setBgm(chapterBgmKey(state.cid));
    Audio2.setAmb(sc.amb);
  }

  function transitionTo(kind, sc) {
    const goingIn = kind === "in";

    /* —— 回忆 → 现实：外界一记响，画面瞬间抽黑，再从黑里浮回来 —— */
    if (!goingIn) {
      busy = true;
      stopTyping();
      contEl.classList.remove("show");
      document.body.classList.add("cutting");

      const bv = $("blackVeil");
      const stim = (sc && sc.id === "act2.3") ? "horn" : "jolt";
      stimulusSound(stim);                       // 外界的刺激
      Audio2.stopAll(140);                       // 回忆里的声音被一并抽走

      if (bv) { bv.style.transition = "opacity .10s linear"; bv.classList.add("on"); }
      document.body.classList.add("instant-bg");

      const timers = [];
      const later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
      later(function () { paintScene(sc); setFlashback(false); }, 520);
      later(function () {
        if (bv) { bv.style.transition = "opacity .95s cubic-bezier(.2,.6,.2,1)"; bv.classList.remove("on"); }
      }, 620);

      const finishOut = function () {
        timers.forEach(clearTimeout);
        document.body.classList.remove("instant-bg");
        skipCut = null;
        if (bv) { bv.classList.remove("on"); bv.style.opacity = ""; }
        document.body.classList.remove("cutting");
        busy = false;
        renderLine(true);
      };
      later(function () { skipCut = finishOut; }, 700);
      later(finishOut, 1800);
      return;
    }

    busy = true;
    stopTyping();
    contEl.classList.remove("show");
    document.body.classList.add("cutting");

    if (pageTurn) {
      pageTurn.classList.remove("on", "out");
      if (ptYear) ptYear.textContent = (sc && sc.when ? sc.when.split("·")[0].trim() : "");
      if (ptPlace) ptPlace.textContent = (sc && sc.place) || "";
      if (ptSeal) ptSeal.textContent = goingIn ? "忆" : "今";
    }

    pageSound(goingIn ? "in" : "out");

    const timers = [];
    const later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };

    later(function () { if (pageTurn) pageTurn.classList.add("on"); }, 20);
    later(function () {
      paintScene(sc);
      setFlashback(goingIn);
    }, 140);
    later(function () { if (pageTurn) pageTurn.classList.add("out"); }, 1420);
    later(function () { if (pageTurn) pageTurn.classList.remove("on", "out"); }, 2150);

    const finish = function () {
      timers.forEach(clearTimeout);
      skipCut = null;
      if (pageTurn) pageTurn.classList.remove("on", "out");
      document.body.classList.remove("cutting");
      busy = false;
      renderLine(true);
    };
    later(function () { skipCut = finish; }, 1100);
    later(finish, 2200);
  }

  function chapterBgmKey(cid) {
    const M = window.AUDIO_MANIFEST;
    if (M && M.chapterBgm && M.chapterBgm[cid]) return M.chapterBgm[cid];
    const fallback = { prologue: "act0", act1: "act1", act2: "act2", finale: "act3" };
    return fallback[cid] || null;
  }

  let bgmBeforeFlash = null;      // 进入闪回前实际在放的曲子

  function setFlashback(on, prevBgm) {
    // 视觉主体交给 memory-mode（画幅/颗粒/字体），flashVeil 退为辅助
    document.body.classList.toggle("flashback", !!on);
    document.body.classList.toggle("memory-mode", !!on);
    if (flashVeil) flashVeil.classList.toggle("on", false);

    if (on) {
      // prevBgm 必须在换景之前抓，否则抓到的已经是 memory 了
      const cur = (typeof prevBgm === "string" && prevBgm) ? prevBgm : Audio2.current();
      bgmBeforeFlash = (cur && cur !== "memory") ? cur : null;
      Audio2.setBgm("memory");
    } else {
      // 精确恢复：原来没曲子就静音，绝不回落到"本章默认曲"
      if (bgmBeforeFlash) Audio2.setBgm(bgmBeforeFlash);
      else Audio2.stopBgm(900);
      bgmBeforeFlash = null;
    }
  }

  /* 外界刺激声：把他从回忆里拽出来的那一下（现场合成，不用素材） */
  let stimCtx = null;
  function stimulusSound(kind) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!stimCtx) stimCtx = new AC();
      const c = stimCtx, t0 = c.currentTime;

      if (kind === "horn") {
        // 老式汽车喇叭：两声方波，干、刺耳、没有音乐性
        [0, 0.26].forEach(function (off) {
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t0 + off);
          g.gain.exponentialRampToValueAtTime(0.16, t0 + off + 0.015);
          g.gain.setValueAtTime(0.16, t0 + off + 0.13);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.2);
          [415, 523].forEach(function (f) {
            const o = c.createOscillator();
            o.type = "square"; o.frequency.value = f;
            o.connect(g); o.start(t0 + off); o.stop(t0 + off + 0.22);
          });
          const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
          g.disconnect(); g.connect(lp).connect(c.destination);
        });
        return;
      }

      // 默认：金属撞击 + 硬噪声，像车厢猛地一甩
      const len = Math.floor(c.sampleRate * 0.22);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      const src = c.createBufferSource(); src.buffer = buf;
      const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900;
      const g1 = c.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.exponentialRampToValueAtTime(0.20, t0 + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      src.connect(hp).connect(g1).connect(c.destination);
      src.start(t0);

      const o = c.createOscillator(), g2 = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(150, t0);
      o.frequency.exponentialRampToValueAtTime(46, t0 + 0.32);
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.exponentialRampToValueAtTime(0.22, t0 + 0.012);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
      o.connect(g2).connect(c.destination);
      o.start(t0); o.stop(t0 + 0.4);
    } catch (e) {}
  }

  /* 书页转场音：白噪扫频（纸擦过）+ 落页低频一记，现场合成 */
  let fxCtx = null;
  function pageSound(dir) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!fxCtx) fxCtx = new AC();
      const c = fxCtx, t0 = c.currentTime, dur = 0.55;
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const k = i / len;
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 2.2) * (0.55 + 0.45 * Math.sin(k * 40));
      }
      const src = c.createBufferSource(); src.buffer = buf;
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(dir === "in" ? 2200 : 1500, t0);
      bp.frequency.exponentialRampToValueAtTime(dir === "in" ? 620 : 900, t0 + dur);
      const g1 = c.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.exponentialRampToValueAtTime(0.16, t0 + 0.06);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(bp).connect(g1).connect(c.destination);
      src.start(t0); src.stop(t0 + dur);

      const o = c.createOscillator(), g2 = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(dir === "in" ? 120 : 96, t0 + 0.42);
      o.frequency.exponentialRampToValueAtTime(52, t0 + 0.95);
      g2.gain.setValueAtTime(0.0001, t0 + 0.42);
      g2.gain.exponentialRampToValueAtTime(0.12, t0 + 0.5);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
      o.connect(g2).connect(c.destination);
      o.start(t0 + 0.42); o.stop(t0 + 1.05);
    } catch (e) {}
  }

  /* 转场用的"呼吸声"：现场合成，不需要素材 */
  let breathCtx = null;
  function breath(dir) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!breathCtx) breathCtx = new AC();
      const c = breathCtx, t0 = c.currentTime;
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = "sine";
      const from = dir === "in" ? 220 : 90;
      const to = dir === "in" ? 520 : 90;
      o.frequency.setValueAtTime(from, t0);
      o.frequency.exponentialRampToValueAtTime(to, t0 + 0.42);
      f.type = "lowpass"; f.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.connect(f).connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + 0.55);
    } catch (e) {}
  }

  /* ================================================================
     渲染
     ================================================================ */
  function renderLine(first) {
    const ln = line();
    if (!ln) { advanceScene(); return; }

    if (isDirective(ln)) { runDirective(ln); return; }

    if (ln.bg && ln.bg !== (bgKeyOfScene())) { /* 行级换背景（预留） */ }

    // 名牌：只有真的有人说话时才出现；旁白留空
    // 行级音效：可以是单条，也可以是 [{k,g}...]
    if (ln.sfx) {
      if (Array.isArray(ln.sfx)) {
        ln.sfx.forEach(function (item) { Audio2.play(item.k, item.g); });
      } else {
        Audio2.play(ln.sfx, ln.sfxGain);
      }
    }

    speakerEl.textContent = ln.who || "";
    speakerEl.classList.toggle("speaker--lead", ln.who === "他");
    speakerEl.classList.toggle("speaker--her", ln.who === "她");
    speakerEl.classList.remove("speaker--pov");
    slowMode = slowMode || !!ln.slow;
    if (ln.slow) slowMode = true;

    pushBacklog(ln);
    typeText(ln.text, ln);
    persist();
  }

  function bgKeyOfScene() {
    const sc = scene();
    return sc ? sc.bgKey : "";
  }

  function typeText(t, ln) {
    fullText = t || "";
    typing = true;
    lineEl.innerHTML = "";
    contEl.classList.remove("show");
    lineEl.classList.toggle("emph", !!(ln && ln.emph));

    const span = document.createElement("span");
    const caret = document.createElement("i");
    caret.className = "caret";
    lineEl.appendChild(span);
    lineEl.appendChild(caret);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      span.textContent = fullText;
      typing = false;
      onTyped(ln);
      return;
    }

    const base = SPEEDS[speedIdx];
    const gap = slowMode ? Math.round(base * 2.2) : base;
    let i = 0;
    clearInterval(typeTimer);
    typeTimer = setInterval(function () {
      i++;
      span.textContent = fullText.slice(0, i);
      if (i >= fullText.length) {
        clearInterval(typeTimer);
        typing = false;
        onTyped(ln);
      }
    }, gap);
  }

  function onTyped(ln) {
    const sc = scene();
    if (sc && state.li < sc.lines.length - 1) contEl.classList.add("show");
    if (ln && ln.pause) { clearTimeout(autoTimer); autoTimer = setTimeout(maybeAuto, ln.pause); return; }
    maybeAuto();
  }

  function maybeAuto() {
    if (!autoPlay) return;
    clearTimeout(autoTimer);
    const wait = (slowMode ? 1600 : 800) + fullText.length * (slowMode ? 70 : 40);
    autoTimer = setTimeout(function () { next(); }, wait);
  }

  function stopTyping() { clearInterval(typeTimer); typing = false; }

  function finishTyping() {
    stopTyping();
    lineEl.textContent = fullText;
    onTyped(line());
  }

  /* ================================================================
     推进
     ================================================================ */
  function next() {
    const sc = scene();
    if (!sc) return;
    if (isDirective(line())) return;   // 演出指令按自己的节拍走，点击不能越过
    if (state.li < sc.lines.length - 1) {
      state.li++;
      renderLine();
    } else {
      advanceScene();
    }
  }

  function advanceScene() {
    const ch = chapterOf(state.cid);
    if (state.si < ch.scenes.length - 1) {
      state.si++;
      state.li = 0;
      applyScene();
    } else {
      finishChapter();
    }
  }

  function finishChapter() {
    contEl.classList.remove("show");
    const ch = chapterOf(state.cid);
    const idx = CHAPTERS.indexOf(ch);
    state.li = Math.max(0, (ch.scenes[ch.scenes.length - 1] || { lines: [{}] }).lines.length - 1);

    speakerEl.textContent = "";
    lineEl.classList.remove("emph");
    lineEl.textContent = "—— " + ch.name.split("：")[0] + " 终 ——";
    Audio2.stopAll(1800);

    const nxt = CHAPTERS[idx + 1] || null;
    if (!nxt) {
      // 终幕：不要黑场+幕卡，直接让"拥抱"停在那里，卡片浮上来
      document.body.classList.remove("playing");
      document.body.classList.remove("cutting");
      showEndCard(null);
      return;
    }
    actTransition(nxt);
  }

  /* 幕间过场：黑场 → 幕名卡 → 下一幕 */
  function actTransition(nxt) {
    const veil = $("cutVeil");
    const card = $("actCard");

    /* 进终幕：不出幕卡，只黑一段，把悬念留住 */
    if (nxt && nxt.id === "finale") {
      busy = true;
      document.body.classList.add("cutting");
      const bv = $("blackVeil");
      if (veil) veil.classList.add("on");
      if (card) card.classList.remove("show");
      const timers2 = [];
      const go2 = function () {
        timers2.forEach(clearTimeout);
        skipCut = null;
        if (veil) veil.classList.remove("on");
        document.body.classList.remove("cutting");
        busy = false;
        document.body.classList.add("playing");
        startChapter(nxt.id, 0, 0);
      };
      timers2.push(setTimeout(function () { skipCut = go2; }, 1200));
      timers2.push(setTimeout(go2, 2800));
      return;
    }

    busy = true;
    document.body.classList.add("cutting");

    if (card) {
      const parts = nxt ? nxt.name.split("：") : ["终", ""];
      $("acName").textContent = nxt ? parts[0] : "终";
      $("acSub").textContent = nxt ? (parts[1] || "") : "";
      card.classList.remove("show");
    }
    if (veil) veil.classList.add("on");

    const timers = [];
    timers.push(setTimeout(function () { if (card) card.classList.add("show"); }, 620));

    const go = function (skip) {
      timers.forEach(clearTimeout);
      skipCut = null;
      if (card) card.classList.remove("show");
      if (veil) veil.classList.remove("on");
      document.body.classList.remove("cutting");
      busy = false;
      if (nxt) {
        document.body.classList.add("playing");
        startChapter(nxt.id, 0, 0);
      } else {
        document.body.classList.remove("playing");
        showEndCard(null);
      }
    };
    timers.push(setTimeout(function () { skipCut = function () { go(true); }; }, 900));
    timers.push(setTimeout(function () { go(false); }, 2600));
  }

  let endCardEl = null;
  function showEndCard(nxt) {
    hideEndCard();
    endCardEl = document.createElement("div");
    endCardEl.className = "end-card";
    endCardEl.innerHTML =
      "<div class='ec-hair'></div>" +
      "<button class='ec-btn' id='ecNext'>" + (nxt ? "继续 · " + nxt.name.split("：")[0] : "重看序幕") + "</button>" +
      "<button class='ec-btn' id='ecCover'>回到封面</button>";
    playScreen.appendChild(endCardEl);
    document.body.classList.add("ended");
    document.body.classList.remove("tearblur", "freeze");
    $("ecCover").addEventListener("click", function () { hideEndCard(); backToTitle(); });
    $("ecNext").addEventListener("click", function () {
      hideEndCard();
      if (nxt) { document.body.classList.add("playing"); startChapter(nxt.id, 0, 0); }
      else { backToTitle(); }
    });
  }
  function hideEndCard() {
    document.body.classList.remove("ended");
    if (endCardEl && endCardEl.parentNode) endCardEl.parentNode.removeChild(endCardEl);
    endCardEl = null;
  }

  /* ================================================================
     演出指令
     ================================================================ */
  function runDirective(ln) {
    const hold = ln.hold || 800;
    contEl.classList.remove("show");

    if (ln.fx === "cast") {
      showCast(ln.cast || "");
    } else if (ln.fx === "tearBlur") {
      document.body.classList.add("tearblur");
      Audio2.play("cry");
    } else if (ln.fx === "freeze") {
      document.body.classList.add("freeze");
    } else if (ln.fx === "ending") {
      playEnding();
      return;
    } else if (ln.fx === "fadeWhite") {
      // 终幕不再刷白：故事停在报社那张画上，直接出结束卡
      if (state.cid !== "finale") {
        document.body.classList.add("whiteout");
        if (whiteVeil) whiteVeil.classList.add("on");
      }
    } else if (ln.fx === "amb") {
      // 换环境音；素材还没到位就保持原样，不要突然变哑
      if (Audio2 && Audio2.hasSfx && Audio2.hasSfx(ln.amb)) Audio2.setAmb(ln.amb);
    } else if (ln.fx === "heartbeat") {
      if (Audio2 && Audio2.heartStart) {
        if (ln.delay) setTimeout(function () { Audio2.heartStart(ln.beats || 7); }, ln.delay);
        else Audio2.heartStart(ln.beats || 7);
      }
    } else if (ln.fx === "tinnitus") {
      // 环境音快速消失，耳鸣同时淡入；短暂停留后收掉（不要拖太长）
      if (Audio2 && Audio2.duckAmb) Audio2.duckAmb(0, ln.ms || 1200);
      if (Audio2 && Audio2.playFade) {
        const a = Audio2.playFade("tinnitus", 0.30, ln.fade || 1200);
        const hold = ln.sustain || 3200;
        if (a) setTimeout(function () {
          try {
            const from = a.volume, t0 = performance.now();
            (function f(now) {
              const k = Math.min(1, (now - t0) / 900);
              a.volume = from * (1 - k);
              if (k < 1) requestAnimationFrame(f); else a.pause();
            })(t0);
          } catch (e) {}
        }, hold);
      }
    } else if (ln.fx === "duckamb") {
      // 环境音渐渐退远（曲子不动）
      if (Audio2 && Audio2.duckAmb) {
        const to = (typeof ln.to === "number") ? ln.to : 0;
        const ms = ln.ms || 6000, d = ln.delay || 0;
        if (d) setTimeout(function () { Audio2.duckAmb(to, ms); }, d);
        else Audio2.duckAmb(to, ms);
      }
    } else if (ln.fx === "duck") {
      // 把正在放的曲子渐渐压低（不是掐断）
      if (Audio2 && Audio2.duck) {
        const t = ln.to || 0.4, ms = ln.ms || 4000, d = ln.delay || 0;
        if (d) setTimeout(function () { Audio2.duck(t, ms); }, d);
        else Audio2.duck(t, ms);
      }
    } else if (ln.fx === "cg") {
      setCg(ln.cg || null);
    } else if (ln.fx === "bgm") {
      if (ln.bgm) Audio2.setBgm(ln.bgm);
      else Audio2.stopBgm(1200);
    } else if (ln.fx === "silence") {
      Audio2.stopAll(900);
    } else if (ln.fx === "dove") {
      Audio2.play("dove");
    }

    setTimeout(function () {
      if (mode !== "play") return;
      if (state.li < scene().lines.length - 1) { state.li++; renderLine(); }
      else { advanceScene(); }
    }, hold);
  }

  function showCast(name) {
    if (!castChip) return;
    if (!name) { castChip.classList.remove("show"); return; }
    // 只显示身份（去掉括号里的外貌描写）
    castChip.textContent = name.replace(/（[^）]*）/g, "").replace(/\([^)]*\)/g, "").trim();
    castChip.classList.add("show");
    setTimeout(function () { castChip.classList.remove("show"); }, 2400);
  }

  /* ================================================================
     回顾 / 日志
     ================================================================ */
  function pushBacklog(ln) {
    backlog.push({ who: ln.who, text: ln.text });
    if (backlog.length > 200) backlog.shift();
  }
  function showLog() {
    if (!logPanel) return;
    logBody.innerHTML = "";
    backlog.slice(-80).forEach(function (b) {
      const d = document.createElement("div");
      d.className = "log-line";
      d.innerHTML = (b.who ? "<b>" + b.who + "</b>" : "") + "<span>" + escapeHtml(b.text) + "</span>";
      logBody.appendChild(d);
    });
    logPanel.classList.add("show");
    logBody.scrollTop = logBody.scrollHeight;
  }
  function hideLog() { if (logPanel) logPanel.classList.remove("show"); }
  function escapeHtml(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c];
    });
  }

  /* ================================================================
     自动播放
     ================================================================ */
  function toggleAuto() {
    autoPlay = !autoPlay;
    const b = $("btnAuto");
    if (b) { b.textContent = autoPlay ? "停" : "自"; b.classList.toggle("on", autoPlay); }
    if (autoPlay) { clearTimeout(autoTimer); if (!typing) maybeAuto(); toast("自动播放：开"); }
    else { stopAuto(); toast("自动播放：关"); }
  }
  function stopAuto() {
    autoPlay = false;
    clearTimeout(autoTimer);
    const b = $("btnAuto");
    if (b) { b.textContent = "自"; b.classList.remove("on"); }
  }

  /* ================================================================
     事件
     ================================================================ */
  function bind() {
    // 封面
    const mStart = $("mStart"), mLoad = $("mLoad"), mQuit = $("mQuit"),
          mChapter = $("mChapter"), titleBlock = $("titleBlock");
    if (mStart) mStart.addEventListener("click", newGame);
    if (mLoad) mLoad.addEventListener("click", loadGame);
    if (mQuit) mQuit.addEventListener("click", function () { location.href = "memory.html"; });
    if (mChapter) mChapter.addEventListener("click", showChapterPanel);
    if (titleBlock) {
      titleBlock.addEventListener("click", newGame);
      titleBlock.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); newGame(); }
      });
    }

    // 面板关闭
    if (chapterPanel) chapterPanel.addEventListener("click", function (e) {
      if (e.target === chapterPanel) hideChapterPanel();
    });
    if (logPanel) logPanel.addEventListener("click", function (e) {
      if (e.target === logPanel) hideLog();
    });

    // 故事壳
    // 点击画面任意处推进；工具条 / 封面 / 面板 / 章末卡 / 提示条除外
    const NO_ADVANCE = ".tools, .back-cover, .panel, .end-card, .toast, .cast-chip";
    const advanceAt = function (e) {
      if (mode !== "play") return;
      if (e.target.closest(NO_ADVANCE)) return;
      if (busy && skipCut) { skipCut(); return; }   // 转场中：点一下跳过
      if (busy || endCardEl) return;
      if (typing) { finishTyping(); return; }
      next();
    };
    if (playScreen) playScreen.addEventListener("click", advanceAt);
    // 竖屏 / 无 playScreen 内容区时兜底
    document.addEventListener("click", function (e) {
      if (mode !== "play") return;
      if (!playScreen || !playScreen.classList.contains("show")) return;
      if (e.target.closest("#playScreen")) return;   // 已由上面处理
      if (typeof e.clientX === "number" && e.clientX < 0) return;
      advanceAt(e);
    }, true);
    const backCover = $("backCover");
    if (backCover) backCover.addEventListener("click", function (e) {
      e.stopPropagation(); backToTitle();
    });

    const bSpeed = $("btnSpeed");
    if (bSpeed) bSpeed.addEventListener("click", function (e) {
      e.stopPropagation();
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      this.textContent = SPEED_LABELS[speedIdx];
      persist();
    });
    const bSave = $("btnSave");
    if (bSave) bSave.addEventListener("click", function (e) { e.stopPropagation(); persist(); toast("已存档"); });
    const bLoad = $("btnLoad");
    if (bLoad) bLoad.addEventListener("click", function (e) { e.stopPropagation(); loadGame(); });
    const bAuto = $("btnAuto");
    if (bAuto) bAuto.addEventListener("click", function (e) { e.stopPropagation(); toggleAuto(); });
    const bAudio = $("btnAudio");
    if (bAudio) bAudio.addEventListener("click", function (e) {
      e.stopPropagation();
      Audio2.setMuted(!Audio2.isMuted());
    });
    const bLog = $("btnLog");
    if (bLog) bLog.addEventListener("click", function (e) { e.stopPropagation(); showLog(); });
    const bScene = $("btnScene");
    if (bScene) bScene.addEventListener("click", function (e) { e.stopPropagation(); showChapterPanel(); });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (logPanel && logPanel.classList.contains("show")) { hideLog(); return; }
        if (chapterPanel && chapterPanel.classList.contains("show")) { hideChapterPanel(); return; }
        if (mode === "play" && !endCardEl) backToTitle();
        return;
      }
      if (mode !== "play") return;
      if (busy && skipCut && (e.key === " " || e.key === "Enter")) {
        e.preventDefault(); skipCut(); return;
      }
      if (endCardEl || busy) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (typing) { finishTyping(); return; }
        next();
      } else if (e.key === "l" || e.key === "L") {
        showLog();
      }
    });
  }

  /* 把存档坐标夹到当前剧本的合法范围内（文本重排后行数会变，旧档可能越界） */
  function clampPos(s) {
    const ch = chapterOf(s && s.cid);
    if (!ch || !ch.scenes.length) return null;
    let si = Math.max(0, Math.min(ch.scenes.length - 1, (s.si | 0)));
    const sc = ch.scenes[si];
    const len = (sc.lines || []).length;
    let li = Math.max(0, Math.min(Math.max(0, len - 1), (s.li | 0)));
    return { cid: s.cid, si: si, li: li, fixed: (si !== (s.si | 0) || li !== (s.li | 0)) };
  }

  function loadGame() {
    const s = readSave();
    if (!s || !chapterOf(s.cid)) { toast("没有存档"); return; }
    const pos = clampPos(s);
    if (!pos) { toast("没有存档"); return; }
    if (pos.fixed) s.si = pos.si, s.li = pos.li;
    speedIdx = typeof s.speed === "number" ? s.speed : 1;
    const bSpeed = $("btnSpeed");
    if (bSpeed) bSpeed.textContent = SPEED_LABELS[speedIdx];
    (s.seen || []).forEach(function (c) { seenChapters[c] = true; });

    if (mode === "play") {
      state = { cid: s.cid, si: s.si, li: s.li };
      applyScene();
    } else {
      enterStory(s.cid, s.si, s.li);
    }
    toast("已读档 · " + progressText(s));
  }

  /* ================================================================
     启动
     ================================================================ */
  function boot() {
    // 字体/黑幕
    const veil = $("bootVeil");
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (veil) veil.classList.add("gone");
        setTimeout(function () { if (veil && veil.parentNode) veil.parentNode.removeChild(veil); }, 1500);
      });
    });

    if (!NOVEL) {
      toast("剧本未加载：缺少 novel/script.js");
      if (titleScreen) titleScreen.classList.remove("out");
      return;
    }

    // 标题
    const mt = $("mainTitle");
    if (mt) mt.textContent = NOVEL.meta.title || "南行";
    document.title = (NOVEL.meta.title || "南行") + " · 文字冒险";

    // 存档里的速度 / 已读章节
    const s = readSave();
    if (s) {
      if (typeof s.speed === "number") speedIdx = s.speed;
      (s.seen || []).forEach(function (c) { seenChapters[c] = true; });
    }
    const bSpeed = $("btnSpeed");
    if (bSpeed) bSpeed.textContent = SPEED_LABELS[speedIdx];

    Audio2.setMuted(Audio2.isMuted());
    refreshMenu();
    bind();

    // URL 直达：?c=act2&s=0&l=0
    const q = new URLSearchParams(location.search);
    const c = q.get("c");
    if (c && chapterOf(c)) {
      enterStory(c, parseInt(q.get("s") || "0", 10), parseInt(q.get("l") || "0", 10));
    }
  }

  boot();
})();
