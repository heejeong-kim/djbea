/* =========================================================
   records.js - Q1~Q4 공용 「조회·등록 목록」
   · 조회 이력: 서비스에서 결과를 볼 때마다 Records.log()로 기록 → 브라우저(localStorage)에 보관(서비스별 최근 200건)
   · 등록 데이터: 각 서비스가 넘겨준 rows()를 표로 보여 줌(JSON 파일·Notion 수집 데이터 등)
   · 화면: 상단 버튼 → 오른쪽 목록 패널(탭 · 검색 · 표 · 상세 · 실행 버튼 · JSON 내보내기)
   · 색·모서리·서체는 각 서비스 테마(CSS 변수)를 그대로 따름
   ========================================================= */
const Records = (() => {
  const MAX = 200;
  const key = (svc) => `records.${svc}.v1`;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const fmt = (iso) => iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "-";

  /* ---------- 저장소 ---------- */
  function list(svc) { try { return JSON.parse(localStorage.getItem(key(svc)) || "[]"); } catch { return []; } }
  function save(svc, arr) { try { localStorage.setItem(key(svc), JSON.stringify(arr.slice(0, MAX))); } catch { /* 저장 불가 환경: 무시 */ } }
  /** 조회 기록 추가(최신이 앞). 같은 dedupeKey가 1분 안에 다시 오면 덮어씀 */
  function log(svc, rec) {
    const arr = list(svc), now = new Date().toISOString();
    const item = { id: `R${Date.now().toString(36).toUpperCase()}`, at: now, ...rec };
    if (rec.dedupeKey && arr[0]?.dedupeKey === rec.dedupeKey && Date.now() - new Date(arr[0].at) < 60000) arr.shift();
    arr.unshift(item); save(svc, arr);
    if (ui) { ui.refreshBadge(); if (ui.isOpen()) ui.render(); }
    return item;
  }
  const remove = (svc, id) => save(svc, list(svc).filter(r => r.id !== id));
  const clear = (svc) => save(svc, []);

  /* ---------- 화면 ---------- */
  let ui = null;
  function css() {
    if (document.getElementById("rb-style")) return;
    document.head.insertAdjacentHTML("beforeend", `<style id="rb-style">
      .rb-btn b{margin-left:4px;color:var(--primary)}
      .rb-btn.btn-mini{font-size:13px;padding:7px 14px;white-space:nowrap}
      .rb-mask{position:fixed;inset:0;z-index:80;background:rgba(15,23,42,.35);opacity:0;pointer-events:none;transition:opacity .2s}
      .rb-mask.is-on{opacity:1;pointer-events:auto}
      .rb-panel{position:fixed;top:0;right:0;bottom:0;z-index:81;width:1180px;max-width:100vw;background:var(--bg);color:var(--text);
        box-shadow:-20px 0 60px rgba(15,23,42,.18);transform:translateX(102%);transition:transform .25s ease;display:grid;grid-template-rows:auto auto 1fr}
      .rb-panel.is-on{transform:none}
      .rb-head{display:flex;align-items:center;gap:12px;padding:22px 28px 14px}
      .rb-head h2{font-size:20px;font-weight:700;margin-right:auto}
      .rb-head h2 small{font-size:13px;color:var(--muted);font-weight:500;margin-left:8px}
      .rb-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:0 28px 14px;border-bottom:1px solid var(--line)}
      .rb-tabs button{padding:8px 14px;border:1px solid var(--line);background:var(--panel);color:var(--sub);border-radius:var(--radius,10px);font:inherit;font-size:14px;font-weight:600;cursor:pointer}
      .rb-tabs button em{font-style:normal;margin-left:6px;font-size:12px;color:var(--muted)}
      .rb-tabs button.is-on{background:var(--primary);border-color:var(--primary);color:#fff}
      .rb-tabs button.is-on em{color:inherit;opacity:.8}
      .rb-body{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:18px;padding:18px 28px 24px;min-height:0}
      .rb-main{display:grid;grid-template-rows:auto 1fr;gap:12px;min-height:0}
      .rb-tools{display:flex;gap:8px;align-items:center}
      .rb-tools input{flex:1;min-width:0}
      .rb-tools .rb-note{font-size:12.5px;color:var(--muted)}
      .rb-tablewrap{overflow:auto;border:1px solid var(--line);border-radius:var(--radius,12px);background:var(--panel)}
      .rb-table{width:100%;border-collapse:collapse;font-size:13.5px}
      .rb-table th{position:sticky;top:0;background:var(--panel);color:var(--sub);font-weight:600;font-size:12.5px;text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
      .rb-table td{padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}
      .rb-table tr{cursor:pointer}
      .rb-table tbody tr:hover td{background:var(--primary-soft)}
      .rb-table tbody tr.is-sel td{background:var(--primary-soft)}
      .rb-table .rb-sub{display:block;color:var(--muted);font-size:12px;margin-top:2px}
      .rb-detail{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius,12px);padding:20px;overflow:auto;display:grid;gap:14px;align-content:start}
      .rb-detail h3{font-size:17px;font-weight:700;line-height:1.4}
      .rb-detail .rb-meta{font-size:12.5px;color:var(--muted)}
      .rb-kv{display:grid;grid-template-columns:96px 1fr;gap:6px 10px;font-size:13.5px}
      .rb-kv dt{color:var(--muted)} .rb-kv dd{margin:0;word-break:break-all}
      .rb-kv a{color:var(--primary);text-decoration:none;font-weight:600} .rb-kv a:hover{text-decoration:underline}
      .rb-panel .btn-mini{font-size:13px;padding:8px 14px;white-space:nowrap}
      .rb-acts{display:grid;gap:8px}
      .rb-empty{padding:40px 20px;text-align:center;color:var(--muted);font-size:14px}
      .rb-json{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11.5px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;max-height:220px;overflow:auto;white-space:pre-wrap;color:var(--sub)}
    </style>`);
  }

  /**
   * mount({ service, title, button: 버튼을 넣을 위치(selector), tabs: [{ id, label, history?: true, rows?: () => [],
   *   columns: [[제목, row => html]], text: row => 검색용 문자열, title: row => 상세 제목, fields: row => [[키, 값]],
   *   actions: [{ label, primary?, run: row => {} }], note }] })
   */
  function mount(cfg) {
    css();
    const st = { tab: cfg.tabs[0].id, q: "", sel: null };
    document.body.insertAdjacentHTML("beforeend", `<div class="rb-mask"></div>
      <aside class="rb-panel" aria-hidden="true">
        <div class="rb-head"><h2>${esc(cfg.title)}<small></small></h2>
          <button type="button" class="btn btn-ghost btn-mini" data-rb="export">JSON 내보내기</button>
          <button type="button" class="btn btn-ghost btn-mini" data-rb="clear">이력 비우기</button>
          <button type="button" class="btn btn-primary btn-mini" data-rb="close">닫기 ✕</button></div>
        <div class="rb-tabs"></div>
        <div class="rb-body"><div class="rb-main">
          <div class="rb-tools"><input type="search" placeholder="검색" data-rb="q" /><span class="rb-note"></span></div>
          <div class="rb-tablewrap"><table class="rb-table"></table></div></div>
          <div class="rb-detail"></div></div>
      </aside>`);
    const panel = document.querySelector(".rb-panel"), mask = document.querySelector(".rb-mask");
    const tabOf = () => cfg.tabs.find(t => t.id === st.tab);
    const rowsOf = (t) => (t.history ? list(cfg.service) : (t.rows?.() || []));

    // 상단 버튼
    const host = document.querySelector(cfg.button || ".topbar-meta");
    host?.insertAdjacentHTML("afterbegin", `<button type="button" class="btn btn-ghost btn-mini rb-btn" data-rb="open">📋 조회·등록 목록<b></b></button>`);

    function filtered(t) {
      const q = st.q.trim().toLowerCase();
      return rowsOf(t).filter(r => !q || (t.text ? t.text(r) : JSON.stringify(r)).toLowerCase().includes(q));
    }
    function render() {
      const t = tabOf();
      panel.querySelector(".rb-tabs").innerHTML = cfg.tabs.map(x => `<button type="button" data-tab="${x.id}" class="${x.id === st.tab ? "is-on" : ""}">${esc(x.label)}<em>${rowsOf(x).length}</em></button>`).join("");
      panel.querySelector("[data-rb=clear]").style.display = t.history ? "" : "none";
      panel.querySelector(".rb-head small").textContent = t.history ? "이 브라우저에 저장된 기록" : "등록·수집된 데이터";
      panel.querySelector(".rb-note").textContent = t.note || "";
      const rows = filtered(t);
      if (!rows.some((r, i) => rid(t, r, i) === st.sel)) st.sel = rows.length ? rid(t, rows[0], 0) : null;
      panel.querySelector(".rb-table").innerHTML = rows.length
        ? `<thead><tr>${t.columns.map(c => `<th>${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) =>
            `<tr data-i="${i}" class="${rid(t, r, i) === st.sel ? "is-sel" : ""}">${t.columns.map(c => `<td>${c[1](r)}</td>`).join("")}</tr>`).join("")}</tbody>`
        : `<tbody><tr><td class="rb-empty">${t.history ? "아직 기록이 없습니다. 결과를 조회하면 자동으로 쌓입니다." : "데이터가 없습니다."}</td></tr></tbody>`;
      renderDetail(t, rows);
    }
    const rid = (t, r, i) => String(r.id ?? r.key ?? `${t.id}-${i}`);
    function renderDetail(t, rows) {
      const box = panel.querySelector(".rb-detail");
      const i = rows.findIndex((r, k) => rid(t, r, k) === st.sel), r = rows[i];
      if (!r) { box.innerHTML = `<p class="rb-empty">항목을 선택하면 상세 내용이 표시됩니다.</p>`; return; }
      const fields = t.fields ? t.fields(r) : Object.entries(r);
      box.innerHTML = `<div><h3>${t.title ? t.title(r) : esc(r.title || "")}</h3>${t.history ? `<div class="rb-meta">조회 ${fmt(r.at)}</div>` : ""}</div>
        <dl class="rb-kv">${fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v ?? "-"}</dd>`).join("")}</dl>
        <div class="rb-acts">${(t.actions || []).map((a, k) => `<button type="button" class="btn ${a.primary ? "btn-primary" : "btn-ghost"} btn-mini" data-act="${k}">${esc(a.label)}</button>`).join("")}
          ${t.history ? `<button type="button" class="btn btn-ghost btn-mini" data-act="del">이 기록 삭제</button>` : ""}</div>
        <details><summary style="cursor:pointer;font-size:12.5px;color:var(--muted)">원본 JSON 보기</summary><pre class="rb-json">${esc(JSON.stringify(r, null, 1))}</pre></details>`;
      box.onclick = (e) => {
        const a = e.target.dataset.act; if (a === undefined) return;
        if (a === "del") { remove(cfg.service, r.id); st.sel = null; render(); refreshBadge(); return; }
        const act = t.actions[Number(a)]; close(); setTimeout(() => act.run(r), 50);
      };
    }
    function exportJson() {
      const t = tabOf(), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ service: cfg.service, tab: t.label, exportedAt: new Date().toISOString(), rows: filtered(t) }, null, 1)], { type: "application/json" }));
      a.download = `${cfg.service}-${t.id}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    }
    function open(tab) { if (tab) st.tab = tab; st.q = ""; panel.querySelector("[data-rb=q]").value = ""; render(); panel.classList.add("is-on"); mask.classList.add("is-on"); panel.setAttribute("aria-hidden", "false"); }
    function close() { panel.classList.remove("is-on"); mask.classList.remove("is-on"); panel.setAttribute("aria-hidden", "true"); }
    function refreshBadge() { const b = document.querySelector(".rb-btn b"); if (b) b.textContent = list(cfg.service).length || ""; }

    document.addEventListener("click", e => { if (e.target.closest("[data-rb=open]")) open(); });
    mask.addEventListener("click", close);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && panel.classList.contains("is-on")) close(); });
    panel.addEventListener("click", e => {
      const tab = e.target.closest("[data-tab]")?.dataset.tab; if (tab) { st.tab = tab; st.sel = null; st.q = ""; panel.querySelector("[data-rb=q]").value = ""; render(); return; }
      const rb = e.target.dataset.rb;
      if (rb === "close") close();
      if (rb === "export") exportJson();
      if (rb === "clear" && confirm("이 브라우저의 조회 이력을 모두 지울까요?")) { clear(cfg.service); render(); refreshBadge(); }
      const tr = e.target.closest("tbody tr[data-i]");
      if (tr) { const t = tabOf(), rows = filtered(t), i = Number(tr.dataset.i); st.sel = rid(t, rows[i], i); render(); }
    });
    panel.querySelector("[data-rb=q]").addEventListener("input", e => { st.q = e.target.value; render(); });

    ui = { render, refreshBadge, isOpen: () => panel.classList.contains("is-on") };
    refreshBadge();
    return { open, close, render };
  }

  return { mount, log, list, remove, clear, fmt, esc };
})();
