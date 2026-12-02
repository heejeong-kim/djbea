/* =========================================================
   app.js - 화면 제어 (설문 입력 · 실시간 미리보기 · 리포트 렌더링)
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const form = $("#surveyForm");
  const state = { certs: new Set(), wish: new Set() };
  const esc = (t) => String(t).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  /* ---------- 초기 렌더링 ---------- */
  function init() {
    // 최근 직무 셀렉트
    $("#recentJob").innerHTML = `<option value="">선택</option>` + RECENT_JOBS.map(j => `<option>${j.name}</option>`).join("");
    // 태그 선택기
    renderTags("#certPicker", CERTS, state.certs, 99);
    renderTags("#wishPicker", JOB_CLUSTERS.map(c => c.name), state.wish, 3);
    // 샘플 프리셋 버튼
    $("#presetButtons").innerHTML = PRESETS.map((p, i) => `<button type="button" data-i="${i}">${p.label}</button>`).join("");
    $("#presetButtons").addEventListener("click", e => {
      const i = e.target.dataset.i;
      if (i !== undefined) fillPreset(PRESETS[i].data);
    });

    form.addEventListener("input", updatePreview);
    form.addEventListener("change", updatePreview);
    form.addEventListener("submit", onSubmit);
    $("#btnReset").addEventListener("click", () => setTimeout(() => { state.certs.clear(); state.wish.clear(); syncTags(); updatePreview(); }, 0));
    $("#btnCopyJson").addEventListener("click", () => copy($("#jsonPreview").textContent, "구조화 JSON을 복사함"));
    $("#btnBack").addEventListener("click", () => go(1));
    $("#btnNew").addEventListener("click", () => { form.reset(); state.certs.clear(); state.wish.clear(); syncTags(); updatePreview(); go(1); });
    $("#btnPrint").addEventListener("click", () => window.print());

    // 입력 방식 탭 (직접 입력 / 파일 등록)
    document.querySelectorAll("#inputMode button").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
    // 파일에서 채워진 항목은 사용자가 수정하면 강조 해제
    form.addEventListener("input", e => e.target.classList.remove("from-file"));

    updatePreview();
  }

  /* ---------- 입력 방식 전환 ---------- */
  function setMode(mode) {
    document.querySelectorAll("#inputMode button").forEach(b => b.classList.toggle("is-on", b.dataset.mode === mode));
    $("#importPanel").classList.toggle("is-hidden", mode !== "file");
    form.classList.toggle("is-hidden", mode === "file");
    if (mode === "manual" && document.querySelector(".from-file")) {
      document.querySelector(".from-file").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function renderTags(sel, items, set, max) {
    const box = $(sel);
    box.innerHTML = items.map(t => `<span class="tag" data-v="${esc(t)}">${esc(t)}</span>`).join("");
    box.addEventListener("click", e => {
      const v = e.target.dataset.v;
      if (!v) return;
      box.classList.remove("from-file");
      if (set.has(v)) set.delete(v);
      else if (set.size >= max) return toast(`최대 ${max}개까지 선택 가능함`);
      else set.add(v);
      syncTags(); updatePreview();
    });
  }

  function syncTags() {
    document.querySelectorAll("#certPicker .tag").forEach(t => t.classList.toggle("is-on", state.certs.has(t.dataset.v)));
    document.querySelectorAll("#wishPicker .tag").forEach(t => t.classList.toggle("is-on", state.wish.has(t.dataset.v)));
  }

  /* ---------- 폼 데이터 ---------- */
  function readForm() {
    const fd = new FormData(form);
    const raw = Object.fromEntries(fd.entries());
    raw.certs = [...state.certs];
    raw.wish = [...state.wish];
    return raw;
  }

  function fillPreset(d) {
    fill(d);
    toast(`샘플 '${d.name}' 정보를 불러옴`);
  }

  // 공통 채우기: 샘플 프리셋 · 파일 등록 모두 사용 (opts.highlight = 파일에서 채운 항목 강조)
  function fill(d, opts = {}) {
    form.reset();
    document.querySelectorAll(".from-file").forEach(el => el.classList.remove("from-file"));
    Object.entries(d).forEach(([k, v]) => {
      if (k === "certs" || k === "wish") return;
      const el = form.elements[k];
      if (!el || v === undefined || v === null || v === "") return;
      // select는 옵션에 있는 값만 반영
      if (el.tagName === "SELECT" && ![...el.options].some(o => o.value === String(v))) return;
      el.value = v;
      if (opts.highlight?.includes(k) && el.classList) el.classList.add("from-file");
    });
    state.certs = new Set(d.certs || []); state.wish = new Set((d.wish || []).slice(0, 3));
    if (opts.highlight) {
      $("#certPicker").classList.toggle("from-file", !!d.certs?.length);
      $("#wishPicker").classList.toggle("from-file", !!d.wish?.length);
      if (d.digital) $("#digitalLevel").classList.add("from-file");
      toast(`'${opts.label}' 님 정보를 파일에서 불러옴`);
    }
    syncTags(); updatePreview();
  }

  /* ---------- 실시간 미리보기 ---------- */
  function updatePreview() {
    const p = Analyzer.structure(readForm());
    const row = (k, v) => `<div class="pv-row"><dt>${k}</dt><dd>${v || '<span class="pv-empty">미입력</span>'}</dd></div>`;
    const tags = (arr) => arr.length ? `<div class="pv-tags">${arr.map(a => `<span>${esc(a)}</span>`).join("")}</div>` : "";
    $("#livePreview").innerHTML = [
      row("구직자", p.name && `${esc(p.name)} · ${p.ageGroup || "-"}`),
      row("학력", p.education && `${p.education}${p.major ? ` (${esc(p.major)})` : ""}`),
      row("경력", p.career.recentJob && `${p.career.recentJob} · ${p.career.years}년`),
      row("경력 키워드", tags(p.career.keywords)),
      row("자격증", tags(p.certs)),
      row("디지털", Analyzer.DIGITAL_LABEL[p.digitalLevel]),
      row("희망 직무", tags(p.wishes)),
      row("희망 조건", `${p.conditions.region} · ${p.conditions.salary}만원 · ${p.conditions.workType}`)
    ].join("");
    $("#jsonPreview").textContent = JSON.stringify(p, null, 2);
  }

  /* ---------- 단계 전환 ---------- */
  function go(step) {
    $("#view-survey").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-report").classList.toggle("is-hidden", step !== 3);
    document.querySelectorAll(".step").forEach(s => {
      const n = Number(s.dataset.step);
      s.classList.toggle("is-active", n === step);
      s.classList.toggle("is-done", n < step);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 분석 실행 ---------- */
  function onSubmit(e) {
    e.preventDefault();
    const raw = readForm();
    if (!raw.recentJob) return toast("최근 직무를 선택해야 함");
    const result = Analyzer.run(raw);
    console.log("[Claude API 프롬프트 미리보기]\n", result.prompt);

    go(2);
    const steps = [...document.querySelectorAll("#loadingSteps li")];
    steps.forEach(li => li.className = "");
    steps.forEach((li, i) => {
      setTimeout(() => { li.className = "is-run"; }, i * 450);
      setTimeout(() => { li.className = "is-ok"; }, i * 450 + 400);
    });
    setTimeout(() => { renderReport(result); go(3); animateBars(); }, steps.length * 450 + 300);
    saveRecord(raw, result);
  }

  /* ---------- 조회·등록 목록(공용 Records) ----------
     · 상담 리포트 이력: 리포트를 만들 때마다 기록
     · 등록 구직자(설문): 이름+연령대 기준으로 최신 설문을 보관(브라우저) */
  const SKEY = "q4.surveys.v1";
  const surveys = () => { try { return JSON.parse(localStorage.getItem(SKEY) || "[]"); } catch { return []; } };
  function saveRecord(raw, r) {
    const p = r.profile, now = new Date().toISOString();
    const summary = { name: p.name || "이름 미입력", ageGroup: p.ageGroup, education: p.education, recentJob: p.career.recentJob, years: p.career.years,
      wishes: p.wishes, certs: p.certs, top: r.ranks.slice(0, 3).map(j => ({ name: j.name, score: j.score })), readiness: r.readiness.total, peerCount: r.peerCount };
    Records.log("q4", { dedupeKey: JSON.stringify(raw), raw, ...summary });
    const list = surveys(), id = `${summary.name}|${summary.ageGroup}`, prev = list.find(x => x.id === id);
    const item = { id, raw, ...summary, createdAt: prev?.createdAt || now, updatedAt: now, reports: (prev?.reports || 0) + 1 };
    try { localStorage.setItem(SKEY, JSON.stringify([item, ...list.filter(x => x.id !== id)].slice(0, 200))); } catch { /* 저장 불가 환경 */ }
  }
  function mountRecords() {
    const R = Records, e = R.esc;
    const reopen = (r) => { fill(r.raw); setTimeout(() => form.requestSubmit(), 50); };
    const edit = (r) => { fill(r.raw); go(1); toast(`'${r.name}' 설문을 불러왔습니다`); };
    const base = [["구직자", r => `<b>${e(r.name)}</b><span class="rb-sub">${e(r.ageGroup)} · ${e(r.education)}</span>`],
      ["최근 직무 · 경력", r => `${e(r.recentJob)} · ${r.years}년`], ["추천 1순위", r => r.top[0] ? `${e(r.top[0].name)}<span class="rb-sub">적합도 ${r.top[0].score}</span>` : "-"], ["준비도", r => `${r.readiness}점`]];
    const fields = r => [["연령대 · 학력", `${e(r.ageGroup)} · ${e(r.education)}`], ["최근 직무", `${e(r.recentJob)} ${r.years}년`], ["자격증", e((r.certs || []).join(", ") || "-")],
      ["희망 직무", e((r.wishes || []).join(", ") || "-")], ["추천 직업군", r.top.map((t, i) => `${i + 1}. ${e(t.name)} · ${t.score}`).join("<br>")], ["준비도", `${r.readiness}점`], ["유사 구직자", `${r.peerCount}명 비교`]];
    R.mount({
      service: "q4", title: "Q4 조회·등록 목록",
      tabs: [
        { id: "history", label: "상담 리포트 이력", history: true, note: "AI 분석으로 리포트를 만들 때마다 기록됨",
          columns: [["조회 일시", r => R.fmt(r.at)], ...base], text: r => `${r.name} ${r.recentJob} ${(r.wishes || []).join(" ")}`,
          title: r => `${e(r.name)} 님 상담 사전 리포트`, fields,
          actions: [{ label: "리포트 다시 보기", primary: true, run: reopen }, { label: "설문 불러와 수정", run: edit }] },
        { id: "surveys", label: "등록 구직자(설문)", rows: surveys, note: "이름+연령대 기준 최신 설문 · 이 브라우저에 보관",
          columns: [...base, ["등록 · 수정", r => `${R.fmt(r.updatedAt)}<span class="rb-sub">리포트 ${r.reports}회</span>`]],
          text: r => `${r.name} ${r.recentJob} ${(r.certs || []).join(" ")} ${(r.wishes || []).join(" ")}`, title: r => `${e(r.name)} 님 설문`,
          fields: r => [...fields(r), ["최초 등록", R.fmt(r.createdAt)], ["최근 수정", R.fmt(r.updatedAt)]],
          actions: [{ label: "리포트 보기", primary: true, run: reopen }, { label: "설문 불러와 수정", run: edit }] }
      ]
    });
  }

  /* ---------- 리포트 렌더링 ---------- */
  function renderReport(r) {
    const p = r.profile;
    const today = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });
    $("#reportTitle").textContent = `${p.name || "구직자"} 님 상담 사전 리포트`;
    $("#reportMeta").textContent = `생성일 ${today} · 유사 구직자 ${r.peerCount}명 비교 · 샘플 데이터 기반`;

    // 프로필 카드
    const dl = (k, v) => `<div><dt>${k}</dt><dd>${v || "-"}</dd></div>`;
    $("#profileCard").innerHTML = `
      <div class="avatar">${esc((p.name || "?").slice(0, 1))}</div>
      <h3>${esc(p.name || "이름 미입력")}</h3>
      <p class="sub">${p.ageGroup} · ${p.education}${p.major ? ` · ${esc(p.major)}` : ""}</p>
      <dl class="profile-list">
        ${dl("최근 직무", p.career.recentJob)}
        ${dl("총 경력", `${p.career.years}년`)}
        ${dl("자격증", esc(p.certs.join(", ")))}
        ${dl("디지털", Analyzer.DIGITAL_LABEL[p.digitalLevel])}
        ${dl("희망 직무", esc(p.wishes.join(", ")))}
        ${dl("희망 지역", p.conditions.region)}
        ${dl("희망 급여", `${p.conditions.salary}만원`)}
        ${dl("근무 형태", p.conditions.workType)}
      </dl>
      ${p.career.detail ? `<div class="concern-box" style="background:var(--bg);color:var(--sub)"><b>주요 경력</b>${esc(p.career.detail)}</div>` : ""}
      ${p.concern ? `<div class="concern-box"><b>구직 고민</b>${esc(p.concern)}</div>` : ""}`;

    // 직업군 Top 3
    $("#peerCount").textContent = `유사 구직자 ${r.peerCount}명 기준`;
    $("#jobRank").innerHTML = r.ranks.slice(0, 3).map((j, i) => `
      <div class="job-item ${i === 0 ? "top" : ""}">
        <div class="job-no">${i + 1}</div>
        <div>
          <div class="job-name">${j.name} ${p.wishes.includes(j.name) ? '<span class="chip">희망 직무</span>' : ""}</div>
          <div class="job-desc">${j.desc} · 평균 ${j.salary}만원 · 유사 구직자 ${Math.round(j.peerShare * 100)}% 선택</div>
          <div class="bar"><i data-w="${j.score}"></i></div>
          <div class="job-tags">
            ${j.matched.map(c => `<span class="ok">✓ ${c}</span>`).join("")}
            ${j.missing.map(c => `<span class="need">+ ${c}</span>`).join("")}
            <span>수요 ${"●".repeat(j.demand)}${"○".repeat(5 - j.demand)}</span>
          </div>
        </div>
        <div class="job-score"><b>${j.score}</b><small>적합도</small></div>
      </div>`).join("");

    // SWOT
    const box = (cls, key, title, list) => `
      <div class="swot-box ${cls}">
        <h4><b>${key}</b>${title}</h4>
        <ul>${list.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      </div>`;
    $("#swot").innerHTML =
      box("swot-s", "S", "강점 Strength", r.swot.S) +
      box("swot-w", "W", "약점 Weakness", r.swot.W) +
      box("swot-o", "O", "기회 Opportunity", r.swot.O) +
      box("swot-t", "T", "위협 Threat", r.swot.T);

    // 준비도
    $("#readiness").innerHTML = `
      <div class="gauge" style="--v:${r.readiness.total}"><div><span><b>${r.readiness.total}</b><br><small>/ 100</small></span></div></div>
      <div class="ready-list">
        ${r.readiness.items.map(it => `
          <div><span>${it.label}</span><div class="bar"><i data-w="${it.v}"></i></div><em>${it.v}</em></div>`).join("")}
      </div>`;

    $("#questions").innerHTML = r.questions.map(q => `<li>${esc(q)}</li>`).join("");
    $("#actions").innerHTML = r.actions.map(a => `<li><b>${a.term}</b><span>${esc(a.text)}</span></li>`).join("");
  }

  function animateBars() {
    requestAnimationFrame(() => document.querySelectorAll(".bar i[data-w]").forEach(b => { b.style.width = b.dataset.w + "%"; }));
  }

  /* ---------- 유틸 ---------- */
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("is-show");
    clearTimeout(t._timer); t._timer = setTimeout(() => t.classList.remove("is-show"), 1800);
  }
  function copy(text, msg) {
    navigator.clipboard?.writeText(text).then(() => toast(msg)).catch(() => toast("복사 실패"));
  }

  init();
  mountRecords();
  // 파일 등록 모듈에서 사용하는 공개 API
  window.CounselApp = { fill, setMode, toast, analyze: () => form.requestSubmit() };
  if (typeof FileImport !== "undefined") FileImport.init();
})();
