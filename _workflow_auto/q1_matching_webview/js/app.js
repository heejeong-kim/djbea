/* =========================================================
   app.js - Q1 화면 제어
   구직자 정보(JSON 저장·불러오기) → 수집 공고(data/jobs.js)와 매칭 → 우선순위 추천
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const form = $("#seekerForm");
  const state = { id: "", createdAt: "", wish: [], certs: new Set(), priority: "균형", results: [], seeker: null, tab: "sms", jobs: [], meta: null, listSel: "", topCache: new Map(),
    match: null, weights: null, msgPosting: "" };
  const CHANNELS = ["Notion 일자별 채용정보", "고용24 Open API", "웹 검색"];
  const defMatch = () => ({ min: 65, top: 5, days: 3, channels: [...CHANNELS], exclude: true });
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const colorOf = (v) => v >= 80 ? "var(--green)" : v >= 60 ? "var(--blue)" : v >= 40 ? "var(--amber)" : "var(--red)";
  const won = Matcher.won;
  const dday = (d) => {
    if (!d) return "마감 미기재";
    if (d === "상시") return "상시·채용시까지";
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const n = Math.round((new Date(d + "T00:00:00") - t) / 86400000);
    return n < 0 ? "마감" : n === 0 ? "오늘 마감" : `D-${n} (${d.slice(5).replace("-", ".")})`;
  };
  let chipCtl = null, home = null;

  /* ---------- 초기화 ---------- */
  async function init() {
    $("#eduSelect").innerHTML = EDU_LEVELS.slice(1).map(e => `<option>${e}</option>`).join("");
    $("#regionSelect").innerHTML = REGIONS.filter(r => r.home).map(r => `<option>${r.name}</option>`).join("");
    $("#recentJobSelect").innerHTML = `<option value="">없음(신입)</option>` + JOB_TYPES.map(j => `<option>${j.name}</option>`).join("");
    $("#prioritySeg").innerHTML = [...Object.keys(WEIGHTS), "직접 조정"].map(k => `<button type="button" data-v="${k}">${k}</button>`).join("");
    state.match = defMatch();
    $("#weightEdit").addEventListener("input", e => {
      const k = e.target.dataset.w; if (!k) return;
      state.weights = { ...state.weights, [k]: Number(e.target.value) }; renderWeights(); preview();
    });
    ["#mMin", "#mTop", "#mDays"].forEach(id => $(id).addEventListener("change", e => { state.match[{ "#mMin": "min", "#mTop": "top", "#mDays": "days" }[id]] = Number(e.target.value); preview(); }));
    $("#mExclude").addEventListener("change", e => { state.match.exclude = e.target.checked; });
    $("#mChannels").addEventListener("click", e => {
      const v = e.target.closest("button")?.dataset.v; if (!v) return;
      const set = new Set(state.match.channels); set.has(v) ? set.delete(v) : set.add(v);
      if (!set.size) return toast("공고 출처를 1개 이상 선택하세요");
      state.match.channels = [...set]; renderMatch();
    });
    $("#msgPosting").addEventListener("change", e => { state.msgPosting = e.target.value; renderOut(); });
    $("#msgTone").addEventListener("change", renderOut);

    $("#seekerSelect").addEventListener("change", e => { const s = SeekerStore.all().find(x => x.id === e.target.value); if (s) fill(s); });
    $("#btnNew").addEventListener("click", () => { form.reset(); clearState(); toast("새 구직자를 입력하세요"); });
    $("#prioritySeg").addEventListener("click", e => {
      const v = e.target.dataset.v; if (!v) return;
      if (v === "직접 조정" && !state.weights) state.weights = { ...(WEIGHTS[state.priority] || WEIGHTS["균형"]) };
      if (v !== "직접 조정") state.weights = null;
      state.priority = v; renderSeg(); renderWeights(); preview();
    });
    $("#wishPicker").addEventListener("click", e => {
      const v = e.target.closest("button")?.dataset.v; if (!v) return;
      const i = state.wish.indexOf(v);
      if (i >= 0) state.wish.splice(i, 1); else if (state.wish.length < 3) state.wish.push(v); else toast("희망 직무는 최대 3개까지 선택합니다");
      renderTags(); preview();
    });
    $("#certPicker").addEventListener("click", e => {
      const v = e.target.closest("button")?.dataset.v; if (!v) return;
      state.certs.has(v) ? state.certs.delete(v) : state.certs.add(v);
      renderTags(); preview();
    });
    form.addEventListener("input", preview);
    form.addEventListener("submit", onSubmit);
    $("#btnReset").addEventListener("click", () => setTimeout(clearState, 0));
    $("#btnSave").addEventListener("click", () => saveSeeker(true));
    $("#btnExport").addEventListener("click", () => { SeekerStore.exportJson(); toast("seekers.json을 내려받았습니다 — data 폴더의 파일과 교체하세요"); });
    $("#fileImport").addEventListener("change", async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const n = await SeekerStore.importJson(f); renderSeekers(); toast(`구직자 ${n}명을 불러왔습니다`); } catch (err) { toast(`불러오기 실패: ${err.message}`); }
      e.target.value = "";
    });
    $("#btnFolder").addEventListener("click", async () => {
      try { const name = await SeekerStore.connectFolder(); renderSeekers(); toast(`'${name}' 폴더에 seekers.json 저장 연결됨`); }
      catch (err) { if (err.name !== "AbortError") toast(err.message); }
    });
    $("#btnDelete").addEventListener("click", async () => {
      if (!state.id) return toast("삭제할 저장 구직자를 먼저 선택하세요");
      await SeekerStore.remove(state.id); form.reset(); clearState(); renderSeekers(); toast("구직자를 삭제했습니다");
    });
    $("#btnEdit").addEventListener("click", () => go(1));

    // 등록 구직자 목록
    $("#btnListFromPanel")?.addEventListener("click", () => home?.show("seekers"));
    $("#btnListExport").addEventListener("click", () => { SeekerStore.exportJson(); toast("seekers.json을 내려받았습니다"); });
    $("#btnListNew").addEventListener("click", () => { form.reset(); clearState(); go(1); toast("새 구직자를 입력하세요"); });
    $("#lfJob").innerHTML += JOB_TYPES.map(j => `<option>${j.name}</option>`).join("");
    ["#lfQuery", "#lfJob", "#lfAge", "#lfFrom", "#lfSort"].forEach(id => $(id).addEventListener("input", () => { state.listPage = 1; renderList(); }));
    $("#rankPager").addEventListener("click", e => { const b = e.target.closest("[data-pg]"); if (!b) return; state.rankPage = Number(b.dataset.pg.split("|")[1]); renderTable(); $("#rankTable").closest(".panel").scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("#seekerPager").addEventListener("click", e => { const b = e.target.closest("[data-pg]"); if (!b) return; state.listPage = Number(b.dataset.pg.split("|")[1]); renderList(); });
    $("#seekerTable").addEventListener("click", e => { const id = e.target.closest("tr")?.dataset.id; if (id) { state.listSel = id; renderList(); } });
    $("#seekerDetail").addEventListener("click", async e => {
      const act = e.target.dataset.act, s = SeekerStore.all().find(x => x.id === state.listSel);
      if (!act || !s) return;
      if (act === "edit") { fill(s); go(1); }
      if (act === "match") { fill(s, true); form.requestSubmit(); }
      if (act === "delete") {
        if (!confirm(`'${s.name}' 구직자 정보를 삭제할까요?`)) return;
        await SeekerStore.remove(s.id); if (state.id === s.id) { form.reset(); clearState(); }
        state.listSel = ""; renderSeekers(); renderList(); toast("구직자를 삭제했습니다");
      }
    });
    $("#hideBlocked").addEventListener("change", () => { renderTop(); renderOut(); });
    $("#topCards").addEventListener("click", e => {
      const id = e.target.closest("[data-msg]")?.dataset.msg; if (!id) return;
      state.msgPosting = id; state.tab = "company"; renderOut();
      document.querySelector("#outTabs").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#btnCsv").addEventListener("click", downloadCsv);
    $("#outTabs").addEventListener("click", e => { if (e.target.dataset.tab) { state.tab = e.target.dataset.tab; renderOut(); } });
    $("#btnCopy").addEventListener("click", () => navigator.clipboard.writeText($("#outBox").textContent).then(() => toast("복사했습니다")));

    chipCtl = DataLoader.bindChip({
      chip: "#srcMode", file: "_workflow_auto/q1_matching_webview/data/jobs.js",
      secrets: "<code>NOTION_TOKEN</code>(Notion 공고) · <code>NAVER_CLIENT_ID</code>·<code>NAVER_CLIENT_SECRET</code>(웹 검색)",
      getStatus: () => window.Q1_JOBS ? { at: window.Q1_JOBS.generatedAt, label: `모집 중 공고 ${window.Q1_JOBS.count}건` } : {},
      onReload: async () => { await loadJobs(); toast("채용공고 데이터를 다시 불러왔습니다"); }
    });

    renderTags(); renderSeg();
    await Promise.all([loadJobs(), SeekerStore.load()]);
    renderSeekers(); renderMatch();
    mountRecords();
    const first = SeekerStore.all()[0];
    if (first) fill(first, true); else preview();
    // 첫 화면 = 구인·구직 매칭 보드
    await Board.mount({
      jobs: () => state.jobs, meta: () => state.meta, norm, toast, go,
      report: inlineReport, parkReport,
      analyze: (s, jobId, section) => { if (!s) return; fill(s, true); state.pendingMsg = jobId || ""; state.pendingSection = jobId ? "msg" : (section || ""); form.requestSubmit(); },
      edit: (s) => { if (!s) return; fill(s); go(1); },
      create: () => { form.reset(); clearState(); go(1); toast("새 구직자를 입력하세요"); },
      collect
    });
    $("#btnBoard").addEventListener("click", () => Board.show());
    Board.show();
  }
  function collect() {
    CollectNow.now({ target: "q1", label: "Q1 채용공고", file: "data/jobs.js", varName: "Q1_JOBS",
      stamp: d => d.generatedAt, onDone: async () => { await loadJobs(); state.topCache.clear(); Board.refresh(); home.render(); } });
  }

  /* ---------- 공고 데이터 ---------- */
  async function loadJobs() {
    try {
      const d = await JobSource.load();
      state.meta = d; state.jobs = d.jobs;
    } catch (err) { state.meta = null; state.jobs = []; toast(err.message); }
    chipCtl?.render(); renderDb(); if (window.Board && Board.store) Board.refresh();
  }
  function renderDb() {
    const d = state.meta;
    $("#dbCount").textContent = `${state.jobs.length}건`;
    $("#srcSummary").innerHTML = d ? d.sources.map(s => `<div class="src-row"><b>${esc(s.channel)}</b><span>${esc(s.name)}</span><em>${s.kept}건</em>${s.note ? `<small>${esc(s.note)}</small>` : ""}${s.error ? `<small class="err">${esc(s.error)}</small>` : ""}</div>`).join("") : "";
    $("#dbPreview").innerHTML = state.jobs.map(p => `
      <div class="db-item"><b>${esc(p.title)}</b><em>${p.jobType || "직무 확인"}</em>
      <span>${esc(p.company)} · ${p.region || "근무지 확인"} · ${won(p)} · ${dday(p.deadline)}</span>
      <span class="db-ch ${p.channel === "웹 검색" ? "web" : ""}">${esc(p.channel)}${p.source ? " · " + esc(p.source) : ""}</span></div>`).join("") || `<p class="co-empty">공고 데이터가 없습니다.</p>`;
  }

  /* ---------- 저장된 구직자 ---------- */
  function renderSeekers() {
    const list = SeekerStore.all(), st = SeekerStore.status();
    $("#seekerSelect").innerHTML = `<option value="">— 선택 —</option>` + list.map(s => `<option value="${s.id}" ${s.id === state.id ? "selected" : ""}>${esc(s.name)} · ${s.ageGroup} · ${esc(s.wish?.[0] || "")}${s._from === "local" ? " (브라우저 저장)" : ""}</option>`).join("");
    $("#seekerCount").textContent = `${list.length}명`;
    home?.render();
    $("#storeStatus").innerHTML = `
      <div class="st-row"><b>data/seekers.json</b><span>${st.file}명 불러옴</span></div>
      <div class="st-row"><b>브라우저 저장</b><span>${st.local}명${st.local ? " · 파일 미반영(내보내기 필요)" : ""}</span></div>
      <div class="st-row"><b>파일 직접 저장</b><span class="${st.connected ? "ok" : ""}">${st.connected ? "● data 폴더 연결됨 — 저장 시 seekers.json 갱신" : st.folderApi ? "미연결 · 'data 폴더 연결'로 켜기(Chrome·Edge)" : "이 브라우저 미지원 · 내보내기 사용"}</span></div>
      <p class="st-note">GitHub에 반영하려면 내보낸 <code>seekers.json</code>을 <code>q1_matching_webview/data/</code>에 올리면 다음 수집 때 <code>seekers.js</code>가 다시 만들어짐. 공개 저장소이므로 비식별 정보만 저장.</p>`;
  }

  async function saveSeeker(showToast) {
    const s = readSeeker();
    if (!s.name.trim()) { toast("이름(비식별)을 입력하세요"); return null; }
    const { item, where } = await SeekerStore.save({ ...s, id: state.id, createdAt: state.createdAt });
    state.id = item.id; state.createdAt = item.createdAt;
    renderSeekers();
    if (showToast) toast(where === "file" ? `'${item.name}' 저장 · data/seekers.json 갱신` : `'${item.name}' 브라우저에 저장 · 파일 반영은 JSON 내보내기`);
    return item;
  }

  function renderTags() {
    $("#wishPicker").innerHTML = JOB_TYPES.map(j => {
      const i = state.wish.indexOf(j.name);
      return `<button type="button" data-v="${j.name}" class="${i >= 0 ? "is-on" : ""}">${i >= 0 ? `<span class="ord">${i + 1}</span>` : ""}${j.name}</button>`;
    }).join("");
    $("#certPicker").innerHTML = CERTS.map(c => `<button type="button" data-v="${c}" class="${state.certs.has(c) ? "is-on" : ""}">${c}</button>`).join("");
  }
  function renderSeg() { [...$("#prioritySeg").children].forEach(b => b.classList.toggle("is-on", b.dataset.v === state.priority)); }
  // 직접 조정: 6개 요인 슬라이더(합계 100으로 자동 환산)
  const normW = (w) => { const t = Object.values(w).reduce((a, b) => a + b, 0) || 1; return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v / t * 100)])); };
  function renderWeights() {
    const on = state.priority === "직접 조정";
    $("#weightEdit").classList.toggle("is-hidden", !on);
    if (!on) return;
    const n = normW(state.weights);
    $("#weightEdit").innerHTML = Object.keys(FACTOR_LABELS).map(k => `<label class="wslide">${FACTOR_LABELS[k]}
      <input type="range" min="0" max="50" step="5" value="${state.weights[k]}" data-w="${k}" /><em>${n[k]}%</em></label>`).join("") +
      `<p class="hint">비율로 자동 환산해 합계 100%가 되도록 적용</p>`;
  }
  function renderMatch() {
    const m = state.match;
    $("#mMin").value = String(m.min); $("#mTop").value = String(m.top); $("#mDays").value = String(m.days); $("#mExclude").checked = m.exclude;
    $("#mChannels").innerHTML = CHANNELS.map(c => `<button type="button" data-v="${c}" class="${m.channels.includes(c) ? "is-on" : ""}">${c} <small>${state.jobs.filter(j => j.channel === c).length}건</small></button>`).join("");
  }
  const weightsOf = (s) => s.weights || WEIGHTS[s.priority] || WEIGHTS["균형"];
  const matchText = (m) => `최소 ${m.min}점 · TOP ${m.top} · 마감 ${m.days ? `${m.days}일 이상 남은` : "전"} 공고 · ${m.channels.join("+")}${m.exclude ? " · 필수조건 미충족 제외" : ""}`;
  function clearState() { state.id = ""; state.createdAt = ""; state.wish = []; state.certs.clear(); state.priority = "균형"; state.weights = null; state.match = defMatch(); renderTags(); renderSeg(); renderWeights(); renderMatch(); renderSeekers(); preview(); }

  /* ---------- 폼 ↔ 구직자 객체 ---------- */
  function readSeeker() {
    const fd = new FormData(form);
    return {
      name: fd.get("name") || "", ageGroup: fd.get("ageGroup"), education: fd.get("education"),
      region: fd.get("region"), commute: fd.get("commute"), careerYears: Number(fd.get("careerYears")) || 0,
      recentJob: fd.get("recentJob"), skills: fd.get("skills") || "", salary: Number(fd.get("salary")) || 0,
      emp: fd.get("emp"), shiftOk: fd.get("shiftOk") === "on", special: fd.get("special") === "on", memo: fd.get("memo") || "",
      wish: [...state.wish], certs: [...state.certs], priority: state.priority,
      weights: state.priority === "직접 조정" && state.weights ? normW(state.weights) : null, match: { ...state.match }
    };
  }
  function fill(d, silent) {
    ["name", "ageGroup", "education", "region", "commute", "careerYears", "recentJob", "skills", "salary", "emp", "memo"].forEach(k => { if (form.elements[k]) form.elements[k].value = d[k] ?? ""; });
    form.elements.shiftOk.checked = !!d.shiftOk; form.elements.special.checked = !!d.special;
    state.id = d.id || ""; state.createdAt = d.createdAt || "";
    state.wish = [...(d.wish || [])]; state.certs = new Set(d.certs || []); state.priority = d.priority || "균형";
    state.weights = d.weights ? { ...d.weights } : null; state.match = { ...defMatch(), ...(d.match || {}) };
    if (d.match?.channels && !d.match.channels.includes("고용24 Open API")) state.match.channels = [...d.match.channels, "고용24 Open API"];   // 고용24 연동 전 저장된 설정도 새 채널 포함
    if (state.priority === "직접 조정" && !state.weights) state.priority = "균형";
    renderTags(); renderSeg(); renderWeights(); renderMatch(); renderSeekers(); preview();
    if (!silent) toast(`저장된 구직자 '${d.name}'을 불러왔습니다`);
  }

  function profileHtml(s) {
    const row = (k, v) => `<div class="pf-row"><dt>${k}</dt><dd>${v || '<span class="pf-empty">미입력</span>'}</dd></div>`;
    const chips = (arr, cls = "") => arr.map(x => `<span class="chip ${cls}">${esc(x)}</span>`).join("");
    return `<dl>${[
      row("이름", esc(s.name) && `${esc(s.name)} · ${s.ageGroup} · ${s.education}`),
      row("거주·통근", `${s.region} · ${s.commute}`),
      row("희망 직무", chips(s.wish.map((w, i) => `${i + 1}. ${w}`))),
      row("경력", s.recentJob ? `${s.recentJob} ${s.careerYears}년` : `신입(경력 ${s.careerYears}년)`),
      row("역량", chips(s.skills.split(",").map(x => x.trim()).filter(Boolean), "chip-gray")),
      row("자격", chips(s.certs, "chip-green")),
      row("희망 조건", `${s.salary.toLocaleString()}만원 · ${s.emp} · ${s.shiftOk ? "교대 가능" : "주간만"}${s.special ? " · 취업지원대상자" : ""}`),
      row("메모", esc(s.memo)),
      row("우선순위", `<span class="chip chip-violet">${s.priority}</span>`),
      row("매칭 설정", s.match ? `<span style="font-size:12.5px">${esc(matchText(s.match))}</span>` : "")
    ].join("")}</dl>`;
  }
  function preview() {
    const s = readSeeker();
    $("#profilePreview").innerHTML = profileHtml(s);
    const checks = [s.name, s.wish.length, s.recentJob || s.careerYears === 0, s.skills, s.certs.length, s.salary];
    $("#fillRate").textContent = `입력 ${Math.round(checks.filter(Boolean).length / checks.length * 100)}%`;
  }

  /* ---------- 실행 ---------- */
  function poolOf(seeker) {
    const m = seeker.match, today = new Date(); today.setHours(0, 0, 0, 0);
    return state.jobs.filter(j => m.channels.includes(j.channel) &&
      (!j.deadline || j.deadline === "상시" || (Date.parse(j.deadline + "T00:00:00") - today) / 86400000 >= m.days));
  }
  // 구직자 상세 안에 AI 매칭 리포트를 바로 그림(화면 이동 없음): 결과 화면 레이아웃을 상세 영역으로 옮겨 재사용
  let reportEl = null;
  function parkReport() { if (reportEl && reportEl.parentElement !== $("#view-result")) $("#view-result").appendChild(reportEl); }
  function inlineReport(s0, host, jobId) {
    if (!s0 || !host) return false;
    reportEl = reportEl || $("#view-result .result-layout");
    fill(s0, true);
    if (!state.wish.length || !state.jobs.length) return false;
    state.seeker = readSeeker();
    const pool = poolOf(state.seeker);
    if (!pool.length) return false;
    state.pool = pool;
    state.results = Matcher.run(state.seeker, pool);
    $("#hideBlocked").checked = state.seeker.match.exclude;
    state.msgPosting = jobId || ""; state.tab = jobId ? "company" : "sms";
    host.appendChild(reportEl);
    renderResult();
    return true;
  }
  async function onSubmit(e) {
    e.preventDefault();
    if (!state.wish.length) return toast("희망 직무를 1개 이상 선택하세요");
    if (!state.jobs.length) return toast("채용공고 데이터가 없습니다 — 데이터 원천 버튼을 확인하세요");
    const saved = await saveSeeker(false);
    if (!saved) return;
    state.seeker = readSeeker();
    const m = state.seeker.match;
    const pool = poolOf(state.seeker);
    if (!pool.length) return toast("매칭 설정(출처·마감 여유)에 맞는 공고가 없습니다 — 설정을 완화하세요");
    state.pool = pool;
    const steps = [`구직자 '${saved.name}' 정보·매칭 설정 JSON 저장`, `비교 공고 ${pool.length}건 선별(전체 ${state.jobs.length}건 · ${m.channels.join("+")} · 마감 ${m.days ? m.days + "일 이상 남은" : "전"} 공고)`,
      "필수조건 점검(자격·학력·교대·통근·나이·제한경쟁)", `6개 요인 적합도 점수 계산(${state.seeker.priority})`, `최소 ${m.min}점 이상 TOP ${m.top} 추천 · 연락 메시지 생성`];
    $("#loadingSteps").innerHTML = steps.map(t => `<li>${esc(t)}</li>`).join("");
    state.results = Matcher.run(state.seeker, pool);
    $("#hideBlocked").checked = m.exclude;
    state.msgPosting = state.pendingMsg || ""; state.tab = state.pendingMsg ? "company" : "sms";   // 매칭 보드에서 「연락 메시지」로 온 경우 그 공고 기준
    // 조회 이력 기록(조회·등록 목록 › 매칭 조회 이력)
    const okList = state.results.filter(x => !x.blockers.length);
    Records.log("q1", { dedupeKey: `${saved.id}|${saved.updatedAt}`, seekerId: saved.id, seeker: { ...state.seeker, id: saved.id },
      jobs: pool.length, ok: okList.length, sa: okList.filter(x => x.total >= 75).length, dataAt: state.meta?.generatedAt,
      top: okList.slice(0, 5).map(x => ({ company: x.posting.company, title: x.posting.title, total: x.total, grade: x.grade, url: x.posting.url, deadline: x.posting.deadline })) });
    go(2);
    const items = [...document.querySelectorAll("#loadingSteps li")];
    items.forEach((li, i) => {
      setTimeout(() => li.classList.add("is-run"), i * 380);
      setTimeout(() => li.classList.replace("is-run", "is-ok"), i * 380 + 340);
    });
    setTimeout(() => {
      parkReport(); renderResult(); go(3);
      const sec = state.pendingSection || (state.pendingMsg ? "msg" : ""); state.pendingMsg = ""; state.pendingSection = "";
      const target = { summary: "#seekerSummary", top: "#topCards", rank: "#rankTable", msg: "#outTabs" }[sec];
      if (target) setTimeout(() => { const el = $(target).closest(".panel") || $(target); el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("is-flash"); setTimeout(() => el.classList.remove("is-flash"), 1400); }, 160);
    }, items.length * 380 + 300);
  }
  function go(step) {
    $("#view-input").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-result").classList.toggle("is-hidden", step !== 3);
    $("#view-list").classList.toggle("is-hidden", step !== "list");
    $("#view-board").classList.toggle("is-hidden", step !== "board");
    document.body.classList.toggle("is-board", step === "board");
    if (step !== "board") home?.leave();
    document.querySelectorAll(".step").forEach(el => { const n = Number(el.dataset.step); el.classList.toggle("is-active", n === step); el.classList.toggle("is-done", n < step); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 등록 구직자 목록 ---------- */
  const norm = (s) => ({ ageGroup: "", education: "", region: "", commute: "대전 전역", careerYears: 0, recentJob: "", skills: "", salary: 0, emp: "무관",
    shiftOk: false, special: false, memo: "", wish: [], certs: [], priority: "균형", ...s });
  const fmtDate = (d) => d ? new Date(d).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "-";

  // 구직자별 현재 공고 기준 추천(필수조건 충족 공고 상위) — 수정 시각 기준 캐시
  function topFor(s) {
    const key = `${s.id}|${s.updatedAt}|${state.jobs.length}`;
    if (!state.topCache.has(key)) {
      const r = state.jobs.length && s.wish?.length ? Matcher.run(norm(s), state.jobs) : [];
      state.topCache.set(key, { ok: r.filter(x => !x.blockers.length), all: r });
    }
    return state.topCache.get(key);
  }

  function openList() {
    state.listSel = state.listSel || state.id || SeekerStore.all()[0]?.id || "";
    renderList(); go("list");
  }

  function renderList() {
    const all = SeekerStore.all();
    const q = $("#lfQuery").value.trim().toLowerCase(), job = $("#lfJob").value, age = $("#lfAge").value, from = $("#lfFrom").value, sort = $("#lfSort").value;
    let list = all.filter(s => (!job || s.wish?.includes(job)) && (!age || s.ageGroup === age) && (!from || s._from === from) &&
      (!q || [s.name, s.skills, (s.certs || []).join(" "), s.memo, s.region, (s.wish || []).join(" ")].join(" ").toLowerCase().includes(q)));
    const best = (s) => topFor(s).ok[0]?.total ?? 0;
    list.sort(sort === "name" ? (a, b) => String(a.name).localeCompare(String(b.name), "ko")
      : sort === "created" ? (a, b) => String(b.createdAt).localeCompare(String(a.createdAt))
      : sort === "best" ? (a, b) => best(b) - best(a)
      : (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

    // KPI
    const week = Date.now() - 7 * 86400000;
    const jobCnt = {}; all.forEach(s => (s.wish || []).slice(0, 1).forEach(w => jobCnt[w] = (jobCnt[w] || 0) + 1));
    const topJob = Object.entries(jobCnt).sort((a, b) => b[1] - a[1])[0];
    const withSA = all.filter(s => topFor(s).ok.some(x => x.total >= 75)).length;
    $("#listKpis").innerHTML = `
      <div class="kpi"><span>등록 구직자</span><b>${all.length}명</b><small>파일 ${all.filter(s => s._from === "file").length} · 브라우저 ${all.filter(s => s._from === "local").length}</small></div>
      <div class="kpi up"><span>최근 7일 등록·수정</span><b>${all.filter(s => new Date(s.updatedAt).getTime() >= week).length}명</b><small>상담 후속 관리 대상</small></div>
      <div class="kpi"><span>최다 1순위 희망 직무</span><b style="font-size:24px">${topJob ? esc(topJob[0]) : "-"}</b><small>${topJob ? `${topJob[1]}명` : "등록 구직자 없음"}</small></div>
      <div class="kpi hot"><span>S·A 추천 공고 보유</span><b>${withSA}명</b><small>현재 모집 공고 ${state.jobs.length}건 기준 · 필수조건 충족</small></div>`;

    $("#listCount").textContent = `${list.length}명`;
    if (!list.some(s => s.id === state.listSel)) state.listSel = list[0]?.id || "";
    state.listPage = Pager.clamp(state.listPage, list.length);
    const pageList = Pager.slice(list, state.listPage);
    $("#seekerPager").innerHTML = list.length ? Pager.nav(list.length, state.listPage, "seekers") : "";
    $("#seekerTable").innerHTML = list.length ? `<thead><tr><th>이름</th><th>희망 직무</th><th>거주 · 통근</th><th>경력 · 자격</th><th>희망 조건</th><th>최고 추천</th><th>저장</th></tr></thead><tbody>${pageList.map(s0 => {
      const s = norm(s0), t = topFor(s0).ok[0];
      return `<tr data-id="${s.id}" class="${s.id === state.listSel ? "is-sel" : ""}">
        <td><b>${esc(s.name)}</b><div class="sub">${esc(s.ageGroup)} · ${esc(s.education)}</div></td>
        <td>${s.wish.map((w, i) => `${i + 1}. ${esc(w)}`).join("<br>") || "-"}</td>
        <td>${esc(s.region)}<div class="sub">${esc(s.commute)}</div></td>
        <td>${s.recentJob ? `${esc(s.recentJob)} ${s.careerYears}년` : `신입(${s.careerYears}년)`}<div class="sub">${esc(s.certs.join(", ") || "자격 없음")}</div></td>
        <td>${Number(s.salary).toLocaleString()}만원<div class="sub">${esc(s.emp)} · ${s.shiftOk ? "교대 가능" : "주간"}</div></td>
        <td>${t ? `<b>${t.total}점</b> <span class="grade grade-${t.grade}" style="width:22px;height:22px;font-size:12px;display:inline-grid">${t.grade}</span><div class="sub">${esc(t.posting.company)}</div>` : `<span class="sub">충족 공고 없음</span>`}</td>
        <td><span class="from-chip ${s._from === "local" ? "local" : ""}">${s._from === "local" ? "브라우저" : "파일"}</span><div class="sub">${fmtDate(s.updatedAt)}</div></td></tr>`;
    }).join("")}</tbody>` : `<tbody><tr><td class="empty">조건에 맞는 구직자가 없습니다.</td></tr></tbody>`;
    renderListDetail();
  }

  function renderListDetail() {
    const s0 = SeekerStore.all().find(x => x.id === state.listSel);
    if (!s0) { $("#seekerDetail").innerHTML = `<p class="co-empty">구직자를 선택하면 상세 정보와 추천 공고가 표시됩니다.</p>`; return; }
    const s = norm(s0), r = topFor(s0);
    const top = r.ok.slice(0, 3);
    $("#seekerDetail").innerHTML = `
      <div class="panel-head" style="margin-bottom:4px"><span class="from-chip ${s._from === "local" ? "local" : ""}">${s._from === "local" ? "브라우저 저장 · 파일 미반영" : "data/seekers.json"}</span><span class="chip chip-gray">${esc(s.id)}</span></div>
      <h3>${esc(s.name)}</h3>
      <div class="sd-meta">등록 ${fmtDate(s.createdAt)} · 수정 ${fmtDate(s.updatedAt)}</div>
      <div class="profile-preview">${profileHtml(s)}</div>
      <h4>현재 공고 기준 추천 TOP 3 <small style="color:var(--sub);font-weight:600">(필수조건 충족 ${r.ok.length}건 / ${r.all.length}건)</small></h4>
      <div class="sd-top">${top.map(x => `<div class="sd-job"><b>${x.posting.url ? `<a href="${esc(x.posting.url)}" target="_blank" rel="noopener">${esc(x.posting.title)} ↗</a>` : esc(x.posting.title)}</b>
        <span>${esc(x.posting.company)} · ${esc(x.posting.region || "근무지 확인")} · ${dday(x.posting.deadline)}</span><em style="color:${colorOf(x.total)}">${x.total}</em></div>`).join("") || `<p class="co-empty">${s.wish.length ? "필수조건을 충족하는 공고가 없습니다." : "희망 직무가 없어 추천할 수 없습니다."}</p>`}</div>
      <div class="sd-actions">
        <button type="button" class="btn btn-ghost btn-mini" data-act="edit">정보 수정</button>
        <button type="button" class="btn btn-primary btn-mini" data-act="match">AI 매칭 실행</button>
        <button type="button" class="btn btn-ghost btn-mini" data-act="delete">삭제</button>
      </div>`;
  }

  /* ---------- 결과 ---------- */
  function renderResult() {
    const s = state.seeker, r = state.results;
    $("#seekerSummary").innerHTML = profileHtml(s);
    $("#priorityChip").textContent = s.priority;
    const w = weightsOf(s);
    $("#weightBars").innerHTML = Object.keys(w).map(k => `<div class="wb">${FACTOR_LABELS[k]}<i><s style="width:${Math.min(100, w[k] / 40 * 100)}%"></s></i><em>${w[k]}%</em></div>`).join("") +
      `<p class="match-sum">${esc(matchText(s.match))}</p>`;
    const ok = r.filter(x => !x.blockers.length), sa = ok.filter(x => x.grade === "S" || x.grade === "A");
    const best = ok[0] || r[0];
    $("#kpis").innerHTML = `
      <div class="kpi"><span>비교한 채용공고</span><b>${r.length}건</b><small>매칭 설정 적용 · 전체 ${state.jobs.length}건 중</small></div>
      <div class="kpi up"><span>필수조건 충족</span><b>${ok.length}건</b><small>자격·학력·교대·통근·나이·제한경쟁</small></div>
      <div class="kpi"><span>추천 공고</span><b>${recList().length}건</b><small>최소 ${s.match.min}점 · TOP ${s.match.top}</small></div>
      <div class="kpi"><span>1순위 적합도</span><b>${best ? best.total : 0}점</b><small>${esc(best?.posting.company || "-")}</small></div>`;
    const opp = Matcher.certOpportunities(s, r);
    $("#certOpp").innerHTML = opp.length ? opp.map(o => `
      <div class="co-item"><b>＋ ${o.cert} 취득 시</b><ul>${o.gains.slice(0, 3).map(g => `<li>${esc(g.title)} <strong>${g.before}→${g.after}점</strong></li>`).join("")}</ul></div>`).join("")
      : `<p class="co-empty">추가 자격으로 크게 달라지는 공고가 없습니다. 현재 조건으로 지원을 권장합니다.</p>`;
    state.rankPage = 1;
    renderTop(); renderTable(); renderOut();
  }

  // 추천 목록: 필수조건 제외 여부 · 최소 적합도 · 추천 개수 반영
  function recList() {
    const m = state.seeker.match, hide = $("#hideBlocked").checked;
    return state.results.filter(x => (!hide || !x.blockers.length) && x.total >= m.min).slice(0, m.top);
  }
  function renderTop() {
    const list = recList();
    $("#topTitle").textContent = `추천 공고 TOP ${state.seeker.match.top}`;
    $("#topCards").innerHTML = list.map((x, i) => {
      const p = x.posting, f = x.factors;
      return `<article class="tc ${x.blockers.length ? "is-blocked" : ""}">
        <div class="tc-rank"><b>${i + 1}</b><span>순위</span></div>
        <div class="tc-main">
          <div class="tc-co">${esc(p.company)}${p.size ? ` · ${esc(p.size)}` : ""} · <span class="db-ch ${p.channel === "웹 검색" ? "web" : ""}">${esc(p.channel)}${p.source ? " · " + esc(p.source) : ""}</span></div>
          <h3>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)} ↗</a>` : esc(p.title)}</h3>
          <div class="tc-meta">
            <span class="chip">${p.jobType || "직무 확인"}</span><span class="chip chip-gray">${p.region || "근무지 확인"}</span>
            <span class="chip chip-gray">${won(p)}</span>
            <span class="chip chip-gray">${p.emp || "고용형태 확인"}${p.shift ? " · " + p.shift : ""}</span><span class="chip chip-amber">${dday(p.deadline)}</span>
            <span class="chip chip-gray">정보 완성도 ${p.completeness}%</span>
          </div>
          <div class="tc-reason">
            <div class="pros"><h4>추천 근거</h4><ul>${x.pros.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join("") || "<li>뚜렷한 강점 없음 · 유사 직무 참고용</li>"}</ul></div>
            <div class="cons"><h4>확인·보완 필요</h4><ul>${x.cons.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join("") || "<li>특이사항 없음</li>"}</ul></div>
          </div>
          ${x.blockers.length ? `<div class="tc-block">⚠ ${x.blockers.map(esc).join(" · ")}</div>` : ""}
          <div class="tc-acts"><button type="button" class="btn btn-ghost btn-mini" data-msg="${esc(p.id)}">📨 이 공고로 연락 메시지 만들기</button></div>
        </div>
        <div class="tc-score">
          <div class="tc-total"><b>${x.total}<small style="font-size:15px">점</small></b><span class="grade grade-${x.grade}">${x.grade}</span></div>
          ${Object.keys(FACTOR_LABELS).map(k => `<div class="fbar">${FACTOR_LABELS[k]}<i><s style="width:${f[k].score}%;background:${colorOf(f[k].score)}"></s></i><em>${f[k].score}</em></div>`).join("")}
        </div>
      </article>`;
    }).join("") || `<p class="co-empty">매칭 설정(최소 ${state.seeker.match.min}점·필수조건)에 맞는 공고가 없습니다. 체크를 해제하거나 정보 수정 › 매칭 설정을 완화하세요.</p>`;
  }

  function renderTable() {
    const head = `<thead><tr><th>순위</th><th>기업 · 공고</th><th>직무</th><th>지역</th><th>급여(연 환산)</th><th>마감</th><th>종합</th><th>등급</th><th>필수조건</th></tr></thead>`;
    state.rankPage = Pager.clamp(state.rankPage, state.results.length);
    const off = Pager.offset(state.rankPage, state.results.length);
    const body = Pager.slice(state.results, state.rankPage).map((x, i) => { const p = x.posting; return `<tr>
      <td>${off + i + 1}</td><td><b>${esc(p.company)}</b><br><span style="color:var(--sub);font-size:13px">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a>` : esc(p.title)}</span></td>
      <td>${p.jobType || "확인"}</td><td>${p.region || "확인"}</td><td class="num">${won(p)}</td><td style="font-size:13px">${dday(p.deadline)}</td>
      <td><span class="mini-bar"><s style="width:${x.total}%"></s></span><b>${x.total}</b></td>
      <td><span class="grade grade-${x.grade}" style="width:26px;height:26px;font-size:13px">${x.grade}</span></td>
      <td>${x.blockers.length ? `<span class="chip chip-red">${esc(x.blockers[0])}</span>` : `<span class="chip chip-green">충족</span>`}</td></tr>`; }).join("");
    $("#rankTable").innerHTML = head + `<tbody>${body}</tbody>`;
    $("#rankPager").innerHTML = Pager.nav(state.results.length, state.rankPage, "rank");
  }

  /* ---------- 매칭 후 연락 메시지 추천 ----------
     구직자: 문자(LMS) · 이메일 · 전화 스크립트 / 기업(구인처): 추천 메일 · 전화 스크립트 / ChatGPT 재현 프롬프트 */
  const OUT_HINT = {
    sms: "추천 공고를 구직자에게 문자(LMS)로 안내", mail: "추천 공고·준비 사항을 이메일로 안내", call: "구직자에게 전화로 지원 의사·조건 확인",
    company: "구직자 동의 후 대상 공고 기업 인사담당자에게 추천", companyCall: "대상 공고 기업에 전화로 추천·면접 일정 문의", prompt: "같은 매칭을 ChatGPT로 재현"
  };
  function renderOut() {
    [...$("#outTabs").children].forEach(b => b.classList.toggle("is-on", b.dataset.tab === state.tab));
    const s = state.seeker; if (!s) return;
    const rec = recList(), top = rec.slice(0, 3), polite = $("#msgTone").value === "polite";
    // 보드에서 고른 공고가 추천 TOP 밖이면 대상 목록에 덧붙임
    if (state.msgPosting && !rec.some(x => x.posting.id === state.msgPosting)) { const extra = state.results.find(x => x.posting.id === state.msgPosting); if (extra) rec.push(extra); }
    // 대상 공고(기업 메시지·전화 기준)
    if (!rec.some(x => x.posting.id === state.msgPosting)) state.msgPosting = rec[0]?.posting.id || "";
    $("#msgPosting").innerHTML = rec.map((x, i) => `<option value="${esc(x.posting.id)}" ${x.posting.id === state.msgPosting ? "selected" : ""}>${i + 1}. ${esc(x.posting.company)} · ${esc(x.posting.title.slice(0, 28))} (${x.total}점)</option>`).join("") || `<option>추천 공고 없음</option>`;
    $("#msgPosting").closest("label").style.display = ["company", "companyCall", "call"].includes(state.tab) ? "" : "none";
    $("#msgTone").closest("label").style.display = state.tab === "prompt" ? "none" : "";
    $("#msgHint").textContent = OUT_HINT[state.tab];
    const x = rec.find(r => r.posting.id === state.msgPosting), p = x?.posting;
    const career = s.recentJob ? `${s.recentJob} ${s.careerYears}년` : `신입(경력 ${s.careerYears}년)`;
    const strengths = (x?.pros || []).slice(0, 3);
    const checkNeeds = (x?.cons || []).filter(c => !/희망 직무 외/.test(c)).slice(0, 2);
    const none = "현재 매칭 설정에 맞는 추천 공고가 없어 상담 시 조건을 함께 조정하겠습니다.";
    const w = weightsOf(s);
    let text = "";
    if (state.tab === "sms") {
      text = polite
        ? `[대전일자리경제진흥원] ${s.name}님, 안녕하세요.
상담 때 말씀하신 조건(${s.wish.join("·")} / ${s.region} / 희망 ${s.salary.toLocaleString()}만원)에 맞춰 지금 모집 중인 공고 중 적합도가 높은 곳을 골라 안내드립니다.

${top.map((r, i) => `${i + 1}. ${r.posting.company} - ${r.posting.title}
 · ${r.posting.region || "근무지 확인"} / ${won(r.posting)} / ${dday(r.posting.deadline)}
 · 추천 이유: ${r.pros.slice(0, 2).join(", ") || "희망 조건과 유사"}`).join("\n") || none}

관심 있는 공고 번호를 회신해 주시면 지원서 작성과 면접 준비를 도와드리겠습니다.`
        : `[대전일자리경제진흥원] ${s.name}님 맞춤 공고
${top.map((r, i) => `${i + 1}) ${r.posting.company} ${r.posting.title.slice(0, 22)} · ${dday(r.posting.deadline)}`).join("\n") || none}
관심 번호 회신 주세요.`;
    } else if (state.tab === "mail") {
      text = `제목: [대전일자리경제진흥원] ${s.name}님 맞춤 채용공고 ${rec.length}건 안내

${s.name}님, ${polite ? "안녕하세요. 대전일자리경제진흥원 취업지원 담당자입니다.\n지난 상담에서 말씀해 주신 조건으로 현재 모집 중인 채용공고를 비교해 보았습니다." : "상담 조건으로 비교한 추천 공고입니다."}

■ 상담 조건
 · 희망 직무: ${s.wish.join(" > ")}
 · 거주·통근: ${s.region} (${s.commute}) / 희망 ${s.salary.toLocaleString()}만원 · ${s.emp}

■ 추천 공고
${rec.map((r, i) => `${i + 1}. ${r.posting.company} — ${r.posting.title} (적합도 ${r.total}점)
   근무지 ${r.posting.region || "확인 필요"} · ${won(r.posting)} · ${r.posting.emp || "고용형태 확인"} · ${dday(r.posting.deadline)}
   추천 이유: ${r.pros.slice(0, 2).join(" / ") || "희망 조건과 유사"}
   확인할 점: ${r.cons.filter(c => !/희망 직무 외/.test(c)).slice(0, 1).join("") || "특이사항 없음"}
   공고 원문: ${r.posting.url || "-"}`).join("\n\n") || none}

■ 다음 단계
 1. 지원하고 싶은 공고를 회신해 주세요.
 2. 이력서·자기소개서 첨삭과 모의 면접을 무료로 도와드립니다.
 3. 원하시면 진흥원이 기업에 직접 추천(알선)해 드립니다(본인 동의 후 진행).

${polite ? "궁금한 점은 언제든 편하게 연락 주세요.\n\n" : ""}대전일자리경제진흥원 취업지원팀 드림`;
    } else if (state.tab === "call") {
      text = !p ? none : `[구직자 통화 스크립트 · ${s.name}님]

[도입] 안녕하세요, 대전일자리경제진흥원 취업지원팀 ○○○입니다. ${s.name}님 맞으시죠? 지난번 상담 내용으로 맞는 공고를 찾아서 연락드렸어요.

[추천] ${p.company}에서 '${p.title}' 공고가 있습니다.
 · ${p.region || "근무지 확인 필요"} / ${won(p)} / ${p.emp || "고용형태 확인"} / ${dday(p.deadline)}
 · ${strengths.slice(0, 2).join(", ") || "희망하신 조건과 가까워서"} 추천드려요.
${rec.length > 1 ? ` · 그 밖에 ${rec.slice(0, 3).filter(r => r.posting.id !== p.id).map(r => r.posting.company).join(", ")} 공고도 함께 보내드릴 수 있어요.` : ""}

[확인 질문]
 1. 이 공고에 지원해 보실 의향이 있으신가요?
${checkNeeds.map((c, i) => ` ${i + 2}. ${c} — 이 부분은 괜찮으신가요?`).join("\n") || " 2. 근무 시간·출퇴근 거리는 괜찮으신가요?"}
 ${checkNeeds.length + 2}. 이력서는 준비되어 있으신가요? 첨삭이 필요하시면 도와드릴게요.

[마무리] 공고 내용과 지원 방법을 문자로 보내드릴게요. 진흥원이 기업에 직접 추천드리는 것도 가능한데, 동의하시면 이력서를 받아 전달하겠습니다.

※ 통화 결과(지원 의사·동의 여부·후속 일정)는 상담 메모에 기록`;
    } else if (state.tab === "company") {
      text = !p ? none : `제목: [대전일자리경제진흥원] '${p.title}' 공고 관련 인재 추천드립니다

${p.company} 인사 담당자님께,

${polite ? "안녕하십니까. 대전일자리경제진흥원 취업지원팀입니다.\n" : ""}귀사에서 진행 중인 '${p.title}' 공고(${dday(p.deadline)})에 적합한 구직자가 있어 추천드립니다.

■ 추천 구직자 요약(본인 동의 후 이력서 별도 전달)
 · ${s.ageGroup} · ${s.education} · ${career}
 · 보유 자격: ${s.certs.join(", ") || "없음"}
 · 주요 역량: ${s.skills || "-"}
 · 근무 조건: ${s.region} 거주 · ${s.emp} 희망${s.shiftOk ? " · 교대근무 가능" : ""}

■ 추천 이유(진흥원 매칭 분석 ${x.total}점)
${strengths.map(t => ` · ${t}`).join("\n") || " · 공고 조건과 희망 조건이 가까움"}

면접 기회를 주시면 일정 조율과 면접 준비를 진흥원이 함께 지원하겠습니다.
${polite ? "아울러 채용 시 활용 가능한 고용장려금 등 지원제도도 안내드릴 수 있습니다.\n\n바쁘신 중에 검토해 주셔서 감사합니다.\n" : ""}
대전일자리경제진흥원 취업지원팀 드림

※ 실제 발송 전 구직자 동의를 받고, 실명·연락처는 기관 승인 채널로만 전달`;
    } else if (state.tab === "companyCall") {
      text = !p ? none : `[기업 통화 스크립트 · ${p.company}]

[도입] 안녕하세요, 대전일자리경제진흥원 취업지원팀 ○○○입니다. '${p.title}' 채용 담당자분과 통화 가능할까요?

[연결 고리] ${p.source || p.channel}에 올리신 공고를 보고 연락드렸습니다. 아직 채용 진행 중이신가요? (마감 ${p.deadline || "확인"})

[추천] 진흥원에 등록된 구직자 중 이 공고에 맞는 분이 있습니다.
 · ${s.ageGroup} · ${career} · 자격 ${s.certs.join(", ") || "없음"}
 · ${strengths.slice(0, 2).join(", ") || "공고 조건과 가까움"}

[확인 질문]
 1. 서류 접수 방법과 면접 일정은 어떻게 되나요?
 2. 공고에 없는 조건(근무 시간·급여·필요 자격)이 따로 있나요?${checkNeeds.length ? `\n 3. 확인 필요: ${checkNeeds.join(" / ")}` : ""}

[마무리] 구직자 동의를 받아 이력서를 메일로 보내드리겠습니다. 담당자 메일 주소를 알려 주시겠어요?

※ 통화 결과(채용 진행 여부·추가 조건·담당자)는 매칭 이력 메모에 기록`;
    } else {
      text = `# 역할
너는 대전일자리경제진흥원 취업알선 담당자를 돕는 채용 매칭 분석가야.

# 입력
- 구직자 정보(JSON): 희망직무 ${s.wish.join(" > ")}, 최근직무 ${s.recentJob || "없음"} ${s.careerYears}년, 학력 ${s.education}, 연령대 ${s.ageGroup}, 거주 ${s.region}(통근 ${s.commute}), 자격 ${s.certs.join(", ") || "없음"}, 역량 ${s.skills || "-"}, 희망연봉 ${s.salary}만원, ${s.emp}, 교대${s.shiftOk ? "가능" : "불가"}${s.special ? ", 취업지원대상자 해당" : ""}
- 채용공고: 첨부한 jobs.json(기업, 공고명, 직무, 지역, 급여, 경력, 학력, 필수·우대 자격, 고용형태, 교대, 나이 제한, 마감일, 원문 링크)

# 매칭 설정
- 출처: ${s.match.channels.join(", ")} / 마감 ${s.match.days}일 이상 남은 공고만 / 최소 ${s.match.min}점 / 상위 ${s.match.top}개${s.match.exclude ? " / 필수조건 미충족 제외" : ""}

# 작업
1. 마감된 공고를 빼고, 필수조건(필수자격·학력·교대·통근범위·나이 제한·제한경쟁) 미충족 공고를 표시해.
2. 직무 ${w.job}%, 경력 ${w.career}%, 자격 ${w.cert}%, 급여 ${w.salary}%, 통근 ${w.commute}%, 근무조건 ${w.cond}% 가중치로 100점 만점 점수를 계산해.
3. 상위 ${s.match.top}개 공고를 표로 정리하고 공고별 '추천 근거 2개'와 '확인 필요 사항 1개'를 써.
4. 1순위 공고로 ① 구직자 안내 문자 ② 기업 인사담당자 추천 메일 초안을 써.

# 출력 규칙
- 공고에 없는 정보(급여·경력 등)는 추측하지 말고 '원문 확인 필요'로 표시해.
- 구직자 실명·연락처는 쓰지 말고, 기업 추천은 '본인 동의 후'로 표시해.`;
    }
    $("#outBox").textContent = text;
    $("#msgLen").textContent = state.tab === "prompt" ? "" : `${text.length.toLocaleString()}자${state.tab === "sms" ? (text.length > 90 ? " · 장문(LMS)" : " · 단문(SMS)") : ""}`;
  }

  function downloadCsv() {
    const rows = [["순위", "기업", "공고", "직무", "지역", "급여(연 환산 만원)", "마감", "출처", "종합점수", "등급", ...Object.values(FACTOR_LABELS), "필수조건", "추천근거", "보완사항", "원문"]];
    state.results.forEach((x, i) => { const p = x.posting; rows.push([i + 1, p.company, p.title, p.jobType || "", p.region || "", won(p), p.deadline || "", `${p.channel} ${p.source}`, x.total, x.grade,
      ...Object.keys(FACTOR_LABELS).map(k => x.factors[k].score), x.blockers.join(" / ") || "충족", x.pros.join(" / "), x.cons.join(" / "), p.url]); });
    const csv = "﻿" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `매칭결과_${state.seeker.name || "구직자"}.csv`; a.click();
  }

  /* ---------- 조회·등록 목록(공용 Records) ---------- */
  function mountRecords() {
    const R = Records, e = R.esc;
    const link = (u, t) => u ? `<a href="${e(u)}" target="_blank" rel="noopener">${e(t || u)}</a>` : "-";
    const latest = (r) => SeekerStore.all().find(x => x.id === r.seekerId) || r.seeker;
    const rerun = (s) => { fill(s, true); setTimeout(() => form.requestSubmit(), 50); };
    const yr = (v) => v ? `${v[0]}~${v[1] >= 40 ? "" : v[1]}년` : "원문 확인";
    // 이 공고에 맞는 등록 구직자(역매칭): 구직자별 이 공고 점수
    const fitSeekers = (p) => SeekerStore.all().filter(x => x.wish?.length).map(x => ({ x, r: Matcher.run({ ...x, match: undefined }, [p])[0] }))
      .sort((a, b) => (a.r.blockers.length - b.r.blockers.length) || b.r.total - a.r.total).slice(0, 3);
    const tabs = [
        { id: "history", label: "매칭 조회 이력", history: true, note: "AI 매칭을 실행할 때마다 구직자·결과가 기록됨",
          filters: [{ label: "구직자", get: r => r.seeker.name }, { label: "희망 직무", get: r => r.seeker.wish }, { label: "우선순위", get: r => r.seeker.priority }],
          sorts: [{ label: "1순위 점수 높은순", fn: (a, b) => (b.top[0]?.total || 0) - (a.top[0]?.total || 0) }, { label: "충족 공고 많은순", fn: (a, b) => b.ok - a.ok }],
          columns: [["조회 일시", r => R.fmt(r.at)], ["구직자", r => `<b>${e(r.seeker.name)}</b><span class="rb-sub">${e(r.seeker.ageGroup)} · ${e(r.seeker.wish.join(", "))}</span>`],
            ["우선순위", r => e(r.seeker.priority)], ["필수조건 충족", r => `${r.ok}/${r.jobs}건<span class="rb-sub">S·A ${r.sa}건</span>`],
            ["1순위 추천", r => r.top[0] ? `<b>${e(r.top[0].company)}</b><span class="rb-sub">${e(r.top[0].title)} · ${r.top[0].total}점</span>` : "충족 공고 없음"]],
          text: r => `${r.seeker.name} ${r.seeker.wish.join(" ")} ${r.top.map(t => t.company + t.title).join(" ")}`, title: r => `${e(r.seeker.name)} 매칭 결과`,
          fields: r => [["구직자", `${e(r.seeker.name)} · ${e(r.seeker.ageGroup)} · ${e(r.seeker.education)}`], ["희망 직무", e(r.seeker.wish.join(" > "))], ["거주 · 통근", `${e(r.seeker.region)} · ${e(r.seeker.commute)}`],
            ["경력 · 자격", `${e(r.seeker.recentJob || "신입")} ${r.seeker.careerYears}년 · ${e(r.seeker.certs.join(", ") || "자격 없음")}`], ["희망 조건", `${r.seeker.salary}만원 · ${e(r.seeker.emp)}`],
            ["비교 공고", `${r.jobs}건 (공고 수집 ${R.fmt(r.dataAt)})`], ["필수조건 충족", `${r.ok}건 · S·A ${r.sa}건`],
            ["추천 TOP 5", r.top.map((t, i) => `${i + 1}. ${link(t.url, `${t.company} · ${t.title}`)} <b>${t.total}점</b>`).join("<br>") || "-"]],
          actions: [{ label: "현재 공고로 다시 매칭", primary: true, run: r => rerun(latest(r)) }, { label: "구직자 정보 열기", run: r => { fill(latest(r)); go(1); } }] },
        { id: "seekers", label: "등록 구직자", rows: () => SeekerStore.all(), note: "data/seekers.json + 이 브라우저에 저장한 구직자",
          dateOf: r => r.updatedAt,
          filters: [{ label: "희망 직무", get: r => r.wish }, { label: "연령대", get: r => r.ageGroup, options: ["20대", "30대", "40대", "50대", "60대 이상"] }, { label: "거주", get: r => r.region },
            { label: "자격", get: r => r.certs }, { label: "저장 위치", get: r => r._from === "local" ? "브라우저" : "파일", options: ["파일", "브라우저"] }],
          sorts: [{ label: "추천 점수 높은순", fn: (a, b) => (topFor(b).ok[0]?.total || 0) - (topFor(a).ok[0]?.total || 0) }, { label: "경력 많은순", fn: (a, b) => b.careerYears - a.careerYears },
            { label: "이름순", fn: (a, b) => String(a.name).localeCompare(String(b.name), "ko") }],
          bulkDelete: async rows => { for (const r of rows) await SeekerStore.remove(r.id); if (rows.some(r => r.id === state.id)) { form.reset(); clearState(); } renderSeekers(); },
          columns: [["이름", r => `<b>${e(r.name)}</b><span class="rb-sub">${e(r.ageGroup)} · ${e(r.education)}</span>`], ["희망 직무", r => e((r.wish || []).join(", "))],
            ["거주", r => e(r.region)], ["경력", r => `${e(r.recentJob || "신입")} ${r.careerYears}년`],
            ["최고 추천", r => { const t = topFor(r).ok[0]; return t ? `<b>${t.total}점 ${t.grade}</b><span class="rb-sub">${e(t.posting.company)}</span>` : "-"; }],
            ["저장", r => `${r._from === "local" ? "브라우저" : "파일"}<span class="rb-sub">${R.fmt(r.updatedAt)}</span>`]],
          text: r => `${r.name} ${(r.wish || []).join(" ")} ${r.skills} ${(r.certs || []).join(" ")} ${r.memo}`, title: r => `${e(r.name)} 구직자`, empty: "등록된 구직자가 없습니다. ＋ 구직자 등록·매칭으로 등록하세요.",
          fields: r => [["ID", e(r.id)], ["연령대 · 학력", `${e(r.ageGroup)} · ${e(r.education)}`], ["거주 · 통근", `${e(r.region)} · ${e(r.commute)}`], ["희망 직무", e((r.wish || []).join(" > "))],
            ["경력", `${e(r.recentJob || "신입")} ${r.careerYears}년`], ["역량", e(r.skills)], ["자격", e((r.certs || []).join(", ") || "-")], ["희망 조건", `${r.salary}만원 · ${e(r.emp)} · ${r.shiftOk ? "교대 가능" : "주간"}`],
            ["메모", e(r.memo || "-")], ["등록 · 수정", `${R.fmt(r.createdAt)} · ${R.fmt(r.updatedAt)}`], ["저장 위치", r._from === "local" ? "브라우저(파일 미반영)" : "data/seekers.json"],
            ["현재 추천 TOP 3", topFor(r).ok.slice(0, 3).map((x, i) => `${i + 1}. ${link(x.posting.url, `${x.posting.company} · ${x.posting.title}`)} <b>${x.total}점</b>`).join("<br>") || "필수조건 충족 공고 없음"]],
          actions: [{ label: "AI 매칭 실행", primary: true, run: r => rerun(r) }, { label: "정보 수정", run: r => { fill(r); go(1); } },
            { label: "삭제", stay: true, run: async r => { if (!confirm(`'${r.name}' 구직자를 삭제할까요?`)) return; await SeekerStore.remove(r.id); if (state.id === r.id) { form.reset(); clearState(); } renderSeekers(); home?.render(); } }] },
        { id: "jobs", label: "수집 공고", rows: () => state.jobs, note: "Notion 일자별 채용정보 + 웹 검색으로 모은 모집 중 공고(data/jobs.js)",
          filters: [{ label: "직무", get: r => r.jobType || "직무 미상" }, { label: "지역", get: r => r.region || "근무지 미상" }, { label: "고용형태", get: r => r.emp || "미기재" },
            { label: "마감", get: r => { if (!r.deadline || r.deadline === "상시") return "상시·미기재"; const d = (Date.parse(r.deadline) - Date.now()) / 86400000; return d <= 7 ? "7일 이내" : d <= 30 ? "30일 이내" : "30일 이후"; }, options: ["7일 이내", "30일 이내", "30일 이후", "상시·미기재"] },
            { label: "출처", get: r => r.channel }, { label: "필수 자격", get: r => r.certsReq.length ? r.certsReq : "없음" }],
          sorts: [{ label: "마감 임박순", fn: (a, b) => String(a.deadline && a.deadline !== "상시" ? a.deadline : "9").localeCompare(String(b.deadline && b.deadline !== "상시" ? b.deadline : "9")) },
            { label: "급여 높은순", fn: (a, b) => (b.salary?.[1] || 0) - (a.salary?.[1] || 0) }, { label: "정보 완성도순", fn: (a, b) => b.completeness - a.completeness },
            { label: "기업명순", fn: (a, b) => String(a.company).localeCompare(String(b.company), "ko") }],
          columns: [["기업 · 공고", r => `<b>${e(r.company)}</b><span class="rb-sub">${e(r.title)}</span>`], ["직무", r => e(r.jobType || "원문 확인")], ["지역", r => e(r.region || "-")],
            ["급여", r => e(won(r))], ["마감", r => e(dday(r.deadline))], ["출처", r => `${e(r.channel)}<span class="rb-sub">${e(r.source)}</span>`]],
          text: r => `${r.company} ${r.title} ${r.jobType} ${r.region} ${r.note}`, title: r => e(r.title),
          fields: r => [["기업", `${e(r.company)}${r.size ? ` · ${e(r.size)}` : ""}`], ["직무", e(r.jobType || "원문 확인")], ["근무지", `${e(r.region || "-")}${r.location ? ` (${e(r.location)})` : ""}`], ["급여", e(won(r))],
            ["경력 · 학력", `${yr(r.career)} · ${e(r.edu || "원문 확인")}`], ["고용 · 근무", `${e(r.emp || "원문 확인")} · ${e(r.shift || "원문 확인")}`], ["필수 자격", e(r.certsReq.join(", ") || "-")], ["우대 자격", e(r.certsPref.join(", ") || "-")],
            ["나이 · 제한", `${r.age ? `만 ${r.age[0]}~${r.age[1]}세` : "-"}${r.restricted ? ` · ${e(r.restricted)}` : ""}`], ["마감", e(dday(r.deadline))], ["출처", `${e(r.channel)} · ${e(r.source)}`], ["정보 완성도", `${r.completeness}%`], ["비고", e(r.note || "-")], ["원문", link(r.url, "공고 열기 ↗")],
            ["적합 구직자", fitSeekers(r).map((f, i) => `${i + 1}. <a href="#" data-act="0" data-arg="${e(f.x.id)}">${e(f.x.name)}</a> · ${f.r.total}점${f.r.blockers.length ? ` <span class="rb-sub">⚠ ${e(f.r.blockers[0])}</span>` : ""}`).join("<br>") + `<span class="rb-sub">이름을 누르면 그 구직자의 매칭 결과가 열림</span>`]],
          actions: [{ label: "적합 1순위 구직자 매칭 결과 보기", primary: true, run: (r, id) => { const sk = SeekerStore.all().find(x => x.id === (id || fitSeekers(r)[0]?.x.id)); if (sk) rerun(sk); else toast("등록 구직자가 없습니다"); } },
            { label: "원문 공고 열기", stay: true, run: r => window.open(r.url, "_blank", "noopener") }] }
    ];
    const byId = Object.fromEntries(tabs.map(t => [t.id, t]));
    home = R.mount({
      service: "q1", title: "매칭 조회 이력", startHome: false, buttonLabel: "🕘 조회 이력",
      desc: `AI 매칭(점수 근거·연락 메시지)을 실행할 때마다 이 브라우저에 기록됨 · 구직자·구인 공고·매칭 현황은 「▦ 매칭 보드」에서 관리`,
      cta: [{ label: "▦ 매칭 보드", run: () => Board.show() },
        { label: "＋ 구직자 등록·매칭", primary: true, run: () => { form.reset(); clearState(); go(1); } }],
      tabs: [byId.history]
    });
  }

  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("is-on"), 2200); }

  init();
})();
