/* 論理で読む国語 */
"use strict";
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const main = $("#main");
  const backBtn = $("#backBtn");
  const where = $("#where");
  const APP = "論理で読む国語";

  const AB = { claim: "主張", abs: "まとめ", ex: "具体例", cite: "引用", meta: "比喩", q: "問い" };
  const SPAN = { "ta-a": "A", "ta-b": "B", "ta-c": "譲歩", "cz-c": "原因", "cz-e": "結果" };
  const MODES = [
    { id: "none", name: "ふつう" },
    { id: "ab", name: "A＝B" },
    { id: "ta", name: "対立" },
    { id: "cz", name: "因果" }
  ];
  const LEGEND = {
    none: { chips: [], text: "上のボタンで、文章の構図を色分けして見られる。" },
    ab: { chips: ["claim", "abs", "ex", "cite", "meta", "q"], text: "筆者の主張（抽象）＝具体例・引用・比喩。形を変えて、同じことをくり返している。四角で囲んだ言葉は目じるし。" },
    ta: { chips: ["ta-a", "ta-b", "ta-c"], text: "Aとくらべて、Bを言いたい。筆者はどちらの立場か。「もちろん〜」は譲歩（反対側を少しみとめる）。" },
    cz: { chips: ["cz-c", "cz-e"], text: "原因→結果。「〜からである」「〜からこそ」「だからこそ」が目じるし。" }
  };
  const CHIP_LABEL = Object.assign({}, AB, { "ta-a": "A 結果を急ぐ", "ta-b": "B 過程を見る", "ta-c": "譲歩", "cz-c": "原因", "cz-e": "結果" });
  // 段落メモの記号（紙に書く記号と同じ）
  const SYM = [
    { id: "claim", mark: "〰", name: "主張" },
    { id: "ex", mark: "( )", name: "例" },
    { id: "ta", mark: "⇔", name: "対立" },
    { id: "cz", mark: "→", name: "因果" },
    { id: "q", mark: "Q", name: "問い" }
  ];
  // ふりがな（中学で習う漢字と、むずかしい読み）。文章ごとのものは text.json の ruby
  const RUBY_UI = ["傍線(ぼうせん)", "比喩(ひゆ)", "抽象(ちゅうしょう)", "根拠(こんきょ)", "譲歩(じょうほ)", "要旨(ようし)",
    "抜(ぬ)き", "選択肢(せんたくし)", "押(お)す", "押(お)し", "扱(あつか)う", "与(あた)え", "一致(いっち)", "跡(あと)", "換(か)え",
    "頭括(とうかつ)", "尾括(びかつ)", "双括(そうかつ)"];

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても使える */ } }
  };
  const seen = new Set(store.get("ronri-seen", []));

  const cache = {};
  async function getJSON(url) {
    if (cache[url]) return cache[url];
    const res = await fetch(url);
    if (!res.ok) throw new Error(url);
    return (cache[url] = await res.json());
  }
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false && c !== "") e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const circled = (n) => "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳"[n - 1] || String(n);
  const paraOf = (sid) => parseInt(String(sid).match(/^p(\d+)/)[1], 10);

  /* ---------- ふりがな ----------
     「驚(おどろ)く」と書くと、本文の「驚く」の「驚」に「おどろ」を付ける */
  let rubyRules = [];
  let rubyRe = null;
  function setRuby(list) {
    const have = new Set();
    rubyRules = [];
    for (const item of list) {
      const mm = item.match(/^([^()]*?)([^()]+)\(([^)]+)\)(.*)$/);
      if (!mm) continue;
      // mm[1] は空。漢字の部分と読み、そのあとの送りがな
      const parts = [{ k: mm[2], r: mm[3] }];
      if (mm[4]) parts.push({ t: mm[4] });
      const surface = mm[2] + mm[4];
      if (!have.has(surface)) { have.add(surface); rubyRules.push({ surface, parts }); }
    }
    rubyRules.sort((a, b) => b.surface.length - a.surface.length);
    rubyRe = rubyRules.length ? new RegExp(rubyRules.map((r) => r.surface.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
  }
  const SKIP = "rt,ruby,.tag,.no-rb,textarea,input,script,style,.sy";
  function addRuby(root) {
    if (!rubyRe || !root) return;
    const nodes = [];
    if (root.nodeType === 3) { if (root.parentElement && !root.parentElement.closest(SKIP)) nodes.push(root); }
    else if (root.nodeType === 1) {
      if (root.closest(SKIP)) return;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => n.parentElement && n.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      while (w.nextNode()) nodes.push(w.currentNode);
    }
    for (const n of nodes) {
      const text = n.data;
      rubyRe.lastIndex = 0;
      if (!rubyRe.test(text)) continue;
      rubyRe.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, m;
      while ((m = rubyRe.exec(text))) {
        if (m.index > last) frag.append(text.slice(last, m.index));
        const rule = rubyRules.find((r) => r.surface === m[0]);
        for (const p of rule.parts) {
          if (p.t) frag.append(p.t);
          else frag.append(el("ruby", null, p.k, el("rt", null, p.r)));
        }
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.append(text.slice(last));
      n.replaceWith(frag);
    }
  }
  // 画面に足されたものに、自動でふりがなを付ける
  new MutationObserver((list) => {
    for (const mu of list) for (const n of mu.addedNodes) addRuby(n);
  }).observe(document.body, { childList: true, subtree: true });

  const rubyBtn = $("#rubyBtn");
  function applyRubyPref() {
    const on = store.get("ronri-ruby", true);
    document.body.classList.toggle("no-ruby", !on);
    rubyBtn.setAttribute("aria-pressed", String(on));
    rubyBtn.textContent = on ? "ふりがな" : "ふりがな ✕";
    rubyBtn.setAttribute("aria-label", on ? "ふりがな：表示中" : "ふりがな：かくしている");
  }
  rubyBtn.addEventListener("click", () => { store.set("ronri-ruby", !store.get("ronri-ruby", true)); applyRubyPref(); });
  applyRubyPref();
  setRuby(RUBY_UI);

  /* ---------- 本文の書式を読む ----------
     {表記|見出し語}  … 語の説明
     《ab:言葉》      … 目じるしの言葉（ab・ta・cz）
     [ta-a:…]        … 構図の範囲（ta-a・ta-b・ta-c・cz-c・cz-e） */
  function parse(s, i, stop) {
    const out = [];
    let buf = "";
    const flush = () => { if (buf) { out.push({ type: "text", v: buf }); buf = ""; } };
    while (i < s.length) {
      const c = s[i];
      if (stop && c === stop) { flush(); return [out, i + 1]; }
      if (c === "{") {
        const j = s.indexOf("}", i);
        const [disp, key] = s.slice(i + 1, j).split("|");
        flush(); out.push({ type: "w", disp, key: key || disp }); i = j + 1;
      } else if (c === "《" || c === "[") {
        const j = s.indexOf(":", i);
        const code = s.slice(i + 1, j);
        const [kids, k] = parse(s, j + 1, c === "《" ? "》" : "]");
        flush(); out.push({ type: c === "《" ? "sig" : "span", code, kids }); i = k;
      } else { buf += c; i++; }
    }
    flush();
    return [out, i];
  }
  function build(nodes, glossary) {
    const frag = document.createDocumentFragment();
    for (const n of nodes) {
      if (n.type === "text") frag.append(n.v);
      else if (n.type === "w") {
        const b = el("button", { type: "button", class: "w" + (seen.has(n.key) ? " seen" : ""), "data-key": n.key }, n.disp);
        b.addEventListener("click", () => openWord(n.key, glossary, b));
        frag.append(b);
      } else if (n.type === "sig") {
        frag.append(el("span", { class: "sig", "data-m": n.code }, build(n.kids, glossary)));
      } else if (n.type === "span") {
        frag.append(el("span", { class: "sp sp-" + n.code, "data-m": n.code.slice(0, 2) },
          el("span", { class: "tag " + n.code }, SPAN[n.code]), build(n.kids, glossary)));
      }
    }
    return frag;
  }

  /* ---------- 語の説明 ---------- */
  const sheet = $("#sheet");
  let lastWordBtn = null;
  function openWord(key, glossary, btn) {
    const g = glossary[key] || {};
    $("#sheetWord").textContent = key;
    $("#sheetYomi").textContent = g.y && g.y !== key ? "（" + g.y + "）" : "";
    $("#sheetMean").textContent = g.m || "";
    $("#sheetEx").textContent = [g.ex, g.pair].filter(Boolean).join("　");
    sheet.hidden = false;
    lastWordBtn = btn;
    $("#sheetClose").focus();
    if (!seen.has(key)) {
      seen.add(key); store.set("ronri-seen", [...seen]);
      document.querySelectorAll('.w[data-key="' + CSS.escape(key) + '"]').forEach((b) => b.classList.add("seen"));
    }
  }
  function closeWord() { sheet.hidden = true; if (lastWordBtn && lastWordBtn.isConnected) lastWordBtn.focus(); }
  $("#sheetClose").addEventListener("click", closeWord);
  sheet.addEventListener("click", (e) => { if (e.target === sheet) closeWord(); });

  /* ---------- 段落を開くシート ---------- */
  const psheet = $("#psheet");
  let lastPBtn = null;
  function closePara() { psheet.hidden = true; if (lastPBtn && lastPBtn.isConnected) lastPBtn.focus(); }
  $("#psheetClose").addEventListener("click", closePara);
  psheet.addEventListener("click", (e) => { if (e.target === psheet) closePara(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!sheet.hidden) closeWord(); else if (!psheet.hidden) closePara();
  });

  /* ---------- 画面の切り替え ---------- */
  backBtn.addEventListener("click", () => { location.hash = "#/"; });
  window.addEventListener("hashchange", route);

  async function route() {
    sheet.hidden = true; psheet.hidden = true;
    const h = location.hash.replace(/^#\/?/, "");
    helpBtn.hidden = !h;
    try {
      if (h === "guide") await showGuide();
      else if (h === "reading") await showCards();
      else if (h.startsWith("step/")) await showStep(parseInt(h.slice(5), 10));
      else if (h.startsWith("t/")) await showText(decodeURIComponent(h.slice(2)));
      else await showMenu();
    } catch (e) {
      console.error(e);
      main.replaceChildren(el("p", null, "読みこめませんでした。電波のある所で開き直してください。"));
    }
    main.scrollTop = 0;
    main.focus({ preventScroll: true });
  }

  /* ---------- メニュー ---------- */
  async function showMenu() {
    backBtn.hidden = true; where.textContent = APP; document.title = APP;
    setRuby(RUBY_UI);
    const [idx, guide, rd] = await Promise.all([getJSON("texts/index.json"), getJSON("texts/guide.json"), getJSON("texts/reading.json")]);
    const howto = el("ol", null, guide.howto.map((t) => el("li", null, t)));
    const frag = [
      el("div", { class: "about" },
        el("p", null, "高校入試の国語（読解）の練習アプリ。短い文から少しずつ長くして、文章の「論理の構図」と問題の解き方を身につける。むずかしい言葉も覚えられる。"),
        el("details", null, el("summary", null, "使い方"), howto)),
      el("button", { type: "button", class: "big-btn guide", onclick: () => { location.hash = "#/guide"; } },
        el("span", { class: "num" }, "コツ"),
        el("span", { class: "txt" }, el("div", { class: "t" }, guide.title), el("div", { class: "sub" }, "筆者の目で読む・A＝B・対立・因果"))),
      el("button", { type: "button", class: "big-btn guide", onclick: () => { location.hash = "#/reading"; } },
        el("span", { class: "num" }, "読み方"),
        el("span", { class: "txt" }, el("div", { class: "t" }, rd.title), el("div", { class: "sub" }, rd.sub + "（カード" + rd.cards.length + "枚）")))
    ];
    for (const tr of idx.tracks) {
      frag.push(el("div", { class: "track" }, el("span", { class: "track-name" }, tr.name), el("span", { class: "group-note" }, tr.note)));
      for (const s of tr.steps) {
        const head = el("div", { class: "t" }, s.title);
        const num = el("span", { class: "num" }, String(s.no));
        if (s.soon) {
          frag.push(el("div", { class: "big-btn soon", "aria-disabled": "true" }, num,
            el("span", { class: "txt" }, el("div", { class: "stepno" }, "ステップ" + s.no), head, el("div", { class: "sub" }, s.sub), el("div", { class: "meta" }, el("span", { class: "pill" }, "準備中")))));
        } else if (s.route) {
          const res = store.get(stepKey(s.no, s.ver), {});
          const ok = Object.values(res).filter((v) => v === "ok").length;
          const tried = Object.keys(res).length;
          frag.push(el("button", { type: "button", class: "big-btn", onclick: () => { location.hash = "#/" + s.route; } }, num,
            el("span", { class: "txt" }, el("div", { class: "stepno" }, "ステップ" + s.no), head, el("div", { class: "sub" }, s.sub),
              el("div", { class: "meta" }, el("span", { class: "muted" }, s.count),
                tried ? el("span", { class: "pill" + (ok === s.n ? " done" : "") }, "正解 " + ok + "/" + s.n) : null))));
        }
        for (const it of s.items || []) {
          const res = store.get("ronri-res-" + it.id, {});
          const ok = Object.values(res).filter((v) => v === "ok").length;
          const tried = Object.keys(res).length;
          frag.push(el("button", { type: "button", class: "big-btn", onclick: () => { location.hash = "#/t/" + encodeURIComponent(it.id); } },
            el("span", { class: "num" }, String(s.no)),
            el("span", { class: "txt" },
              el("div", { class: "stepno" }, "ステップ" + s.no + "　" + s.title + "　" + it.genre + " " + it.no),
              el("div", { class: "t" }, it.title),
              el("div", { class: "sub" }, it.lead),
              el("div", { class: "meta" },
                el("span", { class: "muted" }, "約" + it.chars + "字・問題" + it.q + "問"),
                tried ? el("span", { class: "pill" + (ok === it.q ? " done" : "") }, "正解 " + ok + "/" + it.q) : null))));
        }
      }
    }
    main.replaceChildren(...frag);
  }

  /* ---------- コツのページ ---------- */
  async function showGuide() {
    setRuby(RUBY_UI);
    const g = await getJSON("texts/guide.json");
    backBtn.hidden = false; where.textContent = g.title; document.title = g.title + "｜" + APP;
    main.replaceChildren(
      el("h1", null, g.title),
      el("p", { class: "muted" }, g.lead),
      ...g.sections.map((s) => el("section", { class: "gsec" },
        el("h3", null, el("span", { class: "no" }, s.no), s.title),
        el("div", { html: s.html }))),
      el("div", { class: "nav-bottom" }, el("button", { type: "button", class: "go", onclick: () => { location.hash = "#/reading"; } }, "長文の読み方へ"))
    );
  }

  /* ---------- 長文の読み方（カード） ---------- */
  async function showCards() {
    setRuby(RUBY_UI);
    const r = await getJSON("texts/reading.json");
    backBtn.hidden = false; where.textContent = r.title; document.title = r.title + "｜" + APP;
    let i = Math.min(store.get("ronri-card", 0), r.cards.length - 1);
    const box = el("div", { class: "cardview" });
    const dots = el("div", { class: "dots", role: "group", "aria-label": "問題をえらぶ" });
    const count = el("div", { class: "count-c" });
    const prev = el("button", { type: "button", class: "nav-btn" }, "◀ 前へ");
    const next = el("button", { type: "button", class: "nav-btn go" }, "次へ ▶");
    function show() {
      store.set("ronri-card", i);
      const c = r.cards[i];
      box.replaceChildren(el("section", { class: "gsec card-one" },
        el("h3", null, el("span", { class: "no" }, String(i + 1)), c.title), el("div", { html: c.html })));
      dots.replaceChildren(...r.cards.map((_, j) => el("span", { class: "dot" + (j === i ? " on" : "") })));
      count.textContent = (i + 1) + " / " + r.cards.length;
      prev.disabled = i === 0;
      next.textContent = i === r.cards.length - 1 ? "文章を読みにいく ▶" : "次へ ▶";
      main.scrollTop = 0;
    }
    prev.addEventListener("click", () => { if (i > 0) { i--; show(); } });
    next.addEventListener("click", () => { if (i < r.cards.length - 1) { i++; show(); } else { location.hash = "#/"; } });
    let sx = null;
    box.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (dx < -60) next.click(); else if (dx > 60 && i > 0) prev.click();
    });
    main.replaceChildren(el("div", { class: "card-top" }, dots, count), box, el("div", { class: "card-nav" }, prev, next));
    show();
  }

  /* ---------- ステップ0〜4（短い文章の練習） ---------- */
  const stepKey = (no, ver) => "ronri-step-" + no + "-v" + (ver || 1);
  const STEP_CARD = { 0: step0Card, 1: step1Card, 2: step2Card, 3: step3Card, 4: step4Card };
  async function showStep(n) {
    const d = await getJSON("texts/step" + n + ".json");
    setRuby(RUBY_UI.concat(d.ruby || []));
    backBtn.hidden = false; where.textContent = "ステップ" + n; document.title = d.title + "｜" + APP;
    const RES = stepKey(n, d.ver);
    const res = store.get(RES, {});
    const setRes = (id, v) => { res[id] = v; store.set(RES, res); drawDots(); };
    // 出す順番。shuffle のステップは、はじめて開いたときに順番をまぜて、その順番を保存する
    let items = d.items;
    if (d.shuffle) {
      let order = store.get(RES + "-order", null);
      const N = d.items.length;
      const valid = Array.isArray(order) && order.length === N && order.slice().sort((x, y) => x - y).every((v, k) => v === k);
      if (!valid) {
        do {
          order = [...Array(N).keys()];
          for (let k = N - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [order[k], order[r]] = [order[r], order[k]]; }
        } while (N > 2 && order.some((v, k) => k > 0 && v === order[k - 1] + 1));
        store.set(RES + "-order", order);
      }
      items = order.map((k) => d.items[k]);
    }
    let i = Math.min(store.get(RES + "-at", 0), items.length - 1);
    const allDone = () => items.every((it) => res[it.id]);
    // 全部終わっているときは、1問目から見直せるようにする
    if (allDone()) i = 0;
    const firstOpen = () => { const k = items.findIndex((it) => !res[it.id]); return k < 0 ? items.length - 1 : k; };

    const lesson = el("details", { class: "lesson", open: Object.keys(res).length === 0 ? true : null },
      el("summary", null, "見分け方・考え方"),
      d.lesson.map((s) => el("section", { class: "gsec" }, el("h3", null, s.title), el("div", { html: s.html }))));
    const dots = el("div", { class: "dots", role: "group", "aria-label": "問題をえらぶ" });
    const count = el("div", { class: "count-c" });
    const box = el("div");
    const prev = el("button", { type: "button", class: "nav-btn" }, "◀ 前へ");
    const next = el("button", { type: "button", class: "nav-btn go" }, "次へ ▶");
    const nextHint = el("p", { class: "next-hint", "aria-live": "polite" });
    const doneNote = el("p", { class: "done-note", hidden: true }, "全部終わっている。点を押すと好きな問題を見直せる。全部やり直すときは、下の「最初からやり直す」を押す。");
    const resetB = el("button", { type: "button", class: "small-btn" }, "↺ 最初からやり直す");
    resetB.addEventListener("click", () => {
      if (!resetB.dataset.sure) { resetB.dataset.sure = "1"; resetB.textContent = "もう一度押すと、このステップの記録が消える"; return; }
      try { [RES, RES + "-at", RES + "-order"].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* 保存できない端末 */ }
      showStep(n).then(() => { main.scrollTop = 0; });
    });
    function drawDots() {
      // 答えるまで「次へ」は押せない
      const answered = !!res[items[i].id];
      next.disabled = !answered;
      nextHint.textContent = answered ? "" : "答えると「次へ」が押せるようになる";
      // 点を押すと、その問題へ（答えた問題と、次に解く問題だけ）
      const fo = firstOpen();
      dots.replaceChildren(...items.map((it, j) => {
        const can = j <= fo || !!res[it.id];
        const b = el("button", { type: "button", class: "dot" + (j === i ? " on" : "") + (res[it.id] ? " r-" + res[it.id] : ""), "aria-label": (j + 1) + "問目", disabled: !can });
        b.addEventListener("click", () => { i = j; show(); box.scrollIntoView({ block: "start" }); });
        return b;
      }));
      doneNote.hidden = !allDone();
      const ok = Object.values(res).filter((v) => v === "ok").length;
      count.textContent = (i + 1) + " / " + items.length + (Object.keys(res).length ? "　正解 " + ok : "");
    }
    function show() {
      store.set(RES + "-at", i);
      drawDots();
      box.replaceChildren(STEP_CARD[n](d, items[i], setRes));
      prev.disabled = i === 0;
      next.textContent = i === items.length - 1 ? "メニューにもどる ▶" : "次へ ▶";
    }
    prev.addEventListener("click", () => { if (i > 0) { i--; show(); box.scrollIntoView({ block: "start" }); } });
    next.addEventListener("click", () => {
      if (!res[items[i].id]) return;
      if (i < items.length - 1) { i++; show(); box.scrollIntoView({ block: "start" }); } else location.hash = "#/";
    });
    main.replaceChildren(
      el("h1", null, "ステップ" + n + "　" + d.title),
      el("p", { class: "muted" }, d.sub),
      lesson,
      doneNote,
      el("div", { class: "card-top" }, dots, count),
      box,
      el("div", { class: "card-nav" }, prev, next),
      nextHint,
      el("div", { class: "btns center" }, resetB));
    show();
  }
  const verdict = (ok, txt) => el("div", { class: "verdict " + (ok ? "ok" : "ng") }, txt);
  const againBtn = (fn) => el("button", { type: "button", class: "small-btn", onclick: fn }, "もう一度");
  const goDown = (node) => setTimeout(() => node.scrollIntoView({ behavior: "smooth", block: "nearest" }), 30);

  /* ステップ0：文の骨組み */
  function step0Card(d, it, setRes) {
    const card = el("section", { class: "qcard" });
    let phase = "pred", miss = 0, anyMiss = false;
    const guide = el("p", { class: "qtext" });
    const msg = el("p", { class: "msg", "aria-live": "polite" });
    const btns = it.chunks.map((c, j) => el("button", { type: "button", class: "chunk" }, c));
    const ex = el("div", { class: "explain", hidden: true });
    const setGuide = () => {
      guide.replaceChildren(...(phase === "pred"
        ? [el("b", null, "① 述語"), "をタップしよう（文の最後の「どうする・どんなだ・〜である」）"]
        : [el("b", null, "② 主語"), "をタップしよう（述語に「何が？」「何は？」と聞く）"]));
    };
    function finish() {
      phase = "done";
      guide.textContent = "骨組みが見つかった。主語と述語をつなげて読もう。";
      btns.forEach((b) => { b.disabled = true; });
      (it.extra || []).forEach((e) => btns[e.i].classList.add("extra"));
      setRes(it.id, anyMiss ? "ng" : "ok");
      ex.replaceChildren(
        verdict(!anyMiss, anyMiss ? "骨組みを確かめよう" : "正解！"),
        el("div", { class: "bone" }, el("span", { class: "bone-lab" }, "骨組み"), el("span", { class: "chunk subj" }, it.chunks[it.subj]), el("span", { class: "bone-ar" }, "＋"), el("span", { class: "chunk pred" }, it.chunks[it.pred])),
        (it.extra || []).length ? el("div", { class: "bone" }, el("span", { class: "bone-lab" }, "意味を足す"),
          ...it.extra.map((e) => el("span", { class: "chunk extra" }, el("span", { class: "eq" }, e.q), it.chunks[e.i]))) : "",
        (it.extra || []).length ? el("p", { class: "bone-sent" }, "→ ",
          el("b", null, [it.subj, it.pred].concat(it.extra.map((e) => e.i)).sort((a, b) => a - b).map((k) => it.chunks[k]).join("").replace(/、(?=[^、]*。$)/, "").replace(/、、/g, "、"))) : "",
        el("p", null, it.why),
        el("div", { class: "btns" }, againBtn(() => card.replaceWith(step0Card(d, it, setRes)))));
      ex.hidden = false; msg.textContent = ""; goDown(ex);
    }
    btns.forEach((b, j) => b.addEventListener("click", () => {
      const want = phase === "pred" ? it.pred : it.subj;
      if (j === want) {
        b.classList.add(phase === "pred" ? "pred" : "subj");
        miss = 0;
        if (phase === "pred") { phase = "subj"; setGuide(); msg.textContent = "述語は「" + it.chunks[it.pred] + "」。次は主語。"; }
        else finish();
      } else {
        miss++; anyMiss = true;
        b.classList.add("shake"); setTimeout(() => b.classList.remove("shake"), 400);
        if (miss >= 2) {
          btns[want].classList.add(phase === "pred" ? "pred" : "subj");
          miss = 0;
          if (phase === "pred") { phase = "subj"; setGuide(); msg.textContent = "述語は「" + it.chunks[it.pred] + "」。次は主語。"; }
          else finish();
        } else msg.textContent = phase === "pred" ? "ちがうよ。文のいちばん最後を見てみよう。" : "ちがうよ。「何が" + it.chunks[it.pred].replace(/。$/, "") + "？」と聞いてみよう。";
      }
    }));
    setGuide();
    card.append(guide, el("div", { class: "chunks" }, btns), msg, ex);
    return card;
  }

  /* ステップ1：文と文のつながり（接続語を入れて確かめる） */
  function step1Card(d, it, setRes) {
    const card = el("section", { class: "qcard" });
    const blank = el("span", { class: "blank" }, "（　　）");
    const btns = d.conj.map((c) => el("button", { type: "button", class: "conjb" }, c.w));
    const ex = el("div", { class: "explain", hidden: true });
    btns.forEach((b, pick) => b.addEventListener("click", () => {
      const ok = d.conj[pick].w === it.ans;
      const A = d.conj.find((x) => x.w === it.ans);
      setRes(it.id, ok ? "ok" : "ng");
      btns.forEach((bb, k) => { bb.disabled = true; if (d.conj[k].w === it.ans) bb.classList.add("right"); else if (k === pick) bb.classList.add("wrong"); });
      blank.textContent = "（" + it.ans + "）"; blank.classList.add("filled", "ans");
      ex.replaceChildren(
        verdict(ok, ok ? "正解！" : "答えは「" + it.ans + "」"),
        ok ? "" : el("p", { class: "muted small" }, "「" + d.conj[pick].w + "」は「" + d.conj[pick].name + "」のつながり。この2つの文は「" + A.name + "」のつながりになっている。"),
        el("div", { class: "relbox" }, el("span", { class: "relmark" }, A.mark), el("span", null, el("b", null, A.name), "：", A.tip)),
        el("p", null, it.why),
        el("div", { class: "btns" }, againBtn(() => card.replaceWith(step1Card(d, it, setRes)))));
      ex.hidden = false; goDown(ex);
    }));
    card.append(
      el("p", { class: "qtext" }, "（　）に入る言葉はどれ？ 頭の中で入れて読んでみてから選ぼう。"),
      el("div", { class: "passage" }, it.a, el("br"), blank, "、", it.b),
      el("div", { class: "conjs" }, btns),
      ex);
    return card;
  }

  /* ステップ2：段落の型と要約（本文の文をそのまま消す） */
  function step2Card(d, it, setRes) {
    const card = el("section", { class: "qcard" });
    const T = Object.fromEntries(d.types.map((t) => [t.id, t]));
    const struck = new Set();
    let unlocked = false, okA = false;
    const sBtns = it.sents.map((s, j) => {
      const b = el("button", { type: "button", class: "sentb locked", "aria-pressed": "false", "aria-disabled": "true" },
        el("span", { class: "sno" }, String(j + 1)), el("span", { class: "st" }, s.t));
      b.addEventListener("click", () => {
        if (!unlocked || b.disabled) return;
        if (struck.has(j)) struck.delete(j); else struck.add(j);
        b.setAttribute("aria-pressed", String(struck.has(j)));
      });
      return b;
    });
    const sents = el("div", { class: "sents" }, sBtns);
    const exA = el("div", { class: "explain", hidden: true });
    const partB = el("div", { hidden: true });
    const tBtns = d.types.map((t) => el("button", { type: "button", class: "typeb" }, el("b", null, t.name), el("span", { class: "fig" }, t.fig)));
    tBtns.forEach((b, j) => b.addEventListener("click", () => {
      okA = d.types[j].id === it.type;
      tBtns.forEach((bb, k) => { bb.disabled = true; if (d.types[k].id === it.type) bb.classList.add("right"); else if (k === j) bb.classList.add("wrong"); });
      exA.replaceChildren(verdict(okA, okA ? "正解！" : "答えは「" + T[it.type].name + "」"), el("p", null, it.typeWhy));
      exA.hidden = false; partB.hidden = false;
      unlocked = true;
      sBtns.forEach((sb) => { sb.classList.remove("locked"); sb.removeAttribute("aria-disabled"); });
      goDown(partB);
    }));
    const exB = el("div", { class: "explain", hidden: true });
    const check = el("button", { type: "button", class: "go" }, "答え合わせ");
    check.addEventListener("click", () => {
      let allOk = true;
      sBtns.forEach((b, j) => {
        const s = it.sents[j], del = struck.has(j);
        const good = s.k === "opt" || (s.k === "del") === del;
        if (!good) allOk = false;
        b.disabled = true;
        b.classList.add(good ? "right" : "wrong");
        b.append(el("span", { class: "sres" }, el("span", { class: "rl" }, s.r),
          s.k === "opt" ? "どちらでもよい" : s.k === "del" ? (del ? "○ 消す" : "× 消す文") : (del ? "× 残す文" : "○ 残す")));
      });
      check.disabled = true;
      setRes(it.id, okA && allOk ? "ok" : "ng");
      exB.replaceChildren(
        verdict(allOk, allOk ? "うまく消せた！" : "上の文で、消す文・残す文を確かめよう"),
        el("p", { class: "tmpl" }, "要約の型：", el("b", null, T[it.type].tmpl)),
        el("div", { class: "model" }, "要約：" + it.summary),
        el("p", { class: "muted" }, it.note),
        el("div", { class: "btns" }, againBtn(() => card.replaceWith(step2Card(d, it, setRes)))));
      exB.hidden = false; goDown(exB);
    });
    partB.append(
      el("p", { class: "qtext hl" }, el("b", null, "2. "), "上の文のうち、要約にいらない文（例・譲歩など）をタップして消そう。"),
      el("div", { class: "btns" }, check, el("button", { type: "button", class: "small-btn", onclick: () => sents.scrollIntoView({ behavior: "smooth", block: "start" }) }, "▲ 文にもどる")),
      exB);
    card.append(
      el("p", { class: "muted small" }, "段落を読もう（文に番号がついている）"),
      sents,
      el("p", { class: "qtext" }, el("b", null, "1. "), "この段落の型は、どれ？"),
      el("div", { class: "types" }, tBtns), exA, partB);
    return card;
  }

  /* ステップ3：段落のつながり（段落メモ＋段落どうしの関係） */
  function step3Card(d, it, setRes) {
    const card = el("section", { class: "qcard" });
    const memos = it.paras.map(() => new Set());
    const relRes = {};
    const parts = [el("h3", { class: "ptitle" }, it.title)];
    it.paras.forEach((p, i) => {
      if (i > 0) {
        const r = it.rel.find((x) => x.to === i + 1);
        if (r) {
          const ex = el("div", { class: "explain", hidden: true });
          const rb = d.rels.map((x) => el("button", { type: "button", class: "relb" }, x.name));
          rb.forEach((b, j) => b.addEventListener("click", () => {
            const ok = r.ok.includes(d.rels[j].id);
            relRes[r.to] = ok;
            rb.forEach((bb, k) => { bb.disabled = true; if (r.ok.includes(d.rels[k].id)) bb.classList.add("right"); else if (k === j) bb.classList.add("wrong"); });
            const ans = d.rels.find((x) => x.id === r.ans).name;
            ex.replaceChildren(verdict(ok, ok ? "正解！" : "答えは「" + ans + "」"), el("p", null, r.why));
            ex.hidden = false;
            if (Object.keys(relRes).length === it.rel.length) setRes(it.id, Object.values(relRes).every(Boolean) ? "ok" : "ng");
          }));
          parts.push(el("div", { class: "relq" },
            el("p", { class: "qtext" }, circled(i + 1) + " は、" + circled(i) + " に対して何をしている？"),
            el("div", { class: "rels" }, rb), ex));
        }
      }
      const symRow = el("div", { class: "memo-row" }, SYM.map((s) => {
        const b = el("button", { type: "button", class: "symb s-" + s.id, "aria-pressed": "false" }, el("span", { class: "sy" }, s.mark), el("span", { class: "nm" }, s.name));
        b.addEventListener("click", () => {
          if (memos[i].has(s.id)) memos[i].delete(s.id); else memos[i].add(s.id);
          b.setAttribute("aria-pressed", String(memos[i].has(s.id)));
        });
        return b;
      }));
      const pt = el("div", { class: "ptext" }, p);
      parts.push(el("div", { class: "reading-p" },
        el("div", { class: "para" }, el("span", { class: "pno" }, circled(i + 1)), pt),
        el("div", { class: "memo" }, el("div", { class: "memo-head" }, el("b", null, circled(i + 1) + " の段落メモ"), el("span", { class: "muted" }, "（いくつ選んでもよい）")), symRow)));
    });
    const cmp = el("div", { class: "explain", hidden: true });
    const cmpBtn = el("button", { type: "button", class: "go" }, "お手本とくらべる");
    cmpBtn.addEventListener("click", () => {
      const rows = it.paras.map((_, i) => el("div", { class: "cmp-block" },
        el("div", { class: "cmp-r" }, el("span", { class: "pno" }, circled(i + 1)),
          el("span", null, el("span", { class: "muted small" }, "わたし "), memoMarks({ sy: [...memos[i]] })),
          el("span", null, el("span", { class: "muted small" }, "お手本 "), memoMarks(it.map[i]))),
        el("div", { class: "cmp-note" }, it.map[i].note)));
      cmp.replaceChildren(el("div", { class: "verdict" }, "お手本の段落メモ"),
        el("p", { class: "muted small" }, "ちがっていても、まちがいではない。理由を読んでヒントにしよう。"),
        ...rows,
        el("p", { class: "tmpl" }, el("b", null, "文章全体の要約")),
        el("div", { class: "model" }, it.summary),
        el("div", { class: "btns" }, againBtn(() => card.replaceWith(step3Card(d, it, setRes)))));
      cmp.hidden = false; cmpBtn.hidden = true; goDown(cmp);
    });
    card.append(...parts, el("div", { class: "btns" }, cmpBtn), cmp);
    return card;
  }

  /* ステップ4：設問の型（型 → 根拠 → 区切り → 答え） */
  function choiceList(q, onPick) {
    // 選択肢。区切りチェックができる（parts があるとき）
    const wrap = el("div", { class: "choices" });
    let splitOn = false;
    const items = q.choices.map((c) => {
      const main = el("button", { type: "button", class: "choice" }, el("span", { class: "ck" }, c.k), el("span", { class: "ct" }, c.t || (c.parts || []).map((p) => p.t).join("")));
      const split = el("div", { class: "split", hidden: true }, (c.parts || []).map((p) => {
        const mk = el("button", { type: "button", class: "partb", "aria-label": "○×を切りかえる" }, el("span", { class: "pt" }, p.t), el("span", { class: "pm" }, "？"));
        mk.addEventListener("click", () => {
          if (mk.disabled) return;
          const now = mk.dataset.v === "o" ? "x" : mk.dataset.v === "x" ? "" : "o";
          mk.dataset.v = now; mk.querySelector(".pm").textContent = now === "o" ? "○" : now === "x" ? "×" : "？";
        });
        mk._ok = p.ok;
        return mk;
      }));
      return { c, main, split, box: el("div", { class: "choice-w" }, main, split) };
    });
    items.forEach((x, i) => x.main.addEventListener("click", () => onPick(i, items)));
    const hasParts = q.choices.every((c) => c.parts);
    const splitBtn = hasParts ? el("button", { type: "button", class: "small-btn", "aria-pressed": "false" }, "✂ 区切って調べる") : null;
    if (splitBtn) splitBtn.addEventListener("click", () => {
      splitOn = !splitOn;
      splitBtn.setAttribute("aria-pressed", String(splitOn));
      items.forEach((x) => { x.split.hidden = !splitOn; });
    });
    wrap.append(...items.map((x) => x.box));
    return { el: el("div", null, splitBtn ? el("div", { class: "btns" }, splitBtn, el("span", { class: "muted small" }, "区切りごとに押して ○・× を付ける")) : "", wrap), items, setDisabled(v) { items.forEach((x) => { x.main.disabled = v; }); } };
  }
  function revealChoices(q, items, pick) {
    items.forEach((x, k) => {
      const c = x.c;
      x.main.disabled = true;
      if (c.k === q.ans) { x.main.classList.add("right"); x.main.append(el("span", { class: "mk" }, "○")); }
      else if (k === pick) { x.main.classList.add("wrong"); x.main.append(el("span", { class: "mk" }, "×")); }
      x.main.querySelector(".ct").append(el("span", { class: "why" }, c.why));
      if (c.parts) {
        x.split.hidden = false;
        x.split.querySelectorAll(".partb").forEach((pb) => { pb.disabled = true; pb.classList.add(pb._ok ? "p-ok" : "p-ng"); pb.querySelector(".pm").textContent = pb._ok ? "○" : "×"; });
      }
    });
  }
  // 根拠の文をタップさせる（2回まちがえたら黄色で示す）
  function evidenceTask(root, evidence, hint, onDone) {
    let miss = 0, done = false;
    const msg = el("p", { class: "msg", "aria-live": "polite" });
    root.classList.add("tapping");
    root.addEventListener("click", (e) => {
      if (done || e.target.closest(".w") || e.target.closest(".qp-head")) return;
      const s = e.target.closest("[data-sid]");
      if (!s) return;
      const sid = s.getAttribute("data-sid");
      if (evidence.includes(sid)) {
        done = true; root.classList.remove("tapping");
        s.classList.add("evi");
        msg.textContent = "その文が根拠！";
        onDone(miss === 0);
      } else {
        miss++;
        s.classList.add("nope"); setTimeout(() => s.classList.remove("nope"), 600);
        if (miss >= 2) {
          done = true; root.classList.remove("tapping");
          evidence.forEach((id) => { const t = root.querySelector('[data-sid="' + id + '"]'); if (t) { t.classList.add("evi"); const qp = t.closest(".qp"); if (qp) qp.classList.add("open"); } });
          msg.textContent = "根拠はここ（黄色の文）。";
          const t = root.querySelector(".evi"); if (t) t.scrollIntoView({ behavior: "smooth", block: "center" });
          onDone(false);
        } else msg.textContent = "ちがう文。" + hint;
      }
    });
    return msg;
  }
  function step4Card(d, it, setRes) {
    const card = el("section", { class: "qcard" });
    const QT = Object.fromEntries(d.qtypes.map((t) => [t.id, t]));
    const passage = el("div", { class: "passage pas4" }, d.texts[it.text].map((p, pi) =>
      el("div", { class: "para" }, el("span", { class: "pno" }, circled(pi + 1)),
        el("div", { class: "ptext" }, p.map((s) => el("span", { class: "s", "data-sid": s.id }, s.t))))));
    if (it.line) markQuote(passage, it.line, it.quote, null);
    let typeOk = false;
    const ex1 = el("div", { class: "explain", hidden: true });
    const step2 = el("div", { hidden: true });
    const step3 = el("div", { hidden: true });
    const tBtns = d.qtypes.map((t) => el("button", { type: "button", class: "typeb" }, el("b", null, t.name), el("span", { class: "fig" }, t.ask)));
    tBtns.forEach((b, j) => b.addEventListener("click", () => {
      typeOk = d.qtypes[j].id === it.type;
      tBtns.forEach((bb, k) => { bb.disabled = true; if (d.qtypes[k].id === it.type) bb.classList.add("right"); else if (k === j) bb.classList.add("wrong"); });
      ex1.replaceChildren(verdict(typeOk, typeOk ? "正解！" : "答えは「" + QT[it.type].name + "」"), el("p", null, el("b", null, "探すもの："), QT[it.type].find));
      ex1.hidden = false; step2.hidden = false;
      if (it.type === "match") { step3.hidden = false; cl.setDisabled(true); }
      goDown(step2);
    }));
    const cl = choiceList(it, (pick, items) => {
      const ok = it.choices[pick].k === it.ans;
      setRes(it.id, ok && typeOk ? "ok" : "ng");
      revealChoices(it, items, pick);
      exEnd.replaceChildren(verdict(ok, ok ? "正解！" : "答えは「" + it.ans + "」"), el("p", null, it.explain),
        el("div", { class: "btns" }, againBtn(() => card.replaceWith(step4Card(d, it, setRes)))));
      exEnd.hidden = false; goDown(exEnd);
    });
    const exEnd = el("div", { class: "explain", hidden: true });
    const evMsg = evidenceTask(passage, it.evidence, QT[it.type].find, () => {
      step3.hidden = false; cl.setDisabled(false); goDown(step3);
    });
    step2.append(el("p", { class: "qtext hl" }, el("b", null, "② "), it.type === "match" ? "下の選択肢を読んで、合っていそうな選択肢の根拠の文を、上の本文の中でタップしよう。" : "答えの根拠になる文を、上の本文の中でタップしよう。"), evMsg);
    step3.append(el("p", { class: "qtext" }, el("b", null, "③ "), "選択肢を選ぼう。迷ったら区切って調べる。"), cl.el, exEnd);
    if (it.type !== "match") cl.setDisabled(true);
    card.append(
      el("p", { class: "qtext q4" }, it.q),
      passage,
      el("p", { class: "qtext" }, el("b", null, "① "), "この設問の型は？"),
      el("div", { class: "types" }, tBtns), ex1, step2, step3);
    return card;
  }

  /* ---------- こまったとき ---------- */
  const helpBtn = el("button", { type: "button", class: "help-fab", hidden: true }, "？ こまったとき");
  document.body.append(helpBtn);
  helpBtn.addEventListener("click", async () => {
    const h = await getJSON("texts/help.json");
    const body = $("#psheetBody");
    body.replaceChildren(el("p", { class: "muted small" }, h.lead),
      ...h.items.map((x) => el("details", { class: "helpi" }, el("summary", null, x.q), el("p", null, x.a))));
    $("#psheetTitle").textContent = h.title;
    psheet.hidden = false; lastPBtn = helpBtn; body.scrollTop = 0;
    $("#psheetClose").focus({ preventScroll: true });
  });


  /* ---------- 本文と問題 ---------- */
  function renderPara(d, pi, opts = {}) {
    const p = d.paragraphs[pi];
    const pt = el("div", { class: "ptext" });
    for (const s of p) {
      const span = el("span", { class: "s", "data-sid": s.id, "data-ab": s.ab || null });
      if (s.ab) span.append(el("span", { class: "tag ab " + s.ab }, AB[s.ab]));
      span.append(build(parse(s.t, 0)[0], d.glossary));
      pt.append(span);
    }
    const div = el("div", { class: "para", "data-p": String(pi + 1) }, el("span", { class: "pno" }, circled(pi + 1)), pt);
    d.questions.forEach((q, qi) => { if (q.line && q.quote && paraOf(q.line) === pi + 1) markQuote(div, q.line, q.quote, qi + 1); });
    if (opts.hl) opts.hl.forEach((sid) => { const s = div.querySelector('[data-sid="' + sid + '"]'); if (s) s.classList.add("evi"); });
    return div;
  }
  // 傍線部を引く（文の中の言葉を探して下線を付ける）
  function markQuote(root, sid, quote, no) {
    const s = root.querySelector('[data-sid="' + sid + '"]');
    if (!s) return;
    let lastPiece = null;
    for (const part of quote.split("／")) {
      const nodes = [];
      const walker = document.createTreeWalker(s, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => n.parentElement.closest(".tag") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      let all = "";
      while (walker.nextNode()) { nodes.push({ n: walker.currentNode, start: all.length }); all += walker.currentNode.data; }
      const at = all.indexOf(part);
      if (at < 0) continue;
      const end = at + part.length;
      for (const { n, start } of nodes) {
        const a = Math.max(at, start), b = Math.min(end, start + n.data.length);
        if (a >= b) continue;
        const r = document.createRange();
        r.setStart(n, a - start); r.setEnd(n, b - start);
        const u = el("span", { class: "quote-line" });
        r.surroundContents(u);
        lastPiece = u;
      }
    }
    if (lastPiece && no) lastPiece.after(el("sup", { class: "qmark" }, "問" + no));
  }

  function openParas(d, pis, hl, title, btn) {
    const body = $("#psheetBody");
    body.replaceChildren(...pis.map((pi) => renderPara(d, pi, { hl })));
    $("#psheetTitle").textContent = title || pis.map((pi) => circled(pi + 1)).join("・") + " 段落";
    psheet.hidden = false;
    lastPBtn = btn || null;
    body.scrollTop = 0;
    const first = body.querySelector(".evi");
    if (first) setTimeout(() => first.scrollIntoView({ block: "center" }), 30);
    $("#psheetClose").focus({ preventScroll: true });
  }

  // 記号の小さな表示（地図の1行）
  function memoMarks(m) {
    const wrap = el("span", { class: "marks" });
    if (!m) return wrap;
    for (const s of SYM) if (m.sy && m.sy.includes(s.id)) wrap.append(el("span", { class: "mk-sym s-" + s.id, title: s.name }, s.mark));
    if (m.t) wrap.append(el("span", { class: "mk-sym s-t", title: "わからない" }, "△"));
    return wrap;
  }
  function pnoBadge(n, o) { return el("span", { class: "pbadge" + (o ? " o" : ""), "aria-label": "第" + n + "段落" + (o ? "（○）" : "") }, String(n)); }

  async function showText(id) {
    const d = await getJSON("texts/" + id + "/text.json");
    setRuby(RUBY_UI.concat(d.ruby || []));
    backBtn.hidden = false; where.textContent = "ステップ5　" + d.genre + " " + d.no; document.title = d.title + "｜" + APP;
    const N = d.paragraphs.length;
    const KEY = "ronri-view-" + id;
    const st = Object.assign({ tab: "read" }, store.get(KEY, {}));
    const save = () => store.set(KEY, st);

    const tabsDef = [{ id: "read", name: "① 読む" }, { id: "q", name: "② 問題" }, { id: "rev", name: "③ ふり返り" }];
    const tabBtns = tabsDef.map((t) => el("button", { type: "button", class: "tab", role: "tab", onclick: () => setTab(t.id) }, t.name));
    const pane = el("div", { class: "pane" });
    function setTab(t) {
      st.tab = t; save();
      tabBtns.forEach((b, i) => b.setAttribute("aria-selected", String(tabsDef[i].id === t)));
      pane.replaceChildren(t === "read" ? readPane() : t === "q" ? qPane() : revPane());
      main.scrollTop = 0;
    }

    /* --- ① 読む（入試と同じように、全文を通して読む） --- */
    function readPane() {
      const lines = [...new Set(d.questions.filter((q) => q.line).map((q) => paraOf(q.line)))].sort((a, b) => a - b);
      const full = el("div", { class: "honbun" });
      for (let i = 0; i < N; i++) full.append(renderPara(d, i));
      return el("div", null,
        el("details", { class: "card pre", open: true },
          el("summary", null, "読む前に見ること"),
          el("ul", { class: "pre-list" },
            el("li", null, "題名：", el("b", null, d.title)),
            el("li", null, "問題は ", el("b", null, d.questions.length + "問"), "。傍線は ", el("b", null, lines.map(circled).join("")), " 段落にある"),
            el("li", { class: "muted" }, "紙に段落番号と記号（〰 ( ) ⇔ → Q ○ △）を書きながら読もう。"))),
        full,
        el("div", { class: "btns center" }, el("button", { type: "button", class: "go big", onclick: () => setTab("q") }, "問題へ進む ▶")));
    }

    /* --- ② 問題（問題ごとに、必要な意味段落を表示） --- */
    function qPane() {
      const box = el("div");
      d.questions.forEach((q, qi) => box.append(renderQuestion(d, q, qi)));
      const resetB = el("button", { type: "button", class: "small-btn" }, "↺ 全部の問題を最初からやり直す");
      resetB.addEventListener("click", () => {
        if (!resetB.dataset.sure) { resetB.dataset.sure = "1"; resetB.textContent = "もう一度押すと、この文章の記録が消える"; return; }
        try { localStorage.removeItem("ronri-res-" + d.id); } catch (e) { /* 保存できない端末 */ }
        setTab("q");
      });
      box.append(el("div", { class: "btns center" }, el("button", { type: "button", class: "go big", onclick: () => setTab("rev") }, "ふり返りへ ▶")),
        el("div", { class: "btns center" }, resetB));
      return box;
    }

    /* --- ③ ふり返り（全部の問題に答えてから） --- */
    function revPane() {
      const box = el("div");
      const done = store.get("ronri-res-" + d.id, {});
      const left = d.questions.map((q, qi) => done[q.id] ? null : "問" + (qi + 1)).filter(Boolean);
      if (left.length) {
        box.append(el("div", { class: "card warn" },
          el("p", null, el("b", null, "ふり返りは、全部の問題に答えてから見られる。")),
          el("p", null, "まだ答えていない問題：" + left.join("・")),
          el("div", { class: "btns" }, el("button", { type: "button", class: "go", onclick: () => setTab("q") }, "問題へもどる"))));
        return box;
      }
      const tbl = el("div", { class: "cmp one" },
        el("div", { class: "cmp-h" }, el("span", null, "段落"), el("span", null, "お手本の記号")));
      for (let i = 0; i < N; i++) {
        const model = d.map[i];
        tbl.append(el("div", { class: "cmp-r" },
          el("span", null, el("button", { type: "button", class: "plink-b", "aria-label": "第" + (i + 1) + "段落を開く", onclick: (e) => openParas(d, [i], null, null, e.currentTarget) }, circled(i + 1))),
          el("span", null, model.o ? el("span", { class: "omark" }, "○") : "", memoMarks(model))),
          el("div", { class: "cmp-note" }, model.note));
        if (d.groups.cuts.includes(i + 1)) tbl.append(el("div", { class: "cmp-cut" }, "／ 意味段落の区切り"));
      }
      const evid = d.questions.map((q, qi) => {
        const ps = [...new Set(q.evidence.map(paraOf))].sort((a, b) => a - b);
        return el("li", null, "問" + (qi + 1) + "（" + q.kind + "）：", ps.map(circled).join(""));
      });
      box.append(
        el("h2", { class: "first" }, "お手本の段落メモ"),
        el("p", { class: "muted small" }, "紙に書いた自分の記号とくらべてみよう。ちがっていても、まちがいではない。お手本の理由を読んで、ヒントにしよう。"),
        tbl,
        el("h2", null, "意味段落"),
        el("div", { class: "card" },
          el("p", null, el("b", null, groupText(d.groups.cuts))),
          el("ul", { class: "small" }, d.groups.names.map((n) => el("li", null, n))),
          el("p", { class: "muted small" }, d.groups.note)),
        el("h2", null, "問題の根拠があった段落"),
        el("div", { class: "card" }, el("ul", { class: "small" }, evid),
          el("p", { class: "muted small" }, "○を付けた段落とくらべてみよう。主張（〰）や理由（→）の段落に、答えが多い。")));

      // 色分けで構図を見る
      let mode = store.get("ronri-mode", "ab");
      if (!LEGEND[mode]) mode = "ab";
      const legend = el("div", { class: "legend" });
      const full = el("div", { class: "honbun" });
      for (let i = 0; i < N; i++) full.append(renderPara(d, i));
      const diagramBox = el("div");
      const modeBtns = MODES.map((m) => el("button", { type: "button", class: "mode", "aria-pressed": String(m.id === mode), onclick: () => setMode(m.id) }, m.name));
      function setMode(m) {
        mode = m; store.set("ronri-mode", m);
        modeBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(MODES[i].id === m)));
        full.classList.remove("mode-ab", "mode-ta", "mode-cz");
        if (m !== "none") full.classList.add("mode-" + m);
        const L = LEGEND[m];
        legend.replaceChildren(
          L.chips.length ? el("div", { class: "chips" }, L.chips.map((c) => el("span", { class: "tag " + c }, CHIP_LABEL[c]))) : "",
          el("p", null, L.text));
        diagramBox.replaceChildren(renderDiagram(d, m, full));
      }
      const vocab = el("div", { class: "vocab-list" }, Object.entries(d.glossary).map(([k, g]) =>
        el("button", { type: "button", class: "vocab-item", onclick: (e) => openWord(k, d.glossary, e.currentTarget) },
          el("b", { class: "no-rb" }, k), el("span", { class: "vy" }, g.y !== k ? g.y : ""), el("span", { class: "vm" }, g.m))));
      box.append(
        el("h2", null, "色分けで構図を見る"),
        el("div", { class: "modebar" }, el("div", { class: "modes", role: "group", "aria-label": "色分け" }, modeBtns), legend),
        full,
        el("h2", null, "構図のまとめ"),
        diagramBox,
        el("details", { class: "more" }, el("summary", null, "この文章の読みどころ"),
          el("div", { class: "card points" }, el("ul", null, d.points.map((p) => el("li", null, p))))),
        el("details", { class: "more" }, el("summary", null, "この文章のことば（" + Object.keys(d.glossary).length + "語）"), vocab),
        el("div", { class: "nav-bottom" }, el("button", { type: "button", class: "go", onclick: () => { location.hash = "#/"; } }, "メニューにもどる")));
      setMode(mode);
      return box;
    }
    function groupText(cuts) {
      if (!cuts.length) return "（区切りなし）";
      const edges = [0].concat(cuts, [N]);
      const parts = [];
      for (let k = 0; k < edges.length - 1; k++) {
        const a = edges[k] + 1, b = edges[k + 1];
        parts.push(a === b ? circled(a) : circled(a) + "〜" + circled(b));
      }
      return parts.join("　／　");
    }

    main.replaceChildren(
      el("div", { class: "t-head" }, el("div", { class: "genre" }, "ステップ5　" + d.genre + " " + d.no + "　・　" + d.patterns.join("・")), el("h1", null, d.title)),
      el("div", { class: "tabs", role: "tablist" }, tabBtns),
      pane);
    setTab(st.tab || "read");
  }

  // 問題に表示する段落：傍線と根拠がある意味段落をまるごと（傍線のない問題は全文）
  function qParas(d, q) {
    const N = d.paragraphs.length;
    if (!q.line) return [...Array(N).keys()];
    const edges = [0].concat(d.groups.cuts, [N]);
    const groupOf = (p) => { for (let k = 0; k < edges.length - 1; k++) if (p > edges[k] && p <= edges[k + 1]) return k; return 0; };
    const gs = new Set([q.line].concat(q.evidence).map((s) => groupOf(paraOf(s))));
    const out = [];
    for (const k of [...gs].sort((a, b) => a - b)) for (let p = edges[k] + 1; p <= edges[k + 1]; p++) out.push(p - 1);
    return out;
  }

  function renderDiagram(d, m, full) {
    const S = d.summary;
    const jump = (p) => { const t = full.querySelector('[data-p="' + p + '"]'); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); };
    const plinks = (arr) => arr.map((p) => el("button", { type: "button", class: "plink", onclick: () => jump(p), "aria-label": "第" + p + "段落へ" }, circled(p)));
    const box = el("div", { class: "diagram" });
    if (m === "none") {
      box.append(el("p", { class: "d-plain" }, "「A＝B」「対立」「因果」を押すと、この文章の構図が図で出る。"));
    } else if (m === "ab") {
      box.append(
        el("div", { class: "d-claim" }, el("span", { class: "tag claim", style: "display:inline-block" }, "筆者の主張"), " ", S.ab.claim),
        el("div", { class: "d-eq", "aria-label": "イコール" }, "＝"),
        el("div", { class: "d-items" }, S.ab.items.map((it) => el("div", { class: "d-item " + it.kind }, el("span", { class: "lab" }, it.label, plinks(it.para)), it.text))));
    } else if (m === "ta") {
      const g = el("div", { class: "d-ta" },
        el("div", { class: "h a" }, S.ta.a), el("div"), el("div", { class: "h b" }, S.ta.b, S.ta.side === "b" ? el("span", { class: "me" }, "← 筆者の立場") : ""));
      for (const p of S.ta.pairs) g.append(el("div", { class: "c a" }, p.a), el("div", { class: "x" }, "⇔"), el("div", { class: "c b" }, p.b, plinks(p.para)));
      box.append(g, el("p", { class: "note" }, S.ta.note));
    } else if (m === "cz") {
      for (const c of S.cz.chains) {
        const ch = el("div", { class: "d-chain" });
        c.steps.forEach((t, i) => {
          if (i) ch.append(el("div", { class: "d-arrow", "aria-hidden": "true" }, "▼"));
          const last = i === c.steps.length - 1;
          ch.append(el("div", { class: "d-step" + (last ? " last" : "") },
            el("span", { class: "tag " + (last ? "cz-e" : "cz-c"), style: "display:inline-block" }, last ? "結果" : (i === 0 ? "原因" : "→")), " ", t, i === 0 ? plinks(c.para) : ""));
        });
        box.append(ch);
      }
      box.append(el("p", { class: "note" }, S.cz.note));
    }
    const yBtn = el("button", { type: "button", class: "reveal" }, "要旨（文章全体のまとめ）を見る");
    const y = el("div", { class: "youshi", hidden: true }, d.youshi);
    yBtn.addEventListener("click", () => { y.hidden = !y.hidden; yBtn.textContent = y.hidden ? "要旨（文章全体のまとめ）を見る" : "要旨をかくす"; });
    box.append(yBtn, y);
    return box;
  }

  function renderQuestion(d, q, qi) {
    const resKey = "ronri-res-" + d.id;
    const card = el("section", { class: "qcard", id: "q-" + q.id });
    const resMark = el("span", { class: "qres" });
    const setRes = (v) => {
      const r = store.get(resKey, {}); r[q.id] = v; store.set(resKey, r);
      resMark.className = "qres " + v; resMark.textContent = v === "ok" ? "○ 正解" : "× もう一度";
    };
    const prev = store.get(resKey, {})[q.id];
    if (prev) { resMark.className = "qres " + prev; resMark.textContent = prev === "ok" ? "○ 正解" : "× まちがい"; }

    card.append(el("div", { class: "qhead" }, el("span", { class: "qno" }, "問" + (qi + 1)), el("span", { class: "qkind" }, q.kind), resMark));
    // 問題文は上に残す。長いときは押すと全部見える
    const qs = el("button", { type: "button", class: "qsticky", "aria-expanded": "false" }, el("span", { class: "qtext" }, q.q));
    qs.addEventListener("click", () => { const o = qs.classList.toggle("open"); qs.setAttribute("aria-expanded", String(o)); });
    card.append(qs);
    if (q.hint) card.append(el("p", { class: "qhint" }, el("b", null, "ヒント："), q.hint));
    if (q.line) {
      const pi = paraOf(q.line) - 1;
      card.append(el("div", { class: "qquote" }, el("span", null, "傍線部：" + q.quote.split("／").map((x) => "「" + x + "」").join("と") + "（" + circled(pi + 1) + "段落）")));
    }
    // この問題で読む段落を、問題の中に表示する（傍線の段落だけ開き、ほかはたたむ）
    const ps = qParas(d, q);
    const lineP = q.line ? paraOf(q.line) - 1 : -1;
    const rangeTxt = circled(ps[0] + 1) + (ps.length > 1 ? "〜" + circled(ps[ps.length - 1] + 1) : "");
    const passage = el("div", { class: "honbun qpassage" }, ps.map((pi) => {
      const first = el("div", null, build(parse(d.paragraphs[pi][0].t, 0)[0], {})).textContent.replace(/^[A-Zぁ-ん]?$/, "").slice(0, 16);
      const wrap = el("div", { class: "qp" + (pi === lineP ? " open" : "") });
      const head = el("button", { type: "button", class: "qp-head" }, el("span", { class: "pno" }, circled(pi + 1)), el("span", { class: "qp-first" }, first + "…"), el("span", { class: "qp-tog" }));
      head.addEventListener("click", () => wrap.classList.toggle("open"));
      wrap.append(head, el("div", { class: "qp-body" }, renderPara(d, pi)));
      return wrap;
    }));
    card.append(el("p", { class: "muted small" }, "この問題で読む段落（" + rangeTxt + "）。たたんだ段落は、押すと開く。"), passage);
    // 根拠の文をタップしてから答える
    // （抜き出しを言葉のタップで答える問題は、それ自体が根拠さがしなので、この手順はない）
    let unlocked = !!q.pick;
    let enable = () => {};
    if (!q.pick) {
      const gateMsg = el("p", { class: "qtext hl" }, "まず、答えの根拠になる文を、上の本文の中でタップしよう。");
      const evMsg = evidenceTask(passage, q.evidence, "ほかの段落も開いて、さがしてみよう。", () => { unlocked = true; gateMsg.hidden = true; enable(); });
      card.append(gateMsg, evMsg);
    }
    const body = el("div");
    card.append(body);
    const evBtn = () => el("button", { type: "button", class: "small-btn", onclick: () => {
      passage.querySelectorAll(".s.evi").forEach((s) => s.classList.remove("evi"));
      q.evidence.forEach((sid) => { const s = passage.querySelector('[data-sid="' + sid + '"]'); if (s) { s.classList.add("evi"); const qp = s.closest(".qp"); if (qp) qp.classList.add("open"); } });
      const first = passage.querySelector(".evi");
      if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    } }, "根拠を本文で見る（黄色）");

    function reset() { body.replaceChildren(); draw(); }
    function draw() {
      if (q.type === "choice") {
        const ex = el("div", { class: "explain", hidden: true });
        const cl = choiceList(q, (pick, items) => {
          const ok = q.choices[pick].k === q.ans;
          setRes(ok ? "ok" : "ng");
          revealChoices(q, items, pick);
          ex.replaceChildren(
            el("div", { class: "verdict " + (ok ? "ok" : "ng") }, ok ? "正解！" : "答えは「" + q.ans + "」"),
            el("p", null, q.explain),
            el("div", { class: "btns" }, evBtn(), el("button", { type: "button", class: "small-btn", onclick: reset }, "もう一度")));
          ex.hidden = false;
        });
        enable = () => cl.setDisabled(false);
        if (!unlocked) cl.setDisabled(true);
        body.append(cl.el, ex);
      } else if (q.type === "extract" && q.pick) {
        // 抜き出し：⑤の言葉を、はじめと終わりの2回タップして選ぶ
        const P = q.pick;
        let a = null, b = null;
        const cbtn = P.chunks.map((c) => el("button", { type: "button", class: "chunk" }, c));
        const sel = el("p", { class: "msg", "aria-live": "polite" }, "はじめの言葉をタップしよう。");
        const go = el("button", { type: "button", class: "go", disabled: true }, "答え合わせ");
        const ex = el("div", { class: "explain", hidden: true });
        const clean = (t) => t.replace(/^[、。]+|[、。]+$/g, "");
        const paint = () => {
          cbtn.forEach((bt, k) => {
            bt.classList.toggle("picked", a !== null && (b === null ? k === a : k >= a && k <= b));
          });
          if (a === null) { sel.textContent = "はじめの言葉をタップしよう。"; go.disabled = true; return; }
          if (b === null) { sel.textContent = "次に、終わりの言葉をタップしよう。"; go.disabled = true; return; }
          const t = clean(P.chunks.slice(a, b + 1).join(""));
          sel.textContent = "選んだ部分：「" + t + "」（" + [...t].length + "字）";
          go.disabled = false;
        };
        cbtn.forEach((bt, k) => bt.addEventListener("click", () => {
          if (bt.disabled) return;
          if (a === null || b !== null) { a = k; b = null; }
          else if (k < a) { b = a; a = k; }
          else b = k;
          paint();
        }));
        go.addEventListener("click", () => {
          const t = clean(P.chunks.slice(a, b + 1).join(""));
          const ok = t === q.answerFull;
          setRes(ok ? "ok" : "ng");
          go.disabled = true;
          cbtn.forEach((bt, k) => { bt.disabled = true; bt.classList.remove("picked"); if (k >= P.start && k <= P.end) bt.classList.add("answer"); });
          ex.replaceChildren(
            el("div", { class: "verdict " + (ok ? "ok" : "ng") }, ok ? "正解！" : "答えは、緑の部分"),
            el("div", { class: "model" }, "抜き出す部分：「" + q.answerFull + "」（" + [...q.answerFull].length + "字）"),
            el("p", null, q.explain),
            el("div", { class: "btns" }, evBtn(), el("button", { type: "button", class: "small-btn", onclick: reset }, "もう一度")));
          ex.hidden = false;
        });
        body.append(
          el("p", { class: "qtext hl" }, circled(P.para) + "の文から、抜き出す部分の「はじめの言葉」と「終わりの言葉」をタップしよう。まちがえたら、もう一度はじめの言葉からタップし直せる。"),
          el("div", { class: "chunks pick" }, cbtn), sel, el("div", { class: "btns" }, go), ex);
      } else if (q.type === "extract") {
        const inp = el("input", { class: "inp", type: "text", autocomplete: "off", "aria-label": "はじめの" + q.len + "字", maxlength: String(q.len + 3) });
        const ex = el("div", { class: "explain", hidden: true });
        const go = el("button", { type: "button", class: "go" }, "答え合わせ");
        go.addEventListener("click", () => {
          const v = inp.value.replace(/[\s　「」、。]/g, "");
          if (!v) { inp.focus(); return; }
          const ok = q.accept.includes(v);
          setRes(ok ? "ok" : "ng");
          inp.disabled = true; go.disabled = true;
          ex.replaceChildren(
            el("div", { class: "verdict " + (ok ? "ok" : "ng") }, ok ? "正解！" : "答えは「" + q.accept[0] + "」"),
            el("div", { class: "model" }, "抜き出す部分：「" + q.answerFull + "」（" + [...q.answerFull].length + "字）"),
            el("p", null, q.explain),
            el("div", { class: "btns" }, evBtn(), el("button", { type: "button", class: "small-btn", onclick: reset }, "もう一度")));
          ex.hidden = false;
        });
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go.click(); });
        enable = () => { inp.disabled = false; go.disabled = false; };
        if (!unlocked) { inp.disabled = true; go.disabled = true; }
        body.append(el("div", { class: "ans-row" }, el("span", null, "はじめの" + q.len + "字："), inp, go), ex);
      } else if (q.type === "write") {
        const ta = el("textarea", { class: "ta", "aria-label": "答えを書く", placeholder: "ここに書く（" + q.max + "字以内）" });
        const cnt = el("div", { class: "count" }, "0 / " + q.max + "字");
        ta.addEventListener("input", () => {
          const n = [...ta.value.replace(/\s/g, "")].length;
          cnt.textContent = n + " / " + q.max + "字"; cnt.classList.toggle("over", n > q.max);
        });
        const ex = el("div", { class: "explain", hidden: true });
        const go = el("button", { type: "button", class: "go" }, "模範解答を見る");
        go.addEventListener("click", () => {
          go.disabled = true;
          const checks = q.points.map(() => el("input", { type: "checkbox" }));
          const judge = el("div", { class: "score" });
          const update = () => {
            const n = checks.filter((c) => c.checked).length;
            judge.textContent = "できたところ " + n + " / " + q.points.length;
            setRes(n === q.points.length ? "ok" : "ng");
          };
          checks.forEach((c) => c.addEventListener("change", update));
          ex.replaceChildren(
            el("div", { class: "verdict" }, "模範解答"),
            el("div", { class: "model" }, q.model),
            el("p", { class: "muted" }, "自分の答えに入っているものに、チェックを付けよう。"),
            el("div", { class: "checks" }, q.points.map((p, i) => el("label", null, checks[i], el("span", null, p)))),
            judge,
            el("p", null, q.explain),
            el("div", { class: "btns" }, evBtn(), el("button", { type: "button", class: "small-btn", onclick: reset }, "もう一度")));
          ex.hidden = false;
          update();
        });
        enable = () => { ta.disabled = false; go.disabled = false; };
        if (!unlocked) { ta.disabled = true; go.disabled = true; }
        body.append(ta, cnt, el("div", { class: "btns" }, go), ex);
      }
    }
    draw();
    return card;
  }

  /* ---------- 電波がなくても使えるように ---------- */
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").then((reg) => {
      const show = (w) => {
        $("#update").hidden = false;
        $("#updateBtn").onclick = () => { w.postMessage("skip"); };
      };
      if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) show(w); });
      });
    }).catch(() => {});
    // はじめて開いたとき（前の版がないとき）は、開き直さない
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  }

  route();
})();
