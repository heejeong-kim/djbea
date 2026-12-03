/* =========================================================
   app.js - Q2 중장년 경력전환 주간 업데이트
   - 서버 없음: GitHub Actions(collector/collect.py)가 매주 sources.json 대상을 웹 검색해
     data/q2-data.js(수집 대상 + 최근 회차 결과)를 갱신 → 이 화면은 그 파일을 읽어 표시
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const state = { data: null, cfg: null, picked: new Set(), runs: [], run: null, tab: "job", cat: "", src: "", q: "", onlyNew: false, brief: "seeker", running: false };

  // 교육 분류 → 수료 후 연계 가능한 채용 직무(null = 전체)
  const EDU_TO_JOB = {
    "재취업·전직지원": null,
    "자격취득": ["생산·기술", "시설·경비·안전", "운전·물류", "돌봄·복지"],
    "디지털 역량": ["사무·회계", "영업·서비스", "전문·컨설팅"],
    "창업·사회공헌": ["전문·컨설팅", "돌봄·복지"],
    "기타": null
  };

  // 수집 데이터 파일 읽기(서버 없이 <script>로 로드)
  // 지금 수집: GitHub Actions(대상 q2) 실행 → 새 회차 파일 반영 후 최신 회차 열기
  function collectNow() {
    CollectNow.now({ target: "q2", label: "Q2 채용·교육 정보", file: "data/q2-data.js", varName: "Q2_DATA",
      stamp: d => d.runs?.[d.runs.length - 1]?.runAt || d.generatedAt,
      onDone: async () => { await loadData(); renderSources(); renderHistory(); chip?.render(); home?.render(); renderWeeks();
        if (state.runs.length) openRun(state.runs[state.runs.length - 1].id); } });
  }
  async function loadData() {
    state.data = await DataLoader.load("data/q2-data.js", "Q2_DATA");
    state.cfg = state.data?.config || null;
    state.runs = (state.data?.runs || []).map(r => ({ id: r.id, runAt: r.runAt, jobs: r.items.filter(i => i.type === "job").length, edus: r.items.filter(i => i.type === "edu").length }));
    chip?.render();
    return state.data;
  }
  let chip = null;

  /* ---------- STEP 1 : 수집 대상(JSON) ---------- */
  function renderSources() {
    if (!state.cfg) {
      $("#srcJob").innerHTML = $("#srcEdu").innerHTML = `<p class="empty">data/q2-data.js를 찾지 못했음 — 저장소에 collector 결과 파일이 있는지 확인</p>`;
      return;
    }
    const list = state.cfg.sources.filter(s => s.enabled !== false);
    if (!state.picked.size) list.forEach(s => state.picked.add(s.id));
    const card = s => `<label class="src"><input type="checkbox" data-id="${s.id}" ${state.picked.has(s.id) ? "checked" : ""} />
        <b>${esc(s.name)} <em>${s.type === "job" ? "채용" : "교육"}</em></b>
        <small>${s.api ? `고용24 Open API · ${esc(s.api.label || s.api.service)}` : `${s.domains.length ? esc(s.domains.join(", ")) : "도메인 제한 없음(뉴스)"} · 검색어 ${s.queries.length}개`}</small>
        <a href="${esc(s.homepage)}" target="_blank" rel="noopener" class="src-link">사이트 ↗</a></label>`;
    $("#srcJob").innerHTML = list.filter(s => s.type === "job").map(card).join("");
    $("#srcEdu").innerHTML = list.filter(s => s.type === "edu").map(card).join("");
    $("#srcCount").textContent = `대상 ${list.length}곳 · v${state.cfg.version}`;
    const r = state.cfg.region;
    $("#ruleList").innerHTML = `
      <div class="rule"><b>고용24 Open API</b><span>채용·훈련과정은 대전 지역 코드로 조회, 고용센터 프로그램은 대전 센터만 남김</span></div>
      <div class="rule"><b>대상 사이트</b><span>대상별 domains에 해당하는 결과만 남김(뉴스는 제한 없음)</span></div>
      <div class="rule"><b>지역 포함어</b><span>${r.include.map(w => `<i>${esc(w)}</i>`).join("")}</span></div>
      <div class="rule"><b>제외어</b><span>${r.excludeWords.map(w => `<i class="x">${esc(w)}</i>`).join("")}</span></div>
      <div class="rule"><b>중복 제거</b><span>같은 링크·같은 제목은 1건으로</span></div>`;
  }

  function renderHistory() {
    $("#history").innerHTML = state.runs.length ? state.runs.slice().reverse().map(r =>
      `<li><b>${r.id}</b><span>채용 ${r.jobs} · 교육 ${r.edus}</span><button class="btn btn-ghost btn-mini" data-run="${r.id}">보기</button></li>`).join("")
      : `<li><span>아직 수집 이력이 없음 — GitHub Actions에서 '주간 자동 수집'을 실행하세요</span></li>`;
  }

  /* ---------- 수집 실행 ---------- */
  async function run() {
    if (state.running) return;
    if (!state.picked.size) return toast("수집 대상을 1곳 이상 선택하세요");
    state.running = true;
    const picked = (state.cfg?.sources || []).filter(s => state.picked.has(s.id));
    $("#loadingSteps").innerHTML = ["최신 수집 데이터 파일 불러오기", ...picked.map(s => `${s.name} 결과 정리`), "분류 · 신규 표시 · 연계"].map(t => `<li>${esc(t)}</li>`).join("");
    $("#loadErr").classList.add("is-hidden");
    go(2);
    const steps = [...document.querySelectorAll("#loadingSteps li")];
    steps[0].classList.add("is-run");
    await loadData();
    renderSources(); renderHistory();
    if (!state.runs.length) {
      steps[0].classList.remove("is-run");
      const url = DataLoader.actionsUrl();
      $("#loadErr").innerHTML = `<b>아직 수집된 결과가 없습니다.</b><br>GitHub 저장소 › Actions › '주간 자동 수집' › Run workflow로 첫 수집을 실행한 뒤 다시 시도하세요.${url ? `<br><a href="${url}" target="_blank" rel="noopener">GitHub Actions 열기 ↗</a>` : ""}<div class="btn-row" style="justify-content:center"><button class="btn btn-ghost btn-mini" data-act="back">설정으로</button><button class="btn btn-primary btn-mini" data-act="retry">다시 불러오기</button></div>`;
      $("#loadErr").classList.remove("is-hidden");
      state.running = false;
      return;
    }
    steps.forEach((li, i) => {
      setTimeout(() => li.classList.add("is-run"), i * 220);
      setTimeout(() => li.classList.replace("is-run", "is-ok"), i * 220 + 200);
    });
    setTimeout(() => { state.running = false; openRun(state.runs[state.runs.length - 1].id); }, steps.length * 220 + 250);
  }

  // 결과 화면에서 특정 항목만 보이게(목록 › 수집 데이터 상세 보기)
  function openItem(r) {
    openRun(r.runId);
    state.tab = r.type; state.cat = ""; state.src = ""; state.onlyNew = false; state.q = r.title;
    $("#fSearch").value = r.title; $("#fSource").value = ""; $("#fNew").checked = false;
    renderTab();
    setTimeout(() => document.querySelector("#tabBody")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }
  function openRun(id, opts = {}) {
    const r = (state.data?.runs || []).find(x => x.id === id);
    if (!r) return toast("해당 회차가 없습니다");
    home?.leave(); state.run = r; renderResult(); go(3);
    if (opts.noLog) return;
    // 조회 이력 기록(조회·등록 목록 › 회차 조회 이력)
    Records.log("q2", { dedupeKey: r.id, runId: r.id, runAt: r.runAt, method: r.method || "", jobs: items("job").length, edus: items("edu").length,
      newCnt: r.items.filter(x => x.isNew).length, picked: (state.cfg?.sources || []).filter(x => state.picked.has(x.id)).map(x => x.name) });
  }

  function go(step) {
    $("#view-setup").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-result").classList.toggle("is-hidden", step !== 3);
    $("#view-weeks").classList.toggle("is-hidden", step !== 4);
    $("#btnWeeks").classList.toggle("is-on", step === 4);
    document.querySelectorAll(".step").forEach(el => { const n = Number(el.dataset.step); el.classList.toggle("is-active", n === step); el.classList.toggle("is-done", n < step); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- STEP 3 : 결과 ---------- */
  const items = (type) => (state.run?.items || []).filter(x => (!type || x.type === type) && state.picked.has(x.sourceId));
  const filtered = (type) => items(type).filter(x =>
    (!state.cat || x.cat === state.cat) && (!state.src || x.sourceId === state.src) && (!state.onlyNew || x.isNew) &&
    (!state.q || (x.title + x.snippet).includes(state.q)));

  function renderResult() {
    const r = state.run, jobs = items("job"), edus = items("edu");
    const idx = state.runs.findIndex(x => x.id === r.id), prev = idx > 0 ? state.runs[idx - 1] : null;
    $("#runMeta").textContent = `※ 수집 ${DataLoader.fmt(r.runAt)} (${r.method || "GitHub Actions"}) · 대상 ${r.sources.length}곳 · 웹 검색 ${r.stats.raw}건 확인 · 선택 대상 ${state.picked.size}곳 표시`;
    const newCnt = r.items.filter(x => x.isNew).length;
    const diff = prev ? jobs.length - prev.jobs : null;
    const latest = r.id === state.runs[state.runs.length - 1]?.id;
    const wl = weekLabel(r.runAt);
    // [참고] 같은 주의 이전 수집분(예: 12/02일자) — 최신 화면에서 참고용으로 열기
    const md = (iso) => { const d = new Date(iso); return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`; };
    const lastRun = (state.data?.runs || []).slice(-1)[0];
    const refs = (state.data?.runs || []).filter(x => x !== lastRun && weekKey(x.runAt) === weekKey(lastRun.runAt));
    $("#refRuns").innerHTML = (latest || r === lastRun)
      ? refs.map(x => `<button type="button" class="btn btn-ghost btn-mini btn-ref" data-run="${x.id}" title="${DataLoader.fmt(x.runAt)} 수집 결과(참고용)">[참고] ${md(x.runAt)}일자</button>`).join("")
      : (refs.includes(r) ? `<button type="button" class="btn btn-ghost btn-mini" data-run="${lastRun.id}">최신 데이터로 →</button>` : "");
    const isRef = refs.includes(r);
    $("#weekTitle").classList.toggle("is-past", !latest);
    $("#weekTitle").innerHTML = `<b>${wl.split(" (")[0]}</b><span>${wl.match(/\((.*)\)/)?.[1] || ""}${isRef ? ` · [참고] ${md(r.runAt)}일자 수집` : latest ? " · 이번 주" : " · 지난 주차"}</span>` +
      (latest || isRef ? "" : `<button type="button" class="btn btn-ghost btn-mini" data-run="${state.runs[state.runs.length - 1].id}">이번 주로 →</button>`);
    $("#kpis").innerHTML = `
      <button type="button" class="kpi" data-kpi="job"><span>채용공고</span><b>${jobs.length}건</b><small>대전권 · 중장년 관련 · 목록 보기</small></button>
      <button type="button" class="kpi" data-kpi="edu"><span>교육 개설 정보</span><b>${edus.length}건</b><small>재취업·자격·디지털·창업 · 목록 보기</small></button>
      <button type="button" class="kpi hot" data-kpi="new"><span>지난 회차 이후 신규</span><b>${newCnt}건</b><small>처음 수집된 링크 · 신규만 보기</small></button>
      <button type="button" class="kpi up" data-kpi="job"><span>전 회차 대비 채용</span><b>${diff === null ? "-" : (diff >= 0 ? "+" : "") + diff}</b><small>${prev ? `${prev.id} ${prev.jobs}건` : "비교 회차 없음"}</small></button>`;

    const s = r.stats, rows = [["웹 검색 결과", s.raw, false], ["대상 외 제외", -s.outOfScope, true], ["중복 제거", -s.duplicate, true], ["최종 게시", s.final, false]];
    $("#funnel").innerHTML = rows.map(([k, v, m]) => `<div class="fn ${m ? "minus" : ""}">${k}<i><s style="width:${s.raw ? Math.abs(v) / s.raw * 100 : 0}%"></s></i><em>${v}건</em></div>`).join("") +
      `<p class="fn-note">대상 외 = 대상 사이트가 아니거나, 대전권 단어가 없거나, 제외어(청년 전용 등)가 포함된 결과</p>`;
    $("#funnelNote").textContent = s.raw ? `정제율 ${Math.round((s.raw - s.final) / s.raw * 100)}%` : "";

    const runs = state.runs.slice(-6), max = Math.max(1, ...runs.map(x => Math.max(x.jobs, x.edus)));
    $("#trend").innerHTML = runs.map(x => `<div class="tw ${x.id === r.id ? "is-on" : ""}" data-run="${x.id}"><div class="tw-bars">
      <s class="j" data-v="${x.jobs}" style="height:${x.jobs / max * 150}px"></s><s class="e" data-v="${x.edus}" style="height:${x.edus / max * 150}px"></s></div><span>${x.id.slice(5).replace("-", ".")}</span></div>`).join("")
      || `<p class="empty">회차가 쌓이면 추이가 표시됨</p>`;

    const cats = Object.keys(state.cfg?.jobCategories || {}).concat("기타");
    const cmax = Math.max(1, ...cats.map(c => jobs.filter(x => x.cat === c).length));
    $("#catDist").innerHTML = cats.map(c => { const n = jobs.filter(x => x.cat === c).length; return `<div class="cd">${c}<i><s style="width:${n / cmax * 100}%"></s></i><em>${n}</em></div>`; }).join("");

    $("#fSource").innerHTML = `<option value="">전체 출처</option>` + r.sources.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    state.cat = state.src = ""; renderTab();
  }

  function itemTable(list) {
    if (!list.length) return `<p class="empty">조건에 맞는 결과가 없습니다.</p>`;
    return `<p class="list-count">조회 ${list.length}건</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th class="no">번호</th><th style="width:46%">제목 · 요약</th><th>분류</th><th>출처</th><th>날짜</th><th>원문</th></tr></thead><tbody>${list.map((x, i) => `<tr>
      <td class="no">${i + 1}</td>
      <td>${x.isNew ? '<span class="new-dot">NEW</span>' : ""}<b>${esc(x.title)}</b><div class="snip">${esc(x.snippet)}</div></td>
      <td><span class="chip ${x.type === "job" ? "" : "chip-green"}">${esc(x.cat)}</span></td>
      <td style="font-size:12.5px">${esc(x.sourceName)}<br><span style="color:var(--muted)">${esc(x.host)}</span></td>
      <td style="white-space:nowrap">${x.date || "-"}</td>
      <td><a href="${esc(x.link)}" target="_blank" rel="noopener">열기 ↗</a></td></tr>`).join("")}</tbody></table></div>`;
  }

  function renderTab() {
    [...$("#mainTabs").children].forEach(b => b.classList.toggle("is-on", b.dataset.tab === state.tab));
    const listTab = state.tab === "job" || state.tab === "edu";
    $("#filters").style.display = listTab ? "" : "none";

    if (listTab) {
      const base = items(state.tab), cats = Object.keys(state.tab === "job" ? state.cfg?.jobCategories || {} : state.cfg?.eduCategories || {}).concat("기타");
      $("#catChips").innerHTML = [["", "전체", base.length], ...cats.map(c => [c, c, base.filter(x => x.cat === c).length])].filter(x => x[2] || x[0] === "")
        .map(([v, l, n]) => `<button data-c="${v}" class="${state.cat === v ? "is-on" : ""}">${l}<em>${n}</em></button>`).join("");
      $("#tabBody").innerHTML = itemTable(filtered(state.tab));
      return;
    }
    if (state.tab === "link") {
      const edus = items("edu"), jobs = items("job");
      $("#tabBody").innerHTML = `<p class="note" style="margin-bottom:16px"><b>경력전환 연계</b> · 이번 회차 교육 정보마다 수료 후 지원할 만한 채용공고를 분류 기준으로 연결했습니다. 실제 지원 자격은 원문으로 확인합니다.</p>
        <div class="link-grid">${edus.map(e => {
          const targets = EDU_TO_JOB[e.cat] || null;
          const match = jobs.filter(j => !targets || targets.includes(j.cat));
          return `<article class="lk"><div class="lk-head"><div><span class="chip chip-green">${esc(e.cat)}</span><h4>${esc(e.title)}</h4>
            <div class="lk-sub">${esc(e.sourceName)} · <a href="${esc(e.link)}" target="_blank" rel="noopener">원문 ↗</a></div></div></div>
            <div class="lk-arrow">↓ 연계 가능 채용 ${match.length}건</div>
            <ul>${match.slice(0, 3).map(j => `<li><a href="${esc(j.link)}" target="_blank" rel="noopener"><b>${esc(j.title)}</b></a><span>${esc(j.cat)}</span></li>`).join("") || "<li>연계 공고 없음</li>"}</ul></article>`;
        }).join("") || `<p class="empty">이번 회차 교육 정보가 없습니다.</p>`}</div>`;
      return;
    }
    if (state.tab === "brief") {
      $("#tabBody").innerHTML = `<div class="seg brief-tabs"><button data-brief="seeker" class="${state.brief === "seeker" ? "is-on" : ""}">구직자 안내용(문자·카카오)</button><button data-brief="report" class="${state.brief === "report" ? "is-on" : ""}">내부 주간 보고용</button><button data-brief="prompt" class="${state.brief === "prompt" ? "is-on" : ""}">📝 보고서 작성 프롬프트</button></div>
        ${state.brief === "prompt" ? `<p class="brief-desc"><b>내부 주간보고서 작성 프롬프트</b> · 이번 회차 수집 결과와 「내부 주간 보고용」 요약을 자동으로 넣음 · ChatGPT·Claude에 붙여 넣으면 결재용 주간보고서 초안이 만들어짐</p>` : ""}
        <div class="prompt-box${state.brief === "prompt" ? " is-tall" : ""}" id="outBox">${esc(state.brief === "seeker" ? briefSeeker() : state.brief === "report" ? briefReport() : reportPrompt())}</div>
        <div class="btn-row"><button class="btn btn-primary btn-mini" id="btnCopy">복사하기</button></div>
        <p class="note" style="margin-top:12px">${state.brief === "prompt"
          ? `<b>보고 전 확인</b> · 보고서 숫자는 상단 대시보드·목록과 다시 대조하고, 웹 검색 결과는 원문으로 마감 여부를 확인합니다. 지난 주차 보고서는 헤더 「주차별 현황」에서 해당 주차를 [보기]로 연 뒤 만들 수 있습니다.`
          : `<b>발송 전 확인</b> · 웹 검색 결과는 게시일·마감일이 빠지거나 지난 공고일 수 있으니 원문을 열어 확인한 뒤 안내합니다.`}</p>`;
      return;
    }
    // 수집 대상 현황
    $("#tabBody").innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>수집 대상</th><th>유형</th><th class="num">검색 결과</th><th class="num">게시</th><th>상태</th></tr></thead><tbody>${state.run.sources.map(s => `<tr>
      <td><b>${esc(s.name)}</b></td><td>${s.type === "job" ? "채용" : "교육"}</td><td class="num">${s.raw}</td><td class="num">${s.kept}</td>
      <td>${s.error ? `<span class="chip chip-red">${esc(s.error.slice(0, 60))}</span>` : s.kept ? '<span class="chip chip-green">정상</span>' : '<span class="chip chip-gray">해당 결과 없음</span>'}</td></tr>`).join("")}</tbody></table></div>
      <p class="note" style="margin-top:12px"><b>대상 추가·수정</b> · <code>q2_midcareer_webview/data/sources.json</code>의 <code>sources</code>에 기관명·도메인·검색어를 추가해 GitHub에 올리면 다음 자동 수집부터 반영됩니다.</p>`;
  }

  function briefSeeker() {
    const newJ = items("job").filter(x => x.isNew), newE = items("edu").filter(x => x.isNew);
    const J = (newJ.length ? newJ : items("job")).slice(0, 5), E = (newE.length ? newE : items("edu")).slice(0, 3);
    return `[대전일자리경제진흥원] 중장년 일자리·교육 주간 소식 (${state.run.id})

■ 채용 소식
${J.map((j, i) => `${i + 1}. ${j.title}\n   ${j.link}`).join("\n") || "이번 주 신규 채용 소식 없음"}

■ 교육 개설 소식
${E.map(e => `· ${e.title}\n   ${e.link}`).join("\n") || "이번 주 신규 교육 소식 없음"}

자세한 지원 상담은 중장년 일자리 상담창구로 문의해 주세요.
※ 수신을 원하지 않으시면 '거부'라고 회신해 주세요.`;
  }
  function briefReport() {
    const r = state.run, jobs = items("job"), edus = items("edu");
    const top = Object.keys(state.cfg?.jobCategories || {}).map(c => [c, jobs.filter(x => x.cat === c).length]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `중장년 경력전환 주간 웹 수집 결과 보고 (${r.id})

1. 수집 현황
 - 수집 대상 ${r.sources.length}곳(sources.json), 웹 검색 결과 ${r.stats.raw}건 → 정제 후 ${r.stats.final}건
 - 채용 ${jobs.length}건, 교육 개설 ${edus.length}건, 지난 회차 이후 신규 ${r.items.filter(x => x.isNew).length}건

2. 주요 동향
 - 채용 직무 상위: ${top.map(([c, n]) => `${c} ${n}건`).join(", ")}
 - 결과가 없거나 오류가 난 대상: ${r.sources.filter(s => !s.kept || s.error).map(s => s.name).join(", ") || "없음"}

3. 후속 조치(안)
 - 신규 공고 원문 확인 후 중장년 구직자 문자 안내
 - 결과가 없는 대상은 sources.json 검색어 보완

※ 웹 검색 기반 자동 수집 결과로, 원문 확인 후 활용`;
  }

  // 내부 주간보고서 작성 프롬프트: 「내부 주간 보고용」 요약 + 회차 데이터 → AI가 결재용 보고서 초안 작성
  function reportPrompt() {
    const r = state.run, jobs = items("job"), edus = items("edu");
    const idx = state.runs.findIndex(x => x.id === r.id), prev = idx > 0 ? state.runs[idx - 1] : null;
    const cnt = (list) => list.reduce((o, x) => { o[x.cat] = (o[x.cat] || 0) + 1; return o; }, {});
    const line = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "없음";
    const newJ = jobs.filter(x => x.isNew), newE = edus.filter(x => x.isNew);
    const srcLines = r.sources.map(s => `- ${s.name} | ${s.type === "job" ? "채용" : "교육"} | 검색 ${s.raw} → 게시 ${s.kept} | ${s.error ? "오류: " + s.error.slice(0, 60) : s.kept ? "정상" : "해당 결과 없음"}`).join("\n");
    const linkLines = edus.slice(0, 10).map(e => { const t = EDU_TO_JOB[e.cat] || null; return `- ${e.title} (${e.cat}) → 연계 가능 채용 ${jobs.filter(j => !t || t.includes(j.cat)).length}건`; }).join("\n") || "- (이번 회차 교육 정보 없음)";
    const itemLines = [...newJ, ...newE, ...jobs.filter(x => !x.isNew), ...edus.filter(x => !x.isNew)].slice(0, 40)
      .map(x => `- ${x.isNew ? "[신규] " : ""}${x.type === "job" ? "채용" : "교육"} | ${x.cat} | ${x.title} | ${x.sourceName} | ${x.date || "날짜 미상"} | ${x.link}`).join("\n") || "- (게시 결과 없음)";
    return `# 역할
너는 대전일자리경제진흥원 중장년 일자리 지원 담당 부서의 내부 주간보고서 작성을 돕는 담당자다.

# 작업
아래 [데이터]만 근거로 「중장년 경력전환 채용·교육 정보 주간보고서」를 작성해. 결재용 내부 보고 문서 형식으로, 개조식(~함, ~임)으로 쓴다.

# 보고서 구성
1. 보고 개요: 보고 회차·기간, 작성 기준(수집 시각·방법), 한 줄 요약
2. 주요 실적 표: 수집 대상 · 웹 검색 결과 · 정제 후 게시 · 채용공고 · 교육 개설 · 신규 · 전 회차 대비 채용 증감 — 숫자는 [데이터] 그대로
3. 채용·교육 동향: 채용 직무 분류별 분포, 교육 분류별 분포, 신규 공고 중 주목할 항목 5개 이내(제목·출처)
4. 경력전환 연계: 교육 과정과 수료 후 연계 가능한 채용 분야 요약
5. 이슈 및 조치 필요 사항: 결과 없음·오류 수집 대상, 정제율이 높은 원인, 원문 확인이 필요한 항목
6. 다음 주 계획: 후속 조치 3가지 이내(구직자 안내 발송, 수집 검색어 보완 등 — 담당자가 확정할 항목은 [확인 필요]로 표시)
7. 붙임: 이번 회차 신규 공고 목록표(구분·분류·제목·출처·날짜)

# 작성 규칙
- [데이터]에 없는 숫자·사실·기관 정보는 만들지 않는다. 비어 있으면 "해당 없음" 또는 [확인 필요]로 쓴다.
- 웹 검색 기반 자동 수집 결과이므로 마감일·자격 요건은 단정하지 않고 "원문 확인 필요"로 표기한다.
- 비율(정제율, 신규 비중, 증감률)은 직접 계산하되 계산식을 괄호로 함께 적는다.
- 개인정보(구직자 이름·연락처)는 넣지 않는다.
- 마지막에 '검증 체크리스트'(숫자 원본 대조, 원문 링크·마감 확인, 오류 수집 대상 재확인) 3줄을 붙인다.
- 결과는 한글(HWPX)·워드에 붙여 넣기 쉬운 표·문단으로 출력한다.

# 데이터 (Q2 중장년 주간 업데이트 · ${new Date().toLocaleString("ko-KR")} 기준)
- 보고 회차: ${r.id} (${weekLabel(r.runAt)})
- 수집: ${DataLoader.fmt(r.runAt)} · ${r.method || "GitHub Actions"} · 대상 ${r.sources.length}곳 (화면 선택 ${state.picked.size}곳 기준)
- 정제 과정: 웹 검색 ${r.stats.raw}건 → 대상 외 제외 ${r.stats.outOfScope}건 → 중복 제거 ${r.stats.duplicate}건 → 최종 게시 ${r.stats.final}건
- 채용공고: ${jobs.length}건 (신규 ${newJ.length}건) / 분류별: ${line(cnt(jobs))}
- 교육 개설: ${edus.length}건 (신규 ${newE.length}건) / 분류별: ${line(cnt(edus))}
- 전 회차 대비 채용: ${prev ? `${prev.id} ${prev.jobs}건 → ${jobs.length}건` : "비교 회차 없음"}

## 수집 대상별 결과
${srcLines}

## 경력전환 연계(교육 → 수료 후 연계 가능 채용, 최대 10건)
${linkLines}

## 게시 목록(신규 우선, 최대 40건)
${itemLines}

## 참고: 화면의 「내부 주간 보고용」 요약
${briefReport()}`;
  }

  // CSV 내려받기: 회차 1개(기본 = 화면의 회차) 또는 여러 주차를 한 파일로(주차 열 포함)
  function saveCsv(rows, name) {
    const csv = "\ufeff" + rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const csvRow = (x) => [x.type === "job" ? "채용" : "교육", x.cat, x.title, x.snippet, x.sourceName, x.host, x.date, x.isNew ? "Y" : "", x.link];
  const CSV_HEAD = ["구분", "분류", "제목", "요약", "출처", "사이트", "날짜", "신규", "링크"];
  function downloadCsv(r = state.run, name) {
    if (!r) return;
    saveCsv([CSV_HEAD, ...r.items.map(csvRow)], name || `중장년_주간수집_${r.id}.csv`);
  }

  /* ---------- 주차별 수집 현황 ---------- */
  const weekKey = (iso) => { const d = new Date(iso); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  function weeks() {
    const map = new Map();
    (state.data?.runs || []).forEach(r => { const k = weekKey(r.runAt); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, runs]) => {
      runs.sort((a, b) => a.runAt.localeCompare(b.runAt));
      const r = runs[runs.length - 1], n = (t) => r.items.filter(x => x.type === t).length;
      return { key, label: weekLabel(r.runAt), runs, run: r, jobs: n("job"), edus: n("edu"), news: r.items.filter(x => x.isNew).length,
        ok: r.sources.filter(x => x.kept > 0 && !x.error).length, srcs: r.sources.length, err: r.sources.filter(x => x.error).length };
    });
  }
  const wkFile = (w) => `중장년_주간수집_${w.label.replace(/\s*\(.*\)/, "").replace(/\s+/g, "_")}_${w.key}.csv`;
  function renderWeeks() {
    const W = weeks(), list = W.slice().reverse(), cur = W[W.length - 1];
    const sum = (f) => W.reduce((a, w) => a + f(w), 0);
    $("#wkRange").textContent = W.length ? `${W[0].label.split(" (")[0]} ~ ${cur.label.split(" (")[0]}` : "";
    $("#wkMeta").textContent = `※ 수집 ${state.runs.length}회 · ${W.length}개 주차 보관 · 주차 기준 = 월~일 · 한 주에 여러 번 수집하면 마지막 결과를 그 주 기준으로 집계`;
    $("#wkKpis").innerHTML = `
      <div class="kpi"><span>보관 주차</span><b>${W.length}주</b><small>수집 ${state.runs.length}회</small></div>
      <div class="kpi"><span>주 평균 채용공고</span><b>${W.length ? Math.round(sum(w => w.jobs) / W.length) : 0}건</b><small>주차별 마지막 수집 기준</small></div>
      <div class="kpi"><span>주 평균 교육 개설</span><b>${W.length ? Math.round(sum(w => w.edus) / W.length) : 0}건</b><small>주차별 마지막 수집 기준</small></div>
      <div class="kpi hot"><span>누적 신규</span><b>${sum(w => w.news)}건</b><small>주마다 처음 수집된 정보 합계</small></div>`;
    if (!W.length) { $("#wkBody").innerHTML = `<p class="empty">아직 수집 회차가 없습니다. 헤더의 [⟳ 지금 수집]으로 첫 데이터를 모으세요.</p>`; return; }
    const diff = (w) => { const i = W.indexOf(w), p = W[i - 1]; if (!p) return `<span class="wk-diff">-</span>`;
      const d = (w.jobs + w.edus) - (p.jobs + p.edus); return `<span class="wk-diff ${d > 0 ? "up" : d < 0 ? "down" : ""}">${d > 0 ? "▲" : d < 0 ? "▼" : "−"} ${Math.abs(d)}</span>`; };
    $("#wkBody").innerHTML = `<p class="list-count">조회 ${W.length}주 · 「회차 n회」를 펼치면 같은 주의 수집 회차별로 보기·CSV 가능</p><div class="tbl-wrap"><table class="tbl wk-tbl"><thead><tr>
      <th class="no">번호</th><th>주차</th><th>수집</th><th class="num">채용</th><th class="num">교육</th><th class="num">신규</th><th class="num">전주 대비</th><th>수집 대상</th><th class="wk-act">관리</th></tr></thead><tbody>
      ${list.map((w, i) => `<tr class="${w === cur ? "is-cur" : ""}">
        <td class="no">${W.length - i}</td>
        <td class="wk-name"><b>${esc(w.label.split(" (")[0])}</b>${w === cur ? ' <span class="chip chip-green">이번 주</span>' : ""}<div class="snip">${esc(w.label.match(/\((.*)\)/)?.[1] || "")}</div></td>
        <td style="white-space:nowrap">${DataLoader.fmt(w.run.runAt)}${w.runs.length > 1 ? `<br><button type="button" class="wk-more" data-wk-open="${w.key}">회차 ${w.runs.length}회 ▾</button>` : `<div class="snip">회차 1회</div>`}</td>
        <td class="num">${w.jobs}</td><td class="num">${w.edus}</td><td class="num">${w.news}</td><td class="num">${diff(w)}</td>
        <td>${w.err ? `<span class="chip chip-red">오류 ${w.err}</span> ` : ""}<span class="snip">결과 있음 ${w.ok}/${w.srcs}</span></td>
        <td class="wk-act"><button class="btn btn-ghost btn-mini" data-wk-view="${w.run.id}">보기</button><button class="btn btn-ghost btn-mini" data-wk-csv="${w.key}">CSV</button></td></tr>
        ${w.runs.length > 1 ? `<tr class="wk-sub is-hidden" data-wk-sub="${w.key}"><td></td><td colspan="8"><ul class="wk-runs">${w.runs.slice().reverse().map(r => {
          const n = (t) => r.items.filter(x => x.type === t).length;
          return `<li><span>${DataLoader.fmt(r.runAt)}${r === w.run ? " · 주차 기준" : ""}</span><em>채용 ${n("job")} · 교육 ${n("edu")} · 신규 ${r.items.filter(x => x.isNew).length}</em>
            <button class="btn btn-ghost btn-mini" data-wk-view="${r.id}">보기</button><button class="btn btn-ghost btn-mini" data-run-csv="${r.id}">CSV</button></li>`; }).join("")}</ul></td></tr>` : ""}`).join("")}
      </tbody></table></div>
      <p class="note" style="margin-top:12px"><b>CSV 구성</b> · 구분·분류·제목·요약·출처·사이트·날짜·신규·링크 열 · 엑셀에서 바로 열림(UTF-8 BOM) · 「전체 주차 CSV」는 맨 앞에 주차·수집 시각 열이 붙음</p>`;
  }
  function openWeeks() { home?.leave(); renderWeeks(); go(4); }
  function downloadAllWeeks() {
    const W = weeks(); if (!W.length) return toast("수집 회차가 없습니다");
    const rows = [["주차", "수집 시각", ...CSV_HEAD]];
    W.forEach(w => w.run.items.forEach(x => rows.push([w.label, DataLoader.fmt(w.run.runAt), ...csvRow(x)])));
    saveCsv(rows, `중장년_주간수집_전체주차_${W[0].key}~${W[W.length - 1].key}.csv`);
  }

  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("is-on"), 2000); }

  /* ---------- 이벤트 ---------- */
  function bind() {
    document.addEventListener("change", e => {
      if (e.target.matches(".src input[data-id]")) {
        e.target.checked ? state.picked.add(e.target.dataset.id) : state.picked.delete(e.target.dataset.id);
        if (state.run) renderResult();
      }
    });
    $("#btnRun").addEventListener("click", run);
    $("#btnArchive").addEventListener("click", () => {
      if (!state.runs.length) return toast("아직 수집 이력이 없습니다");
      openRun(state.runs[Math.max(0, state.runs.length - 2)].id);
    });
    $("#history").addEventListener("click", e => { const id = e.target.dataset.run; if (id) openRun(id); });
    $("#trend").addEventListener("click", e => { const id = e.target.closest(".tw")?.dataset.run; if (id) openRun(id); });
    $("#loadErr").addEventListener("click", e => { if (e.target.dataset.act === "retry") run(); if (e.target.dataset.act === "back") go(1); });
    $("#mainTabs").addEventListener("click", e => { if (e.target.dataset.tab) { state.tab = e.target.dataset.tab; state.cat = ""; renderTab(); } });
    $("#catChips").addEventListener("click", e => { const c = e.target.closest("button")?.dataset.c; if (c !== undefined) { state.cat = c; renderTab(); } });
    $("#fSource").addEventListener("change", e => { state.src = e.target.value; renderTab(); });
    $("#fNew").addEventListener("change", e => { state.onlyNew = e.target.checked; renderTab(); });
    $("#fSearch").addEventListener("input", e => { state.q = e.target.value.trim(); renderTab(); });
    $("#tabBody").addEventListener("click", e => {
      const b = e.target.closest("[data-brief]"); if (b) { state.brief = b.dataset.brief; renderTab(); }
      if (e.target.id === "btnCopy") navigator.clipboard.writeText($("#outBox").textContent).then(() => toast("복사했습니다"));
    });
    $("#refRuns").addEventListener("click", e => { const id = e.target.closest("[data-run]")?.dataset.run; if (id) openRun(id); });
    $("#weekTitle").addEventListener("click", e => { const id = e.target.closest("[data-run]")?.dataset.run; if (id) openRun(id); });
    // KPI 카드 → 아래 목록을 해당 조건으로 바꾸고 이동
    $("#kpis").addEventListener("click", e => {
      const k = e.target.closest("[data-kpi]")?.dataset.kpi; if (!k) return;
      const onlyNew = k === "new";
      state.tab = k === "edu" ? "edu" : (onlyNew && !items("job").some(x => x.isNew) ? "edu" : "job");
      state.cat = ""; state.src = ""; state.q = ""; state.onlyNew = onlyNew;
      $("#fNew").checked = onlyNew; $("#fSource").value = ""; $("#fSearch").value = "";
      renderTab(); $("#mainTabs").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#btnCollect").addEventListener("click", collectNow);
    $("#btnCsv").addEventListener("click", () => downloadCsv());
    $("#btnWeeks").addEventListener("click", openWeeks);
    $("#btnWkBack").addEventListener("click", () => state.runs.length ? openRun(state.runs[state.runs.length - 1].id, { noLog: true }) : go(1));
    $("#btnCsvAll").addEventListener("click", downloadAllWeeks);
    $("#wkBody").addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.wkView) return openRun(b.dataset.wkView);
      if (b.dataset.wkCsv) { const w = weeks().find(x => x.key === b.dataset.wkCsv); if (w) downloadCsv(w.run, wkFile(w)); return; }
      if (b.dataset.runCsv) { const r = state.data.runs.find(x => x.id === b.dataset.runCsv); if (r) downloadCsv(r); return; }
      if (b.dataset.wkOpen) { const row = $(`[data-wk-sub="${b.dataset.wkOpen}"]`); const hid = row.classList.toggle("is-hidden"); b.textContent = b.textContent.replace(/[▾▴]/, hid ? "▾" : "▴"); }
    });
  }

  async function init() {
    bind();
    await loadData();
    chip = DataLoader.bindChip({
      chip: "#srcMode", file: "_workflow_auto/q2_midcareer_webview/data/q2-data.js",
      secrets: "<code>NAVER_CLIENT_ID</code>, <code>NAVER_CLIENT_SECRET</code>",
      getStatus: () => { const r = state.runs[state.runs.length - 1]; return r ? { at: r.runAt, label: `${state.runs.length}회차 보관` } : {}; },
      onReload: async () => { await loadData(); renderSources(); renderHistory(); if (!$("#view-result").classList.contains("is-hidden") && state.runs.length) openRun(state.runs[state.runs.length - 1].id); toast("데이터를 다시 불러왔습니다"); }
    });
    renderSources(); renderHistory();
    mountRecords();
    // 첫 화면 = 이번 주 주간 업데이트(최신 회차). 회차가 없으면 목록·대시보드
    if (state.runs.length) openRun(state.runs[state.runs.length - 1].id, { noLog: true }); else home.show();
  }

  /* ---------- 조회·등록 목록(공용 Records) ---------- */
  let home = null;

  /* ---------- 주간 대시보드(목록 첫 화면 상단) ---------- */
  function weekLabel(iso) {
    const d = new Date(iso), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    const thu = new Date(mon); thu.setDate(mon.getDate() + 3);              // 주의 목요일이 속한 달·순번으로 주차 계산(ISO 방식)
    const wk = Math.ceil(thu.getDate() / 7);
    const f = (x) => `${x.getMonth() + 1}.${x.getDate()}`;
    return `${thu.getFullYear()}년 ${thu.getMonth() + 1}월 ${wk}주차 (${f(mon)}~${f(sun)})`;
  }
  function dashRender() {
    const runs = state.data?.runs || [];
    if (!runs.length) return `<div class="dash-empty">아직 수집 회차가 없습니다. [⟳ 지금 수집]으로 첫 주간 데이터를 모으세요.</div>`;
    const idx = Math.max(0, runs.findIndex(r => r.id === state.dashWeek)), cur = runs[state.dashWeek ? idx : runs.length - 1], ci = runs.indexOf(cur), prev = runs[ci - 1];
    const by = (r, t) => r.items.filter(x => x.type === t);
    const kpi = (label, v, pv, sub) => `<div class="dash-kpi"><span>${label}</span><b>${v}</b><small>${pv === undefined ? sub : `전주 대비 <em class="${v - pv > 0 ? "up" : v - pv < 0 ? "down" : ""}">${v - pv > 0 ? "▲" : v - pv < 0 ? "▼" : "−"} ${Math.abs(v - pv)}</em>`}</small></div>`;
    const jobs = by(cur, "job"), edus = by(cur, "edu"), news = cur.items.filter(x => x.isNew);
    const okSrc = cur.sources.filter(x => x.kept > 0).length;
    const cats = (list) => { const m = {}; list.forEach(x => m[x.cat] = (m[x.cat] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    const bars = (pairs, cls) => { const max = Math.max(1, ...pairs.map(p => p[1])); return pairs.map(([k, v]) => `<div class="dash-bar"><span>${esc(k)}</span><i><s class="${cls}" style="width:${v / max * 100}%"></s></i><em>${v}</em></div>`).join("") || `<p class="dash-none">없음</p>`; };
    const trend = runs.slice(-8), tmax = Math.max(1, ...trend.map(r => r.items.length));
    const newList = (t) => cur.items.map((x, i) => ({ x, i })).filter(o => o.x.type === t && o.x.isNew).slice(0, 5)
      .map(o => `<li><a href="#" data-item="${cur.id}|${o.i}">${esc(o.x.title)}</a><span>${esc(o.x.sourceName)} · ${esc(o.x.date || "-")}</span></li>`).join("") || `<li class="dash-none">이번 주 신규 없음</li>`;
    return `<div class="dash-head"><div><b>📊 주간 대시보드</b><span>${weekLabel(cur.runAt)} · 수집 ${Records.fmt(cur.runAt)} · ${esc(cur.method || "")}</span></div>
        <label>주간 선택 <select data-dash="week">${runs.slice().reverse().map(r => `<option value="${r.id}" ${r === cur ? "selected" : ""}>${weekLabel(r.runAt)}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary btn-mini" data-dash="open" data-run="${cur.id}">이 주 결과 상세 보기 →</button></div>
      <div class="dash-kpis">
        ${kpi("채용공고", jobs.length, prev && by(prev, "job").length, "첫 수집 주")}
        ${kpi("교육 개설", edus.length, prev && by(prev, "edu").length, "첫 수집 주")}
        ${kpi("이번 주 신규", news.length, prev && prev.items.filter(x => x.isNew).length, "지난주에 없던 정보")}
        <div class="dash-kpi"><span>수집 대상</span><b>${okSrc}/${cur.sources.length}</b><small>결과가 있는 대상 / 전체</small></div></div>
      <div class="dash-grid">
        <div class="dash-card"><h4>주간 추이 <small>최근 ${trend.length}주 · 채용/교육</small></h4>
          <div class="dash-trend">${trend.map(r => { const j = by(r, "job").length, e = by(r, "edu").length; return `<button type="button" class="tw ${r === cur ? "is-on" : ""}" data-week="${r.id}" title="${weekLabel(r.runAt)}">
            <span class="tw-col"><s class="j" style="height:${j / tmax * 100}%"></s><s class="e" style="height:${e / tmax * 100}%"></s></span><b>${j + e}</b><small>${new Date(r.runAt).getMonth() + 1}.${new Date(r.runAt).getDate()}</small></button>`; }).join("")}</div>
          ${trend.length < 2 ? `<p class="dash-none">매주 월요일 자동 수집이 쌓이면 추이가 그려짐</p>` : ""}
          <div class="dash-legend"><span><i class="j"></i>채용</span><span><i class="e"></i>교육</span></div></div>
        <div class="dash-card"><h4>채용 분야별 <small>${jobs.length}건</small></h4>${bars(cats(jobs), "j")}</div>
        <div class="dash-card"><h4>교육 분야별 <small>${edus.length}건</small></h4>${bars(cats(edus), "e")}</div>
      </div>
      <div class="dash-grid">
        <div class="dash-card"><h4>이번 주 신규 채용</h4><ul class="dash-list">${newList("job")}</ul></div>
        <div class="dash-card"><h4>이번 주 신규 교육</h4><ul class="dash-list">${newList("edu")}</ul></div>
        <div class="dash-card"><h4>수집 대상별 현황</h4><ul class="dash-src">${cur.sources.map(x => `<li class="${x.error ? "err" : x.kept ? "" : "zero"}"><span>${esc(x.name)}</span><em>${x.kept}/${x.raw}</em></li>`).join("")}</ul>
          <p class="dash-none">게시/검색 결과 · 0건은 검색어·도메인 점검 필요</p></div>
      </div>`;
  }
  function dashBind(el, h) {
    el.addEventListener("change", e => { if (e.target.dataset.dash === "week") { state.dashWeek = e.target.value; h.render(); } });
    el.addEventListener("click", e => {
      const w = e.target.closest("[data-week]")?.dataset.week; if (w) { state.dashWeek = w; h.render(); return; }
      const run = e.target.closest("[data-dash=open]")?.dataset.run; if (run) { h.leave(); openRun(run); return; }
      const it = e.target.closest("[data-item]")?.dataset.item;
      if (it) { e.preventDefault(); const [rid, i] = it.split("|"), r = state.data.runs.find(x => x.id === rid); h.leave(); openItem({ ...r.items[Number(i)], runId: rid }); }
    });
  }
  function mountRecords() {
    const R = Records, e = R.esc;
    const runRows = () => (state.data?.runs || []).slice().reverse().map(r => ({ id: r.id, runAt: r.runAt, method: r.method || "", stats: r.stats,
      jobs: r.items.filter(i => i.type === "job").length, edus: r.items.filter(i => i.type === "edu").length, newCnt: r.items.filter(i => i.isNew).length, sources: r.sources }));
    const itemRows = () => (state.data?.runs || []).slice().reverse().flatMap(r => r.items.map((x, k) => ({ ...x, id: `${r.id}-${k}`, runId: r.id })));
    const link = (u) => u ? `<a href="${e(u)}" target="_blank" rel="noopener">${e(u)}</a>` : "-";
    const tabs = [
        { id: "history", label: "회차 조회 이력", history: true, note: "결과 화면에서 회차를 열 때마다 기록됨",
          filters: [{ label: "회차", get: r => r.runId }], sorts: [{ label: "신규 많은순", fn: (a, b) => b.newCnt - a.newCnt }],
          columns: [["조회 일시", r => R.fmt(r.at)], ["회차", r => `<b>${e(r.runId)}</b><span class="rb-sub">수집 ${R.fmt(r.runAt)}</span>`],
            ["채용 · 교육", r => `${r.jobs}건 · ${r.edus}건`], ["신규", r => `${r.newCnt}건`], ["선택 대상", r => `${r.picked.length}곳`]],
          text: r => `${r.runId} ${r.picked.join(" ")}`, title: r => `${e(r.runId)} 회차 조회`,
          fields: r => [["회차", e(r.runId)], ["수집 시각", R.fmt(r.runAt)], ["수집 방법", e(r.method)], ["채용공고", `${r.jobs}건`], ["교육 개설", `${r.edus}건`], ["신규", `${r.newCnt}건`], ["선택 대상", e(r.picked.join(", "))]],
          actions: [{ label: "이 회차 다시 열기", primary: true, run: r => openRun(r.runId) }] },
        { id: "runs", label: "수집 회차", rows: runRows, clickOpen: true, note: "회차를 누르면 그 주의 주간 업데이트 화면으로 이동",
          dateOf: r => r.runAt, sorts: [{ label: "게시 건수 많은순", fn: (a, b) => (b.jobs + b.edus) - (a.jobs + a.edus) }],
          columns: [["회차", r => `<b>${e(r.id)}</b>`], ["수집 시각", r => R.fmt(r.runAt)], ["채용", r => `${r.jobs}건`], ["교육", r => `${r.edus}건`], ["신규", r => `${r.newCnt}건`], ["웹 검색 → 게시", r => `${r.stats?.raw ?? "-"} → ${r.stats?.final ?? "-"}`]],
          text: r => r.id, title: r => `${e(r.id)} 수집 회차`,
          fields: r => [["수집 시각", R.fmt(r.runAt)], ["수집 방법", e(r.method)], ["웹 검색 결과", `${r.stats?.raw ?? "-"}건`], ["대상 외 제외", `${r.stats?.outOfScope ?? "-"}건`], ["중복 제거", `${r.stats?.duplicate ?? "-"}건`], ["최종 게시", `${r.stats?.final ?? "-"}건`],
            ["대상별 결과", r.sources.map(x => `${e(x.name)} ${x.kept}/${x.raw}${x.error ? ` (${e(x.error)})` : ""}`).join("<br>")]],
          actions: [{ label: "이 회차 결과 열기", primary: true, run: r => openRun(r.id) }] },
        { id: "items", label: "수집 데이터(채용·교육)", rows: itemRows, clickOpen: true, note: "항목을 누르면 주간 업데이트 화면에서 그 항목만 보여 줌",
          filters: [{ label: "유형", get: r => r.type === "job" ? "채용" : "교육", options: ["채용", "교육"] }, { label: "분류", get: r => r.cat }, { label: "출처", get: r => r.sourceName },
            { label: "회차", get: r => r.runId }, { label: "신규", get: r => r.isNew ? "신규만" : "기존", options: ["신규만", "기존"] }],
          sorts: [{ label: "날짜 최신순", fn: (a, b) => String(b.date || "").localeCompare(String(a.date || "")) }, { label: "날짜 오래된순", fn: (a, b) => String(a.date || "9").localeCompare(String(b.date || "9")) },
            { label: "제목순", fn: (a, b) => String(a.title).localeCompare(String(b.title), "ko") }],
          columns: [["회차", r => e(r.runId)], ["유형", r => r.type === "job" ? "채용" : "교육"], ["분류", r => e(r.cat)], ["제목 · 요약", r => `${r.isNew ? "🆕 " : ""}<b>${e(r.title)}</b><span class="rb-sub">${e(String(r.snippet || "").slice(0, 70))}</span>`], ["출처", r => e(r.sourceName)], ["날짜", r => e(r.date || "-")]],
          text: r => `${r.title} ${r.snippet} ${r.cat} ${r.sourceName}`, title: r => e(r.title),
          fields: r => [["회차", e(r.runId)], ["유형", r.type === "job" ? "채용공고" : "교육 개설"], ["분류", e(r.cat)], ["요약", e(r.snippet)], ["출처", `${e(r.sourceName)} · ${e(r.host)}`], ["날짜", e(r.date || "-")], ["원문", link(r.link)]],
          actions: [{ label: "결과 화면에서 이 항목 보기", primary: true, run: r => openItem(r) }, { label: "원문 열기", stay: true, run: r => window.open(r.link, "_blank", "noopener") },
            { label: "이 회차 전체 결과 열기", run: r => openRun(r.runId) }] }
    ];
    const byId = Object.fromEntries(tabs.map(t => [t.id, t]));
    const last = () => state.runs[state.runs.length - 1];
    home = R.mount({
      service: "q2", title: "중장년 경력전환 주간 대시보드",
      dashboard: { render: dashRender, bind: dashBind },
      desc: `보관 회차 ${state.runs.length}회 · 최근 수집 ${last() ? R.fmt(last().runAt) : "-"} · 매주 월 09:00 자동 수집`,
      cta: [{ label: "⟳ 지금 수집", stay: true, run: collectNow },
        { label: "＋ 수집 대상 설정·조회", primary: true, run: () => go(1) }],
      tabs: [byId.runs, byId.items, byId.history]
    });
  }
  init();
})();
