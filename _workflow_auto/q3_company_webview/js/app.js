/* =========================================================
   app.js - Q3 신규 구인기업 발굴 화면 제어
   데이터: Notion「기업 DB」+「대전·충남 일자별 채용정보」(data/companies.js)
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const colorOf = (v) => v >= 80 ? "var(--green)" : v >= 60 ? "var(--blue)" : v >= 40 ? "var(--amber)" : "var(--red)";
  const ddayText = (d) => d == null ? "마감 미기재" : d < 0 ? "마감" : d === 0 ? "오늘 마감" : `D-${d}`;
  const GRADE_ORDER = { S: 3, A: 2, B: 1, C: 0 };
  let chipCtl = null;
  const state = {
    sources: new Set(SOURCES.map(s => s.id)), regions: new Set(REGIONS), fields: new Set(FIELDS),
    type: "all", results: [], mapArea: "", sel: null, msgTab: "mail"
  };

  /* ---------- STEP 1 : 수집 설정 ---------- */
  function initSetup() {
    $("#srcGrid").innerHTML = SOURCES.map(s => `<label class="src"><input type="checkbox" data-id="${s.id}" checked /><b>${s.name}</b><small>${s.desc}</small></label>`).join("");
    $("#srcGrid").addEventListener("change", e => { const id = e.target.dataset.id; e.target.checked ? state.sources.add(id) : state.sources.delete(id); });
    renderPickers();
    $("#distPicker").addEventListener("click", e => toggle(e, state.regions));
    $("#indPicker").addEventListener("click", e => toggle(e, state.fields));
    $("#sizeSeg").innerHTML = [["all", "전체"], ...COMPANY_TYPES.map(t => [t, t])].map(([v, l]) => `<button type="button" data-v="${v}" class="${state.type === v ? "is-on" : ""}">${l}</button>`).join("");
    $("#sizeSeg").addEventListener("click", e => {
      if (!e.target.dataset.v) return; state.type = e.target.dataset.v;
      [...$("#sizeSeg").children].forEach(b => b.classList.toggle("is-on", b.dataset.v === state.type));
    });
    $("#formula").innerHTML = Object.keys(WEIGHTS)
      .map(k => `<div class="fm">${FACTOR_LABELS[k]}<i><s style="width:${WEIGHTS[k] / 25 * 100}%"></s></i><em>${WEIGHTS[k]}</em><small>${FACTOR_DESC[k]}</small></div>`).join("");
    $("#btnRun").addEventListener("click", run);
    $("#srcLink").href = Q3_CONFIG.NOTION_PAGE_URL;
    chipCtl = DataLoader.bindChip({
      chip: "#srcMode", file: "_workflow_auto/q3_company_webview/data/companies.js", secrets: "<code>NOTION_TOKEN</code>",
      getStatus: () => window.Q3_DATA ? { at: window.Q3_DATA.fetchedAt, label: `Notion 기업 ${window.Q3_DATA.count}개사 · 공고 ${window.Q3_DATA.postingCount ?? 0}건` } : {},
      onReload: async () => { await DataLoader.load("data/companies.js", "Q3_DATA"); chipCtl.render(); toast("Notion 데이터를 다시 불러왔습니다"); }
    });
    $("#view-loading").addEventListener("click", e => {
      if (e.target.id === "btnRetry") run();
      if (e.target.id === "btnBackSetup") go(1);
    });
  }
  function toggle(e, set) {
    const v = e.target.closest("button")?.dataset.v; if (!v) return;
    set.has(v) ? set.delete(v) : set.add(v); renderPickers();
  }
  function renderPickers() {
    $("#distPicker").innerHTML = REGIONS.map(d => `<button type="button" data-v="${d}" class="${state.regions.has(d) ? "is-on" : ""}">${d}</button>`).join("");
    $("#indPicker").innerHTML = FIELDS.map(d => `<button type="button" data-v="${d}" class="${state.fields.has(d) ? "is-on" : ""}">${d}</button>`).join("");
  }

  /* ---------- 실행: Notion 두 DB 불러오기 → 필터 → 지수 계산 ---------- */
  /* opts.quick: 로딩 애니메이션 없이 결과로 바로 이동(목록에서 상세 보기)
     opts.selectName: 결과 화면에서 이 기업을 선택해 상세 표시 · opts.noLog: 조회 이력에 새로 기록하지 않음 */
  async function run(opts = {}) {
    if (!state.regions.size || !state.fields.size || !state.sources.size) return toast("수집처·지역·채용분야를 1개 이상 선택하세요");
    if (state.running) return;
    state.running = true;
    state.mapArea = ""; state.sel = null; state.noLog = !!opts.noLog;
    const steps = ["기업 DB 불러오기(Notion · 대전일자리정보망 크롤링)", "일자별 채용정보 공고 연결", "수집처·지역·분야 필터 적용", "우선 접촉 지수 계산", "접촉 방안·제안 메일 생성"];
    $("#loadingSteps").innerHTML = steps.map(s => `<li>${s}</li>`).join("");
    $("#loadErr").classList.add("is-hidden");
    go(2);
    const items = [...document.querySelectorAll("#loadingSteps li")];
    items[0].classList.add("is-run");

    let loaded;
    try {
      loaded = await NotionSource.load();
    } catch (err) {
      items[0].classList.remove("is-run");
      items[0].classList.add("is-err");
      items[0].textContent = `Notion 데이터 없음 · ${err.message}`;
      $("#loadErr").innerHTML = `<b>Notion 수집 데이터를 불러오지 못했습니다.</b><br>${esc(err.message)}<div class="btn-row" style="justify-content:center"><button class="btn btn-ghost btn-mini" id="btnBackSetup">설정으로</button><button class="btn btn-primary btn-mini" id="btnRetry">다시 시도</button></div>`;
      $("#loadErr").classList.remove("is-hidden");
      state.running = false;
      return;
    }
    state.source = loaded;
    items[0].classList.replace("is-run", "is-ok");
    items[0].textContent = `기업 DB(Notion · 크롤링) · ${loaded.companies.length}개사`;
    items[1].textContent = `Notion 「일자별 채용정보」 · 공고 ${loaded.postingCount}건 연결`;
    chipCtl?.render();

    const target = loaded.companies.filter(c =>
      state.regions.has(c.region) && c.fields.some(f => state.fields.has(f)) &&
      (state.type === "all" || c.type === state.type) && c.sources.some(s => state.sources.has(s)));
    state.results = Scorer.run(target);

    if (opts.quick) {
      state.running = false;
      if (opts.selectName) { $("#fGrade").value = "C"; $("#fInd").value = ""; $("#fType").value = ""; $("#fHideClosed").checked = false; }
      renderResult();
      if (opts.selectName) {
        const hit = state.results.find(r => r.company.name === opts.selectName);
        if (hit) { state.sel = hit.company.id; renderList(); setTimeout(() => document.querySelector("#rankTable tr.is-sel")?.scrollIntoView({ block: "center" }), 60); }
        else toast(`'${opts.selectName}'은(는) 현재 조건의 분석 대상에 없음`);
      }
      go(3); state.noLog = false; return;
    }
    items.slice(1).forEach((li, i) => {
      setTimeout(() => li.classList.add("is-run"), i * 300);
      setTimeout(() => li.classList.replace("is-run", "is-ok"), i * 300 + 260);
    });
    setTimeout(() => { state.running = false; renderResult(); go(3); }, (items.length - 1) * 300 + 400);
  }
  function go(step) {
    Discovery.leave();
    $("#view-setup").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-result").classList.toggle("is-hidden", step !== 3);
    document.querySelectorAll(".step").forEach(el => { const n = Number(el.dataset.step); el.classList.toggle("is-active", n === step); el.classList.toggle("is-done", n < step); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 결과 ---------- */
  function initResult() {
    $("#fInd").innerHTML += FIELDS.map(i => `<option>${i}</option>`).join("");
    $("#fType").innerHTML += COMPANY_TYPES.map(i => `<option>${i}</option>`).join("");
    ["#fHideClosed", "#fGrade", "#fInd", "#fType"].forEach(id => $(id).addEventListener("change", () => { state.sel = null; renderList(); }));
    $("#djMap").addEventListener("click", e => { const d = e.target.closest(".dj")?.dataset.d; if (d) { state.mapArea = state.mapArea === d ? "" : d; state.sel = null; renderList(); } });
    $("#btnDistAll").addEventListener("click", () => { state.mapArea = ""; renderList(); });
    $("#rankTable").addEventListener("click", e => { const id = e.target.closest("tr")?.dataset.id; if (id) { state.sel = id; renderList(); } });
    $("#detail").addEventListener("click", e => {
      if (e.target.dataset.msg) { state.msgTab = e.target.dataset.msg; renderDetail(); }
      if (e.target.id === "btnCopyMsg") navigator.clipboard.writeText($("#msgBox").textContent).then(() => toast("복사했습니다"));
    });
    $("#btnSetup").addEventListener("click", () => go(1));
    $("#btnCollect").addEventListener("click", collectNow);
    $("#srcBar").addEventListener("click", e => { if (e.target.id === "btnReload") run(); });
    $("#btnCsv").addEventListener("click", downloadCsv);
    $("#btnCopyPrompt").addEventListener("click", () => navigator.clipboard.writeText($("#promptBox").textContent).then(() => toast("복사했습니다")));
  }

  // 지역·등급 지도용 기본 목록(마감 제외 옵션만 반영)
  const base = () => state.results.filter(r => !$("#fHideClosed").checked || r.company.dday == null || r.company.dday >= 0);
  function filtered() {
    const g = GRADE_ORDER[$("#fGrade").value], fld = $("#fInd").value, typ = $("#fType").value;
    return base().filter(r => GRADE_ORDER[r.grade] >= g && (!fld || r.company.fields.includes(fld)) &&
      (!typ || r.company.type === typ) && (!state.mapArea || r.company.area === state.mapArea));
  }

  function renderResult() {
    const all = base();
    const posts = all.reduce((s, r) => s + r.company.postCount, 0);
    const heads = all.reduce((s, r) => s + (r.company.headcount || 0), 0);
    const soon = all.filter(r => r.company.dday != null && r.company.dday >= 0 && r.company.dday <= 7).length;
    const sa = all.filter(r => GRADE_ORDER[r.grade] >= 2).length;
    $("#kpis").innerHTML = `
      <div class="kpi"><span>분석 기업</span><b>${all.length}개사</b><small>수집처·지역·분야·유형 필터 적용</small></div>
      <div class="kpi up"><span>진행 채용공고</span><b>${posts}건</b><small>명시 모집인원 합계 ${heads}명</small></div>
      <div class="kpi hot"><span>7일 내 마감</span><b>${soon}개사</b><small>마감 전 구직자 긴급 추천 대상</small></div>
      <div class="kpi"><span>우선 접촉(S·A)</span><b>${sa}개사</b><small>우선 접촉 지수 65점 이상</small></div>`;
    const src = state.source, t = new Date(src.fetchedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
    $("#srcBar").innerHTML = `<span class="chip chip-green">● Notion 동기화</span>
      <span>데이터 원천: <b>20261204 구인정보 파싱 › ${esc(src.source.replace("Notion · ", ""))}</b> + <b>${esc(src.postingSource.replace("Notion · ", ""))}</b> · ${src.companies.length}개사 중 조건 해당 ${state.results.length}개사 · Notion 수집 ${t}</span>
      <a class="btn btn-ghost btn-mini" href="${Q3_CONFIG.NOTION_PAGE_URL}" target="_blank" rel="noopener">Notion에서 열기 ↗</a>
      <button class="btn btn-ghost btn-mini" id="btnReload">다시 불러오기</button>
      <button class="btn btn-ghost btn-mini" data-go-list>← 기업 목록</button>`;
    $("#promptBox").textContent = promptText();
    renderList();
    // 조회 이력 기록(조회·등록 목록 › 분석 이력)
    const settings = { sources: [...state.sources], regions: [...state.regions], fields: [...state.fields], type: state.type };
    if (!state.noLog) Records.log("q3", { dedupeKey: JSON.stringify(settings), settings, total: src.companies.length, count: all.length, posts, soon, sa,
      fetchedAt: src.fetchedAt, top: all.slice(0, 5).map(r => ({ name: r.company.name, total: r.total, grade: r.grade, type: r.company.type, deadline: r.company.deadline })) });
  }

  /* ---------- 조회·등록 목록(공용 Records) ---------- */
  function applySettings(st) {
    state.sources = new Set(st.sources); state.regions = new Set(st.regions); state.fields = new Set(st.fields); state.type = st.type;
    document.querySelectorAll("#srcGrid input[data-id]").forEach(i => { i.checked = state.sources.has(i.dataset.id); });
    [...$("#sizeSeg").children].forEach(b => b.classList.toggle("is-on", b.dataset.v === state.type));
    renderPickers();
  }
  let home = null;
  function mountRecords() {
    const R = Records, e = R.esc, D = () => window.Q3_DATA || { rows: [], postings: [] };
    const arr = (v) => Array.isArray(v) ? v.join(", ") : (v ?? "");
    const link = (u, t) => u ? `<a href="${e(u)}" target="_blank" rel="noopener">${e(t || u)}</a>` : "-";
    const cond = (st) => `${st.regions.join("·")} · ${st.type === "all" ? "전체 유형" : st.type} · 분야 ${st.fields.length}/${FIELDS.length} · 수집처 ${st.sources.length}/${SOURCES.length}`;
    const tabs = [
        { id: "history", label: "분석 이력", history: true, note: "AI 수집·분석을 실행할 때마다 조건과 결과가 기록됨",
          filters: [{ label: "지역 조건", get: r => r.settings.regions.join("·") }, { label: "기업유형", get: r => r.settings.type === "all" ? "전체" : r.settings.type }],
          sorts: [{ label: "우선 접촉(S·A) 많은순", fn: (a, b) => b.sa - a.sa }, { label: "분석 기업 많은순", fn: (a, b) => b.count - a.count }],
          columns: [["조회 일시", r => R.fmt(r.at)], ["분석 조건", r => e(cond(r.settings))], ["분석 기업", r => `${r.count}개사<span class="rb-sub">전체 ${r.total}개사</span>`],
            ["S·A · 7일 내 마감", r => `${r.sa}개사 · ${r.soon}개사`], ["1순위", r => r.top[0] ? `<b>${e(r.top[0].name)}</b><span class="rb-sub">${r.top[0].total}점 ${r.top[0].grade}</span>` : "-"]],
          text: r => `${cond(r.settings)} ${r.top.map(t => t.name).join(" ")}`, title: r => `분석 결과 · ${e(cond(r.settings))}`,
          fields: r => [["지역", e(r.settings.regions.join(", "))], ["기업유형", e(r.settings.type === "all" ? "전체" : r.settings.type)], ["채용분야", e(r.settings.fields.join(", "))], ["수집처", e(r.settings.sources.join(", "))],
            ["분석 기업", `${r.count}개사(전체 ${r.total}개사)`], ["진행 공고", `${r.posts}건`], ["우선 접촉(S·A)", `${r.sa}개사`], ["7일 내 마감", `${r.soon}개사`], ["Notion 수집", R.fmt(r.fetchedAt)],
            ["상위 5개사", r.top.map((t, i) => `${i + 1}. <a href="#" data-act="0" data-arg="${e(t.name)}">${e(t.name)}</a> · ${t.total}점 ${t.grade}`).join("<br>") + `<span class="rb-sub">기업명을 누르면 분석 결과에서 그 기업 상세가 열림</span>`]],
          actions: [{ label: "분석 결과 상세 보기", primary: true, run: (r, name) => { applySettings(r.settings); run({ quick: true, noLog: true, selectName: name || r.top[0]?.name }); } },
            { label: "같은 조건으로 다시 분석", run: r => { applySettings(r.settings); run(); } }, { label: "조건만 불러와 수정", run: r => { applySettings(r.settings); go(1); } }] },
        { id: "corps", label: "기업 DB", rows: () => D().rows, note: "Notion 「기업 DB」 + 크롤링 수집 기업(대전일자리정보망) · 같은 기업명은 한 기업으로 합침(data/companies.js)",
          filters: [{ label: "지역", get: r => r["지역"] }, { label: "기업유형", get: r => r["기업유형"] }, { label: "채용분야", get: r => r["채용분야"] }, { label: "고용형태", get: r => r["고용형태"] },
            { label: "수집처", get: r => r["수집처"] }, { label: "마감", get: r => { const d = (Date.parse(r["가장 빠른 마감일"]) - Date.now()) / 86400000; return isNaN(d) ? "미기재" : d < 0 ? "마감" : d <= 7 ? "7일 이내" : "7일 이후"; }, options: ["7일 이내", "7일 이후", "마감", "미기재"] }],
          sorts: [{ label: "마감 임박순", fn: (a, b) => String(a["가장 빠른 마감일"] || "9").localeCompare(String(b["가장 빠른 마감일"] || "9")) }, { label: "모집인원 많은순", fn: (a, b) => (b["모집인원"] || 0) - (a["모집인원"] || 0) },
            { label: "진행공고 많은순", fn: (a, b) => (b["진행공고수"] || 0) - (a["진행공고수"] || 0) }, { label: "기업명순", fn: (a, b) => String(a["기업명"]).localeCompare(String(b["기업명"]), "ko") }],
          columns: [["기업명", r => `<b>${e(r["기업명"])}</b><span class="rb-sub">${e(r["소재지"])}</span>`], ["지역 · 유형", r => `${e(r["지역"])} · ${e(r["기업유형"])}`], ["채용분야", r => e(arr(r["채용분야"]))],
            ["공고 · 인원", r => `${r["진행공고수"] ?? "-"}건 · ${r["모집인원"] ?? "미기재"}`], ["가장 빠른 마감", r => e(r["가장 빠른 마감일"] || "-")]],
          text: r => `${r["기업명"]} ${r["소재지"]} ${arr(r["채용분야"])} ${r["기업유형"]}`, title: r => e(r["기업명"]),
          fields: r => [["지역", e(r["지역"])], ["소재지", e(r["소재지"])], ["기업유형", e(r["기업유형"])], ["채용분야", e(arr(r["채용분야"]))], ["고용형태", e(arr(r["고용형태"]))], ["진행공고수", r["진행공고수"] ?? "-"],
            ["모집인원", r["모집인원"] ?? "미기재"], ["가장 빠른 마감", e(r["가장 빠른 마감일"] || "-")], ["수집처", e(arr(r["수집처"]))], ["확인일", e(r["확인일"] || "-")], ["대표 공고", link(r["대표 공고"], "공고 열기 ↗")], ["Notion", link(r.url, "Notion 페이지 ↗")]],
          actions: [{ label: "발굴 분석에서 이 기업 보기", primary: true, run: r => { applySettings({ sources: SOURCES.map(x => x.id), regions: [...REGIONS], fields: [...FIELDS], type: "all" }); run({ quick: true, noLog: true, selectName: r["기업명"] }); } },
            { label: "Notion 기업 페이지 열기", stay: true, run: r => window.open(r.url, "_blank", "noopener") }, { label: "대표 공고 열기", stay: true, run: r => window.open(r["대표 공고"], "_blank", "noopener") }] },
        { id: "posts", label: "채용공고", rows: () => (D().postings || []).map((p, i) => ({ ...p, id: `P${i}` })), note: "Notion 「대전·충남 일자별 채용정보」",
          filters: [{ label: "지역", get: r => r["지역"] }, { label: "기업", get: r => r["기업"] }, { label: "고용형태", get: r => r["고용형태"] || "원문 참조" }],
          sorts: [{ label: "마감 임박순", fn: (a, b) => String(a["마감일"] || "9").localeCompare(String(b["마감일"] || "9")) }, { label: "기업명순", fn: (a, b) => String(a["기업"]).localeCompare(String(b["기업"]), "ko") }],
          columns: [["공고명", r => `<b>${e(r["공고명"])}</b><span class="rb-sub">${e(r["기업"])}</span>`], ["지역", r => e(r["지역"])], ["고용형태", r => e(r["고용형태"] || "원문 참조")], ["마감일", r => e(r["마감일"] || "-")]],
          text: r => `${r["공고명"]} ${r["기업"]} ${r["비고"]}`, title: r => e(r["공고명"]),
          fields: r => [["기업", e(r["기업"])], ["지역", e(r["지역"])], ["고용형태", e(r["고용형태"] || "원문 참조")], ["마감일", e(r["마감일"] || "-")], ["비고", e(r["비고"])], ["출처", link(r["출처"], "원문 ↗")]],
          actions: [{ label: "발굴 분석에서 이 기업 보기", primary: true, run: r => { applySettings({ sources: SOURCES.map(x => x.id), regions: [...REGIONS], fields: [...FIELDS], type: "all" }); run({ quick: true, noLog: true, selectName: r["기업"] }); } },
            { label: "원문 공고 열기", stay: true, run: r => window.open(r["출처"], "_blank", "noopener") }] }
    ];
    const byId = Object.fromEntries(tabs.map(t => [t.id, t]));
    home = R.mount({
      service: "q3", title: "",
      desc: () => { const sc = D().sourceCounts; return `기업 DB ${D().rows.length}개사${sc ? ` (${Object.entries(sc).map(([k, v]) => `${k.replace(/ 구인정보$/, "")} ${v}`).join(" · ")})` : ""} · 채용공고 ${(D().postings || []).length}건 · 최근 수집 ${R.fmt(D().fetchedAt)}`; },
      cta: [],
      tabs: [byId.history, byId.corps, byId.posts]
    });
  }

  // 데이터 원천: sources.json 수집 대상별 상태(크롤링 수집 · API 예정)
  function renderSrcStatus() {
    const st = (window.Q3_DATA || {}).collectStatus || [];
    const label = { ok: ["수집", "chip-green"], error: ["오류", "chip-red"], disabled: ["수집 안 함", "chip-gray"], planned: ["API 예정", "chip-gray"], todo: ["연결 예정", "chip-gray"] };
    const el = document.getElementById("srcStatus"); if (!el) return;
    el.innerHTML = st.map(x => `<li><span>${x.kind === "api" ? "API" : "크롤링"} · ${x.name}</span><em class="chip ${label[x.state]?.[1] || ""}" title="${(x.note || "").replace(/"/g, "&quot;")}">${label[x.state]?.[0] || x.state}${x.state === "ok" ? ` ${x.count}개사` : ""}</em></li>`).join("")
      || `<li><span>다음 수집부터 대상별 상태가 표시됨</span></li>`;
  }

  // 헤더 「⟳ 지금 기업 수집」: GitHub Actions(대상 q3)로 크롤링 대상 + Notion 기업 DB를 바로 다시 가져옴
  function collectNow() {
    CollectNow.now({ target: "q3", label: "Q3 기업 수집(대전일자리정보망·Notion)", file: "data/companies.js", varName: "Q3_DATA",
      stamp: d => d.fetchedAt, onDone: async () => { await DataLoader.load("data/discovery.js", "Q3_DISCOVERY").catch(() => null); chipCtl?.render(); renderSrcStatus(); Discovery.refresh(); } });
  }

  function renderList() {
    // 세부 지역별 후보(대전 구 / 충남 시·군)
    const g = GRADE_ORDER[$("#fGrade").value];
    const cand = base().filter(r => GRADE_ORDER[r.grade] >= g);
    const areas = [...new Set(state.results.map(r => r.company.region + "|" + r.company.area))]
      .sort((a, b) => a.localeCompare(b, "ko")).map(s => s.split("|"));
    const max = Math.max(...areas.map(([, a]) => cand.filter(r => r.company.area === a).length), 1);
    $("#djMap").innerHTML = areas.map(([reg, a]) => {
      const n = cand.filter(r => r.company.area === a).length, heat = n === 0 ? "" : `heat-${Math.ceil(n / max * 3)}`;
      return `<div class="dj ${heat} ${state.mapArea === a ? "is-on" : ""}" data-d="${a}"><b>${a.includes(reg) ? a : `${reg} ${a}`}</b><span>${n}개사</span></div>`;
    }).join("") || `<p class="empty">지역 데이터 없음</p>`;

    const list = filtered();
    $("#listCount").textContent = `${list.length}개사`;
    if (!state.sel && list.length) state.sel = list[0].company.id;
    $("#rankTable").innerHTML = `<thead><tr><th>순위</th><th>기업</th><th>채용분야 · 지역</th><th>신호</th><th>지수</th><th>등급</th></tr></thead><tbody>${list.map((r, i) => {
      const c = r.company;
      return `<tr data-id="${c.id}" class="${state.sel === c.id ? "is-sel" : ""}">
        <td>${i + 1}</td>
        <td><b>${esc(c.name)}</b> <span class="chip ${c.type === "공공기관" ? "chip-gray" : c.type === "사회복지시설" ? "chip-red" : ""}">${c.type}</span><br><span style="font-size:12.5px;color:var(--sub)">${esc(c.postSample)}</span></td>
        <td style="font-size:13px">${c.fields.join(", ")}<br><span style="color:var(--sub)">${c.region} ${c.area === c.region + " 기타" ? "" : c.area}</span></td>
        <td><span class="sig"><span class="${c.postCount >= 2 ? "on" : ""}">공고 ${c.postCount}</span><span class="${c.headcount >= 5 ? "on" : ""}">${c.headcount ? `${c.headcount}명` : "인원 미기재"}</span><span class="${c.dday != null && c.dday >= 0 && c.dday <= 7 ? "on" : ""}">${ddayText(c.dday)}</span></span></td>
        <td><span class="score-cell"><i><s style="width:${r.total}%"></s></i><b>${r.total}</b></span></td>
        <td><span class="grade grade-${r.grade}">${r.grade}</span></td></tr>`;
    }).join("")}</tbody>`;
    if (!list.length) $("#rankTable").innerHTML = `<tbody><tr><td class="empty">조건에 맞는 기업이 없습니다. 필터를 완화해 보세요.</td></tr></tbody>`;
    renderDetail();
  }

  function renderDetail() {
    const r = state.results.find(x => x.company.id === state.sel);
    if (!r) { $("#detail").innerHTML = `<p class="empty">기업을 선택하면 발굴 근거와 접촉 방안이 표시됩니다.</p>`; return; }
    const c = r.company;
    $("#detail").innerHTML = `
      <div class="dt-head"><span class="chip">${c.type}</span> <span class="chip chip-gray">${c.region}${c.location && c.location !== c.region ? ` · ${esc(c.location)}` : ""}</span>
        <h3>${esc(c.name)}</h3><p>${c.fields.join(", ")} · ${c.empTypes.join(", ") || "고용형태 미기재"} · ${ddayText(c.dday)}${c.deadline ? ` (${c.deadline})` : ""}</p>
        ${c.url ? `<a class="dt-link" href="${c.url}" target="_blank" rel="noopener">Notion 기업 페이지 ↗</a>` : ""}${c.sources.length ? `<div class="dt-src">${c.sources.map(x => `<span class="chip chip-gray">${esc(x)}</span>`).join(" ")}</div>` : ""}</div>
      <div class="dt-score"><div><span style="font-size:13px;color:var(--sub);font-weight:700">우선 접촉 지수</span><br><b>${r.total}</b>점</div><span class="grade grade-${r.grade}">${r.grade}</span></div>
      <div class="dt"><h4>진행 중인 채용공고 (${c.postings.length}건)</h4>${c.postings.map(p => `<div class="act"><b>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)} ↗</a>` : esc(p.title)}</b><span>${esc(p.empType || "고용형태 원문 참조")} · 마감 ${esc(p.deadline || "-")}${p.note ? ` · ${esc(p.note)}` : ""}</span></div>`).join("") || `<p class="empty">연결된 공고 없음</p>`}</div>
      <div class="dt"><h4>요인별 점수</h4>${Object.keys(FACTOR_LABELS).map(k => `<div class="fbar">${FACTOR_LABELS[k]}<i><s style="width:${r.factors[k]}%;background:${colorOf(r.factors[k])}"></s></i><em>${r.factors[k]}</em></div>`).join("")}</div>
      <div class="dt"><h4>AI 발굴 근거</h4><ul class="reasons">${r.reasons.map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>
      <div class="dt"><h4>추천 접촉 방안</h4>${r.actions.map(a => `<div class="act"><b>${a.t}</b><span>${a.d}</span></div>`).join("")}</div>
      <div class="dt"><h4>접촉 자료 초안</h4>
        <div class="seg"><button data-msg="mail" class="${state.msgTab === "mail" ? "is-on" : ""}">제안 메일</button><button data-msg="call" class="${state.msgTab === "call" ? "is-on" : ""}">전화 스크립트</button></div>
        <div class="prompt-box" id="msgBox">${esc(state.msgTab === "mail" ? mailText(r) : callText(r))}</div>
        <div class="btn-row"><button class="btn btn-primary btn-mini" id="btnCopyMsg">복사하기</button></div></div>`;
  }

  /* ---------- 접촉 자료 생성 ---------- */
  function mailText(r) {
    const c = r.company;
    return `제목: [대전일자리경제진흥원] ${c.name} 채용 지원 서비스 안내

${c.name} 인사 담당자님께,

안녕하십니까. 대전일자리경제진흥원 기업지원 담당자입니다.
최근 귀사에서 '${c.postSample}' 채용을 진행하고 계신 것으로 확인하여 연락드립니다.${c.dday != null && c.dday >= 0 ? `\n공고 마감(${c.deadline}) 전에 적합한 구직자를 먼저 추천해 드릴 수 있습니다.` : ""}

진흥원은 대전·충남 지역 구직자 풀을 바탕으로 아래 지원을 무료로 제공하고 있습니다.
${r.actions.map(x => ` · ${x.t}: ${x.d}`).join("\n")}

편하신 시간에 15분 정도 채용 계획을 여쭙고 맞춤 지원 방안을 안내드리고자 합니다.
회신 주시면 일정 맞춰 연락드리겠습니다.

대전일자리경제진흥원 기업지원팀 드림`;
  }
  function callText(r) {
    const c = r.company;
    return `[도입] 안녕하세요, 대전일자리경제진흥원 기업지원팀 ○○○입니다. 인사·채용 담당자분과 통화 가능할까요?

[연결 고리] ${c.sources.join("·") || "채용 사이트"}에 올리신 '${c.postSample}' 공고를 보고 연락드렸습니다.${c.headcount ? ` ${c.headcount}명 모집으로 확인했습니다.` : ""}

[확인 질문]
 1. 현재 공고(마감 ${c.deadline || "미기재"}) 지원 현황은 어떠신가요? 추가 모집 계획도 있으신가요?
 2. 채용할 때 가장 어려운 점(지원자 부족, 조건 불일치, 조기 퇴사 등)은 무엇인가요?
 3. 정부·지자체 채용 지원사업을 이용해 보신 적이 있으신가요?

[제안] ${r.actions.map(a => a.t).join(", ")}을(를) 무료로 도와드릴 수 있습니다.

[마무리] 구인 신청서와 안내자료를 메일로 보내드려도 될까요? 메일 주소를 확인 부탁드립니다.

※ 통화 결과(채용 계획·담당자·후속 일정)는 Notion 기업 DB 본문에 바로 기록`;
  }
  function promptText() {
    return `# 역할
너는 대전일자리경제진흥원 기업지원팀의 구인기업 발굴 분석가야.

# 입력 자료(Notion에서 CSV로 내보내 첨부)
- 「기업 DB」: 기업명, 지역, 기업유형, 소재지, 채용분야, 고용형태, 진행공고수, 모집인원, 수집처, 가장 빠른 마감일
- 「대전·충남 일자별 채용정보」: 공고명, 기업, 고용형태, 마감일, 출처, 비고

# 대상
- 수집처: ${[...state.sources].join(", ")}
- 지역: ${[...state.regions].join(", ")}
- 채용분야: ${[...state.fields].join(", ")}
- 기업유형: ${state.type === "all" ? "전체" : state.type}

# 작업
1. 두 자료를 기업명으로 연결해 기업별 1행 표를 만들어.
2. 아래 산식으로 '우선 접촉 지수(100점)'를 계산해.
   마감 임박 ${WEIGHTS.urgency}% / 채용 규모 ${WEIGHTS.volume}% (모집인원·공고수) / 고용 안정성 ${WEIGHTS.stable}% (정규직·무기계약직) / 구직자 매칭 ${WEIGHTS.fit}% (${SEEKER_POOL.join(", ")}) / 정보 확인도 ${WEIGHTS.detail}%
3. 마감이 지난 공고는 제외하고, 지수 순으로 표를 정리해. 기업별 근거 2줄과 추천 접촉 방안 1개를 써.
4. 상위 5개 기업에 보낼 채용지원 제안 메일 초안을 작성해.

# 규칙
- 자료에 없는 수치(모집인원 등)는 추정하지 말고 '미기재'로 표시해.
- 공고 원문을 확인하지 못한 항목은 '원문 확인 필요'로 표시해.
- 개인 연락처는 수집·기재하지 말고 기업 대표 연락처만 사용해.`;
  }

  function downloadCsv() {
    const rows = [["순위", "기업", "기업유형", "지역", "소재지", "채용분야", "고용형태", "진행공고", "모집인원", "가장 빠른 마감", "수집처", "지수", "등급", ...Object.values(FACTOR_LABELS), "추천접촉", "대표 공고"]];
    filtered().forEach((r, i) => {
      const c = r.company;
      rows.push([i + 1, c.name, c.type, c.region, c.location, c.fields.join(" / "), c.empTypes.join(" / "), c.postCount, c.headcount ?? "미기재", c.deadline, c.sources.join(" / "),
        r.total, r.grade, ...Object.keys(FACTOR_LABELS).map(k => r.factors[k]), r.actions.map(a => a.t).join(" / "), c.repUrl]);
    });
    const csv = "﻿" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "구인기업_발굴결과.csv"; a.click();
  }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("is-on"), 1800); }

  // 첫 화면 = 발굴 기업 목록(Discovery). 기업 상세의 「우선 접촉 지수 보기」 → 분석 결과에서 그 기업 선택
  function showList() { Discovery.show(); window.scrollTo({ top: 0 }); }
  initSetup(); initResult(); renderSrcStatus();
  Discovery.mount({
    toast,
    onAnalyze: (name) => { applySettings({ sources: SOURCES.map(x => x.id), regions: [...REGIONS], fields: [...FIELDS], type: "all" }); run({ quick: true, noLog: true, selectName: name }); }
  });
  document.addEventListener("click", e => { if (e.target.closest("[data-go-list]")) { e.preventDefault(); showList(); } });
})();
