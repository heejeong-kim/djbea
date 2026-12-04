/* 브라우저에 저장된 예전 샘플 실명 → 성+OO로 일괄 변경(초기 샘플 비식별 · 페이지 열 때 1회 확인) */
(function maskLegacyNames() {
  const NAMES = ["김정호", "이수진", "박영길", "최민수", "정미영", "한상철", "오지은", "송태호", "서지원", "윤경숙", "장동민"];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!/^(q4\.|records\.q4\.)/.test(k)) continue;
      const v = localStorage.getItem(k) || ""; let n = v;
      NAMES.forEach(nm => { n = n.split(nm).join(nm[0] + "OO"); });
      if (n !== v) localStorage.setItem(k, n);
    }
  } catch { /* 저장소 접근 불가 환경: 무시 */ }
})();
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
    $("#btnBack").addEventListener("click", () => {
      if (consult) { const x = seekerOf(consult.id); fill(x.raw); renderSaved(); setTitle(`${x.raw.name} 님 정보 수정`); go(1); return; }
      if (lastView && /회차/.test(lastLabel)) { const x = seekerOf(lastView.id), h = x && consultsOf(rowOf(x)).find(y => y.id === lastView.hid); if (h) return editConsult(h); }
      setTitle("상담 정보 수정"); go(1);
    });
    $("#btnMain").addEventListener("click", () => currentId && seekerOf(currentId) ? openSeeker(currentId) : home?.show());
    // 구직자 상세 화면
    $("#skBack").addEventListener("click", () => home?.show("surveys"));
    $("#skEdit").addEventListener("click", () => { const x = seekerOf(currentId); fill(x.raw); renderSaved(); setTitle(`${x.raw.name} 님 정보 수정`); go(1); });
    $("#skConsult").addEventListener("click", () => startConsult(currentId));
    $("#skDel").addEventListener("click", async () => { const x = seekerOf(currentId); if (!x || !confirm(`'${x.raw.name}' 님 구직자 정보를 삭제할까요?`)) return; await store.remove(x.id); currentId = ""; renderSaved(); toast("삭제했습니다"); home?.show("surveys"); });
    // 지난 상담 요약 항목 → 그 상담(회차 리포트)으로 이동
    document.addEventListener("click", e => { const a = e.target.closest("[data-prev-consult]"); if (!a) return; e.preventDefault(); const id = consult?.id || currentId; if (id) viewConsult(id, a.dataset.prevConsult); });
    $("#skHist").addEventListener("click", e => { const h = (e.target.closest("[data-sk-consult]") || e.target.closest("li")?.querySelector("[data-sk-consult]"))?.dataset.skConsult; if (h) { e.preventDefault(); viewConsult(currentId, h); } });
    // 정보 수정 → 저장하고 상세로
    $("#btnInfoSave").addEventListener("click", async () => { const r = await saveSurvey(readForm(), false); if (r) { toast(r.item.revisions?.[0] && Date.now() - Date.parse(r.item.revisions[0].at) < 5000 ? `정보 수정 ${r.item.revisions[0].changes.length}개 항목 저장` : "저장했습니다(바뀐 항목 없음)"); openSeeker(r.item.id); } });
    // 상담 등록 패널: 포맷 · 저장
    $("#cpFmt").innerHTML = Object.keys(CONSULT_FORMATS).map(k => `<button type="button" data-fmt="${k}">${k}</button>`).join("");
    $("#cpFmt").addEventListener("click", e => { const k = e.target.closest("[data-fmt]")?.dataset.fmt; if (!k) return; const m = $("#cpMemo"); m.value = (m.value.trim() ? m.value.trimEnd() + "\n\n" : "") + CONSULT_FORMATS[k]; m.focus(); m.dispatchEvent(new Event("input")); });
    $("#cpMemo").addEventListener("input", e => { $("#cpLen").textContent = `${e.target.value.length}자`; });
    bindCpPrevPop();
    $("#cpQ").addEventListener("click", e => {
      const q = e.target.closest("[data-q]")?.dataset.q; if (!q) return;
      const m = $("#cpMemo"); m.value = (m.value.trim() ? m.value.trimEnd() + "\n" : "") + `- 질문: ${q}\n  → 답변: `; m.focus(); m.dispatchEvent(new Event("input"));
    });
    $("#btnCancel").addEventListener("click", () => {
      if (!consult) return; const id = consult.id, nm = seekerOf(id)?.raw?.name, edit = !!consult.editId && consult.back !== "seeker"; consult = null; renderConsultPanel();
      if (edit) home?.show("history", [0, nm]); else openSeeker(id);
    });
    $("#cpInfoForm").addEventListener("click", e => { const b = e.target.closest("[data-cpi-chip]"); if (b) b.classList.toggle("is-on"); });
    $("#cpSave").addEventListener("click", async () => {
      if (!consult) return;
      if (consult.saved) return openSeeker(consult.id);
      const memo = $("#cpMemo").value.trim(); if (!memo) return toast("상담 내역을 입력하세요");
      // 상담 중 고친 구직자 정보가 있으면 먼저 저장(정보 수정 이력 남음) → 이후 분석·기록에 반영
      const x0 = seekerOf(consult.id), info = readCpInfo(x0.raw), changed = diffInfo(x0.raw, info);
      if (changed.length) { currentId = consult.id; await saveSurvey(info, false); fill({ ...info, memo }); }
      form.elements.memo.value = memo;
      if (consult.editId) {                                           // 기존 상담 수정: 저장 후 그 구직자의 상담 이력(상담 목록)으로
        await saveConsultEdit(memo);
        const nm = x0.raw.name, back = consult.back, sid = consult.id; consult = null;
        toast(`상담 내역을 수정했습니다${changed.length ? ` · 구직자 정보 ${changed.length}개 항목 수정` : ""}`);
        renderConsultPanel(); return openSeeker(sid);                  // 저장 후 구직자 상세로
      }
      // 새 상담 저장 → 상담 이력에 기록 후 구직자 상세로 이동
      const x = seekerOf(consult.id), sid = consult.id, n = consult.n, raw = readForm();
      currentId = sid; saveRecord(raw, Analyzer.run(raw, { prev: consultsOf(rowOf(x)).map(h => ({ at: h.at, memo: h.raw?.memo || "" })) }));
      await new Promise(r => setTimeout(r, 60));
      consult = null; renderConsultPanel();
      toast(`${n}회차 상담을 저장했습니다${changed.length ? ` · 구직자 정보 ${changed.length}개 항목 수정` : ""}`);
      openSeeker(sid);
    });
    $("#btnHistory").addEventListener("click", () => { const n = form.elements.name?.value; home?.show("history", n ? [0, n] : null); });
    // 상담 내역 포맷: 누르면 항목 틀을 메모에 넣음(이미 내용이 있으면 아래에 이어 붙임)
    const FORMATS = {
      "초기 상담": "[초기 상담]\n- 구직 동기: \n- 희망 조건 확인: \n- 강점: \n- 장애 요인: \n- 다음 조치: ",
      "진로·직업 탐색": "[진로·직업 탐색]\n- 관심 직무: \n- 필요한 역량·자격: \n- 탐색 결과: \n- 과제: \n- 다음 조치: ",
      "서류·면접 준비": "[서류·면접 준비]\n- 점검 서류: \n- 피드백: \n- 수정 과제: \n- 지원 예정 공고: \n- 다음 조치: ",
      "알선·사후 관리": "[알선·사후 관리]\n- 지원 기업: \n- 결과(서류·면접·채용): \n- 애로 사항: \n- 다음 조치: ",
      "자유 메모": "[자유 메모]\n"
    };
    $("#memoFmt").innerHTML = Object.keys(FORMATS).map(k => `<button type="button" data-fmt="${k}">${k}</button>`).join("");
    $("#memoFmt").addEventListener("click", e => {
      const k = e.target.closest("[data-fmt]")?.dataset.fmt; if (!k) return;
      const m = $("#memoBox"); m.value = (m.value.trim() ? m.value.trimEnd() + "\n\n" : "") + FORMATS[k]; m.focus(); m.dispatchEvent(new Event("input"));
    });
    $("#btnInfoToggle").addEventListener("click", () => { const v = $("#view-survey").classList.toggle("info-open"); $("#btnInfoToggle").textContent = v ? "구직자 정보 접기 ▴" : "구직자 정보 펼치기 ▾"; });
    $("#aiQ").addEventListener("click", e => {
      const q = e.target.closest("[data-q]")?.dataset.q; if (!q) return;
      const m = $("#memoBox"); m.value = (m.value.trim() ? m.value.trimEnd() + "\n" : "") + `- 질문: ${q}\n  → 답변: `; m.focus(); m.dispatchEvent(new Event("input"));
    });
    $("#btnPrompt").addEventListener("click", () => navigator.clipboard.writeText(lastPrompt).then(() => toast("Claude 상세 리포트 프롬프트를 복사했습니다")).catch(() => toast("브라우저가 복사를 막았습니다 — 주소창 왼쪽 권한에서 클립보드를 허용하세요")));
    const memo = $("#memoBox"), ml = () => { $("#memoLen").textContent = `${memo.value.length}자`; };
    memo.addEventListener("input", ml); form.addEventListener("reset", () => setTimeout(ml, 0));
    // 헤더 「설문 가져오기」: Google Drive(설문 응답 시트) 연결 예정 — 지금은 버튼만
    $("#btnImportSurvey")?.addEventListener("click", () => toast("Google Drive 설문 가져오기는 연결 예정입니다"));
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
    fill(d); currentId = ""; renderSaved();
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
  }

  /* ---------- 단계 전환 ---------- */
  // 1단계 화면 제목: 구직자 등록 / 상담 등록 / 상담 정보 수정
  function setTitle(t) {
    $("#surveyTitle").textContent = t;
    // 상담 등록·수정(기존 구직자): 구직자 정보는 높이를 줄여 접고, 실시간 상담 내역 메모를 아래에 크게
    const consult = /상담 등록|상담 정보 수정/.test(t);
    $("#view-survey").classList.toggle("is-consult", consult);
    $("#view-survey").classList.remove("info-open");
    $("#btnInfoToggle").hidden = !consult; $("#btnInfoToggle").textContent = "구직자 정보 펼치기 ▾";
    const infoEdit = / 정보 수정$/.test(t) && !/상담 정보 수정/.test(t);
    $("#btnInfoSave").hidden = !infoEdit;
    $("#view-survey").classList.toggle("is-infoedit", infoEdit);
    document.body.classList.toggle("infoedit", infoEdit);
  }
  function go(step) {
    if (step === 1) setTimeout(() => { const m = $("#memoBox"); $("#memoLen").textContent = `${m.value.length}자`; }, 0);
    $("#view-survey").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-report").classList.toggle("is-hidden", step !== 3);
    $("#view-seeker").classList.toggle("is-hidden", step !== 4);
    document.body.classList.toggle("no-flow", step === 4);
    if (step !== 3 && step !== 2) { /* 상담 모드는 리포트 화면에서만 */ }
    document.querySelectorAll(".step").forEach(s => {
      const n = Number(s.dataset.step);
      s.classList.toggle("is-active", n === step);
      s.classList.toggle("is-done", n < step);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 분석 실행 ---------- */
  let viewOnly = false;      // 상담 이력 「상세 ›」: 상담 기록을 새로 남기지 않고 그 회차 리포트만 보여 줌
  let viewCtx = null;
  let lastPrompt = "", lastLabel = "";        // { prev, label } — 상세 보기 때 이전 회차 범위·회차 표시
  // 현재 구직자의 이전 상담(최신순) [{at, memo}]
  function prevConsults() {
    const x = currentId && store.all().find(y => y.id === currentId); if (!x) return [];
    return consultsOf({ ...summaryOf(x.raw), ...x, surveyId: x.id }).map(h => ({ at: h.at, memo: h.raw?.memo || "" }));
  }
  function onSubmit(e) {
    e.preventDefault();
    const noLog = viewOnly; viewOnly = false;
    const ctx = viewCtx || { prev: prevConsults() }; viewCtx = null;
    const raw = readForm();
    if (!raw.recentJob) return toast("최근 직무를 선택해야 함");
    const result = Analyzer.run(raw, ctx);
    lastPrompt = result.prompt; lastLabel = ctx.label || "";
    console.log("[Claude API 프롬프트 미리보기]\n", result.prompt);

    if (ctx.instant) { renderReport(result); go(3); animateBars(); if (!noLog) saveRecord(raw, result); return; }   // 지난 상담 보기: AI 분석 단계 없이 바로
    go(2);
    const steps = [...document.querySelectorAll("#loadingSteps li")];
    steps.forEach(li => li.className = "");
    steps.forEach((li, i) => {
      setTimeout(() => { li.className = "is-run"; }, i * 450);
      setTimeout(() => { li.className = "is-ok"; }, i * 450 + 400);
    });
    setTimeout(() => { renderReport(result); go(3); animateBars(); }, steps.length * 450 + 300);
    if (!noLog) saveRecord(raw, result);
  }

  /* ---------- 구직자 설문 JSON 저장소 + 조회·등록 목록 ----------
     · 등록 구직자(설문): data/surveys.json(파일) + 브라우저 저장 + data 폴더 직접 저장(JsonStore)
     · 상담 리포트 이력: 리포트를 만들 때마다 브라우저에 기록(Records) */
  const store = JsonStore.create({ name: "surveys", varName: "Q4_SURVEYS", listKey: "surveys", localKey: "q4.surveys.v2", idPrefix: "V",
    title: "Q4 구직자 상담 설문", folderHint: "q4_counsel_webview/data" });
  let currentId = "";
  const sameSeeker = (raw) => (x) => x.raw?.name === raw.name && x.raw?.ageGroup === raw.ageGroup;

  const CONSULT_FORMATS = {
    "초기 상담": "[초기 상담]\n- 구직 동기: \n- 희망 조건 확인: \n- 강점: \n- 장애 요인: \n- 다음 조치: ",
    "진로·직업 탐색": "[진로·직업 탐색]\n- 관심 직무: \n- 필요한 역량·자격: \n- 탐색 결과: \n- 과제: \n- 다음 조치: ",
    "서류·면접 준비": "[서류·면접 준비]\n- 점검 서류: \n- 피드백: \n- 수정 과제: \n- 지원 예정 공고: \n- 다음 조치: ",
    "알선·사후 관리": "[알선·사후 관리]\n- 지원 기업: \n- 결과(서류·면접·채용): \n- 애로 사항: \n- 다음 조치: ",
    "자유 메모": "[자유 메모]\n"
  };
  /* ---------- 정보 수정 이력 · 변화 대시보드 ---------- */
  const INFO_FIELDS = [["certs", "자격증"], ["digital", "디지털 활용"], ["wish", "희망 직무"], ["recentJob", "최근 직무"], ["careerYears", "총 경력(년)"],
    ["education", "최종학력"], ["major", "전공"], ["region", "희망 지역"], ["salary", "희망 급여"], ["workType", "근무 형태"], ["concern", "구직 고민"], ["careerDetail", "주요 경력"]];
  const fmtVal = (k, v) => k === "digital" ? (Analyzer.DIGITAL_LABEL[Number(v)] || v || "-") : Array.isArray(v) ? (v.join(", ") || "없음") : (v === undefined || v === "" ? "-" : String(v));
  function diffInfo(a, b) {
    return INFO_FIELDS.filter(([k]) => JSON.stringify(Array.isArray(a[k]) ? [...a[k]].sort() : String(a[k] ?? "")) !== JSON.stringify(Array.isArray(b[k]) ? [...b[k]].sort() : String(b[k] ?? "")))
      .map(([k, label]) => ({ field: k, label, from: fmtVal(k, a[k]), to: fmtVal(k, b[k]), fromRaw: a[k] ?? "", toRaw: b[k] ?? "" }));
  }
  const seekerOf = (id) => store.all().find(x => x.id === id);
  const rowOf = (x) => ({ ...summaryOf(x.raw), ...x, surveyId: x.id });

  /* ---------- 구직자 상세 ---------- */
  function openSeeker(id) {
    const x = seekerOf(id); if (!x) return toast("구직자를 찾지 못했습니다");
    currentId = id; consult = null; home?.leave(); renderSeeker(); go(4);
  }
  function renderSeeker() {
    const x = seekerOf(currentId); if (!x) return;
    const r = rowOf(x), cs = consultsOf(r), base = x.baseline || x.raw;
    const rb = Analyzer.run(base), rc = Analyzer.run(x.raw);
    $("#skTitle").textContent = `${x.raw.name} 님`;
    $("#skMeta").textContent = `${x.raw.ageGroup || ""} · ${x.raw.education || ""} · ${x.raw.recentJob || ""} ${x.raw.careerYears || 0}년 · 최초 등록 ${Records.fmt(x.createdAt)} · 최근 수정 ${Records.fmt(x.updatedAt)}`;
    const newCerts = (x.raw.certs || []).filter(c => !(base.certs || []).includes(c));
    const d = (a, b) => { const v = b - a; return `<em class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "▲" : v < 0 ? "▼" : "−"} ${Math.abs(v)}</em>`; };
    const card = (label, from, to, delta, sub) => `<div class="sk-card"><span>${label}</span><div class="sk-ft"><s>${from}</s><i>→</i><b>${to}</b>${delta || ""}</div><small>${sub}</small></div>`;
    $("#skDash").innerHTML = `
      ${card("구직 준비도", `${rb.readiness.total}점`, `${rc.readiness.total}점`, d(rb.readiness.total, rc.readiness.total), "최초 등록 → 현재 정보 기준")}
      ${card("보유 자격증", `${(base.certs || []).length}개`, `${(x.raw.certs || []).length}개`, d((base.certs || []).length, (x.raw.certs || []).length), newCerts.length ? `새로 취득: ${esc(newCerts.join(", "))}` : "변화 없음")}
      ${card("디지털 역량", fmtVal("digital", base.digital), fmtVal("digital", x.raw.digital), d(Number(base.digital) || 0, Number(x.raw.digital) || 0), "상담·교육 후 변화")}
      ${card("추천 1순위", esc(rb.ranks[0].name), esc(rc.ranks[0].name), d(rb.ranks[0].score, rc.ranks[0].score), `적합도 ${rb.ranks[0].score} → ${rc.ranks[0].score}`)}
      <div class="sk-card sk-cnt"><span>상담</span><div class="sk-ft"><b>${cs.length}회</b></div><small>${cs[0] ? `최종 ${Records.fmt(cs[0].at)}` : "아직 상담 전"}</small></div>`;
    const tr = readyTrend(x), ptOf = (h) => tr.pts.find(p => p.h && p.h.id === h.id);
    {
      $("#skTrend").innerHTML = `<div class="panel-head"><h3>구직 준비도 점수 변화</h3><span class="chip">${tr.first.total}점 → ${tr.last.total}점 ${tr.dv > 0 ? "▲" : tr.dv < 0 ? "▼" : "−"} ${Math.abs(tr.dv)}</span></div>
        <div class="sum-grid"><div><h4>회차별 준비도 <small>최초 등록 · 상담 시점 정보 기준</small></h4>${tr.svg}</div><div><h4>항목별 변화 <small>최초 → 현재</small></h4>${tr.itemRows}</div></div>`; }
    $("#skHistN").textContent = `${cs.length}회`;
    $("#skHist").innerHTML = cs.length ? `<ul class="q4-hist">${cs.map((h, i) => `<li><span><b>${cs.length - i}회차</b> ${Records.fmt(h.at)}<em>${catChips2(categoryOf(h.raw))}${h.raw?.memo ? ` 📝 ${esc(String(h.raw.memo).replace(/\n/g, " ").slice(0, 60))}${String(h.raw.memo).length > 60 ? "…" : ""}` : ""}</em></span><a href="#" data-sk-consult="${esc(h.id)}" title="이 회차 상담 보기·수정">›</a>${skPop(h, cs.length - i, ptOf(h))}</li>`).join("")}</ul>`
      : `<p class="empty">아직 상담 기록이 없습니다. 「＋ 상담 등록」으로 1회차 상담을 시작하세요.</p>`;
    const dl = (k, v) => `<div><dt>${k}</dt><dd>${esc(v || "-")}</dd></div>`;
    $("#skInfo").innerHTML = `<dl class="sk-dl">${INFO_FIELDS.map(([k, l]) => dl(l, fmtVal(k, x.raw[k]))).join("")}</dl>`;
    const revs = x.revisions || [];
    $("#skRev").innerHTML = revs.length ? `<ul class="sk-rev">${revs.map(v => `<li><span>${Records.fmt(v.at)}</span><div>${v.changes.map(c => `<p><b>${esc(c.label)}</b> ${esc(c.from)} <i>→</i> <strong>${esc(c.to)}</strong></p>`).join("")}</div></li>`).join("")}</ul>`
      : `<p class="empty">등록 이후 정보 수정 이력이 없습니다.</p>`;
  }
  // 상담 이력 마우스 오버: 그 회차 상담 내역 전체 + 그 시점 준비도·추천 1순위
  const skPop = (h, n, pt) => `<div class="sk-pop" role="tooltip"><div class="sk-pop-h"><b>${n}회차 상담</b><span>${Records.fmt(h.at)}</span></div>
    ${pt ? `<div class="sk-pop-k"><span>그 시점 준비도 <b>${pt.total}점</b></span><span>추천 1순위 <b>${esc(pt.top.name)}</b></span></div>` : ""}
    <div class="sk-pop-c">${catChips2(categoryOf(h.raw))}</div><p>${esc(String(h.raw?.memo || "상담 메모 없음"))}</p><small>클릭하면 이 상담을 보고 바로 수정</small></div>`;
  const catChips2 = (cats) => cats.map(c => `<span class="q4-cat" data-c="${esc(c)}">${esc(c)}</span>`).join(" ");

  /* ---------- 상담 등록(기존 구직자): 바로 AI 사전 분석 리포트 → 이번 상담 내역 등록 ---------- */
  let consult = null;        // { id, n, saved }
  let lastView = null;       // 지금 보고 있는 지난 상담 { id, hid } — 「상담 수정」이 이 회차를 고치도록
  function startConsult(id) {
    const x = seekerOf(id); if (!x) return;
    currentId = id; home?.leave();
    const prev = consultsOf(rowOf(x));
    consult = { id, n: prev.length + 1, saved: false };
    fill({ ...x.raw, memo: "" }); renderSaved();
    viewCtx = { prev: prev.map(h => ({ at: h.at, memo: h.raw?.memo || "" })), label: `${consult.n}회차 상담 · 사전 분석` };
    viewOnly = true; $("#cpMemo").value = ""; $("#cpLen").textContent = "0자";
    setTimeout(() => form.requestSubmit(), 30);
  }
  function viewConsult(id, hid) {
    const x = seekerOf(id); if (!x) return;
    const list = consultsOf(rowOf(x)), h = list.find(y => y.id === hid);
    if (h) return editConsult(h, { back: "seeker" });                // 지난 상담: 상담 내역을 바로 보여주고 그 자리에서 수정
    currentId = id; consult = null; home?.leave(); lastView = h ? { id, hid } : null;
    fill(h?.raw || x.raw); renderSaved();
    viewCtx = { instant: true, prev: list.filter(y => y.at < (h?.at || "")).map(y => ({ at: y.at, memo: y.raw?.memo || "" })), label: h ? `${list.length - list.indexOf(h)}회차 · ${Records.fmt(h.at)}` : "" };
    viewOnly = true; setTimeout(() => form.requestSubmit(), 30);
  }
  // 상담 목록 행 → 구직자 id (파일 이력 F-<id>-<n> / 브라우저 기록은 이름 기준)
  const seekerIdOf = (row) => { const m = String(row.id || "").match(/^F-(.+)-(\d+)$/); return m ? m[1] : (store.all().find(x => x.raw?.name === (row.raw?.name || row.name))?.id || ""); };
  // 구직자 전체 상담 종합 리포트: 모든 회차 상담 내역을 합쳐 반영
  function viewAll(id) {
    const x = seekerOf(id); if (!x) return toast("구직자를 찾지 못했습니다");
    const list = consultsOf(rowOf(x)); currentId = id; consult = null; lastView = null; home?.leave();
    fill({ ...x.raw, memo: list.map((h, i) => `[${list.length - i}회차 ${Records.fmt(h.at)}]\n${h.raw?.memo || "(메모 없음)"}`).join("\n\n") }); renderSaved();
    viewCtx = { instant: true, prev: list.map(h => ({ at: h.at, memo: h.raw?.memo || "" })), label: `전체 상담 ${list.length}회 종합` };
    summaryId = id;
    viewOnly = true; setTimeout(() => form.requestSubmit(), 30);
  }
  // 상담 1건 수정: 그 회차 리포트 위 상담 패널에 기존 내역을 불러와 고친 뒤 저장
  function editConsult(row, opt = {}) {
    const id = seekerIdOf(row), x = seekerOf(id); if (!x) return toast("구직자를 찾지 못했습니다");
    const list = consultsOf(rowOf(x)), h = list.find(y => y.id === row.id) || row, n = list.length - list.indexOf(h);
    currentId = id; home?.leave();
    consult = { id, n, editId: row.id, back: opt.back || "history", label: `${n}회차 · ${Records.fmt(h.at)}`, saved: false };
    fill(h.raw || x.raw); renderSaved();
    $("#cpMemo").value = h.raw?.memo || ""; $("#cpLen").textContent = `${$("#cpMemo").value.length}자`;
    viewCtx = { instant: true, prev: list.filter(y => y.at < h.at).map(y => ({ at: y.at, memo: y.raw?.memo || "" })), label: `${consult.label} 상담 수정` };
    viewOnly = true; setTimeout(() => form.requestSubmit(), 30);
  }
  async function saveConsultEdit(memo) {
    const x = seekerOf(consult.id), m = String(consult.editId).match(/^F-(.+)-(\d+)$/);
    if (m) { const idx = Number(m[2]); await store.save({ id: x.id, history: (x.history || []).map((h, i) => i === idx ? { ...h, memo } : h) }); }
    else { const rec = Records.list("q4").find(r => r.id === consult.editId); Records.update("q4", consult.editId, { raw: { ...(rec?.raw || x.raw), memo } }); }
  }
  // 상담 패널 안 구직자 정보(접힘 → 펼쳐서 상담 중 바로 수정 · 상담 저장 때 함께 저장 · 정보 수정 이력 남음)
  function renderCpInfo(raw) {
    const opt = (name, cur) => [...(form.elements[name]?.options || [])].filter(o => o.value).map(o => `<option ${o.value === String(cur ?? "") ? "selected" : ""}>${esc(o.value)}</option>`).join("");
    const chips = (list, sel, key) => list.map(v => `<button type="button" data-cpi-chip="${key}" data-v="${esc(v)}" class="${(sel || []).includes(v) ? "is-on" : ""}">${esc(v)}</button>`).join("");
    $("#cpInfoSum").textContent = `${raw.ageGroup || ""} · ${raw.recentJob || ""} ${raw.careerYears || 0}년 · 자격증 ${(raw.certs || []).length}개 · 디지털 ${fmtVal("digital", raw.digital)}`;
    $("#cpInfoForm").innerHTML = `
      <div class="cpi-row"><label>최근 직무<select data-cpi="recentJob">${opt("recentJob", raw.recentJob)}</select></label>
        <label>총 경력(년)<input type="number" min="0" max="50" data-cpi="careerYears" value="${esc(raw.careerYears ?? 0)}" /></label>
        <label>디지털 활용<select data-cpi="digital">${[1, 2, 3, 4].map(v => `<option value="${v}" ${String(raw.digital) === String(v) ? "selected" : ""}>${Analyzer.DIGITAL_LABEL[v]}</option>`).join("")}</select></label>
        <label>희망 지역<select data-cpi="region">${opt("region", raw.region)}</select></label>
        <label>희망 급여(만원)<input type="number" min="150" max="800" step="10" data-cpi="salary" value="${esc(raw.salary ?? "")}" /></label>
        <label>근무 형태<select data-cpi="workType">${opt("workType", raw.workType)}</select></label></div>
      <div class="cpi-chips"><span>보유 자격증</span>${chips(CERTS, raw.certs, "certs")}</div>
      <div class="cpi-chips"><span>희망 직무</span>${chips(JOB_CLUSTERS.map(c => c.name), raw.wish, "wish")}</div>
      <label class="cpi-full">구직 고민<input data-cpi="concern" value="${esc(raw.concern || "")}" /></label>`;
  }
  function readCpInfo(base) {
    const out = { ...base }, el = $("#cpInfoForm"); if (!el?.children.length) return out;
    el.querySelectorAll("[data-cpi]").forEach(i => { out[i.dataset.cpi] = i.type === "number" ? Number(i.value) : i.value; });
    ["certs", "wish"].forEach(k => { out[k] = [...el.querySelectorAll(`[data-cpi-chip="${k}"].is-on`)].map(b => b.dataset.v); });
    return out;
  }
  // 상담 등록 화면 '지난 상담 요약' 호버 팝업
  const cpPopMap = new Map();
  function bindCpPrevPop() {
    const pop = document.createElement("div"); pop.className = "cp-pop"; pop.hidden = true; document.body.appendChild(pop);
    const box = $("#cpPrev"), hide = () => { pop.hidden = true; };
    const show = (a) => {
      const html = cpPopMap.get(a.dataset.prevConsult); if (!html || $("#consultPanel").hidden || !a.isConnected) return hide();
      pop.innerHTML = html; pop.hidden = false;
      const r = a.getBoundingClientRect(), w = Math.min(440, window.innerWidth - 24);
      pop.style.width = w + "px";
      let left = r.right + 12; if (left + w > window.innerWidth - 12) left = Math.max(12, r.left);
      let top = left === r.right + 12 ? r.top : r.bottom + 8;
      const h = pop.offsetHeight; if (top + h > window.innerHeight - 12) top = Math.max(12, window.innerHeight - 12 - h);
      pop.style.left = left + "px"; pop.style.top = top + "px";
    };
    box.addEventListener("mouseover", e => { const a = e.target.closest(".prev-item"); if (a) show(a); });
    box.addEventListener("focusin", e => { const a = e.target.closest(".prev-item"); if (a) show(a); });
    box.addEventListener("mouseleave", hide); box.addEventListener("focusout", hide);
    box.addEventListener("click", () => { hide(); setTimeout(hide, 50); setTimeout(hide, 400); });
    document.querySelector(".cp-side")?.addEventListener("scroll", hide); window.addEventListener("scroll", hide, { passive: true });
  }
  function renderConsultPanel() {
    const on = !!consult;
    document.querySelector(".cp-pop")?.setAttribute("hidden", "");
    $("#consultPanel").hidden = !on;
    // 상담 등록·수정 화면은 단순하게: 취소만(정보 수정은 패널 안 '구직자 정보' 펼침) · 진행 단계 숨김
    ["#btnHistory", "#btnBack", "#btnPrompt", "#btnPrint", "#btnMain"].forEach(id => { $(id).hidden = on; });
    $("#btnCancel").hidden = !on;
    document.body.classList.toggle("no-flow", on);
    $("#btnBack").textContent = "상담 수정";
    $("#btnMain").textContent = (on || currentId) ? "구직자 상세로" : "메인으로";
    if (!on) {                                                   // 지난 상담 보기·종합 리포트: 제목에 회차 표시
      const nm = seekerOf(currentId)?.raw?.name;
      if (nm && /회차|종합/.test(lastLabel)) $("#reportTitle").textContent = /종합/.test(lastLabel) ? `${nm} 님 ${lastLabel} 리포트` : `${nm} 님 ${lastLabel} 상담`;
      return;
    }
    const x = seekerOf(consult.id);
    // 구직자 상세의 변화 대시보드·준비도 추이를 상담 화면에도 그대로 표시
    { const keep = currentId; currentId = consult.id; renderSeeker(); currentId = keep;
      $("#cpDash").innerHTML = $("#skDash").innerHTML; $("#cpTrend").innerHTML = $("#skTrend").innerHTML;
      const tr = readyTrend(x), cs = consultsOf(rowOf(x)).slice().reverse().filter(h => h.id !== consult.editId || true);
      $("#cpIns").innerHTML = cs.length ? `<h4>상담 메모 인사이트 <small>지난 상담 ${cs.length}회 메모 분석 · 샘플(규칙 기반)</small></h4><div class="ins-box">${insightsOf(x, cs, tr)}</div>` : ""; }
    if (!consult.infoDrawn) { renderCpInfo(x.raw); $("#cpInfo").open = false; consult.infoDrawn = true; }
    // 상담 등록·수정 화면: 페이지 제목은 상담 등록/수정, 아래 리포트는 'AI 상담 사전 리포트'로 표시
    $("#reportTitle").textContent = consult.editId ? `${x?.raw.name || ""} 님 ${consult.back === "seeker" ? consult.label + " 상담" : `상담 수정 (${consult.label})`}` : `${x?.raw.name || ""} 님 상담 등록 (${consult.n}회차)`;
    $("#reportMeta").textContent = `아래는 AI 상담 사전 리포트 · ${$("#reportMeta").textContent.replace(/^아래는 AI 상담 사전 리포트 · /, "")}`;
    $("#cpTitle").textContent = `${consult.editId ? (consult.back === "seeker" ? "상담 내역 · 바로 수정 가능" : "상담 내역 수정") : "이번 상담 내역"}${consult.saved ? " · 저장됨" : ""}`;
    const all = consultsOf(rowOf(x)), me = all.find(h => h.id === consult.editId);
    const prev = all.filter(h => h.id !== consult.editId && (!me || h.at < me.at) && (!consult.saved || h.raw?.memo !== $("#cpMemo").value)).slice(0, 5);   // 수정 중인 회차는 빼고 그 이전 상담만(최근 5회)
    $("#cpPrev").hidden = !prev.length;
    cpPopMap.clear();
    $("#cpPrev").innerHTML = prev.length ? `<b>지난 상담 요약 <small>마우스를 올리면 전체 내용 · 누르면 그 상담으로 이동</small></b>${prev.map(h => {
      const memo = String(h.raw?.memo || ""), n = all.length - all.indexOf(h);
      const next = (memo.match(/다음 (?:조치|상담)\s*[:：]\s*([^\n]+)/) || [])[1];
      const sum = memo.split("\n").map(l => l.trim()).filter(l => l && !/^다음 (?:조치|상담)/.test(l) && !/^\[[^\]]+\]$/.test(l)).join(" · ");
      cpPopMap.set(h.id, skPop(h, n, null).replace("클릭하면 이 상담을 보고 바로 수정", "누르면 이 상담(지난 상담 내역)으로 이동"));
      return `<a href="#" class="prev-item" data-prev-consult="${esc(h.id)}"><span>${n}회차 · ${Records.fmt(h.at)}</span><div class="pv-t">${esc(sum || "상담 메모 없음")}</div>${next ? `<em>다음 조치: ${esc(next)}</em>` : ""}<i>›</i></a>`; }).join("")}` : "";
    // AI 추천 질문: 구직자 정보 + 이번 회차 이전 상담 메모 기반 · 메모 바로 옆에 표시
    { const pv = all.filter(h => h.id !== consult.editId && (!me || h.at < me.at)).map(h => ({ at: h.at, memo: h.raw?.memo || "" }));
      const rq = Analyzer.run({ ...x.raw, memo: pv[0]?.memo || "" }, { prev: pv }).questions.map(q => String(q).replace(/^📝\s*/, ""));
      $("#cpQ").hidden = !rq.length;
      $("#cpQ").innerHTML = rq.length ? `<b>🤖 AI 추천 질문 <small>${pv.length ? `지난 ${pv.length}회 상담 반영` : "구직자 정보 기반"} · 누르면 메모에 추가</small></b><ol>${rq.map(q => `<li><button type="button" data-q="${esc(q)}">${esc(q)}</button></li>`).join("")}</ol>` : ""; }
    $("#cpSave").textContent = consult.saved ? "저장 완료 · 구직자 상세로 →" : consult.editId ? "상담 내역 저장" : "상담 저장 · 구직자 상세로";
  }

  // 설문 원본(raw) → 목록용 요약(분석 결과 포함). 같은 설문은 다시 계산하지 않음
  const sumCache = new Map();
  function summaryOf(raw, r) {
    const key = JSON.stringify(raw);
    if (!r && sumCache.has(key)) return sumCache.get(key);
    r = r || Analyzer.run(raw);
    const p = r.profile;
    const v = { name: p.name || raw.name || "이름 미입력", ageGroup: p.ageGroup, education: p.education, recentJob: p.career.recentJob, years: p.career.years,
      wishes: p.wishes, certs: p.certs, top: r.ranks.slice(0, 3).map(j => ({ name: j.name, score: j.score })), readiness: r.readiness.total, peerCount: r.peerCount };
    sumCache.set(key, v); return v;
  }

  async function saveSurvey(raw, withReport) {
    if (!raw.name?.trim()) { toast("이름(비식별)을 입력해야 저장됨"); return null; }
    const all = store.all();
    const prev = (currentId && all.find(x => x.id === currentId)) || all.find(sameSeeker(raw));
    const info = { ...raw }; delete info.memo;                       // 상담 메모는 상담 이력에만(구직자 정보에는 저장 안 함)
    const extra = {};
    if (prev) {                                                      // 정보 수정 이력: 바뀐 항목만 기록 · 최초 등록본은 baseline으로 보관
      const ch = diffInfo(prev.raw || {}, info);
      if (ch.length) { extra.baseline = prev.baseline || { ...prev.raw, memo: undefined }; extra.revisions = [{ at: new Date().toISOString(), changes: ch }, ...(prev.revisions || [])].slice(0, 30); }
    }
    const { item, where } = await store.save({ id: prev?.id, raw: info, reports: (prev?.reports || 0) + (withReport ? 1 : 0), ...extra });
    currentId = item.id; renderSaved(); home?.render();
    return { item, where };
  }

  function saveRecord(raw, r) {
    Records.log("q4", { dedupeKey: JSON.stringify(raw), raw, ...summaryOf(raw, r) });
    saveSurvey(raw, true);
  }

  // 설문 상단 '저장된 구직자' 바
  // 메모 위 「지난 상담 요약」: 불러온 구직자의 최근 2회 상담 메모·다음 조치
  function renderPrev() {
    const box = $("#prevBox"); if (!box) return;
    const x = currentId && seekerOf(currentId);
    const prev = (x ? consultsOf(rowOf(x)) : []).map(h => ({ id: h.id, at: h.at, memo: h.raw?.memo || "" })).filter(h => h.memo !== ($("#memoBox")?.value || "@@")).slice(0, 2);
    box.hidden = !prev.length;
    box.innerHTML = prev.length ? `<b>지난 상담 요약</b>${prev.map(h => { const next = (h.memo.match(/다음 (?:조치|상담)\s*[:：]\s*([^\n]+)/) || [])[1];
      return `<a href="#" class="prev-item" data-prev-consult="${esc(h.id)}" title="이 상담 보기"><span>${Records.fmt(h.at)}</span>${esc(h.memo.replace(/\n/g, " ").slice(0, 70))}${h.memo.length > 70 ? "…" : ""}${next ? `<em>다음 조치: ${esc(next)}</em>` : ""}<i>›</i></a>`; }).join("")}` : "";
  }
  // 기존 구직자 상담: 구직자 정보 + 지난 상담 내역으로 AI 추천 질문(누르면 메모에 질문 틀 추가)
  // 상담 모드: 구직자 정보는 요약으로만 보여 줌(펼치면 전체 입력 폼)
  function renderInfoSummary() {
    const el = $("#infoSummary"); if (!el) return;
    const raw = readForm(), dl = (k, v) => `<div><dt>${k}</dt><dd>${esc(v || "-")}</dd></div>`;
    el.innerHTML = `<dl>${dl("구직자", `${raw.name || "-"} · ${raw.ageGroup || ""} · ${raw.education || ""}${raw.major ? ` (${raw.major})` : ""}`)}${dl("최근 직무 · 경력", `${raw.recentJob || "-"} · ${raw.careerYears || 0}년`)}${dl("자격증", (raw.certs || []).join(", "))}${dl("희망 직무", (raw.wish || []).join(", "))}${dl("희망 조건", `${raw.region || "-"} · ${raw.salary || "-"}만원 · ${raw.workType || "-"}`)}${dl("구직 고민", raw.concern)}</dl>`;
  }
  function renderAiQ() {
    const box = $("#aiQ"); if (!box) return;
    const x = currentId && store.all().find(y => y.id === currentId);
    const prev = prevConsults();
    if (!x || !$("#view-survey").classList.contains("is-consult")) { box.hidden = true; return; }
    const r = Analyzer.run({ ...x.raw, memo: prev[0]?.memo || "" }, { prev });
    box.hidden = false;
    box.innerHTML = `<b>🤖 AI 추천 질문 <small>${prev.length ? `지난 ${prev.length}회 상담 반영` : "구직자 정보 기반"} · 누르면 메모에 추가</small></b>
      <ol>${r.questions.map(q => `<li><button type="button" data-q="${esc(q.replace(/^📝\s*/, ""))}">${esc(q.replace(/^📝\s*/, ""))}</button></li>`).join("")}</ol>`;
  }
  function renderSaved() {
    setTimeout(renderPrev, 0); setTimeout(renderAiQ, 0); setTimeout(renderInfoSummary, 0);
    const list = store.all(), st = store.status();
    $("#surveySelect").innerHTML = `<option value="">— 선택 (${list.length}명) —</option>` + list.map(x =>
      `<option value="${x.id}" ${x.id === currentId ? "selected" : ""}>${esc(x.raw?.name || "이름 없음")} · ${esc(x.raw?.ageGroup || "")} · ${esc(x.raw?.recentJob || "")}${x._from === "local" ? " (브라우저)" : ""}</option>`).join("");
    $("#surveyStatus").innerHTML = st.connected ? `<b class="ok">● data 폴더 연결됨</b> 저장 시 surveys.json 갱신`
      : `파일 ${st.file}명 · 브라우저 ${st.local}명${st.local ? " <b>(파일 미반영 → 내보내기)</b>" : ""}`;
  }
  function bindSaved() {
    $("#surveySelect").addEventListener("change", e => {
      const x = store.all().find(v => v.id === e.target.value); if (!x) return;
      fill(x.raw); currentId = x.id; renderSaved(); toast(`'${x.raw.name}' 님 설문을 불러옴`);
    });
    $("#btnSurveyNew").addEventListener("click", () => { fill({}); currentId = ""; renderSaved(); toast("새 구직자 설문을 입력하세요"); });
    $("#btnSurveySave").addEventListener("click", async () => {
      const r = await saveSurvey(readForm(), false);
      if (r) toast(r.where === "file" ? `'${r.item.raw.name}' 저장 · data/surveys.json 갱신` : `'${r.item.raw.name}' 브라우저에 저장 · 파일 반영은 JSON 내보내기`);
    });
    $("#btnSurveyExport").addEventListener("click", () => { store.exportJson(); toast("surveys.json을 내려받음 — q4_counsel_webview/data에 교체"); });
    $("#surveyImport").addEventListener("change", async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const n = await store.importJson(f); renderSaved(); toast(`구직자 설문 ${n}건을 불러옴`); } catch (err) { toast(`불러오기 실패: ${err.message}`); }
      e.target.value = "";
    });
    $("#btnSurveyFolder").addEventListener("click", async () => {
      try { const n = await store.connectFolder(); renderSaved(); toast(`'${n}' 폴더에 surveys.json 저장 연결됨`); }
      catch (err) { if (err.name !== "AbortError") toast(err.message); }
    });
    ["#btnNew", "#btnReset"].forEach(id => $(id)?.addEventListener("click", () => { currentId = ""; setTimeout(renderSaved, 0); }));
  }

  let home = null;
  // 상담 카테고리(자동 분류): 설문의 고민·디지털 활용·희망 직무로 판단
  function categoryOf(raw = {}) {
    const c = String(raw.concern || ""), out = [];
    if (/나이|연령|고령|중장년/.test(c)) out.push("연령 장벽");
    if (/자격|교육|훈련|배우|학원/.test(c)) out.push("자격·교육");
    if (/컴퓨터|디지털|스마트|엑셀|IT/.test(c) || Number(raw.digital) <= 2) out.push("디지털 역량");
    if (/이력서|자소서|면접|서류/.test(c)) out.push("서류·면접");
    if (/급여|월급|연봉|임금|근무시간|조건/.test(c)) out.push("근로 조건");
    if (/전환|바꾸|새로운|다른 직무|경력 단절|공백/.test(c) || ((raw.wish || [])[0] && raw.recentJob && !String((raw.wish || [])[0]).includes(String(raw.recentJob).split("·")[0]))) out.push("경력 전환");
    return out.length ? out.slice(0, 2) : ["재취업 일반"];
  }
  // 상담 이력(리포트 생성 기록) — 구직자 이름+연령대로 연결
  // 상담 이력 = 이 브라우저 기록(Records) + 파일(data/surveys.json의 history) 합쳐 최신순
  const consultsOf = (r) => {
    const local = Records.list("q4").filter(h => (h.raw?.name || h.name) === r.name && (!h.ageGroup || !r.ageGroup || h.ageGroup === r.ageGroup));
    const file = (r.history || []).map((h, i) => ({ id: `F-${r.surveyId || r.id}-${i}`, at: h.at, raw: { ...r.raw, memo: h.memo || r.raw?.memo || "" }, top: r.top, ageGroup: r.ageGroup, fromFile: true }));
    return [...local, ...file].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  };
  /* ---------- 전체 상담 종합: 회차별 정보 상태 복원 → 준비도 변화 ---------- */
  let summaryId = null;
  const unfmt = (k, v) => {
    if (v && typeof v === "object") return v;
    if (["certs", "wish"].includes(k)) return !v || v === "없음" || v === "-" ? [] : String(v).split(/,\s*/);
    if (k === "digital") return Number(Object.keys(Analyzer.DIGITAL_LABEL).find(n => Analyzer.DIGITAL_LABEL[n] === v) || v) || 1;
    if (["careerYears", "salary"].includes(k)) return v === "-" ? "" : Number(v);
    return v === "-" ? "" : v;
  };
  // 시점 t의 구직자 정보 = 현재 정보에서 t 이후 정보 수정을 거꾸로 되돌림
  function stateAt(x, t) {
    const s = { ...x.raw, memo: "" };
    (x.revisions || []).filter(v => v.at > t).sort((a, b) => b.at.localeCompare(a.at))
      .forEach(v => v.changes.forEach(c => { s[c.field] = "fromRaw" in c ? c.fromRaw : unfmt(c.field, c.from); }));
    return s;
  }
  // 회차별 준비도 추이: 최초 등록 → 각 상담 시점 → (상담 뒤 정보 수정 있으면) 현재
  function readyTrend(x) {
    const cs = consultsOf(rowOf(x)).slice().reverse();                   // 오래된 순
    const t0 = x.createdAt || cs[0]?.at || "";
    const pt = (label, at, raw, h) => { const r = Analyzer.run(raw); return { label, at, raw, h, total: r.readiness.total, items: r.readiness.items, top: r.ranks[0] }; };
    const pts = [pt("최초 등록", t0, x.baseline ? { ...x.baseline, memo: "" } : stateAt(x, t0))];
    cs.forEach((h, i) => pts.push(pt(`${i + 1}회차`, h.at, h.fromFile ? stateAt(x, h.at) : { ...h.raw, memo: "" }, h)));   // 브라우저 기록은 저장 당시 정보 그대로
    const lastAt = pts[pts.length - 1].at;
    if ((x.revisions || []).some(v => v.at > lastAt)) pts.push(pt("현재", x.updatedAt || new Date().toISOString(), { ...x.raw, memo: "" }));
    const first = pts[0], last = pts[pts.length - 1], dv = last.total - first.total;
    const sign = (v) => `<em class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "▲" : v < 0 ? "▼" : "−"} ${Math.abs(v)}</em>`;
    const changesBetween = (a, b) => (x.revisions || []).filter(v => v.at > a && v.at <= b).flatMap(v => v.changes);
    // 준비도 꺾은선(SVG)
    const W = 760, H = 190, L = 66, R = 30, T = 26, B = 34, n = pts.length;
    const xs = (i) => n === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (n - 1);
    const lo = Math.max(0, Math.min(...pts.map(p => p.total)) - 10), hi = Math.min(100, Math.max(...pts.map(p => p.total)) + 10);
    const ys = (v) => T + (H - T - B) * (1 - (v - lo) / Math.max(1, hi - lo));
    const path = pts.map((p, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ys(p.total).toFixed(1)}`).join(" ");
    const grid = [lo, Math.round((lo + hi) / 2), hi].map(v => `<line x1="${L}" x2="${W - R}" y1="${ys(v)}" y2="${ys(v)}" class="g"/><text x="${L - 8}" y="${ys(v) + 4}" text-anchor="end" class="ax">${v}</text>`).join("");
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="sum-chart" role="img" aria-label="회차별 구직 준비도 변화">${grid}
      <path d="${path}" class="ln"/>${pts.map((p, i) => `<circle cx="${xs(i)}" cy="${ys(p.total)}" r="5" class="dt"/><text x="${xs(i)}" y="${ys(p.total) - 11}" text-anchor="middle" class="vl">${p.total}</text>
      <text x="${xs(i)}" y="${H - 10}" text-anchor="middle" class="ax">${esc(p.label)}</text>`).join("")}</svg>`;
    // 항목별 처음 → 지금
    const itemRows = first.items.map((it, i) => { const b = last.items[i].v; return `<div class="sum-item"><span>${esc(it.label)}</span><div class="sum-bar"><i style="width:${it.v}%" class="was"></i><i style="width:${b}%"></i></div><b>${it.v} → ${b}</b>${sign(b - it.v)}</div>`; }).join("");
    return { cs, pts, first, last, dv, sign, changesBetween, svg, itemRows };
  }
  // 상담 메모 → 인사이트(규칙 기반 · 실제 서비스는 Claude API 분석으로 대체)
  const THEMES = [["이력서·서류", /이력서|자기소개서|자소서|서류|경력 ?기술/, "경력기술서 완성본을 함께 점검하고 지원처 1~2곳에 맞춰 수정"],
    ["면접", /면접/, "모의면접 일정을 확정하고 연령·공백 질문 답변을 연습"], ["교육·훈련", /교육|훈련|과정|수강|내일배움/, "국민내일배움카드 등 연계 과정 신청 여부 확인"],
    ["자격증", /자격|시험|취득|합격/, "목표 자격증 시험 일정·준비 상태 점검"], ["디지털 역량", /엑셀|컴퓨터|디지털|ITQ|컴활|스마트폰|키오스크/, "디지털 기초 과정 연계 또는 실습 과제 제시"],
    ["근로 조건", /급여|월급|임금|근무 ?시간|조건|거리|통근|유연/, "희망 조건과 추천 직업군 평균 조건 차이를 수치로 비교"], ["연령·경력 공백", /나이|연령|공백|단절|고령/, "연령 무관 채용처·중장년 우대 공고 위주로 매칭"],
    ["알선·지원", /알선|연계|채용|구인|지원(?!금)/, "알선 결과(지원·서류·면접)를 회차별로 기록"], ["심리·동기", /불안|걱정|자신감|동기|의욕|막막/, "작은 성공 경험(지원 1건·서류 통과)을 목표로 설정"]];
  function insightsOf(x, cs, tr) {
    const memos = cs.map(h => ({ at: h.at, m: String(h.raw?.memo || "").trim() })).filter(v => v.m);
    if (!memos.length) return `<p class="muted">상담 메모가 없어 인사이트를 만들 수 없음 · 상담 내역을 기록하면 자동으로 분석됨</p>`;
    const th = THEMES.map(([k, re, tip]) => ({ k, tip, n: memos.filter(v => re.test(v.m)).length })).filter(t => t.n).sort((a, b) => b.n - a.n);
    const sents = memos.flatMap(v => v.m.split(/\n|(?<=[.。])\s+|,\s*(?=[가-힣])/).map(t => ({ at: v.at, t: t.replace(/^[-•\s]+|\[[^\]]*\]/g, "").trim() })).filter(y => y.t.length > 3));
    const prog = sents.filter(y => /취득|합격|완료|수료|지참|제출|지원했|면접 ?봄|채용됨|등록함|시작함/.test(y.t));
    const latest = memos[memos.length - 1];
    const need = latest.m.split(/\n|,\s*/).map(t => t.replace(/^[-•\s]+/, "").trim()).filter(t => /희망|필요|원함|요청|보완|부족|걱정/.test(t));
    const next = memos.map(v => (v.m.match(/다음 (?:조치|상담)\s*[:：]\s*([^\n]+)/) || [])[1]).filter(Boolean);
    const rep = Object.entries(memos.reduce((a, v) => (a[v.m] = (a[v.m] || 0) + 1, a), {})).filter(([, n]) => n > 1);
    const big = tr.first.items.map((it, i) => ({ l: it.label, d: tr.last.items[i].v - it.v })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
    const revs = (x.revisions || []).flatMap(v => v.changes);
    const out = [];
    if (th.length) out.push(`<b>핵심 관심사</b> 상담 ${memos.length}회 중 <strong>${esc(th[0].k)}</strong> ${th[0].n}회${th[1] ? `, ${esc(th[1].k)} ${th[1].n}회` : ""} 언급 → 이 구직자의 주된 장애 요인으로 판단됨`);
    out.push(tr.dv ? `<b>준비도 변화</b> ${tr.first.total}점 → ${tr.last.total}점(${tr.dv > 0 ? "+" : ""}${tr.dv}) · 가장 크게 바뀐 항목은 <strong>${esc(big.l)}</strong>(${big.d > 0 ? "+" : ""}${big.d})${revs.length ? ` · 상담 중 ${esc(revs.map(c => `${c.label} ${c.to}`).slice(0, 2).join(", "))} 반영` : ""}`
      : `<b>준비도 변화 없음</b> 상담 ${memos.length}회 동안 구직자 정보(자격·역량·조건)에 변화가 기록되지 않음 → 상담이 실행(교육·자격·지원)으로 이어지는지 점검 필요`);
    if (rep.length) out.push(`<b>반복 요청</b> “${esc(rep[0][0].slice(0, 40))}” 내용이 ${rep[0][1]}회 반복됨 → 지난 회차 약속(연계·안내)이 실행됐는지 먼저 확인`);
    if (prog.length) out.push(`<b>진전 신호</b> ${prog.slice(-2).map(y => `${esc(y.t.slice(0, 70))}<small>(${Records.fmt(y.at).split(" ").slice(0, 3).join(" ")})</small>`).join(" · ")}`);
    if (need.length) out.push(`<b>남은 과제</b> 최근 상담 기준 ${need.slice(0, 2).map(t => esc(t.slice(0, 40))).join(" · ")}`);
    const top = tr.last.top, wish = x.raw.wish || [];
    if (wish.length && !wish.includes(top.name)) out.push(`<b>목표 정합성</b> 희망 직무(${esc(wish.join(", "))})와 추천 1순위(${esc(top.name)})가 다름 → 두 직업군의 조건·필요 자격 차이를 상담에서 비교`);
    const sug = [...new Set([...next.slice(-1).map(esc), ...th.slice(0, 2).map(t => esc(t.tip))])].slice(0, 3);
    return `<ul class="ins-list">${out.map(t => `<li>${t}</li>`).join("")}</ul>
      ${th.length ? `<div class="ins-tags">${th.map(t => `<span>${esc(t.k)} <b>${t.n}</b></span>`).join("")}</div>` : ""}
      <div class="ins-next"><b>다음 상담 제안</b><ol>${sug.map(t => `<li>${t}</li>`).join("")}</ol></div>`;
  }
  function renderSummary(id) {
    const el = $("#sumPanel"), x = id && seekerOf(id);
    document.body.classList.toggle("is-summary", !!x);
    if (!x) { el.hidden = true; el.innerHTML = ""; return; }
    const { cs, pts, first, last, dv, sign, changesBetween, svg, itemRows } = readyTrend(x);
    // 회차별 표
    const rows = pts.map((p, i) => {
      const prev = pts[i - 1], ch = prev ? changesBetween(prev.at, p.at) : [];
      return `<tr><td><b>${esc(p.label)}</b></td><td>${Records.fmt(p.at)}</td><td><b>${p.total}</b>${prev ? sign(p.total - prev.total) : ""}</td><td>${esc(p.top.name)} <small>${p.top.score}</small></td>
        <td>${ch.length ? ch.map(c => `<span class="sum-ch">${esc(c.label)} ${esc(c.from)} → <b>${esc(c.to)}</b></span>`).join("") : `<span class="muted">-</span>`}</td>
        <td class="sum-memo">${p.h ? `${catChips2(categoryOf(p.h.raw))} ${esc(String(p.h.raw?.memo || "(메모 없음)").replace(/\n/g, " "))}` : p.label === "최초 등록" ? `<span class="muted">사전 설문 등록</span>` : `<span class="muted">상담 후 정보 수정 반영</span>`}</td></tr>`;
    }).join("");
    const r = x.raw;
    el.innerHTML = `
      <div class="panel-head"><h3>상담 경과 · 준비도 변화</h3><span class="chip">상담 ${cs.length}회 · ${cs.length ? `${Records.fmt(cs[0].at).split(" ").slice(0, 3).join(" ")} ~ ${Records.fmt(cs[cs.length - 1].at).split(" ").slice(0, 3).join(" ")}` : "상담 전"}</span></div>
      <div class="sum-basic">
        <div><span>기본 정보</span><b>${esc(r.name)} · ${esc(r.ageGroup || "")} · ${esc(r.education || "")}${r.major ? ` · ${esc(r.major)}` : ""}</b></div>
        <div><span>경력</span><b>${esc(r.recentJob || "-")} ${r.careerYears || 0}년</b></div>
        <div><span>희망</span><b>${esc((r.wish || []).join(", ") || "-")} · ${esc(r.region || "-")} · ${r.salary ? `${r.salary}만원` : "-"}</b></div>
        <div><span>자격증</span><b>${esc(fmtVal("certs", r.certs))}</b></div>
      </div>
      <div class="sum-kpis">
        <div><span>구직 준비도</span><p><s>${first.total}</s><i>→</i><b>${last.total}점</b>${sign(dv)}</p></div>
        <div><span>추천 1순위 직업군</span><p>${first.top.name === last.top.name ? `<b>${esc(last.top.name)}</b>` : `<s>${esc(first.top.name)}</s><i>→</i><b>${esc(last.top.name)}</b>`}</p><small>적합도 ${first.top.score} → ${last.top.score}</small></div>
        <div><span>정보 변화</span><p><b>${(x.revisions || []).reduce((a, v) => a + v.changes.length, 0)}건</b></p><small>자격증·역량 등 수정 반영</small></div>
        <div><span>상담</span><p><b>${cs.length}회</b></p><small>${cs.length ? `최종 ${Records.fmt(cs[cs.length - 1].at)}` : "-"}</small></div>
      </div>
      <h4>상담 메모 인사이트 <small>상담 ${cs.length}회 메모 분석 · 샘플(규칙 기반) — 실제 서비스는 Claude API 분석</small></h4>
      <div class="ins-box">${insightsOf(x, cs, { first, last, dv })}</div>
      <div class="sum-grid"><div><h4>회차별 구직 준비도</h4>${svg}</div><div><h4>항목별 변화 <small>최초 → 현재</small></h4>${itemRows}</div></div>
      <h4>상담 이력</h4>
      <div class="sum-table"><table><thead><tr><th>구분</th><th>일시</th><th>준비도</th><th>추천 1순위</th><th>정보 변화</th><th>상담 내용</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="sum-foot">아래는 현재 정보 기준 추천 직업군 · SWOT · 상담 가이드</p>`;
    el.hidden = false;
  }
  /* ---------- 맞춤 상담 현황 대시보드 ---------- */
  const dashState = { period: "week" };
  function allConsults() {
    return store.all().flatMap(x => { const r = rowOf(x); return consultsOf(r).map(h => ({ ...h, seekerId: x.id, name: x.raw?.name })); });
  }
  function bucketsOf(period, n) {
    const out = [], now = new Date(); now.setHours(0, 0, 0, 0);
    if (period === "week") {
      const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      for (let i = n - 1; i >= 0; i--) { const a = new Date(mon); a.setDate(mon.getDate() - i * 7); const b = new Date(a); b.setDate(a.getDate() + 7);
        out.push({ from: a, to: b, label: `${a.getMonth() + 1}.${a.getDate()}~` }); }
    } else if (period === "day") {                              // 월간 추이: 최근 n일 일자별
      for (let i = n - 1; i >= 0; i--) { const a = new Date(now); a.setDate(now.getDate() - i); const b = new Date(a); b.setDate(a.getDate() + 1);
        out.push({ from: a, to: b, label: `${a.getMonth() + 1}.${a.getDate()}`, dow: a.getDay() }); }
    } else {                                                    // 최근 1개월 / 그 이전 1개월(롤링 30일)
      for (let i = n - 1; i >= 0; i--) { const b = new Date(now); b.setDate(now.getDate() + 1 - i * 30); const a = new Date(b); a.setDate(b.getDate() - 30);
        out.push({ from: a, to: b, label: `${a.getMonth() + 1}.${a.getDate()}~${b.getMonth() + 1}.${b.getDate() - 1 || ""}` }); }
    }
    return out;
  }
  function dashHtml() {
    const P = dashState.period, B = bucketsOf(P, P === "week" ? 5 : 2), T = P === "week" ? B : bucketsOf("day", 30);   // 운영 1개월: 주간 5주 · 월간 최근 30일
    const S = store.all(), C = allConsults(), cur = B[B.length - 1], prv = B[B.length - 2];
    const inB = (iso, b) => { const t = Date.parse(iso); return t >= b.from && t < b.to; };
    const cnt = (list, f) => { const o = {}; list.forEach(x => [].concat(f(x)).forEach(k => { if (k) o[k] = (o[k] || 0) + 1; })); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
    const rows = S.map(rowOf), ready = rows.map(r => r.readiness), avgReady = ready.length ? Math.round(ready.reduce((a, b) => a + b, 0) / ready.length) : 0;
    const perSeeker = rows.map(r => consultsOf(r).length), repeat = perSeeker.filter(n => n >= 2).length, none = perSeeker.filter(n => !n).length;
    const newS = (b) => S.filter(x => inB(x.createdAt, b)).length, newC = (b) => C.filter(h => inB(h.at, b)).length;
    const delta = (a, b) => { if (P !== "week") return ""; const v = a - b; return `<em class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "▲" : v < 0 ? "▼" : "−"} ${Math.abs(v)}</em>`; };
    const unit = P === "week" ? "이번 주" : "최근 30일", punit = P === "week" ? "지난주" : "이전 30일";
    const kpi = (l, v, sub) => `<div class="dq-kpi"><span>${l}</span><b>${v}</b><small>${sub}</small></div>`;
    const series = T.map(b => ({ label: b.label, dow: b.dow, s: newS(b), c: newC(b) })), mx = Math.max(1, ...series.flatMap(x => [x.s, x.c]));
    const bars = (list, n = 7, cls = "") => { const m = Math.max(1, ...list.map(x => x[1])); return list.slice(0, n).map(([k, v]) => `<div class="dq-bar"><span>${esc(k)}</span><i><s class="${cls}" style="width:${v / m * 100}%"></s></i><em>${v}</em></div>`).join("") || `<p class="empty">데이터 없음</p>`; };
    const readyBand = [["80점 이상", 80, 101], ["70~79점", 70, 80], ["60~69점", 60, 70], ["50~59점", 50, 60], ["50점 미만", 0, 50]].map(([l, a, b]) => [l, ready.filter(v => v >= a && v < b).length]);
    const recent = [...C].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6);
    return `<div class="dq">
      <div class="dq-head"><div><h3>맞춤 상담 현황</h3><p>${unit} 기준 · 구직자 ${S.length}명 · 상담 ${C.length}건 (파일 이력 + 이 브라우저 기록)</p></div>
        <div class="dq-seg">${[["week", "주간"], ["month", "월간"]].map(([k, l]) => `<button type="button" data-dp="${k}" class="${P === k ? "is-on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="dq-kpis">
        ${kpi("전체 구직자", `${S.length}명`, P === "week" ? `${unit} 신규 ${newS(cur)}명 ${delta(newS(cur), newS(prv))}` : `${unit} 신규 등록 ${newS(cur)}명`)}
        ${kpi(`${unit} 상담`, `${newC(cur)}건`, P === "week" || newC(prv) ? `${punit} ${newC(prv)}건 ${delta(newC(cur), newC(prv))}` : `운영 시작 이후 · 하루 평균 ${(newC(cur) / 30).toFixed(1)}건`)}
        ${kpi("누적 상담", `${C.length}건`, `구직자 1인당 평균 ${S.length ? (C.length / S.length).toFixed(1) : 0}회`)}
        ${kpi("재상담 구직자", `${repeat}명`, `2회 이상 상담 · ${S.length ? Math.round(repeat / S.length * 100) : 0}%`)}
        ${kpi("상담 전 구직자", `${none}명`, "등록 후 아직 상담 없음")}
        ${kpi("평균 구직 준비도", `${avgReady}점`, "현재 정보 기준")}
      </div>
      <div class="dq-grid">
        <section class="dq-card dq-wide"><h4>${P === "week" ? "주간 추이 <small>최근 5주 · 신규 구직자 · 상담 건수</small>" : "월간 추이 <small>최근 30일 일자별 · 신규 구직자 · 상담 건수</small>"}</h4>
          <div class="dq-trend${P === "week" ? "" : " is-day"}">${series.map(x => `<div class="dq-tw${x.dow === 0 || x.dow === 6 ? " is-wk" : ""}" title="${x.label} 신규 ${x.s}명 · 상담 ${x.c}건"><div class="dq-tw-bars"><s class="s" style="height:${x.s / mx * 150}px"></s><s class="c" style="height:${x.c / mx * 150}px"></s></div>${P === "week" ? `<em>신규 ${x.s} · 상담 ${x.c}</em>` : ""}<span>${x.label}</span></div>`).join("")}</div>
          <div class="dq-legend"><span><i class="s"></i>신규 구직자</span><span><i class="c"></i>상담 건수</span></div></section>
        <section class="dq-card"><h4>상담 카테고리 <small>구직자 기준</small></h4>${bars(cnt(S, x => categoryOf(x.raw)))}</section>
        <section class="dq-card"><h4>구직 준비도 분포</h4>${bars(readyBand, 5, "g")}</section>
        <section class="dq-card"><h4>연령대</h4>${bars(cnt(S, x => x.raw?.ageGroup), 6, "v")}</section>
        <section class="dq-card"><h4>최근 직무</h4>${bars(cnt(S, x => x.raw?.recentJob), 7, "v")}</section>
        <section class="dq-card"><h4>추천 1순위 직업군</h4>${bars(cnt(rows, r => r.top[0]?.name), 7, "g")}</section>
        <section class="dq-card dq-wide"><h4>최근 상담</h4><ul class="dq-recent">${recent.map(h => `<li><b>${esc(h.name || "")}</b><span>${Records.fmt(h.at)}</span><em>${esc(String(h.raw?.memo || "").replace(/\n/g, " ").slice(0, 34))}</em></li>`).join("") || "<li>상담 기록 없음</li>"}</ul></section>
      </div></div>`;
  }
  function mountRecords() {
    const R = Records, e = R.esc;
    const reopen = (r) => { fill(r.raw); currentId = r.surveyId || ""; renderSaved(); setTimeout(() => form.requestSubmit(), 50); };
    // 상담 이력 1건 「상세 ›」 → 그 회차 상담 내역으로 리포트를 보여 줌(기록 추가 없음) · 리포트의 「상담 수정」으로 수정
    const openConsult = (r, hid) => {
      const list = consultsOf(r), h = list.find(x => x.id === hid);
      fill(h?.raw || r.raw); currentId = r.surveyId || ""; renderSaved();
      viewCtx = { prev: list.filter(x => x.at < (h?.at || "")).map(x => ({ at: x.at, memo: x.raw?.memo || "" })), label: h ? `${list.length - list.indexOf(h)}회차 · ${R.fmt(h.at)}` : "" };
      viewOnly = true; setTimeout(() => form.requestSubmit(), 50);
    };
    // 상담 등록(n+1회차): 구직자 정보는 채우고 상담 내역은 비움 · 메모 위에 지난 상담 요약이 보임
    const newConsult = (r) => {
      fill({ ...r.raw, memo: "" }); currentId = r.surveyId || ""; renderSaved();
      setTitle(`${r.name} 님 상담 등록 (${consultsOf(r).length + 1}회차)`); go(1);
    };
    const delSeeker = async (r) => { if (!confirm(`'${r.name}' 님 구직자 정보를 삭제할까요?`)) return; await store.remove(r.surveyId); if (currentId === r.surveyId) currentId = ""; renderSaved(); toast("삭제했습니다"); };
    const trashIco = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';
    const edit = (r) => { fill(r.raw); const x = store.all().find(y => y.id === r.surveyId || y.raw?.name === r.name); currentId = x?.id || ""; renderSaved(); go(1); toast(`'${r.name}' 님 상담 정보를 불러옴`); };
    const surveys = () => store.all().map(x => { const v = { ...summaryOf(x.raw), ...x, surveyId: x.id }; const cs = consultsOf(v);
      return { ...v, cats: categoryOf(x.raw), consults: cs.length, lastAt: cs[0]?.at || "" }; });
    const catChips = (cats) => cats.map(c => `<span class="q4-cat" data-c="${e(c)}">${e(c)}</span>`).join(" ");
    const base = [["구직자", r => `<b>${e(r.name)}</b><span class="rb-sub">${e(r.ageGroup)} · ${e(r.education)}</span>`],
      ["최근 직무 · 경력", r => `${e(r.recentJob)} · ${r.years}년`], ["추천 1순위", r => r.top[0] ? `${e(r.top[0].name)}<span class="rb-sub">적합도 ${r.top[0].score}</span>` : "-"], ["준비도", r => `${r.readiness}점`]];
    const fields = r => [["연령대 · 학력", `${e(r.ageGroup)} · ${e(r.education)}`], ["최근 직무", `${e(r.recentJob)} ${r.years}년`], ["자격증", e((r.certs || []).join(", ") || "-")],
      ["희망 직무", e((r.wishes || []).join(", ") || "-")], ["추천 직업군", r.top.map((t, i) => `${i + 1}. ${e(t.name)} · ${t.score}`).join("<br>")], ["준비도", `${r.readiness}점`], ["유사 구직자", `${r.peerCount}명 비교`]];
    const tabs = [
        { id: "history", label: "상담 목록", history: true, clickOpen: 1, note: "AI 분석으로 상담 리포트를 만들 때마다 1건씩 기록됨 · data/surveys.json의 상담 이력 포함",
          extraRows: () => store.all().flatMap(x => (x.history || []).map((h, i) => { const raw = { ...x.raw, memo: h.memo || "" }; return { id: `F-${x.id}-${i}`, at: h.at, raw, ...summaryOf(x.raw), fromFile: true }; })),
          filters: [{ label: "구직자", get: r => r.name }, { label: "연령대", get: r => r.ageGroup }, { label: "상담 카테고리", get: r => categoryOf(r.raw) }, { label: "추천 1순위", get: r => r.top[0]?.name }],
          sorts: [{ label: "준비도 높은순", fn: (a, b) => b.readiness - a.readiness }, { label: "적합도 높은순", fn: (a, b) => (b.top[0]?.score || 0) - (a.top[0]?.score || 0) }],
          columns: [["상담 일시", r => R.fmt(r.at)], ...base, ["상담 카테고리", r => catChips(categoryOf(r.raw))], ["상담 메모", r => r.raw?.memo ? `<span class="rb-sub">${e(String(r.raw.memo).slice(0, 30))}${String(r.raw.memo).length > 30 ? "…" : ""}</span>` : "-"],
            ["관리", r => `<div class="q4-cntcell"><button type="button" class="q4-cnt" data-rb-rowact="1" title="이 상담 내역 수정">수정</button><button type="button" class="q4-add" data-rb-rowact="0" title="이 구직자의 전체 상담 종합 리포트">리포트 ›</button></div>`]], text: r => `${r.name} ${r.recentJob} ${(r.wishes || []).join(" ")} ${categoryOf(r.raw).join(" ")}`,
          title: r => `${e(r.name)} 님 상담 사전 리포트`, fields,
          actions: [{ label: "구직자 전체 상담 리포트", primary: true, run: r => viewAll(seekerIdOf(r)) }, { label: "이 상담 수정", run: r => editConsult(r) }] },
        { id: "surveys", label: "구직자 목록", rows: surveys, clickOpen: 4, note: "data/surveys.json + 이 브라우저에 저장한 설문(이름+연령대 기준 최신본)",
          dateOf: r => r.updatedAt,
          filters: [{ label: "연령대", get: r => r.ageGroup }, { label: "학력", get: r => r.education }, { label: "최근 직무", get: r => r.recentJob }, { label: "희망 직무", get: r => r.wishes },
            { label: "상담 카테고리", get: r => r.cats }, { label: "추천 1순위", get: r => r.top[0]?.name }, { label: "저장 위치", get: r => r._from === "local" ? "브라우저" : "파일", options: ["파일", "브라우저"] }],
          sorts: [{ label: "준비도 높은순", fn: (a, b) => b.readiness - a.readiness }, { label: "적합도 높은순", fn: (a, b) => (b.top[0]?.score || 0) - (a.top[0]?.score || 0) },
            { label: "최종 상담 최신순", fn: (a, b) => String(b.lastAt).localeCompare(String(a.lastAt)) }, { label: "상담 횟수 많은순", fn: (a, b) => b.consults - a.consults },
            { label: "경력 많은순", fn: (a, b) => b.years - a.years }, { label: "이름순", fn: (a, b) => String(a.name).localeCompare(String(b.name), "ko") }],
          bulkDelete: async rows => { for (const r of rows) await store.remove(r.surveyId); if (rows.some(r => r.surveyId === currentId)) currentId = ""; renderSaved(); },
          columns: [["구직자", r => `<a href="#" class="q4-name" data-rb-rowact="4" title="구직자 상세(변화 대시보드·상담 이력·정보 수정)">${e(r.name)}</a><span class="rb-sub">${e(r.ageGroup)} · ${e(r.education)}</span>`], ...base.slice(1), ["상담 카테고리", r => catChips(r.cats)], ["최종 상담일", r => r.lastAt ? R.fmt(r.lastAt) : `<span class="rb-sub">${r.consults ? "기록 없음" : "상담 전"}</span>`],
            ["상담 횟수", r => { const cs = consultsOf(r);
              return `<div class="q4-cntcell"><span class="q4-cntwrap"><button type="button" class="q4-cnt" data-rb-goto="history|0|${e(r.name)}">${r.consults}회 ›</button>
                <span class="q4-pop"><b>${e(r.name)} 님 상담 이력</b>${cs.length ? cs.slice(0, 8).map((h, i) => `<a href="#" data-rb-rowact="1" data-arg="${e(h.id)}"><em>${cs.length - i}회차</em>${R.fmt(h.at)}<span>${e(String(h.raw?.memo || "메모 없음").replace(/\n/g, " ").slice(0, 40))}</span><i>›</i></a>`).join("") + (cs.length > 8 ? `<small>외 ${cs.length - 8}건 — 횟수를 누르면 전체 보기</small>` : "") : `<small>아직 상담 기록이 없음</small>`}</span></span>
                <button type="button" class="q4-add" data-rb-rowact="0">＋ 상담 등록</button></div>`; }]],
          text: r => `${r.name} ${r.recentJob} ${(r.certs || []).join(" ")} ${(r.wishes || []).join(" ")}`, title: r => `${e(r.name)} 님 상담`,
          titleTools: () => `<button type="button" class="rb-trash" data-act="2" title="이 구직자 삭제" aria-label="이 구직자 삭제">${trashIco}</button>`,
          fields: r => [["상담 이력", consultsOf(r).length ? `<ul class="q4-hist">${consultsOf(r).map((h, i) => `<li><span><b>${consultsOf(r).length - i}회차</b> ${R.fmt(h.at)}<em>${catChips(categoryOf(h.raw))}${h.raw?.memo ? ` 📝 ${e(String(h.raw.memo).replace(/\n/g, " ").slice(0, 34))}${String(h.raw.memo).length > 34 ? "…" : ""}` : ""}</em></span><a href="#" data-act="1" data-arg="${e(h.id)}" title="이 회차 상담 상세(리포트)">›</a></li>`).join("")}</ul>` : `<span class="rb-sub">아직 상담 기록이 없음 — 아래 「＋ 상담 등록」으로 1회차 상담을 기록</span>`],
            ["최초 등록", R.fmt(r.createdAt)], ["최근 수정", R.fmt(r.updatedAt)]],
          actions: [{ label: "＋ 상담 등록", primary: true, run: r => startConsult(r.surveyId) }, { label: "상담 상세", hidden: true, run: (r, hid) => viewConsult(r.surveyId, hid) },
            { label: "삭제", hidden: true, stay: true, run: delSeeker }, { label: "상담 이력", run: r => home?.show("history", [0, r.name]) },
            { label: "구직자 상세", hidden: true, run: r => openSeeker(r.surveyId) }] }
      ]
    // 맞춤 상담 현황(대시보드): 주간·월간 단위 구직자·상담 현황
    tabs.push({ id: "dash", label: "📊 맞춤 상담 현황", custom: { render: () => dashHtml(), bind: (el, rerender) => {
      el.addEventListener("click", e => { const p = e.target.closest("[data-dp]")?.dataset.dp; if (p) { dashState.period = p; rerender(); } });
    } } });
    const byId = Object.fromEntries(tabs.map(t => [t.id, t]));
    home = R.mount({
      service: "q4", title: "", tabsFirst: true, numbered: true, noDetail: true,
      desc: () => `등록 구직자(설문) ${store.all().length}명 · 상담 리포트 이력은 이 브라우저에 저장 · 설문은 data/surveys.json`,
      cta: [],
      // 탭별 등록 버튼(목록 상단 우측): 구직자 목록 → 구직자 등록(새 설문) / 상담 목록 → 상담 등록(구직자 불러와 AI 분석 → 상담 1건 기록)
      tabCta: {
        surveys: [{ label: "＋ 구직자 등록", primary: true, run: () => { fill({}); currentId = ""; renderSaved(); setTitle("구직자 등록"); go(1); } }],
        history: [{ label: "＋ 상담 등록", primary: true, run: () => { setTitle("상담 등록"); go(1); renderSaved(); toast("위 '저장된 구직자'에서 구직자를 불러온 뒤 AI 분석을 실행하면 상담 1건이 기록됩니다"); } }]
      },
      tabs: [byId.surveys, byId.history, byId.dash]
    });
  }

  /* ---------- 리포트 렌더링 ---------- */
  function renderReport(r) {
    setTimeout(renderConsultPanel, 0);
    renderSummary(summaryId); summaryId = null;
    const p = r.profile;
    const today = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });
    $("#reportTitle").textContent = `${p.name || "구직자"} 님의 상담 사전 리포트`;
    $("#reportMeta").textContent = `${lastLabel ? `상담 ${lastLabel} · ` : `생성일 ${today} · `}유사 구직자 ${r.peerCount}명 비교${r.memoUse?.hits?.length ? ` · 상담 내역 반영 ${r.memoUse.hits.length}건(📝 표시)` : ""} · 샘플 데이터 기반`;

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
      ${$("#memoBox")?.value.trim() ? `<div class="concern-box memo-view"><b>실시간 상담 메모</b>${esc($("#memoBox").value.trim())}</div>` : ""}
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
    // 준비도: 지금 점수 + 직전 회차 대비 변화 + 회차별 흐름(상담하면서 함께 확인)
    const rx = seekerOf(consult?.id || currentId), rh = (() => {
      if (!rx) return null;
      const tr = readyTrend(rx), ed = consult?.editId && consultsOf(rowOf(rx)).find(h => h.id === consult.editId);
      const pts = (ed ? tr.pts.filter(p => p.at < ed.at) : tr.pts.filter(p => p.label !== "현재")).filter(p => !p.h || !consult?.saved || p.h.raw?.memo !== $("#cpMemo")?.value);
      return pts.length ? { pts, prev: pts[pts.length - 1], cur: ed ? `${tr.pts.find(p => p.h?.id === ed.id)?.label || "이번"}` : consult ? `${consult.n}회차` : "지금" } : null;
    })();
    const dv = (a, b) => { const v = a - b; return `<i class="rd ${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "▲" : v < 0 ? "▼" : "−"}${Math.abs(v) || ""}</i>`; };
    $("#readiness").innerHTML = `
      <div class="gauge" style="--v:${r.readiness.total}"><div><span><b>${r.readiness.total}</b><br><small>/ 100</small></span></div></div>
      <div class="ready-list">
        ${r.readiness.items.map((it, i) => `
          <div><span>${it.label}</span><div class="bar"><i data-w="${it.v}"></i></div><em>${it.v}${rh ? dv(it.v, rh.prev.items[i].v) : ""}</em></div>`).join("")}
      </div>
      ${rh ? `<div class="ready-hist"><div class="rh-head"><b>준비도 변화</b><span>직전(${esc(rh.prev.label)}) ${rh.prev.total}점 → ${esc(rh.cur)} ${r.readiness.total}점 ${dv(r.readiness.total, rh.prev.total)} · 최초 대비 ${dv(r.readiness.total, rh.pts[0].total)}</span></div>
        <ol>${rh.pts.map(p => `<li title="${esc(p.label)} ${Records.fmt(p.at)} · 추천 1순위 ${esc(p.top.name)}"><b>${p.total}</b><span>${esc(p.label)}</span></li>`).join("")}<li class="is-now"><b>${r.readiness.total}</b><span>${esc(rh.cur)}</span></li></ol></div>` : ""}`;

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
  bindSaved();
  // 예전(브라우저 전용) 보관분을 새 저장소로 옮긴 뒤 파일 목록 불러오기
  store.migrate("q4.surveys.v1", x => ({ id: `V${Math.random().toString(36).slice(2, 9).toUpperCase()}`, raw: x.raw, reports: x.reports || 1, createdAt: x.createdAt, updatedAt: x.updatedAt }));
  // 샘플 데이터 개편(한 달 운영 · 회차별 변화) 시 이 브라우저에 남은 예전 샘플 수정본·상담 기록은 정리(새로 등록한 구직자는 유지)
  const DATA_REV = "2026-12-03-month1";
  store.load().then(async () => {
    try {
      if (localStorage.getItem("q4.dataRev") !== DATA_REV) {
        const files = window.Q4_SURVEYS?.surveys || [], ids = new Set(files.map(x => x.id)), names = new Set(files.map(x => x.raw?.name));
        const loc = JSON.parse(localStorage.getItem("q4.surveys.v2") || "[]");
        localStorage.setItem("q4.surveys.v2", JSON.stringify(loc.filter(x => !ids.has(x.id))));
        const rec = JSON.parse(localStorage.getItem("records.q4.v1") || "[]");
        localStorage.setItem("records.q4.v1", JSON.stringify(rec.filter(r => !names.has(r.raw?.name || r.name))));
        localStorage.setItem("q4.dataRev", DATA_REV);
        await store.load();
      }
    } catch { /* 저장소 접근 불가: 그대로 진행 */ }
    renderSaved(); mountRecords();
  });
  // 파일 등록 모듈에서 사용하는 공개 API
  window.CounselApp = { fill, setMode, toast, analyze: () => form.requestSubmit() };
  if (typeof FileImport !== "undefined") FileImport.init();
})();
