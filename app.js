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
    try {
      if (h === "guide") await showGuide();
      else if (h === "reading") await showCards();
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
        el("p", null, "高校入試の国語（読解）の練習アプリ。段落ごとに記号を付けながら読み、文章の「論理の構図」をつかむ。むずかしい言葉も覚えられる。"),
        el("details", null, el("summary", null, "使い方"), howto)),
      el("button", { type: "button", class: "big-btn guide", onclick: () => { location.hash = "#/guide"; } },
        el("span", { class: "num" }, "コツ"),
        el("span", { class: "txt" }, el("div", { class: "t" }, guide.title), el("div", { class: "sub" }, "筆者の目で読む・A＝B・対立・因果"))),
      el("button", { type: "button", class: "big-btn guide", onclick: () => { location.hash = "#/reading"; } },
        el("span", { class: "num" }, "読み方"),
        el("span", { class: "txt" }, el("div", { class: "t" }, rd.title), el("div", { class: "sub" }, rd.sub + "（カード" + rd.cards.length + "枚）")))
    ];
    for (const g of idx.groups) {
      frag.push(el("div", { class: "group" }, el("span", { class: "group-name" }, g.name), el("span", { class: "group-note" }, g.note)));
      for (const it of g.items) {
        const res = store.get("ronri-res-" + it.id, {});
        const ok = Object.values(res).filter((v) => v === "ok").length;
        const tried = Object.keys(res).length;
        const memo = store.get("ronri-memo-" + it.id, null);
        frag.push(el("button", { type: "button", class: "big-btn", onclick: () => { location.hash = "#/t/" + encodeURIComponent(it.id); } },
          el("span", { class: "num" }, String(it.no)),
          el("span", { class: "txt" },
            el("div", { class: "t" }, it.title),
            el("div", { class: "sub" }, it.lead),
            el("div", { class: "meta" },
              it.patterns.map((p) => el("span", { class: "pill" }, p)),
              el("span", { class: "muted" }, "約" + it.chars + "字・問題" + it.q + "問"),
              memo && memo.done ? el("span", { class: "pill done" }, "読んだ") : null,
              tried ? el("span", { class: "pill" + (ok === it.q ? " done" : "") }, "正解 " + ok + "/" + it.q) : null))));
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
    const dots = el("div", { class: "dots", "aria-hidden": "true" });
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
    if (lastPiece) lastPiece.after(el("sup", { class: "qmark" }, "問" + no));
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
    backBtn.hidden = false; where.textContent = d.genre + " " + d.no; document.title = d.title + "｜" + APP;
    const N = d.paragraphs.length;
    const KEY = "ronri-memo-" + id;
    const st = Object.assign({ cur: 0, done: false, p: {}, cuts: [], tab: "read", full: false }, store.get(KEY, {}));
    const save = () => store.set(KEY, st);
    const memo = (i) => (st.p[i] = st.p[i] || { sy: [], o: false, t: false, note: "" });

    const tabsDef = [{ id: "read", name: "① 読む" }, { id: "q", name: "② 問題" }, { id: "rev", name: "③ ふり返り" }];
    const tabBtns = tabsDef.map((t) => el("button", { type: "button", class: "tab", role: "tab", onclick: () => setTab(t.id) }, t.name));
    const pane = el("div", { class: "pane" });
    function setTab(t) {
      st.tab = t; save();
      tabBtns.forEach((b, i) => b.setAttribute("aria-selected", String(tabsDef[i].id === t)));
      pane.replaceChildren(t === "read" ? readPane() : t === "q" ? qPane() : revPane());
      main.scrollTop = 0;
    }

    /* --- ① 読む --- */
    function readPane() {
      const box = el("div");
      const lines = [...new Set(d.questions.filter((q) => q.line).map((q) => paraOf(q.line)))].sort((a, b) => a - b);
      box.append(el("details", { class: "card pre", open: st.cur === 0 && !st.done ? true : null },
        el("summary", null, "読む前に見ること"),
        el("ul", { class: "pre-list" },
          el("li", null, "題名：", el("b", null, d.title)),
          el("li", null, "問題は ", el("b", null, d.questions.length + "問"), "。傍線は ", el("b", null, lines.map(circled).join("")), " 段落にある"),
          el("li", { class: "muted" }, "問題の中身は、まだ読まなくていい。紙では、段落に番号をふる。"))));
      box.append(el("div", { class: "seg", role: "group", "aria-label": "表示" },
        el("button", { type: "button", class: "segb", "aria-pressed": String(!st.full), onclick: () => { st.full = false; save(); setTab("read"); } }, "1段落ずつ"),
        el("button", { type: "button", class: "segb", "aria-pressed": String(st.full), onclick: () => { st.full = true; save(); setTab("read"); } }, "全文")));

      const list = el("div", { class: "readlist" });
      for (let i = 0; i < N; i++) {
        if (!st.full && !st.done && i > st.cur) break;
        const showFull = st.full || (!st.done && i === st.cur);
        if (showFull) {
          list.append(el("div", { class: "reading-p" + (i === st.cur && !st.full ? " now" : "") }, renderPara(d, i), memoPanel(i)));
          if (!st.full) {
            list.append(el("div", { class: "next-row" }, el("button", { type: "button", class: "go big", onclick: () => {
              st.cur = i + 1;
              if (st.cur >= N) { st.done = true; st.cur = N; }
              save(); setTab("read");
              const target = st.done ? pane.querySelector(".done-card") : pane.querySelector(".reading-p.now");
              if (target) setTimeout(() => target.scrollIntoView({ block: "start" }), 30);
            } }, i === N - 1 ? "読み終わった ▶" : "次の段落へ ▶")));
          }
        } else {
          list.append(collapsedRow(i));
        }
      }
      box.append(list);
      if (st.full && !st.done) box.append(el("div", { class: "next-row" }, el("button", { type: "button", class: "go big", onclick: () => { st.done = true; st.cur = N; save(); setTab("read"); } }, "読み終わった ▶")));
      if (st.done) box.append(doneCard());
      return box;
    }
    function collapsedRow(i) {
      const m = st.p[i];
      const body = el("div", { class: "crow-body", hidden: true });
      const btn = el("button", { type: "button", class: "crow", "aria-expanded": "false" },
        pnoBadge(i + 1, m && m.o), memoMarks(m), el("span", { class: "crow-note" }, (m && m.note) || ""), el("span", { class: "crow-open" }, "ひらく"));
      const wrap = el("div", { class: "crow-wrap" }, btn, body);
      btn.addEventListener("click", () => {
        const open = body.hidden;
        body.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        btn.querySelector(".crow-open").textContent = open ? "とじる" : "ひらく";
        if (open && !body.firstChild) body.append(renderPara(d, i), memoPanel(i, () => {
          // 記号を直したら、とじた行の表示も直す
          const mm = st.p[i];
          btn.querySelector(".pbadge").classList.toggle("o", !!(mm && mm.o));
          btn.querySelector(".marks").replaceWith(memoMarks(mm));
          btn.querySelector(".crow-note").textContent = (mm && mm.note) || "";
        }));
      });
      return wrap;
    }
    function memoPanel(i, onChange) {
      const m = memo(i);
      const changed = () => { save(); if (onChange) onChange(); };
      const panel = el("div", { class: "memo" });
      const head = el("div", { class: "memo-head" }, el("b", null, circled(i + 1) + " の段落メモ"), el("span", { class: "muted" }, "（いくつ選んでもよい）"));
      const symRow = el("div", { class: "memo-row" }, SYM.map((s) => {
        const b = el("button", { type: "button", class: "symb s-" + s.id, "aria-pressed": String(m.sy.includes(s.id)) },
          el("span", { class: "sy" }, s.mark), el("span", { class: "nm" }, s.name));
        b.addEventListener("click", () => {
          const on = !m.sy.includes(s.id);
          m.sy = on ? m.sy.concat(s.id) : m.sy.filter((x) => x !== s.id);
          b.setAttribute("aria-pressed", String(on)); changed();
        });
        return b;
      }));
      const ob = el("button", { type: "button", class: "symb wide s-o", "aria-pressed": String(m.o) }, el("span", { class: "sy" }, "○"), el("span", { class: "nm" }, "答えがありそう"));
      ob.addEventListener("click", () => { m.o = !m.o; ob.setAttribute("aria-pressed", String(m.o)); changed(); });
      const tb = el("button", { type: "button", class: "symb wide s-t", "aria-pressed": String(m.t) }, el("span", { class: "sy" }, "△"), el("span", { class: "nm" }, "わからない"));
      tb.addEventListener("click", () => { m.t = !m.t; tb.setAttribute("aria-pressed", String(m.t)); changed(); });
      const note = el("input", { type: "text", class: "memo-note", placeholder: "ひとことメモ（書かなくてもよい）", maxlength: "30", "aria-label": circled(i + 1) + "のひとことメモ" });
      note.value = m.note || "";
      note.addEventListener("input", () => { m.note = note.value; changed(); });
      panel.append(head, symRow, el("div", { class: "memo-row two" }, ob, tb), note);
      return panel;
    }
    function doneCard() {
      const card = el("div", { class: "card done-card" });
      card.append(el("h2", { class: "in" }, "読み終わった！ 意味段落に分けよう"),
        el("p", { class: "muted small" }, "記号を見て、話のまとまりが変わるところの「／ ここで区切る」を押す（2〜4つに分ける）。段落の番号を押すと、本文が開く。"));
      const mapBox = el("div", { class: "cutmap" });
      for (let i = 0; i < N; i++) {
        const m = st.p[i];
        mapBox.append(el("button", { type: "button", class: "cut-p", onclick: (e) => openParas(d, [i], null, null, e.currentTarget) },
          pnoBadge(i + 1, m && m.o), memoMarks(m), el("span", { class: "crow-note" }, (m && m.note) || "")));
        if (i < N - 1) {
          const on = st.cuts.includes(i + 1);
          const b = el("button", { type: "button", class: "cutb", "aria-pressed": String(on) }, on ? "／ 区切った" : "／ ここで区切る");
          b.addEventListener("click", () => {
            const k = i + 1;
            st.cuts = st.cuts.includes(k) ? st.cuts.filter((x) => x !== k) : st.cuts.concat(k).sort((a, b2) => a - b2);
            save();
            const now = st.cuts.includes(k);
            b.setAttribute("aria-pressed", String(now)); b.textContent = now ? "／ 区切った" : "／ ここで区切る";
          });
          mapBox.append(b);
        }
      }
      card.append(mapBox, el("div", { class: "btns center" }, el("button", { type: "button", class: "go big", onclick: () => setTab("q") }, "問題へ進む ▶")));
      return card;
    }

    /* --- ② 問題 --- */
    function mapStrip() {
      const strip = el("div", { class: "mapstrip", role: "group", "aria-label": "わたしの地図（押すと段落が開く）" });
      for (let i = 0; i < N; i++) {
        const m = st.p[i];
        const b = el("button", { type: "button", class: "mchip" }, pnoBadge(i + 1, m && m.o), memoMarks(m));
        b.addEventListener("click", () => openParas(d, [i], null, null, b));
        strip.append(b);
        if (st.cuts.includes(i + 1)) strip.append(el("span", { class: "mcut", "aria-hidden": "true" }, "／"));
      }
      return el("div", { class: "mapbar" }, el("div", { class: "maplab" }, "わたしの地図　番号を押すと段落が開く"), strip);
    }
    function qPane() {
      const box = el("div");
      box.append(mapStrip());
      if (!st.done) box.append(el("p", { class: "card warn" }, "まだ全部読んでいない。先に「① 読む」で、1段落ずつ記号を付けよう。"));
      d.questions.forEach((q, qi) => box.append(renderQuestion(d, q, qi)));
      box.append(el("div", { class: "btns center" }, el("button", { type: "button", class: "go big", onclick: () => setTab("rev") }, "ふり返りへ ▶")));
      return box;
    }

    /* --- ③ ふり返り --- */
    function revPane() {
      const box = el("div");
      const tbl = el("div", { class: "cmp" },
        el("div", { class: "cmp-h" }, el("span", null, "段落"), el("span", null, "わたし"), el("span", null, "お手本")));
      for (let i = 0; i < N; i++) {
        const mine = st.p[i]; const model = d.map[i];
        tbl.append(el("div", { class: "cmp-r" },
          el("span", null, el("button", { type: "button", class: "plink-b", "aria-label": "第" + (i + 1) + "段落を開く", onclick: (e) => openParas(d, [i], null, null, e.currentTarget) }, circled(i + 1))),
          el("span", null, mine && mine.o ? el("span", { class: "omark" }, "○") : "", memoMarks(mine)),
          el("span", null, model.o ? el("span", { class: "omark" }, "○") : "", memoMarks(model))),
          el("div", { class: "cmp-note" }, model.note));
      }
      const evid = d.questions.map((q, qi) => {
        const ps = [...new Set(q.evidence.map(paraOf))].sort((a, b) => a - b);
        return el("li", null, "問" + (qi + 1) + "（" + q.kind + "）：", ps.map(circled).join(""));
      });
      box.append(
        el("h2", { class: "first" }, "わたしの地図とお手本"),
        el("p", { class: "muted small" }, "ちがっていても、まちがいではない。お手本の理由を読んで、記号の付け方のヒントにしよう。"),
        tbl,
        el("h2", null, "意味段落"),
        el("div", { class: "card" },
          el("p", null, el("b", null, "わたし："), groupText(st.cuts)),
          el("p", null, el("b", null, "お手本："), groupText(d.groups.cuts)),
          el("ul", { class: "small" }, d.groups.names.map((n) => el("li", null, n))),
          el("p", { class: "muted small" }, d.groups.note)),
        el("h2", null, "問題の根拠があった段落"),
        el("div", { class: "card" }, el("ul", { class: "small" }, evid),
          el("p", { class: "muted small" }, "○を付けた段落と、くらべてみよう。主張（〰）や理由（→）の段落に、答えが多い。")));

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
      const resetB = el("button", { type: "button", class: "small-btn" }, "段落メモを消して、はじめから読む");
      resetB.addEventListener("click", () => {
        if (resetB.dataset.sure) {
          Object.assign(st, { cur: 0, done: false, p: {}, cuts: [], tab: "read" }); save(); setTab("read");
        } else { resetB.dataset.sure = "1"; resetB.textContent = "もう一度押すと、メモが消える"; }
      });
      box.append(
        el("h2", null, "色分けで構図を見る"),
        el("div", { class: "modebar" }, el("div", { class: "modes", role: "group", "aria-label": "色分け" }, modeBtns), legend),
        full,
        el("h2", null, "構図のまとめ"),
        diagramBox,
        el("details", { class: "more" }, el("summary", null, "この文章の読みどころ"),
          el("div", { class: "card points" }, el("ul", null, d.points.map((p) => el("li", null, p))))),
        el("details", { class: "more" }, el("summary", null, "この文章のことば（" + Object.keys(d.glossary).length + "語）"), vocab),
        el("div", { class: "btns center" }, resetB),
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
      el("div", { class: "t-head" }, el("div", { class: "genre" }, d.genre + " " + d.no + "　・　" + d.patterns.join("・")), el("h1", null, d.title)),
      el("div", { class: "tabs", role: "tablist" }, tabBtns),
      pane);
    setTab(st.tab || "read");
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
    card.append(el("p", { class: "qtext" }, q.q));
    if (q.line) {
      const pi = paraOf(q.line) - 1;
      card.append(el("div", { class: "qquote" }, el("span", null, "傍線部：" + q.quote.split("／").map((x) => "「" + x + "」").join("と") + "（" + circled(pi + 1) + "段落）"),
        el("button", { type: "button", class: "small-btn", onclick: (e) => openParas(d, [pi], [q.line], null, e.currentTarget) }, circled(pi + 1) + " を開く")));
    }
    const body = el("div");
    card.append(body);
    const evBtn = () => el("button", { type: "button", class: "small-btn", onclick: (e) => {
      const ps = [...new Set(q.evidence.map(paraOf))].sort((a, b) => a - b).map((p) => p - 1);
      openParas(d, ps, q.evidence, "問" + (qi + 1) + " の根拠（" + ps.map((p) => circled(p + 1)).join("・") + "）", e.currentTarget);
    } }, "根拠を本文で見る");

    function reset() { body.replaceChildren(); draw(); }
    function draw() {
      if (q.type === "choice") {
        const btns = q.choices.map((c) => el("button", { type: "button", class: "choice" }, el("span", { class: "ck" }, c.k), el("span", { class: "ct" }, c.t)));
        const ex = el("div", { class: "explain", hidden: true });
        btns.forEach((b, i) => b.addEventListener("click", () => {
          const pick = q.choices[i];
          const ok = pick.k === q.ans;
          setRes(ok ? "ok" : "ng");
          btns.forEach((bb, j) => {
            bb.disabled = true;
            const c = q.choices[j];
            if (c.k === q.ans) { bb.classList.add("right"); bb.append(el("span", { class: "mk" }, "○")); }
            else if (j === i) { bb.classList.add("wrong"); bb.append(el("span", { class: "mk" }, "×")); }
            bb.querySelector(".ct").append(el("span", { class: "why" }, c.why));
          });
          ex.replaceChildren(
            el("div", { class: "verdict " + (ok ? "ok" : "ng") }, ok ? "正解！" : "答えは「" + q.ans + "」"),
            el("p", null, q.explain),
            el("div", { class: "btns" }, evBtn(), el("button", { type: "button", class: "small-btn", onclick: reset }, "もう一度")));
          ex.hidden = false;
        }));
        body.append(...btns, ex);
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
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }

  route();
})();
