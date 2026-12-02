/* =========================================================
   app.js - Q3 신규 구인기업 발굴 화면 제어
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const colorOf = (v) => v >= 80 ? "var(--green)" : v >= 60 ? "var(--blue)" : v >= 40 ? "var(--amber)" : "var(--red)";
  const GRADE_ORDER = { S: 3, A: 2, B: 1, C: 0 };
  let chipCtl = null;
  const state = {
    sources: new Set(SOURCES.map(s => s.id)), dists: new Set(DISTRICTS), inds: new Set(Object.keys(INDUSTRIES)),
    size: "all", results: [], mapDist: "", sel: null, msgTab: "mail"
  };

  /* ---------- STEP 1 ---------- */
  function initSetup() {
    $("#srcGrid").innerHTML = SOURCES.map(s => `<label class="src"><input type="checkbox" data-id="${s.id}" checked /><b>${s.name}</b><small>${s.desc}</small></label>`).join("");
    $("#srcGrid").addEventListener("change", e => { const id = e.target.dataset.id; e.target.checked ? state.sources.add(id) : state.sources.delete(id); });
    renderPickers();
    $("#distPicker").addEventListener("click", e => toggle(e, state.dists));
    $("#indPicker").addEventListener("click", e => toggle(e, state.inds));
    $("#sizeSeg").addEventListener("click", e => {
      if (!e.target.dataset.v) return; state.size = e.target.dataset.v;
      [...$("#sizeSeg").children].forEach(b => b.classList.toggle("is-on", b.dataset.v === state.size));
    });
    $("#formula").innerHTML = [
      ["post", "최근 90일 외부 채용공고 건수"], ["growth", "6개월 고용인원 증감률"], ["event", "투자·증설·지원사업 선정·수주"],
      ["demand", "업종별 지역 채용수요"], ["fit", "진흥원 구직자 풀과 직무 일치"]
    ].map(([k, d]) => `<div class="fm">${FACTOR_LABELS[k]}<i><s style="width:${WEIGHTS[k] / 30 * 100}%"></s></i><em>${WEIGHTS[k]}</em><small>${d}</small></div>`).join("");
    $("#btnRun").addEventListener("click", run);
    $("#srcLink").href = Q3_CONFIG.NOTION_PAGE_URL;
    chipCtl = DataLoader.bindChip({
      chip: "#srcMode", file: "_workflow_auto/q3_company_webview/data/companies.js", secrets: "<code>NOTION_TOKEN</code>",
      getStatus: () => window.Q3_DATA ? { at: window.Q3_DATA.fetchedAt, label: `Notion 기업 ${window.Q3_DATA.count}개사` } : {},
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
    $("#distPicker").innerHTML = DISTRICTS.map(d => `<button type="button" data-v="${d}" class="${state.dists.has(d) ? "is-on" : ""}">대전 ${d}</button>`).join("");
    $("#indPicker").innerHTML = Object.keys(INDUSTRIES).map(d => `<button type="button" data-v="${d}" class="${state.inds.has(d) ? "is-on" : ""}">${d}</button>`).join("");
  }

  /* ---------- 실행: Notion 기업 발굴 DB 불러오기 → 필터 → 지수 계산 ---------- */
  async function run() {
    if (!state.dists.size || !state.inds.size) return toast("지역과 업종을 1개 이상 선택하세요");
    if (state.running) return;
    state.running = true;
    state.mapDist = ""; state.sel = null;
    const steps = ["Notion 기업 DB 데이터 불러오기", ...SOURCES.filter(s => s.id !== "notion" && state.sources.has(s.id)).map(s => `${s.name} 신호 결합`), "구인 가능성 지수 계산", "기존 구인처 대조 · 접촉 방안 생성"];
    $("#loadingSteps").innerHTML = steps.map(s => `<li>${s}</li>`).join("");
    $("#loadErr").classList.add("is-hidden");
    go(2);
    const items = [...document.querySelectorAll("#loadingSteps li")];
    items[0].classList.add("is-run");

    // ① Notion 페이지의 기업 DB 실시간 호출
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
    items[0].textContent = `Notion 기업 DB 데이터 · ${loaded.companies.length}개사`; chipCtl?.render();

    // ② 설정 필터 적용 후 점수 계산
    const target = loaded.companies.filter(c => state.dists.has(c.district) && state.inds.has(c.industry) &&
      (state.size === "all" || (state.size === "small" ? c.employees < 50 : c.employees >= 50)));
    state.results = Scorer.run(target);

    items.slice(1).forEach((li, i) => {
      setTimeout(() => li.classList.add("is-run"), i * 300);
      setTimeout(() => li.classList.replace("is-run", "is-ok"), i * 300 + 260);
    });
    setTimeout(() => {
      state.running = false;
      renderResult(); go(3);
    }, (items.length - 1) * 300 + 400);
  }
  function go(step) {
    $("#view-setup").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-result").classList.toggle("is-hidden", step !== 3);
    document.querySelectorAll(".step").forEach(el => { const n = Number(el.dataset.step); el.classList.toggle("is-active", n === step); el.classList.toggle("is-done", n < step); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 결과 ---------- */
  function initResult() {
    $("#fInd").innerHTML += Object.keys(INDUSTRIES).map(i => `<option>${i}</option>`).join("");
    ["#fHideExisting", "#fGrade", "#fInd"].forEach(id => $(id).addEventListener("change", () => { state.sel = null; renderList(); }));
    $("#djMap").addEventListener("click", e => { const d = e.target.closest(".dj")?.dataset.d; if (d) { state.mapDist = state.mapDist === d ? "" : d; state.sel = null; renderList(); } });
    $("#btnDistAll").addEventListener("click", () => { state.mapDist = ""; renderList(); });
    $("#rankTable").addEventListener("click", e => { const id = e.target.closest("tr")?.dataset.id; if (id) { state.sel = id; renderList(); } });
    $("#detail").addEventListener("click", e => {
      if (e.target.dataset.msg) { state.msgTab = e.target.dataset.msg; renderDetail(); }
      if (e.target.id === "btnCopyMsg") navigator.clipboard.writeText($("#msgBox").textContent).then(() => toast("복사했습니다"));
    });
    $("#btnSetup").addEventListener("click", () => go(1));
    $("#srcBar").addEventListener("click", e => { if (e.target.id === "btnReload") run(); });
    $("#btnCsv").addEventListener("click", downloadCsv);
    $("#btnCopyPrompt").addEventListener("click", () => navigator.clipboard.writeText($("#promptBox").textContent).then(() => toast("복사했습니다")));
  }

  const candidates = () => state.results.filter(r => !r.company.existing);
  function filtered() {
    const hide = $("#fHideExisting").checked, g = GRADE_ORDER[$("#fGrade").value], ind = $("#fInd").value;
    return state.results.filter(r => (!hide || !r.company.existing) && GRADE_ORDER[r.grade] >= g &&
      (!ind || r.company.industry === ind) && (!state.mapDist || r.company.district === state.mapDist));
  }

  function renderResult() {
    const all = state.results, cand = candidates();
    const sa = cand.filter(r => GRADE_ORDER[r.grade] >= 2);
    const posts = cand.reduce((s, r) => s + r.company.posts, 0);
    $("#kpis").innerHTML = `
      <div class="kpi"><span>분석 기업</span><b>${all.length}개사</b><small>대상 지역·업종·규모 필터 적용</small></div>
      <div class="kpi up"><span>신규 발굴 후보</span><b>${cand.length}개사</b><small>진흥원 구인처 DB 미등록</small></div>
      <div class="kpi hot"><span>우선 접촉(S·A)</span><b>${sa.length}개사</b><small>구인 가능성 지수 65점 이상</small></div>
      <div class="kpi"><span>후보 기업 채용공고</span><b>${posts}건</b><small>최근 90일 외부 공고 합계</small></div>`;
    const src = state.source, t = new Date(src.fetchedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
    $("#srcBar").innerHTML = `<span class="chip chip-green">● Notion 동기화</span>
      <span>데이터 원천: <b>20261204 구인정보 파싱 › ${esc(src.source.replace("Notion · ", ""))}</b> · ${src.companies.length}개사 중 조건 해당 ${all.length}개사 · Notion 수집 ${t}</span>
      <a class="btn btn-ghost btn-mini" href="${Q3_CONFIG.NOTION_PAGE_URL}" target="_blank" rel="noopener">Notion에서 열기 ↗</a>
      <button class="btn btn-ghost btn-mini" id="btnReload">다시 불러오기</button>`;
    $("#promptBox").textContent = promptText();
    renderList();
  }

  function renderList() {
    // 구별 지도
    const cand = candidates().filter(r => GRADE_ORDER[r.grade] >= GRADE_ORDER[$("#fGrade").value]);
    const max = Math.max(...DISTRICTS.map(d => cand.filter(r => r.company.district === d).length), 1);
    $("#djMap").innerHTML = DISTRICTS.map(d => {
      const n = cand.filter(r => r.company.district === d).length, heat = n === 0 ? "" : `heat-${Math.ceil(n / max * 3)}`;
      return `<div class="dj dj-${d} ${heat} ${state.mapDist === d ? "is-on" : ""}" data-d="${d}"><b>${d}</b><span>${n}개사</span></div>`;
    }).join("");

    const list = filtered();
    $("#listCount").textContent = `${list.length}개사`;
    if (!state.sel && list.length) state.sel = list[0].company.id;
    $("#rankTable").innerHTML = `<thead><tr><th>순위</th><th>기업</th><th>업종 · 지역</th><th>신호</th><th>지수</th><th>등급</th></tr></thead><tbody>${list.map((r, i) => {
      const c = r.company;
      return `<tr data-id="${c.id}" class="${state.sel === c.id ? "is-sel" : ""}">
        <td>${i + 1}</td>
        <td><b>${esc(c.name)}</b>${c.existing ? ' <span class="chip chip-gray">기존 구인처</span>' : ' <span class="chip chip-red">신규</span>'}<br><span style="font-size:12.5px;color:var(--sub)">${c.employees}명 · ${c.founded}년 설립</span></td>
        <td style="font-size:13px">${c.industry}<br><span style="color:var(--sub)">${c.district}</span></td>
        <td><span class="sig"><span class="${c.posts >= 4 ? "on" : ""}">공고 ${c.posts}</span><span class="${c.growth >= 10 ? "on" : ""}">고용 ${c.growth > 0 ? "+" : ""}${c.growth}%</span><span class="${c.events.length ? "on" : ""}">이벤트 ${c.events.length}</span></span></td>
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
      <div class="dt-head"><span class="chip">${c.industry}</span> <span class="chip chip-gray">대전 ${c.district}</span>
        <h3>${esc(c.name)}</h3><p>${c.employees}명 · ${c.founded}년 설립 · 최근 공고: ${esc(c.postSample)}</p>
        ${c.url ? `<a class="dt-link" href="${c.url}" target="_blank" rel="noopener">Notion 원본 보기 ↗</a>` : ""}${c.sources?.length ? `<div class="dt-src">${c.sources.map(x => `<span class="chip chip-gray">${esc(x)}</span>`).join(" ")}</div>` : ""}</div>
      <div class="dt-score"><div><span style="font-size:13px;color:var(--sub);font-weight:700">구인 가능성 지수</span><br><b>${r.total}</b>점</div><span class="grade grade-${r.grade}">${r.grade}</span></div>
      <div class="dt"><h4>요인별 점수</h4>${Object.keys(FACTOR_LABELS).map(k => `<div class="fbar">${FACTOR_LABELS[k]}<i><s style="width:${r.factors[k]}%;background:${colorOf(r.factors[k])}"></s></i><em>${r.factors[k]}</em></div>`).join("")}</div>
      <div class="dt"><h4>AI 발굴 근거</h4><ul class="reasons">${r.reasons.map(t => `<li>${esc(t)}</li>`).join("") || "<li>뚜렷한 채용 신호 없음</li>"}</ul></div>
      <div class="dt"><h4>추천 접촉 방안</h4>${r.actions.map(a => `<div class="act"><b>${a.t}</b><span>${a.d}</span></div>`).join("")}</div>
      <div class="dt"><h4>접촉 자료 초안</h4>
        <div class="seg"><button data-msg="mail" class="${state.msgTab === "mail" ? "is-on" : ""}">제안 메일</button><button data-msg="call" class="${state.msgTab === "call" ? "is-on" : ""}">전화 스크립트</button></div>
        <div class="prompt-box" id="msgBox">${esc(state.msgTab === "mail" ? mailText(r) : callText(r))}</div>
        <div class="btn-row"><button class="btn btn-primary btn-mini" id="btnCopyMsg">복사하기</button></div></div>`;
  }

  /* ---------- 접촉 자료 생성 ---------- */
  function mailText(r) {
    const c = r.company, a = r.actions[0];
    return `제목: [대전일자리경제진흥원] ${c.name} 채용 지원 서비스 안내

${c.name} 인사 담당자님께,

안녕하십니까. 대전일자리경제진흥원 기업지원 담당자입니다.
최근 귀사에서 '${c.postSample}' 채용을 진행하고 계신 것으로 확인하여 연락드립니다.${c.events.length ? `\n아울러 ${c.events[0]} 소식에 축하의 말씀을 드립니다.` : ""}

진흥원은 대전 지역 구직자 풀을 바탕으로 아래 지원을 무료로 제공하고 있습니다.
 · ${a.t}: ${a.d}
${r.actions.slice(1).map(x => ` · ${x.t}: ${x.d}`).join("\n")}

편하신 시간에 15분 정도 채용 계획을 여쭙고 맞춤 지원 방안을 안내드리고자 합니다.
회신 주시면 일정 맞춰 연락드리겠습니다.

대전일자리경제진흥원 기업지원팀 드림`;
  }
  function callText(r) {
    const c = r.company;
    return `[도입] 안녕하세요, 대전일자리경제진흥원 기업지원팀 ○○○입니다. 인사·채용 담당자분과 통화 가능할까요?

[연결 고리] 최근 '${c.postSample}' 채용공고를 보고 연락드렸습니다.${c.growth >= 10 ? ` 최근 인력이 많이 늘고 있는 것으로 알고 있습니다.` : ""}

[확인 질문]
 1. 올해 남은 기간·내년 상반기 채용 계획 인원과 직무는 어떻게 되시나요?
 2. 채용할 때 가장 어려운 점(지원자 부족, 조건 불일치, 조기 퇴사 등)은 무엇인가요?
 3. 정부·지자체 채용 지원사업을 이용해 보신 적이 있으신가요?

[제안] ${r.actions.map(a => a.t).join(", ")}을(를) 무료로 도와드릴 수 있습니다.

[마무리] 구인 신청서와 안내자료를 메일로 보내드려도 될까요? 메일 주소를 확인 부탁드립니다.

※ 통화 결과(채용 계획·담당자·후속 일정)는 구인처 DB에 바로 기록`;
  }
  function promptText() {
    return `# 역할
너는 대전일자리경제진흥원 기업지원팀의 신규 구인기업 발굴 분석가야.

# 입력 자료(엑셀로 첨부)
- ${SOURCES.filter(s => state.sources.has(s.id)).map(s => `${s.name}: ${s.desc}`).join("\n- ")}

# 대상
- 지역: ${[...state.dists].map(d => "대전 " + d).join(", ")}
- 업종: ${[...state.inds].join(", ")}
- 규모: ${state.size === "all" ? "10~299명" : state.size === "small" ? "50명 미만" : "50명 이상"}

# 작업
1. 기업명 기준으로 자료를 합쳐 기업별 1행 표를 만들어.
2. 진흥원 구인처 DB에 있는 기업은 '기존'으로 표시하고 발굴 후보에서 빼.
3. 아래 산식으로 '구인 가능성 지수(100점)'를 계산해.
   채용 신호 ${WEIGHTS.post}% (90일 공고 수) / 고용 증가 ${WEIGHTS.growth}% (6개월 증감률) / 성장 이벤트 ${WEIGHTS.event}% (투자·증설·선정·수주) / 업종 수요 ${WEIGHTS.demand}% / 구직자 매칭 ${WEIGHTS.fit}% (${SEEKER_POOL.join(", ")})
4. 상위 20개 기업을 표로 정리하고, 기업별 발굴 근거 2줄과 추천 접촉 방안 1개를 써.
5. 상위 5개 기업에 보낼 채용지원 제안 메일 초안을 작성해.

# 규칙
- 자료에 없는 수치는 추정하지 말고 '확인 필요'로 표시해.
- 개인 연락처는 수집·기재하지 말고 기업 대표 연락처만 사용해.`;
  }

  function downloadCsv() {
    const rows = [["순위", "기업", "구분", "업종", "구", "인원", "90일공고", "고용증감%", "성장이벤트", "지수", "등급", ...Object.values(FACTOR_LABELS), "추천접촉"]];
    filtered().forEach((r, i) => { const c = r.company; rows.push([i + 1, c.name, c.existing ? "기존" : "신규", c.industry, c.district, c.employees, c.posts, c.growth, c.events.join(" / "), r.total, r.grade, ...Object.keys(FACTOR_LABELS).map(k => r.factors[k]), r.actions.map(a => a.t).join(" / ")]); });
    const csv = "﻿" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "신규구인기업_발굴결과.csv"; a.click();
  }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("is-on"), 1800); }

  initSetup(); initResult();
})();
