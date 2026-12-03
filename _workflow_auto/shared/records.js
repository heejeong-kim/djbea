/* =========================================================
   records.js - Q1~Q4 공용 「조회·등록 목록」
   · 조회 이력: 서비스에서 결과를 볼 때마다 Records.log()로 기록 → 브라우저(localStorage)에 보관(서비스별 최근 200건)
   · 등록 데이터: 각 서비스가 넘겨준 rows()를 표로 보여 줌(JSON 파일·Notion 수집 데이터 등)
   · 화면: 서비스 첫 화면이 목록 — 상단 조회 조건(통합 검색·필터·기간·정렬) · 탭 · 전체 선택 체크 · 표 · 상세 · 일괄 내보내기/삭제
     등록·매칭은 상단 버튼으로 이동
   · 등록·결과 화면에서는 상단 '📋 목록' 버튼으로 돌아옴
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
  const update = (svc, id, patch) => save(svc, list(svc).map(r => r.id === id ? { ...r, ...patch } : r));
  const clear = (svc) => save(svc, []);

  /* ---------- 화면: 서비스 첫 화면 = 목록(홈) ---------- */
  let ui = null;
  function css() {
    if (document.getElementById("rb-style")) return;
    document.head.insertAdjacentHTML("beforeend", `<style id="rb-style">
      body.is-home main.view:not(.rb-home){display:none!important}
      body:not(.is-home) .rb-home{display:none!important}
      body.is-home .stepper{visibility:hidden}
      .rb-btn.btn-mini{font-size:13px;padding:7px 14px;white-space:nowrap}
      .rb-btn b{margin-left:4px;color:var(--primary)}
      body.is-home .rb-btn{display:none}
      .rb-hero{display:flex;align-items:flex-end;gap:16px;margin-bottom:18px}
      .rb-hero h2{font-size:24px;font-weight:700;letter-spacing:-.3px}
      .rb-hero p{color:var(--sub);font-size:14px;margin-top:4px}
      .rb-dhead{display:flex;align-items:flex-end;justify-content:space-between;gap:10px}
      .rb-dtools{display:flex;gap:6px;align-items:center}
      .rb-trash{width:34px;height:34px;display:inline-grid;place-items:center;border:1px solid rgba(214,69,90,.35);background:#fdeef0;color:#d6455a;border-radius:8px;cursor:pointer}
      .rb-trash:hover{background:#d6455a;color:#fff}
      .rb-table thead th{background:#f1f3f7;color:var(--sub)}
      .rb-nodetail .rb-body{grid-template-columns:minmax(0,1fr)}
      .rb-nodetail .rb-detail{display:none}
      .rb-nodetail .rb-table tbody tr.is-sel td{background:transparent}
      .rb-sheetmode .rb-body{grid-template-columns:minmax(0,1fr)}
      .rb-sheetmode .rb-detail{position:fixed;left:50%;top:auto;bottom:0;width:min(880px,calc(100vw - 32px));max-height:72vh;transform:translate(-50%,105%);transition:transform .28s ease;z-index:90;border-radius:20px 20px 0 0;box-shadow:0 -12px 40px rgba(20,20,60,.22);padding:26px 28px 24px}
      .rb-sheetmode.sheet-open .rb-detail{transform:translate(-50%,0)}
      .rb-sheet-dim{position:fixed;inset:0;background:rgba(15,15,40,.28);opacity:0;pointer-events:none;transition:opacity .2s;z-index:85}
      .rb-sheetmode.sheet-open .rb-sheet-dim{opacity:1;pointer-events:auto}
      .rb-sheet-x{position:absolute;top:12px;right:14px;width:32px;height:32px;border:0;background:#f1f3f7;border-radius:50%;cursor:pointer;font-size:14px;color:var(--sub)}
      .rb-sheetmode .rb-detail::before{content:"";position:absolute;top:8px;left:50%;transform:translateX(-50%);width:44px;height:5px;border-radius:9px;background:#d9dce6}
      .rb-sheetmode .rb-dhead{padding-right:44px}
      .rb-sheetmode .rb-acts{display:flex;flex-direction:row-reverse;justify-content:flex-start;gap:8px}
      .rb-sheetmode .rb-acts .btn{width:auto;min-width:120px}
      .rb-sheetmode .rb-detail>details{display:none}
      .rb-tabcta.btn-primary{background:var(--primary)!important;color:#fff!important;border-color:var(--primary)!important}
      .rb-table th.rb-no,.rb-table td.rb-no{width:52px;text-align:center;color:var(--muted)}
      .rb-hero-slim{align-items:flex-end;margin-bottom:-14px}
      .rb-hero-slim p{margin:0 0 0 2px;font-size:13.5px;font-weight:500}
      .rb-hero .rb-cta{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
      .rb-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}
      .rb-tabs button{padding:10px 16px;border:1px solid var(--line);background:var(--panel);color:var(--sub);border-radius:var(--radius,10px);font:inherit;font-size:14px;font-weight:600;cursor:pointer}
      .rb-tabs button em{font-style:normal;margin-left:8px;font-size:12.5px;color:var(--muted)}
      .rb-tabs button.is-on{background:var(--primary);border-color:var(--primary);color:#fff}
      .rb-tabs button.is-on em{color:inherit;opacity:.85}
      .rb-body{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:20px;align-items:start}
      .rb-main{display:grid;gap:12px;min-width:0}
      .rb-tools{display:flex;gap:10px;align-items:center}
      .rb-tools input{flex:1;min-width:0}
      .rb-tools .rb-note{font-size:12.5px;color:var(--muted)}
      .rb-tablewrap{overflow:auto;border:1px solid var(--line);border-radius:var(--radius,12px);background:var(--panel)}
      .rb-table{width:100%;border-collapse:collapse;font-size:13.5px}
      .rb-table th{background:var(--panel);color:var(--sub);font-weight:600;font-size:12.5px;text-align:left;padding:11px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
      .rb-table td{padding:11px 12px;border-bottom:1px solid var(--line);vertical-align:top}
      .rb-table tbody tr{cursor:pointer}
      .rb-table tbody tr:hover td{background:var(--primary-soft)}
      .rb-table tbody tr.is-sel td{background:var(--primary-soft)}
      .rb-table .rb-sub{display:block;color:var(--muted);font-size:12px;margin-top:2px}
      .rb-detail{position:sticky;top:20px;background:var(--panel);border:1px solid var(--line);border-radius:var(--radius,12px);padding:22px;display:grid;gap:14px;align-content:start;max-height:calc(100vh - 40px);overflow:auto}
      .rb-detail h3{font-size:17px;font-weight:700;line-height:1.4}
      .rb-detail .rb-meta{font-size:12.5px;color:var(--muted);margin-top:4px}
      .rb-kv{display:grid;grid-template-columns:96px 1fr;gap:6px 10px;font-size:13.5px}
      .rb-kv dt{color:var(--muted)} .rb-kv dd{margin:0;word-break:break-all}
      .rb-kv a{color:var(--primary);text-decoration:none;font-weight:600} .rb-kv a:hover{text-decoration:underline}
      .rb-acts{display:grid;gap:8px}
      .rb-home .btn-mini{font-size:13px;padding:8px 14px;white-space:nowrap}
      .rb-empty{padding:48px 20px;text-align:center;color:var(--muted);font-size:14px;line-height:1.7}
      .rb-json{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11.5px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;max-height:220px;overflow:auto;white-space:pre-wrap;color:var(--sub)}
    </style>`);
  }

  /**
   * mount({ service, title, desc, cta: [{ label, primary?, stay?, run }],
   *   tabs: [{ id, label, history?: true, rows?: () => [], columns: [[제목, row => html]], text: row => 검색 문자열,
   *            filters: [{ label, get: row => 값|배열, options? }], sorts: [{ label, fn: (a, b) => 수 }], dateOf: row => ISO, bulkDelete: async rows => {},
   *            title: row => 상세 제목, fields: row => [[키, 값]], actions: [{ label, primary?, run: row => {} }], note, empty }] })
   * → 서비스 첫 화면을 목록(홈)으로 만들고, 등록·매칭 등은 cta 버튼으로 이동
   */
  function mount(cfg) {
    css();
    document.head.insertAdjacentHTML("beforeend", `<style id="rb-style2">
      .rb-cond{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius,12px);padding:16px 18px;margin-bottom:16px;display:grid;gap:12px}
      .rb-cond-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
      .rb-cond-row label{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--sub);margin:0;white-space:nowrap}
      .rb-cond-row select{height:38px;min-width:120px;font-size:13.5px;padding:0 10px}
      .rb-cond .rb-q{flex:1;min-width:280px;height:42px;font-size:14.5px}
      .rb-cond .rb-cond-title{font-size:13px;font-weight:700;color:var(--text);margin-right:4px}
      .rb-count{font-size:13px;color:var(--sub);margin-left:auto}
      .rb-count b{color:var(--primary)}
      .rb-bulk{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--sub);min-height:34px}
      .rb-bulk b{color:var(--primary)}
      .rb-table th.rb-ck,.rb-table td.rb-ck{width:36px;padding-right:0}
      .rb-table input[type=checkbox]{width:16px;height:16px;cursor:pointer;accent-color:var(--primary)}
      .rb-tabs button.dim{opacity:.55}
      .rb-mark{background:rgba(250,204,21,.35);border-radius:3px;padding:0 1px}
    </style>`);
    const st = { tab: cfg.tabs[0].id, q: "", sel: null, cond: {}, checked: new Set() };
    const condOf = (t) => (st.cond[t.id] ||= { f: {}, sort: 0, period: "" });
    const firstView = document.querySelector("main.view");
    firstView.insertAdjacentHTML("beforebegin", `<main class="view rb-home" id="view-home">
        <div class="rb-hero${cfg.title ? "" : " rb-hero-slim"}"><div>${cfg.title ? `<h2>${esc(cfg.title)}</h2>` : ""}<p class="rb-desc"></p></div>
          <div class="rb-cta">${(cfg.cta || []).map((c, i) => `<button type="button" class="btn ${c.primary ? "btn-primary" : "btn-ghost"}" data-cta="${i}">${esc(c.label)}</button>`).join("")}</div></div>
        ${cfg.dashboard ? `<section class="rb-dash"></section>` : ""}
        <section class="rb-cond">
          <div class="rb-cond-row"><span class="rb-cond-title">🔎 조회 조건</span>
            <input type="search" class="rb-q" placeholder="통합 검색 — 모든 탭에서 이름·직무·기업·공고·메모 등을 한 번에 찾기" data-rb="q" />
            <label>기간 <select data-rb="period"><option value="">전체</option><option value="1">오늘</option><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="90">최근 90일</option></select></label>
            <label>정렬 <select data-rb="sort"></select></label>
            <button type="button" class="btn btn-ghost btn-mini rb-reset" data-rb="reset">조건 초기화</button></div>
          <div class="rb-cond-row" data-rb="filters"></div>
        </section>
        <div class="rb-tabs"></div>
        <div class="rb-custom" hidden></div>
        <div class="rb-body"><div class="rb-main">
          <div class="rb-bulk"></div>
          <div class="rb-tablewrap"><table class="rb-table"></table></div></div>
          <div class="rb-detail"></div></div>
      </main>`);
    const home = document.getElementById("view-home");
    if (cfg.tabsFirst) home.querySelector(".rb-hero").before(home.querySelector(".rb-tabs"));
    if (cfg.noDetail) home.classList.add("rb-nodetail");         // 상세 패널 없이 목록만(행 안 버튼으로 동작)
    if (cfg.sheet) {                                               // 목록은 전체 폭, 상세는 행을 고르면 아래에서 올라오는 바텀시트
      home.classList.add("rb-sheetmode");
      home.insertAdjacentHTML("beforeend", `<div class="rb-sheet-dim" data-rb="sheet-close"></div>`);
      document.addEventListener("keydown", e => { if (e.key === "Escape" && st.sel) closeSheet(); });
    }   // 탭 → ※요약 → 검색 조건 순서
    const $h = (q) => home.querySelector(q);
    const tabOf = () => cfg.tabs.find(t => t.id === st.tab);
    const rowsOf = (t) => t.custom ? [] : (t.history ? [...list(cfg.service), ...(t.extraRows?.() || [])].sort((a, b) => String(b.at).localeCompare(String(a.at))) : (t.rows?.() || []));   // extraRows: 파일 등 다른 곳의 기록
    const rid = (t, r, i) => String(r.id ?? r.key ?? `${t.id}-${i}`);
    const dateOf = (t) => t.dateOf || (t.history ? (r => r.at) : null);
    const asArr = (v) => Array.isArray(v) ? v : (v === undefined || v === null || v === "" ? [] : [v]);

    document.querySelector(cfg.button || ".topbar-meta")?.insertAdjacentHTML("afterbegin",
      `<button type="button" class="btn btn-ghost btn-mini rb-btn" data-rb="home">${cfg.buttonLabel || "📋 목록"}<b></b></button>`);

    // 검색(통합) → 필터 → 기간 → 정렬
    const matchQ = (t, r) => { const q = st.q.trim().toLowerCase(); return !q || q.split(/\s+/).every(w => (t.text ? t.text(r) : JSON.stringify(r)).toLowerCase().includes(w)); };
    function filtered(t, onlyQ) {
      const c = condOf(t), dOf = dateOf(t);
      let rows = rowsOf(t).map((r, i) => ({ r, i })).filter(x => matchQ(t, x.r));
      if (onlyQ) return rows;
      (t.filters || []).forEach((f, k) => { const v = c.f[k]; if (v) rows = rows.filter(x => asArr(f.get(x.r)).map(String).includes(v)); });
      if (c.period && dOf) { const from = Date.now() - Number(c.period) * 86400000; rows = rows.filter(x => (Date.parse(dOf(x.r)) || 0) >= (c.period === "1" ? new Date().setHours(0, 0, 0, 0) : from)); }
      const sorts = sortsOf(t), so = sorts[c.sort] || sorts[0];
      if (so?.fn) rows.sort((a, b) => so.fn(a.r, b.r));
      return rows;
    }
    function sortsOf(t) {
      const dOf = dateOf(t);
      const base = dOf ? [{ label: "최신순", fn: (a, b) => (Date.parse(dOf(b)) || 0) - (Date.parse(dOf(a)) || 0) }, { label: "오래된순", fn: (a, b) => (Date.parse(dOf(a)) || 0) - (Date.parse(dOf(b)) || 0) }] : [{ label: "기본 순서", fn: null }];
      return [...(t.sorts && !dOf ? [] : base), ...(t.sorts || [])];
    }
    function renderCond(t) {
      const c = condOf(t), all = rowsOf(t);
      $h("[data-rb=period]").closest("label").style.display = dateOf(t) ? "" : "none";
      $h("[data-rb=period]").value = c.period;
      $h("[data-rb=sort]").innerHTML = sortsOf(t).map((s, i) => `<option value="${i}" ${i === c.sort ? "selected" : ""}>${esc(s.label)}</option>`).join("");
      $h("[data-rb=filters]").innerHTML = (t.filters || []).length
        ? `<span class="rb-cond-title">필터</span>` + t.filters.map((f, k) => {
            const opts = f.options || [...new Set(all.flatMap(r => asArr(f.get(r)).map(String)))].filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
            return `<label>${esc(f.label)} <select data-filter="${k}"><option value="">전체</option>${opts.map(o => `<option ${c.f[k] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
          }).join("") + `<span class="rb-count"></span>`
        : `<span class="rb-cond-title">필터</span><span style="font-size:13px;color:var(--muted)">이 탭은 검색·기간·정렬로 조회</span><span class="rb-count"></span>`;
    }
    // 요약 문구: 타이틀이 없으면 '※ ' 표기로 조회 조건 바로 위 왼쪽에 붙임 · 함수면 렌더마다 최신값
    function renderDesc() {
      const d = typeof cfg.desc === "function" ? cfg.desc() : (cfg.desc || "");
      $h(".rb-desc").textContent = cfg.title ? d : (d ? `※ ${d}` : "");
    }
    function render() {
      renderDesc();
      if (cfg.dashboard) { const d = $h(".rb-dash"); d.innerHTML = cfg.dashboard.render(); }
      const t = tabOf(), q = st.q.trim();
      home.querySelector(".rb-tabs").innerHTML = cfg.tabs.map(x => {
        const total = rowsOf(x).length, hit = q ? filtered(x, true).length : total;
        if (x.custom) return `<button type="button" data-tab="${x.id}" class="${x.id === st.tab ? "is-on" : ""} rb-tab-custom">${esc(x.label)}</button>`;
        return `<button type="button" data-tab="${x.id}" class="${x.id === st.tab ? "is-on" : ""} ${q && !hit ? "dim" : ""}">${esc(x.label)}<em>${q ? `${hit}/${total}` : total}</em></button>`;
      }).join("");
      // custom 탭(예: 대시보드): 검색 조건·목록 대신 탭이 그린 화면
      const cu = $h(".rb-custom"), isCu = !!t.custom;
      cu.hidden = !isCu; [".rb-cond", ".rb-body", ".rb-hero"].forEach(q2 => { const el = $h(q2); if (el) el.style.display = isCu ? "none" : ""; });
      if (isCu) { cu.innerHTML = t.custom.render(); if (!cu._bound && t.custom.bind) { t.custom.bind(cu, render); cu._bound = true; } return; }
      renderCond(t);
      const rows = filtered(t), total = rowsOf(t).length;
      $h(".rb-count").innerHTML = `조회 결과 <b>${rows.length}</b>건 / 전체 ${total}건`;
      // 선택(체크) 정리: 현재 조회 결과에 없는 항목은 해제
      const keys = new Set(rows.map(x => rid(t, x.r, x.i)));
      [...st.checked].forEach(k => { if (!keys.has(k)) st.checked.delete(k); });
      if (!rows.some(x => rid(t, x.r, x.i) === st.sel)) st.sel = (cfg.sheet || cfg.noDetail) ? null : (rows.length ? rid(t, rows[0].r, rows[0].i) : null);   // sheet: 선택할 때만 바텀시트
      const allOn = rows.length && rows.every(x => st.checked.has(rid(t, x.r, x.i)));
      home.querySelector(".rb-table").innerHTML = rows.length
        ? `<thead><tr><th class="rb-ck"><input type="checkbox" data-ck="all" ${allOn ? "checked" : ""} title="전체 선택" /></th>${cfg.numbered ? '<th class="rb-no">번호</th>' : ""}${t.columns.map(c => `<th>${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${rows.map((x, n) => {
            const k = rid(t, x.r, x.i);
            return `<tr data-k="${esc(k)}" class="${k === st.sel ? "is-sel" : ""}"><td class="rb-ck"><input type="checkbox" data-ck="${esc(k)}" ${st.checked.has(k) ? "checked" : ""} /></td>${cfg.numbered ? `<td class="rb-no">${n + 1}</td>` : ""}${t.columns.map(c => `<td>${c[1](x.r)}</td>`).join("")}</tr>`;
          }).join("")}</tbody>`
        : `<tbody><tr><td class="rb-empty">${total ? "조회 조건에 맞는 항목이 없습니다. 조건을 바꾸거나 [조건 초기화]를 누르세요." : (t.empty || (t.history ? "아직 기록이 없습니다. 위 버튼으로 등록·실행하면 자동으로 쌓입니다." : "데이터가 없습니다."))}</td></tr></tbody>`;
      if (allOn) home.querySelector("[data-ck=all]").indeterminate = false;
      else if (st.checked.size && home.querySelector("[data-ck=all]")) home.querySelector("[data-ck=all]").indeterminate = true;
      renderBulk(t, rows);
      renderDetail(t, rows);
    }
    // 탭별 등록 버튼: 목록 상단 우측(JSON 저장 옆)
    const tabCtaHtml = () => ((cfg.tabCta || {})[st.tab] || []).map((c, i) => `<button type="button" class="btn ${c.primary ? "btn-primary" : "btn-ghost"} btn-mini rb-tabcta" data-tabcta="${i}">${esc(c.label)}</button>`).join("");
    function renderBulk(t, rows) {
      const n = st.checked.size, canDel = t.history || t.bulkDelete;
      $h(".rb-bulk").innerHTML = n
        ? `<span>선택 <b>${n}</b>건</span>
           <button type="button" class="btn btn-ghost btn-mini" data-bulk="export">선택 항목 JSON 내보내기</button>
           ${canDel ? `<button type="button" class="btn btn-ghost btn-mini" data-bulk="delete">선택 삭제</button>` : ""}
           <button type="button" class="btn btn-ghost btn-mini" data-bulk="clear">선택 해제</button>
           <span style="margin-left:auto"></span>${tabCtaHtml()}`
        : `<span>☑ 체크박스로 여러 건을 골라 한꺼번에 내보내기${canDel ? "·삭제" : ""} · ${cfg.noDetail ? (t.clickOpen ? "행을 누르면 <b>상세</b>로 이동" : "이름을 누르면 <b>정보 수정</b> · 상담 횟수에 마우스를 올리면 <b>상담 이력</b>") : cfg.sheet ? "행을 누르면 <b>상세가 아래에서 열림</b>" : "행을 <b>두 번 누르면</b> 상세 화면으로 이동"}</span>
           <button type="button" class="btn btn-ghost btn-mini" data-bulk="exportAll" style="margin-left:auto" title="조회 결과 ${rows.length}건을 JSON 파일로 저장">JSON 저장</button>${tabCtaHtml()}`;
    }
    function closeSheet() { st.sel = null; home.classList.remove("sheet-open"); home.querySelectorAll(".rb-table tbody tr.is-sel").forEach(x => x.classList.remove("is-sel")); }
    function renderDetail(t, rows) {
      const box = home.querySelector(".rb-detail");
      if (cfg.sheet) home.classList.toggle("sheet-open", !!st.sel);
      const x = rows.find(y => rid(t, y.r, y.i) === st.sel), r = x?.r;
      if (!r) { box.innerHTML = `<p class="rb-empty">항목을 선택하면 상세 내용이 표시됩니다.</p>`; return; }
      const fields = t.fields ? t.fields(r) : Object.entries(r);
      box.innerHTML = `${cfg.sheet ? `<button type="button" class="rb-sheet-x" data-rb="sheet-close" aria-label="닫기">✕</button>` : ""}<div class="rb-dhead"><div><h3>${t.title ? t.title(r) : esc(r.title || "")}</h3>${t.history ? `<div class="rb-meta">조회 ${fmt(r.at)}</div>` : ""}</div>${t.titleTools ? `<div class="rb-dtools">${t.titleTools(r)}</div>` : ""}</div>
        <dl class="rb-kv">${fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v ?? "-"}</dd>`).join("")}</dl>
        <div class="rb-acts">${(t.actions || []).map((a, k) => a.hidden ? "" : `<button type="button" class="btn ${a.primary ? "btn-primary" : "btn-ghost"} btn-mini" data-act="${k}">${esc(a.label)}</button>`).join("")}
          ${t.history ? `<button type="button" class="btn btn-ghost btn-mini" data-act="del">이 기록 삭제</button>` : ""}</div>
        <details><summary style="cursor:pointer;font-size:12.5px;color:var(--muted)">원본 JSON 보기</summary><pre class="rb-json">${esc(JSON.stringify(r, null, 1))}</pre></details>`;
      box.onclick = (e) => {
        const el = e.target.closest("[data-act]"); if (!el) return;
        if (el.tagName === "A") e.preventDefault();
        const a = el.dataset.act, arg = el.dataset.arg;          // data-arg: 상세 안 링크가 넘기는 값(예: 기업명)
        if (a === "del") { remove(cfg.service, r.id); st.sel = null; render(); return; }
        const act = t.actions[Number(a)];
        if (act.stay) { Promise.resolve(act.run(r, arg)).then(render); return; }
        leave(); act.run(r, arg);
      };
    }
    function download(rows, suffix) {
      const t = tabOf(), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ service: cfg.service, tab: t.label, query: st.q, exportedAt: new Date().toISOString(), count: rows.length, rows }, null, 1)], { type: "application/json" }));
      a.download = `${cfg.service}-${t.id}${suffix}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    }
    async function bulk(kind) {
      const t = tabOf(), rows = filtered(t), picked = rows.filter(x => st.checked.has(rid(t, x.r, x.i))).map(x => x.r);
      if (kind === "exportAll") return download(rows.map(x => x.r), "");
      if (kind === "clear") { st.checked.clear(); return render(); }
      if (kind === "export") return download(picked, "-선택");
      if (kind === "delete") {
        if (!confirm(`선택한 ${picked.length}건을 삭제할까요?`)) return;
        if (t.history) { const ids = new Set(picked.map(r => r.id)); save(cfg.service, list(cfg.service).filter(r => !ids.has(r.id))); }
        else await t.bulkDelete(picked);
        st.checked.clear(); render();
      }
    }
    function show(tab, filter) {                                  // filter: [필터순번, 값] — 예) 상담 목록을 특정 구직자로
      if (tab) { st.tab = tab; st.sel = null; st.checked.clear(); }
      if (filter) condOf(tabOf()).f[filter[0]] = filter[1];
      if (cfg.sheet) closeSheet();
      document.body.classList.add("is-home"); render(); window.scrollTo({ top: 0 });
    }
    function leave() { document.body.classList.remove("is-home"); }
    function refreshBadge() {}

    document.addEventListener("click", e => { if (e.target.closest("[data-rb=home]")) show(); });
    home.addEventListener("click", e => {
      const tc = e.target.closest("[data-tabcta]")?.dataset.tabcta;
      if (tc !== undefined) { const c = cfg.tabCta[st.tab][Number(tc)]; if (!c.stay) leave(); c.run(); return; }
      const cta = e.target.closest("[data-cta]")?.dataset.cta; if (cta !== undefined) { const c = cfg.cta[Number(cta)]; if (!c.stay) leave(); c.run(); return; }
      const tab = e.target.closest("[data-tab]")?.dataset.tab; if (tab) { st.tab = tab; st.sel = null; st.checked.clear(); render(); return; }
      const bk = e.target.closest("[data-bulk]")?.dataset.bulk; if (bk) { bulk(bk); return; }
      if (e.target.dataset.rb === "reset") { st.q = ""; $h("[data-rb=q]").value = ""; st.cond[st.tab] = { f: {}, sort: 0, period: "" }; st.checked.clear(); render(); return; }
      const ck = e.target.dataset.ck;
      if (ck) {
        const t = tabOf(), rows = filtered(t);
        if (ck === "all") { const on = e.target.checked; rows.forEach(x => { const k = rid(t, x.r, x.i); on ? st.checked.add(k) : st.checked.delete(k); }); }
        else e.target.checked ? st.checked.add(ck) : st.checked.delete(ck);
        render(); return;
      }
      if (e.target.closest("[data-rb=sheet-close]")) { closeSheet(); return; }
      // 표 안 링크: data-rb-rowact="액션순번" → 그 행에 액션 실행(예: 이름 → 정보 수정)
      const ra = e.target.closest("[data-rb-rowact]");
      if (ra) { e.preventDefault(); const t = tabOf(), k = ra.closest("tr[data-k]")?.dataset.k, x = filtered(t).find(y => rid(t, y.r, y.i) === k), act = x && t.actions[Number(ra.dataset.rbRowact)];
        if (act) { if (!act.stay) leave(); act.run(x.r, ra.dataset.arg); } return; }
      // 표 안 링크: data-rb-goto="탭id|필터순번|값" → 그 탭으로 이동하며 필터 적용(예: 상담 횟수 → 상담 목록)
      const go = e.target.closest("[data-rb-goto]")?.dataset.rbGoto;
      if (go) { const [tid, fi, v] = go.split("|"); st.tab = tid; st.sel = null; st.checked.clear(); condOf(tabOf()).f[fi] = v; render(); home.querySelector(".rb-tabs").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      const tr = e.target.closest("tbody tr[data-k]");
      if (tr && tabOf().clickOpen && !e.target.closest("input,a,button,label")) {   // clickOpen 탭: 한 번 클릭으로 바로 상세 화면 이동
        const t = tabOf(), x = filtered(t).find(y => rid(t, y.r, y.i) === tr.dataset.k);
        const act = x && (typeof t.clickOpen === "number" ? t.actions[t.clickOpen] : ((t.actions || []).find(a => !a.stay) || (t.actions || [])[0]));   // clickOpen: 숫자면 그 순번 액션
        if (act) { if (!act.stay) leave(); act.run(x.r); return; }
      }
      if (tr && st.sel !== tr.dataset.k) {                       // 표는 그대로 두고 선택 표시·상세만 갱신(더블클릭 유지)
        st.sel = tr.dataset.k;
        home.querySelectorAll(".rb-table tbody tr").forEach(x => x.classList.toggle("is-sel", x === tr));
        renderDetail(tabOf(), filtered(tabOf()));
      }
    });
    home.addEventListener("dblclick", e => {
      if (cfg.sheet || cfg.noDetail) return;                     // 바텀시트·상세 없음 모드: 더블클릭 이동 안 함
      const tr = e.target.closest("tbody tr[data-k]"); if (!tr || e.target.closest("input,a,button")) return;
      const t = tabOf(), x = filtered(t).find(y => rid(t, y.r, y.i) === tr.dataset.k); if (!x) return;
      const act = (t.actions || []).find(a => !a.stay) || (t.actions || [])[0]; if (!act) return;
      if (act.stay) { act.run(x.r); return; }
      leave(); act.run(x.r);
    });
    if (cfg.dashboard?.bind) cfg.dashboard.bind($h(".rb-dash"), { render, leave, show });
    home.addEventListener("change", e => {
      const c = condOf(tabOf());
      if (e.target.dataset.filter !== undefined) { c.f[e.target.dataset.filter] = e.target.value; st.checked.clear(); render(); }
      if (e.target.dataset.rb === "sort") { c.sort = Number(e.target.value); render(); }
      if (e.target.dataset.rb === "period") { c.period = e.target.value; st.checked.clear(); render(); }
    });
    $h("[data-rb=q]").addEventListener("input", e => { st.q = e.target.value; render(); });

    ui = { render, refreshBadge, isOpen: () => document.body.classList.contains("is-home") };
    if (cfg.startHome !== false) show();                        // startHome:false → 서비스 화면을 첫 화면으로
    return { show, leave, render };
  }

  /* ---------- 맨 위로(TOP) 플로팅 버튼: 스크롤하면 우측 하단에 표시 ---------- */
  function topButton() {
    if (document.querySelector(".rb-top")) return;
    document.head.insertAdjacentHTML("beforeend", `<style id="rb-top-style">
      .rb-top{position:fixed;right:28px;bottom:28px;z-index:70;width:52px;height:52px;border-radius:var(--radius,14px);border:1px solid var(--line);
        background:var(--panel);color:var(--primary);font:inherit;font-size:12px;font-weight:700;letter-spacing:.3px;cursor:pointer;display:grid;place-items:center;line-height:1.1;
        box-shadow:0 10px 26px rgba(15,23,42,.16);opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .2s,transform .2s}
      .rb-top.is-on{opacity:1;transform:none;pointer-events:auto}
      .rb-top:hover{background:var(--primary);color:#fff;border-color:var(--primary)}
      .rb-top span{font-size:16px;display:block}
      @media print{.rb-top{display:none}}
    </style>`);
    document.body.insertAdjacentHTML("beforeend", `<button type="button" class="rb-top" aria-label="맨 위로" title="맨 위로"><span>↑</span>TOP</button>`);
    const b = document.querySelector(".rb-top");
    const sync = () => b.classList.toggle("is-on", window.scrollY > 320);
    window.addEventListener("scroll", sync, { passive: true }); sync();
    b.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", topButton); else topButton();

  return { mount, log, list, remove, update, clear, fmt, esc };
})();
