/* =========================================================
   app.js - Q1 화면 제어 (입력 · 미리보기 · 매칭 결과 렌더링)
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const form = $("#seekerForm");
  const state = { wish: [], certs: new Set(), priority: "균형", results: [], seeker: null, tab: "sms" };
  const esc = (t) => String(t).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const colorOf = (v) => v >= 80 ? "var(--green)" : v >= 60 ? "var(--blue)" : v >= 40 ? "var(--amber)" : "var(--red)";

  /* ---------- 초기 렌더링 ---------- */
  function init() {
    $("#eduSelect").innerHTML = EDU_LEVELS.slice(1).map(e => `<option>${e}</option>`).join("");
    $("#regionSelect").innerHTML = REGIONS.map(r => `<option>${r.name}</option>`).join("");
    $("#recentJobSelect").innerHTML = `<option value="">없음(신입)</option>` + JOB_TYPES.map(j => `<option>${j.name}</option>`).join("");
    $("#prioritySeg").innerHTML = Object.keys(WEIGHTS).map(k => `<button type="button" data-v="${k}">${k}</button>`).join("");
    $("#presetButtons").innerHTML = PRESETS.map((p, i) => `<button type="button" data-i="${i}">${p.label}</button>`).join("");
    $("#dbCount").textContent = `${POSTINGS.length}건`;
    $("#dbPreview").innerHTML = POSTINGS.map(p => `
      <div class="db-item"><b>${esc(p.title)}</b><em>${p.jobType}</em>
      <span>${esc(p.company)} · ${p.region} · ${p.salary[0].toLocaleString()}~${p.salary[1].toLocaleString()}만원</span></div>`).join("");

    $("#presetButtons").addEventListener("click", e => { const i = e.target.dataset.i; if (i !== undefined) fill(PRESETS[i].data); });
    $("#prioritySeg").addEventListener("click", e => { if (e.target.dataset.v) { state.priority = e.target.dataset.v; renderSeg(); preview(); } });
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
    $("#btnReset").addEventListener("click", () => setTimeout(() => { state.wish = []; state.certs.clear(); state.priority = "균형"; renderTags(); renderSeg(); preview(); }, 0));
    $("#btnEdit").addEventListener("click", () => go(1));
    $("#hideBlocked").addEventListener("change", renderTop);
    $("#btnCsv").addEventListener("click", downloadCsv);
    $("#outTabs").addEventListener("click", e => { if (e.target.dataset.tab) { state.tab = e.target.dataset.tab; renderOut(); } });
    $("#btnCopy").addEventListener("click", () => navigator.clipboard.writeText($("#outBox").textContent).then(() => toast("복사했습니다")));

    renderTags(); renderSeg(); preview();
  }

  function renderTags() {
    $("#wishPicker").innerHTML = JOB_TYPES.map(j => {
      const i = state.wish.indexOf(j.name);
      return `<button type="button" data-v="${j.name}" class="${i >= 0 ? "is-on" : ""}">${i >= 0 ? `<span class="ord">${i + 1}</span>` : ""}${j.name}</button>`;
    }).join("");
    $("#certPicker").innerHTML = CERTS.map(c => `<button type="button" data-v="${c}" class="${state.certs.has(c) ? "is-on" : ""}">${c}</button>`).join("");
  }
  function renderSeg() {
    [...$("#prioritySeg").children].forEach(b => b.classList.toggle("is-on", b.dataset.v === state.priority));
  }

  /* ---------- 폼 → 구직자 객체 ---------- */
  function readSeeker() {
    const fd = new FormData(form);
    return {
      name: fd.get("name") || "", ageGroup: fd.get("ageGroup"), education: fd.get("education"),
      region: fd.get("region"), commute: fd.get("commute"), careerYears: Number(fd.get("careerYears")) || 0,
      recentJob: fd.get("recentJob"), skills: fd.get("skills") || "", salary: Number(fd.get("salary")) || 0,
      emp: fd.get("emp"), shiftOk: fd.get("shiftOk") === "on",
      wish: [...state.wish], certs: [...state.certs], priority: state.priority
    };
  }

  function fill(d) {
    ["name", "ageGroup", "education", "region", "commute", "careerYears", "recentJob", "skills", "salary", "emp"].forEach(k => { form.elements[k].value = d[k]; });
    form.elements.shiftOk.checked = d.shiftOk;
    state.wish = [...d.wish]; state.certs = new Set(d.certs); state.priority = d.priority;
    renderTags(); renderSeg(); preview();
    toast(`샘플 구직자 '${d.name}'을 불러왔습니다`);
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
      row("희망 조건", `${s.salary.toLocaleString()}만원 · ${s.emp} · ${s.shiftOk ? "교대 가능" : "주간만"}`),
      row("우선순위", `<span class="chip chip-violet">${s.priority}</span>`)
    ].join("")}</dl>`;
  }

  function preview() {
    const s = readSeeker();
    $("#profilePreview").innerHTML = profileHtml(s);
    const checks = [s.name, s.wish.length, s.recentJob || s.careerYears === 0, s.skills, s.certs.length, s.salary];
    $("#fillRate").textContent = `입력 ${Math.round(checks.filter(Boolean).length / checks.length * 100)}%`;
  }

  /* ---------- 실행 ---------- */
  function onSubmit(e) {
    e.preventDefault();
    const s = readSeeker();
    if (!s.wish.length) return toast("희망 직무를 1개 이상 선택하세요");
    state.seeker = s;
    state.results = Matcher.run(s);
    go(2);
    const items = [...document.querySelectorAll("#loadingSteps li")];
    items.forEach(li => li.className = "");
    items.forEach((li, i) => {
      setTimeout(() => { li.classList.add("is-run"); }, i * 420);
      setTimeout(() => { li.classList.replace("is-run", "is-ok"); }, i * 420 + 380);
    });
    setTimeout(() => { renderResult(); go(3); }, items.length * 420 + 300);
  }

  function go(step) {
    $("#view-input").classList.toggle("is-hidden", step !== 1);
    $("#view-loading").classList.toggle("is-hidden", step !== 2);
    $("#view-result").classList.toggle("is-hidden", step !== 3);
    document.querySelectorAll(".step").forEach(el => {
      const n = Number(el.dataset.step);
      el.classList.toggle("is-active", n === step);
      el.classList.toggle("is-done", n < step);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 결과 렌더링 ---------- */
  function renderResult() {
    const s = state.seeker, r = state.results;
    $("#seekerSummary").innerHTML = profileHtml(s);
    $("#priorityChip").textContent = s.priority;
    const w = WEIGHTS[s.priority];
    $("#weightBars").innerHTML = Object.keys(w).map(k => `<div class="wb">${FACTOR_LABELS[k]}<i><s style="width:${w[k] / 40 * 100}%"></s></i><em>${w[k]}%</em></div>`).join("");

    const ok = r.filter(x => !x.blockers.length);
    const sa = r.filter(x => x.grade === "S" || x.grade === "A");
    $("#kpis").innerHTML = `
      <div class="kpi"><span>비교한 채용공고</span><b>${r.length}건</b><small>필수조건·6개 요인 자동 비교</small></div>
      <div class="kpi up"><span>필수조건 충족</span><b>${ok.length}건</b><small>자격·학력·교대·통근 기준</small></div>
      <div class="kpi"><span>S·A 등급 추천</span><b>${sa.length}건</b><small>종합 75점 이상</small></div>
      <div class="kpi"><span>1순위 적합도</span><b>${r[0].total}점</b><small>${esc(r[0].posting.company)}</small></div>`;

    const opp = Matcher.certOpportunities(s, r);
    $("#certOpp").innerHTML = opp.length ? opp.map(o => `
      <div class="co-item"><b>＋ ${o.cert} 취득 시</b><ul>${o.gains.slice(0, 3).map(g => `<li>${esc(g.title)} <strong>${g.before}→${g.after}점</strong></li>`).join("")}</ul></div>`).join("")
      : `<p class="co-empty">추가 자격으로 크게 달라지는 공고가 없습니다. 현재 조건으로 지원을 권장합니다.</p>`;

    renderTop(); renderTable(); renderOut();
  }

  function renderTop() {
    const hide = $("#hideBlocked").checked;
    const list = state.results.filter(x => !hide || !x.blockers.length).slice(0, 5);
    $("#topCards").innerHTML = list.map((x, i) => {
      const p = x.posting, f = x.factors;
      return `<article class="tc ${x.blockers.length ? "is-blocked" : ""}">
        <div class="tc-rank"><b>${i + 1}</b><span>순위</span></div>
        <div class="tc-main">
          <div class="tc-co">${esc(p.company)} · ${p.size}</div>
          <h3>${esc(p.title)}</h3>
          <div class="tc-meta">
            <span class="chip">${p.jobType}</span><span class="chip chip-gray">${p.region}</span>
            <span class="chip chip-gray">${p.salary[0].toLocaleString()}~${p.salary[1].toLocaleString()}만원</span>
            <span class="chip chip-gray">${p.emp} · ${p.shift}</span><span class="chip chip-amber">마감 ${p.deadline}</span>
          </div>
          <div class="tc-reason">
            <div class="pros"><h4>추천 근거</h4><ul>${x.pros.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join("") || "<li>뚜렷한 강점 없음 · 유사 직무 참고용</li>"}</ul></div>
            <div class="cons"><h4>확인·보완 필요</h4><ul>${x.cons.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join("") || "<li>특이사항 없음</li>"}</ul></div>
          </div>
          ${x.blockers.length ? `<div class="tc-block">⚠ ${x.blockers.join(" · ")}</div>` : ""}
        </div>
        <div class="tc-score">
          <div class="tc-total"><b>${x.total}<small style="font-size:15px">점</small></b><span class="grade grade-${x.grade}">${x.grade}</span></div>
          ${Object.keys(FACTOR_LABELS).map(k => `<div class="fbar">${FACTOR_LABELS[k]}<i><s style="width:${f[k].score}%;background:${colorOf(f[k].score)}"></s></i><em>${f[k].score}</em></div>`).join("")}
        </div>
      </article>`;
    }).join("") || `<p class="co-empty">조건을 충족하는 공고가 없습니다.</p>`;
  }

  function renderTable() {
    const head = `<thead><tr><th>순위</th><th>기업 · 공고</th><th>직무</th><th>지역</th><th>연봉(만원)</th><th>종합</th><th>등급</th><th>필수조건</th></tr></thead>`;
    const body = state.results.map((x, i) => `<tr>
      <td>${i + 1}</td><td><b>${esc(x.posting.company)}</b><br><span style="color:var(--sub);font-size:13px">${esc(x.posting.title)}</span></td>
      <td>${x.posting.jobType}</td><td>${x.posting.region}</td>
      <td class="num">${x.posting.salary[0].toLocaleString()}~${x.posting.salary[1].toLocaleString()}</td>
      <td><span class="mini-bar"><s style="width:${x.total}%"></s></span><b>${x.total}</b></td>
      <td><span class="grade grade-${x.grade}" style="width:26px;height:26px;font-size:13px">${x.grade}</span></td>
      <td>${x.blockers.length ? `<span class="chip chip-red">${esc(x.blockers[0])}</span>` : `<span class="chip chip-green">충족</span>`}</td></tr>`).join("");
    $("#rankTable").innerHTML = head + `<tbody>${body}</tbody>`;
  }

  /* ---------- 안내 문자 · 프롬프트 ---------- */
  function renderOut() {
    [...$("#outTabs").children].forEach(b => b.classList.toggle("is-on", b.dataset.tab === state.tab));
    const s = state.seeker; if (!s) return;
    const top = state.results.filter(x => !x.blockers.length).slice(0, 3);
    if (state.tab === "sms") {
      $("#outBox").textContent =
`[대전일자리경제진흥원] ${s.name}님, 상담 시 말씀하신 조건(${s.wish.join("·")} / ${s.region} / 희망 ${s.salary.toLocaleString()}만원)으로 채용공고를 비교해 적합도가 높은 공고를 안내드립니다.

${top.map((x, i) => `${i + 1}. ${x.posting.company} - ${x.posting.title}
   · ${x.posting.region} / 연봉 ${x.posting.salary[0].toLocaleString()}~${x.posting.salary[1].toLocaleString()}만원 / 마감 ${x.posting.deadline}
   · 추천 이유: ${x.pros.slice(0, 2).join(", ")}`).join("\n")}

지원서 작성이나 면접 준비가 필요하시면 담당 상담사에게 편하게 연락 주세요.`;
    } else {
      $("#outBox").textContent =
`# 역할
너는 대전일자리경제진흥원 취업알선 담당자를 돕는 채용 매칭 분석가야.

# 입력
- 구직자 정보: 희망직무 ${s.wish.join(" > ")}, 최근직무 ${s.recentJob || "없음"} ${s.careerYears}년, 학력 ${s.education}, 거주 ${s.region}(통근 ${s.commute}), 자격 ${s.certs.join(", ") || "없음"}, 역량 ${s.skills || "-"}, 희망연봉 ${s.salary}만원, ${s.emp}, 교대${s.shiftOk ? "가능" : "불가"}
- 채용공고: 첨부한 엑셀(기업명, 공고명, 직무, 지역, 연봉, 요구경력, 학력, 필수자격, 우대자격, 고용형태, 교대여부)

# 작업
1. 필수조건(필수자격·학력·교대·통근범위) 미충족 공고를 먼저 표시해.
2. 직무 ${WEIGHTS[s.priority].job}%, 경력 ${WEIGHTS[s.priority].career}%, 자격 ${WEIGHTS[s.priority].cert}%, 급여 ${WEIGHTS[s.priority].salary}%, 통근 ${WEIGHTS[s.priority].commute}%, 근무조건 ${WEIGHTS[s.priority].cond}% 가중치로 100점 만점 점수를 계산해.
3. 상위 5개 공고를 표로 정리하고 공고별 '추천 근거 2개'와 '확인·보완 필요 사항 1개'를 써.
4. 자격증 1개를 추가로 취득하면 순위가 크게 오르는 공고가 있으면 알려 줘.

# 출력 규칙
- 점수 계산 근거를 함께 표시하고, 공고에 없는 정보는 추측하지 말고 '확인 필요'로 표시해.
- 구직자 실명·연락처는 사용하지 않아.`;
    }
  }

  function downloadCsv() {
    const rows = [["순위", "기업", "공고", "직무", "지역", "연봉최소", "연봉최대", "종합점수", "등급", ...Object.values(FACTOR_LABELS), "필수조건", "추천근거", "보완사항"]];
    state.results.forEach((x, i) => rows.push([i + 1, x.posting.company, x.posting.title, x.posting.jobType, x.posting.region, x.posting.salary[0], x.posting.salary[1], x.total, x.grade,
      ...Object.keys(FACTOR_LABELS).map(k => x.factors[k].score), x.blockers.join(" / ") || "충족", x.pros.join(" / "), x.cons.join(" / ")]));
    const csv = "﻿" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `매칭결과_${state.seeker.name || "구직자"}.csv`; a.click();
  }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("is-on");
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("is-on"), 1800);
  }

  init();
})();
