/* =========================================================
   board.js - Q1 구인·구직 매칭 보드(첫 화면)
   · 탭: 구직자 / 구인 공고 / 매칭 현황
   · 구직자 상세 → 구인 공고 추천·매칭, 구인 상세 → 구직자 추천·매칭
   · 자동 매칭: 활성 구직자 × 진행 중 공고, 필수조건 충족 + 최소 적합도 이상 TOP N
   · 상태값: 구직자(구직중·상담중·매칭 진행·취업 완료·보류), 공고(진행중·마감 임박·상시·마감, D-day),
            매칭(추천·연락 완료·지원·면접·채용 확정·불발)
   · 매칭 기록 저장: data/matches.json(파일) + 브라우저(JsonStore)
   ========================================================= */
const Board = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const enc = (v) => esc(encodeURIComponent(v));
  const dec = (v) => decodeURIComponent(v || "");
  const SEEKER_ST = ["구직중", "상담중", "매칭 진행", "취업 완료", "보류"];
  const ACTIVE_SEEKER = ["구직중", "상담중", "매칭 진행"];
  const MATCH_ST = ["추천", "연락 완료", "지원", "면접", "채용 확정", "불발"];
  const JOB_ST = ["진행중", "마감 임박", "상시 채용", "마감 미기재"];
  const ST_CLS = { "구직중": "on", "상담중": "info", "매칭 진행": "hot", "취업 완료": "done", "보류": "off",
    "진행중": "on", "마감 임박": "hot", "상시 채용": "info", "마감 미기재": "warn", "마감": "off", "공고 종료": "off",
    "추천": "info", "연락 완료": "on", "지원": "on", "면접": "hot", "채용 확정": "done", "불발": "off" };
  const badge = (v) => `<span class="bd-badge ${ST_CLS[v] || ""}">${esc(v)}</span>`;
  const fmt = (d) => d ? new Date(d).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
  const fmtD = (d) => d ? new Date(d).toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "-";
  // 매칭 이력: 생성·상태 변경을 날짜와 함께 기록(matches.json에 함께 저장)
  const histOf = (m) => m.history?.length ? m.history : [{ at: m.createdAt, status: "추천", by: m.by }];
  const histLine = (m) => histOf(m).map(h => `<span class="bd-h" title="${esc(h.note || "")}"><em>${esc(fmt(h.at))}</em>${esc(h.status)}${h.by ? `(${esc(h.by)})` : ""}${h.note ? ` · ${esc(h.note)}` : ""}</span>`).join('<i class="bd-h-arrow">→</i>');

  let A = null;                                    // app.js가 넘겨주는 기능(공고·구직자·분석 화면 열기 등)
  const Store = JsonStore.create({ name: "matches", varName: "Q1_MATCHES", listKey: "matches", localKey: "q1.matches.v1", idPrefix: "M", title: "Q1 매칭 현황" });
  const st = { mview: "current", hk: "", hp: "", recQ: "", pg: { list: 1, rec: 1 }, tab: "jobs", q: "", status: "", f2: "", sort: 0, detail: null, showAll: false, focus: "" };

  /* ---------- 공고 상태 · D-day ---------- */
  const jobKey = (p) => `${p.company}|${p.title}`;           // 회차마다 id가 바뀔 수 있어 기업+공고명으로 식별
  const jobs = () => A.jobs();
  const jobBy = (key) => jobs().find(j => jobKey(j) === key);
  const daysLeft = (d) => { if (!d || d === "상시") return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + "T00:00:00") - t) / 86400000); };
  function jobState(j) {
    if (!j) return { label: "공고 종료", d: "목록에서 사라짐", n: -1 };
    if (j.deadline === "상시") return { label: "상시 채용", d: "상시", n: 9999 };
    const n = daysLeft(j.deadline);
    if (n === null) return { label: "마감 미기재", d: "원문 확인", n: 9998 };
    if (n < 0) return { label: "마감", d: `마감 ${-n}일 지남`, n };
    return { label: n <= 3 ? "마감 임박" : "진행중", d: n === 0 ? "D-DAY" : `D-${n}`, n };
  }
  const openJob = (j) => { const s = jobState(j).label; return s !== "마감" && s !== "공고 종료"; };

  /* ---------- 구직자 상태 · 매칭 ---------- */
  const seekers = () => SeekerStore.all();
  const seekerBy = (id) => seekers().find(s => s.id === id);
  const matches = () => Store.all();
  const live = (m) => m.status !== "불발";
  const mOfSeeker = (id) => matches().filter(m => m.seekerId === id);
  const mOfJob = (key) => matches().filter(m => m.jobKey === key);
  const findMatch = (sid, key) => matches().find(m => m.seekerId === sid && m.jobKey === key);
  const seekerState = (s) => s.status || (mOfSeeker(s.id).some(live) ? "매칭 진행" : "구직중");
  const noScore = (j) => ({ total: 0, grade: "-", blockers: ["희망 직무 미입력 · 점수 계산 불가"], pros: [], cons: [], posting: j });
  const minOf = (s) => s.match?.min ?? 65, topOf = (s) => s.match?.top ?? 5;

  // 구직자별 추천 계산(수정 시각·공고 수 기준 캐시)
  const cache = new Map();
  function recs(s) {
    const key = `${s.id}|${s.updatedAt}|${jobs().length}`;
    if (!cache.has(key)) cache.set(key, s.wish?.length ? Matcher.run(A.norm(s), jobs().filter(openJob)) : []);
    return cache.get(key);
  }
  const good = (s) => recs(s).filter(r => !r.blockers.length && r.total >= minOf(s));
  const scoreOf = (s, j) => recs(s).find(r => jobKey(r.posting) === jobKey(j)) || (s.wish?.length ? Matcher.run(A.norm(s), [j])[0] : null);
  // 이 공고에 맞는 구직자(역매칭)
  function fitSeekers(j, all) {
    return seekers().filter(s => s.wish?.length && (all || ACTIVE_SEEKER.includes(seekerState(s))))
      .map(s => ({ s, r: scoreOf(s, j) })).filter(x => x.r)
      .sort((a, b) => (a.r.blockers.length - b.r.blockers.length) || b.r.total - a.r.total);
  }
  const fitGood = (j) => fitSeekers(j).filter(x => !x.r.blockers.length && x.r.total >= minOf(x.s));

  /* ---------- 저장 ---------- */
  async function setSeekerStatus(s, v) { await SeekerStore.save({ ...s, status: v }); }
  async function addMatch(s, r, by) {
    const p = r.posting, key = jobKey(p);
    if (findMatch(s.id, key)) return false;
    const now = new Date().toISOString();
    await Store.save({ seekerId: s.id, jobKey: key, score: r.total, grade: r.grade, status: "추천", by, matchedAt: now, history: [{ at: now, status: "추천", by }],
      seeker: { name: s.name, ageGroup: s.ageGroup }, job: { company: p.company, title: p.title, url: p.url, deadline: p.deadline, jobType: p.jobType, region: p.region } });
    return true;
  }
  async function afterAdd(ids) {                   // 매칭이 생긴 구직자는 '매칭 진행'으로
    for (const id of ids) { const s = seekerBy(id); if (s && (!s.status || s.status === "구직중" || s.status === "상담중")) await setSeekerStatus(s, "매칭 진행"); }
  }
  async function setMatchStatus(m, v) {
    await Store.save({ ...m, status: v, history: [...histOf(m), { at: new Date().toISOString(), status: v, by: "담당자" }] });
    const s = seekerBy(m.seekerId);
    if (v === "채용 확정" && s && s.status !== "취업 완료") { await setSeekerStatus(s, "취업 완료"); A.toast(`'${s.name}' 상태를 취업 완료로 바꿨습니다`); }
  }

  /* ---------- 자동 매칭(= 현재 데이터 기준 재매칭) ----------
     · 매번 최신 공고·구직자 정보로 점수를 다시 계산
     · 새로 TOP N에 든 공고 → 신규 매칭(이전에 재매칭으로 제외됐던 건은 '추천'으로 복귀)
     · 아직 '추천' 단계인 자동 매칭이 TOP N에서 빠지거나 공고가 마감되면 → '불발'(재매칭 제외)로 이력 기록
     · 점수가 바뀐 매칭 → 점수 갱신 이력 기록 · 연락 완료 이후 단계는 사람이 진행 중이라 그대로 둠 */
  const stamp = () => new Date().toISOString();
  async function patch(m, data, note, status) {
    await Store.save({ ...m, ...data, ...(status ? { status } : {}), history: [...histOf(m), { at: stamp(), status: status || m.status, by: "재매칭", note }] });
  }
  async function reconcile(pairs, keep) {          // pairs: 현재 TOP 목록 [{s, r}], keep: 이 범위의 기존 매칭
    const c = { add: 0, back: 0, drop: 0, upd: 0, same: 0 }, touched = new Set();
    const topKeys = new Set(pairs.map(x => `${x.s.id}|${jobKey(x.r.posting)}`));
    for (const m of keep) {
      if (m.status !== "추천") continue;
      const j = jobBy(m.jobKey), s = seekerBy(m.seekerId);
      if (!j || !openJob(j)) { await patch(m, { reason: "재매칭" }, "공고 마감·종료로 제외", "불발"); c.drop++; continue; }
      if (!s) continue;
      const r = scoreOf(s, j);
      if (m.by === "자동" && !topKeys.has(`${m.seekerId}|${m.jobKey}`)) { await patch(m, { score: r?.total ?? m.score, grade: r?.grade ?? m.grade, reason: "재매칭" }, `현재 TOP ${topOf(s)} 밖·조건 변경(${r ? r.total + "점" : "점수 없음"})`, "불발"); c.drop++; continue; }
      if (r && r.total !== m.score) { await patch(m, { score: r.total, grade: r.grade }, `점수 갱신 ${m.score}→${r.total}`); c.upd++; } else c.same++;
    }
    for (const { s, r } of pairs) {
      const m = findMatch(s.id, jobKey(r.posting));
      if (!m) { await addMatch(s, r, "자동"); c.add++; touched.add(s.id); }
      else if (m.status === "불발" && m.reason === "재매칭") { await patch(m, { score: r.total, grade: r.grade, reason: "" }, "다시 TOP 진입", "추천"); c.back++; touched.add(s.id); }
    }
    await afterAdd(touched);
    return c;
  }
  async function autoMatch(scope = {}) {
    if (!jobs().length) return A.toast("채용공고 데이터가 없습니다 — ⟳ 지금 수집을 먼저 실행하세요");
    cache.clear();                                  // 바뀐 공고·구직자 정보로 처음부터 다시 계산
    let pairs, keep, who;
    if (scope.job) {
      pairs = fitGood(scope.job).slice(0, 5).map(x => ({ s: x.s, r: x.r }));
      keep = mOfJob(jobKey(scope.job)); who = "이 공고";
    } else {
      const all = scope.seeker ? [scope.seeker] : seekers();
      const list = all.filter(s => s.wish?.length && ACTIVE_SEEKER.includes(seekerState(s)));
      if (scope.seeker && !list.length) return A.toast(!scope.seeker.wish?.length ? "희망 직무가 없어 매칭할 수 없습니다 — 정보 수정에서 입력하세요" : `상태가 '${seekerState(scope.seeker)}'라 자동 매칭 대상이 아닙니다 — 상태를 구직중·상담중으로 바꾸면 매칭됩니다`);
      pairs = list.flatMap(s => good(s).slice(0, topOf(s)).map(r => ({ s, r })));
      const ids = new Set(list.map(s => s.id));
      keep = matches().filter(m => ids.has(m.seekerId)); who = scope.seeker ? "이 구직자" : `활성 구직자 ${list.length}명`;
    }
    const c = await reconcile(pairs, keep);
    const parts = [c.add && `신규 ${c.add}건`, c.back && `복귀 ${c.back}건`, c.upd && `점수 갱신 ${c.upd}건`, c.drop && `제외 ${c.drop}건`].filter(Boolean);
    A.toast(parts.length ? `재매칭 완료(${who}) · ${parts.join(" · ")}${c.same ? ` · 변동 없음 ${c.same}건` : ""}`
      : pairs.length ? `재매칭 완료(${who}) · 현재 데이터 기준 TOP 매칭 ${pairs.length}건이 이미 모두 반영돼 변동 없음`
      : `재매칭 완료(${who}) · 필수조건·최소 적합도를 충족하는 공고가 없음 — 상세의 '미충족·저점수 포함'으로 전체 순위 확인`);
    if (!scope.job && !scope.seeker && (c.add || c.back)) { st.detail = null; st.tab = "matches"; st.status = ""; st.sort = 0; st.pg.list = 1; }
    render();
  }

  /* ---------- 화면 ---------- */
  function show() { A.go("board"); render(); }
  function render() {
    const d = st.detail;
    $("#bdKpis").style.display = d ? "none" : "";
    document.body.classList.toggle("is-bd-detail", !!d);
    $("#bdTitle").textContent = !d ? "" : d.type === "s" ? "구직자 정보" : "구인 공고 정보";
    $("#bdTitle").hidden = !d;
    if (!d) renderKpis();
    A.parkReport();
    $("#bdMain").innerHTML = st.detail ? (st.detail.type === "s" ? seekerDetail() : jobDetail()) : listView();
    if (d?.type === "s") {
      const ok = A.report(seekerBy(d.id), st.msgJob || "");
      if (!ok) ["#bdWeightHost", "#bdCertHost", "#bdMsgHost"].forEach(h => { const el = $(h); if (el) el.innerHTML = `<div class="bd-empty sm">희망 직무가 없거나 매칭 설정(출처·마감 여유)에 맞는 공고가 없습니다. 「수정」에서 조건을 확인하세요.</div>`; });
      if (st.msgJob) { st.msgJob = ""; st.focus = st.focus || "outTabs"; }
    }
    if (!st.detail) renderTable();
    if (st.focus) {
      const fid = st.focus, el0 = document.getElementById(fid); st.focus = "";
      const el = fid === "outTabs" ? $("#bdMsgCard") : el0;
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("is-flash"); setTimeout(() => el.classList.remove("is-flash"), 1400); }
    }
    const meta = A.meta();
    if (d) { $("#bdMeta").textContent = d.type === "s" ? "① 구직자 정보 · ② 추천 공고 · ③ 매칭된 공고·이력 · ④ 연락 메시지" : "공고 정보 · 매칭된 구직자·이력 · 추천 구직자"; return; }
    $("#bdMeta").textContent = `※ 공고 수집 ${meta?.generatedAt ? fmt(meta.generatedAt) : "-"} · ${meta?.method || "GitHub Actions 주간 수집"} · 매칭 기록 ${matches().length}건(파일 ${Store.status().file} · 브라우저 ${Store.status().local})`;
  }

  function renderKpis() {
    const S = seekers(), J = jobs().filter(openJob), M = matches();
    const cnt = (list, f, v) => list.filter(x => f(x) === v).length;
    const noMatch = S.filter(s => ACTIVE_SEEKER.includes(seekerState(s)) && !mOfSeeker(s.id).some(live)).length;
    const ing = M.filter(m => ["연락 완료", "지원", "면접"].includes(m.status)).length;
    $("#bdKpis").innerHTML = `
      <button type="button" class="bd-kpi" data-kpi="jobs|"><span>진행 중 구인 공고</span><b>${J.length}<small>건</small></b>
        <em>마감 임박(3일) ${cnt(J, j => jobState(j).label, "마감 임박")} · 상시 ${cnt(J, j => jobState(j).label, "상시 채용")}</em></button>
      <button type="button" class="bd-kpi" data-kpi="seekers|"><span>등록 구직자</span><b>${S.length}<small>명</small></b>
        <em>구직중 ${cnt(S, seekerState, "구직중")} · 매칭 진행 ${cnt(S, seekerState, "매칭 진행")} · 취업 완료 ${cnt(S, seekerState, "취업 완료")}</em></button>
      <button type="button" class="bd-kpi" data-kpi="matches|"><span>매칭</span><b>${M.length}<small>건</small></b>
        <em>추천 ${cnt(M, m => m.status, "추천")} · 진행 ${ing} · 채용 확정 ${cnt(M, m => m.status, "채용 확정")}</em></button>
      <button type="button" class="bd-kpi ${noMatch ? "alert" : ""}" data-kpi="seekers|매칭 없음"><span>매칭 없는 활성 구직자</span><b>${noMatch}<small>명</small></b>
        <em>${noMatch ? "⚡ 자동 매칭 또는 상세에서 직접 매칭" : "모든 활성 구직자에 매칭 있음"}</em></button>`;
  }

  /* --- 매칭 이력(사건 단위): 신규 · 상태 변경 · 재매칭 제외 · 복귀 · 점수 갱신 --- */
  const H_KINDS = ["신규", "상태 변경", "점수 갱신", "재매칭 제외", "복귀"];
  const H_CLS = { "신규": "info", "상태 변경": "on", "점수 갱신": "warn", "재매칭 제외": "off", "복귀": "hot" };
  function events() {
    const out = [];
    for (const m of matches()) {
      const h = histOf(m);
      h.forEach((e, i) => {
        const kind = i === 0 ? "신규" : /^점수 갱신/.test(e.note || "") ? "점수 갱신" : e.note === "다시 TOP 진입" ? "복귀"
          : e.by === "재매칭" && e.status === "불발" ? "재매칭 제외" : "상태 변경";
        const prev = i ? h[i - 1].status : "";
        const change = kind === "신규" ? `${e.status} · ${m.score}점 ${m.grade}` : kind === "점수 갱신" ? e.note
          : `${prev} → ${e.status}${e.note ? ` · ${e.note}` : ""}`;
        const who = e.by === "수동" || e.by === "담당자" ? "담당자" : "자동";
        out.push({ at: e.at, kind, m, change, who });
      });
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }
  function eventRows() {
    const q = st.q.trim().toLowerCase(), days = Number(st.hp || 0), from = days ? Date.now() - days * 86400000 : 0;
    return events().filter(e => (!st.hk || e.kind === st.hk) && (!from || Date.parse(e.at) >= from)
      && (!q || `${e.m.seeker?.name} ${seekerBy(e.m.seekerId)?.name || ""} ${e.m.job?.company} ${e.m.job?.title} ${e.change}`.toLowerCase().includes(q)));
  }
  function exportEvents() {
    const rows = eventRows().map(e => ({ at: e.at, kind: e.kind, who: e.who, change: e.change, seekerId: e.m.seekerId, seeker: e.m.seeker?.name, company: e.m.job?.company, title: e.m.job?.title, matchId: e.m.id }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), events: rows }, null, 1)], { type: "application/json" }));
    a.download = `match-history-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(a.href);
  }

  /* --- 주간보고 프롬프트: 이번 주 매칭 데이터를 요약해 내부 주간보고서 작성 프롬프트로 만듦 --- */
  function weekRange(off) {                         // off 0 = 이번 주, -1 = 지난주 (월~일)
    const d = new Date(); d.setHours(0, 0, 0, 0); const dow = (d.getDay() + 6) % 7;
    const mon = new Date(d); mon.setDate(d.getDate() - dow + off * 7); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    const f = (x) => `${x.getFullYear()}.${String(x.getMonth() + 1).padStart(2, "0")}.${String(x.getDate()).padStart(2, "0")}`;
    return { from: mon.getTime(), to: sun.getTime() + 86400000, label: `${f(mon)}(월) ~ ${f(sun)}(일)` };
  }
  function weeklyPrompt() {
    const w = weekRange(st.rw || 0), inW = (t) => { const v = Date.parse(t); return v >= w.from && v < w.to; };
    const S = seekers(), J = jobs().filter(openJob), M = matches(), ev = events().filter(e => inW(e.at));
    const cnt = (list, f) => list.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
    const line = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "없음";
    const kinds = cnt(ev, e => e.kind), newM = ev.filter(e => e.kind === "신규");
    const hires = ev.filter(e => e.kind === "상태 변경" && /채용 확정/.test(e.change));
    const noMatch = S.filter(s => ACTIVE_SEEKER.includes(seekerState(s)) && !mOfSeeker(s.id).some(live));
    const byJob = cnt(newM, e => jobBy(e.m.jobKey)?.jobType || e.m.job?.jobType || "직무 미상");
    const soon = J.filter(j => jobState(j).label === "마감 임박");
    const meta = A.meta();
    const evLines = ev.slice(0, 40).map(e => `- ${fmtD(e.at)} | ${e.kind} | ${seekerBy(e.m.seekerId)?.name || e.m.seeker?.name} × ${e.m.job?.company} | ${e.change} | ${e.who}`).join("\n") || "- (해당 기간 매칭 기록 없음)";
    return `# 역할
너는 대전일자리경제진흥원 취업지원팀의 내부 주간보고서 작성을 돕는 담당자다.

# 작업
아래 [데이터]만 근거로 「구인·구직 매칭 주간보고서」를 작성해. 결재용 내부 보고 문서 형식으로, 개조식(~함, ~임)으로 쓴다.

# 보고서 구성
1. 보고 개요: 보고 기간, 작성 기준(데이터 기준 시각), 한 줄 요약
2. 주요 실적 표: 진행 중 구인 공고 · 등록 구직자 · 이번 주 신규 매칭 · 진행(연락·지원·면접) · 채용 확정 · 재매칭 제외 — 숫자는 [데이터] 그대로
3. 매칭 진행 현황: 직무별 신규 매칭 분포, 상태 변화(추천→연락→지원→면접→채용 확정) 흐름 설명
4. 이슈 및 조치 필요 사항: 매칭 없는 활성 구직자, 마감 임박 공고, 재매칭으로 제외된 매칭의 사유
5. 다음 주 계획: 위 이슈에 대한 후속 조치 3가지 이내(담당자가 확정할 항목은 [확인 필요]로 표시)
6. 붙임: 이번 주 매칭 이력 요약표(일시·구분·구직자·기업·변경 내용)

# 작성 규칙
- [데이터]에 없는 숫자·사실·기업 정보는 만들지 않는다. 비어 있으면 "해당 없음" 또는 [확인 필요]로 쓴다.
- 구직자는 비식별 표기(김OO)만 쓰고, 연락처·주민번호 등 개인정보는 넣지 않는다.
- 비율은 직접 계산하되 계산식을 괄호로 함께 적는다.
- 마지막에 '검증 체크리스트'(숫자 원본 대조, 마감 여부 확인, 개인정보 포함 여부) 3줄을 붙인다.
- 결과는 한글(HWPX)·워드에 붙여 넣기 쉬운 표·문단으로 출력한다.

# 데이터 (Q1 매칭 보드 · ${new Date().toLocaleString("ko-KR")} 기준)
- 보고 기간: ${w.label}
- 공고 데이터: ${meta?.generatedAt ? new Date(meta.generatedAt).toLocaleString("ko-KR") : "-"} 수집 · ${meta?.method || "-"}
- 진행 중 구인 공고: ${J.length}건 (마감 임박 3일 이내 ${soon.length}건: ${soon.slice(0, 8).map(j => `${j.company}(${jobState(j).d})`).join(", ") || "없음"})
- 등록 구직자: ${S.length}명 (상태: ${line(cnt(S, seekerState))})
- 누적 매칭: ${M.length}건 (현재 상태: ${line(cnt(M, m => m.status))})
- 이번 주 매칭 이력: ${ev.length}건 (구분: ${line(kinds)})
- 이번 주 신규 매칭: ${newM.length}건 (자동 ${newM.filter(e => e.who === "자동").length} · 담당자 직접 ${newM.filter(e => e.who === "담당자").length}) / 직무별: ${line(byJob)}
- 이번 주 채용 확정: ${hires.length}건${hires.length ? ` (${hires.map(e => `${seekerBy(e.m.seekerId)?.name || e.m.seeker?.name}×${e.m.job?.company}`).join(", ")})` : ""}
- 매칭 없는 활성 구직자: ${noMatch.length}명${noMatch.length ? ` (${noMatch.map(s => `${s.name}·희망 ${(s.wish || []).join("/") || "미입력"}`).join(", ")})` : ""}

## 이번 주 매칭 이력(최근 40건)
${evLines}`;
  }
  function reportView() {
    const text = weeklyPrompt();
    return `<div class="bd-report-p">
      <div class="bd-rp-head">
        <div><b>내부 주간보고서 작성 프롬프트</b><span>이번 주 매칭 데이터를 자동으로 요약해 넣음 · ChatGPT·Claude에 붙여 넣으면 주간보고서 초안이 만들어짐</span></div>
        <div class="bd-rp-tools">
          <select id="bdRW"><option value="0" ${!st.rw ? "selected" : ""}>이번 주</option><option value="-1" ${st.rw === -1 ? "selected" : ""}>지난주</option></select>
          <button type="button" class="out-copy" data-bd="copy-report"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>복사</button>
        </div>
      </div>
      <pre class="bd-rp-box" id="bdReportText">${esc(text)}</pre>
      <p class="bd-foot">${text.length.toLocaleString()}자 · 데이터는 이 브라우저의 매칭 기록 기준 · 보고서 숫자는 대시보드·매칭 이력과 다시 대조하세요</p>
    </div>`;
  }

  /* --- 목록 --- */
  const TAB = {
    jobs: { no: 1, label: "구인 공고", statuses: JOB_ST, f2: { label: "직무 전체", opts: () => [...new Set(jobs().map(j => j.jobType || "직무 미상"))] },
      sorts: ["마감 임박순", "적합 구직자 많은순", "매칭 많은순", "급여 높은순", "기업명순"] },
    seekers: { no: 2, label: "구직자", statuses: [...SEEKER_ST, "매칭 없음"], f2: { label: "희망 직무 전체", opts: () => JOB_TYPES.map(j => j.name) },
      sorts: ["최근 수정순", "추천 점수 높은순", "매칭 많은순", "이름순"] },
    matches: { no: 3, label: "매칭 현황", statuses: MATCH_ST, f2: { label: "방식 전체", opts: () => ["자동", "수동"] },
      sorts: ["최근 매칭순", "적합도 높은순", "마감 임박순"] }
  };
  function rowsOf(tab) {
    const q = st.q.trim().toLowerCase(), has = (t) => !q || String(t).toLowerCase().includes(q);
    if (tab === "seekers") {
      let r = seekers().filter(s => has(`${s.name} ${(s.wish || []).join(" ")} ${s.skills} ${(s.certs || []).join(" ")} ${s.region} ${s.memo}`))
        .filter(s => !st.f2 || (s.wish || []).includes(st.f2))
        .filter(s => !st.status || (st.status === "매칭 없음" ? ACTIVE_SEEKER.includes(seekerState(s)) && !mOfSeeker(s.id).some(live) : seekerState(s) === st.status));
      const best = (s) => good(s)[0]?.total || 0;
      const sorts = [(a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt), (a, b) => best(b) - best(a), (a, b) => mOfSeeker(b.id).length - mOfSeeker(a.id).length, (a, b) => String(a.name).localeCompare(String(b.name), "ko")];
      return r.sort(sorts[st.sort] || sorts[0]);
    }
    if (tab === "jobs") {
      let r = jobs().filter(openJob).filter(j => has(`${j.company} ${j.title} ${j.jobType} ${j.region} ${j.note}`))
        .filter(j => !st.f2 || (j.jobType || "직무 미상") === st.f2).filter(j => !st.status || jobState(j).label === st.status);
      const sorts = [(a, b) => jobState(a).n - jobState(b).n, (a, b) => fitGood(b).length - fitGood(a).length, (a, b) => mOfJob(jobKey(b)).length - mOfJob(jobKey(a)).length,
        (a, b) => (b.salary?.[1] || 0) - (a.salary?.[1] || 0), (a, b) => String(a.company).localeCompare(String(b.company), "ko")];
      return r.sort(sorts[st.sort] || sorts[0]);
    }
    let r = matches().filter(m => has(`${m.seeker?.name} ${m.job?.company} ${m.job?.title} ${m.status}`))
      .filter(m => !st.f2 || m.by === st.f2).filter(m => st.status ? m.status === st.status : live(m));   // 기본은 진행 중(불발 제외)
    const dl = (m) => jobState(jobBy(m.jobKey)).n;
    const sorts = [(a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt), (a, b) => b.score - a.score, (a, b) => dl(a) - dl(b)];
    return r.sort(sorts[st.sort] || sorts[0]);
  }
  function listView() {
    const T = TAB[st.tab];
    const base = { seekers: seekers(), jobs: jobs().filter(openJob), matches: matches() }[st.tab];
    const stOf = { seekers: seekerState, jobs: (j) => jobState(j).label, matches: (m) => m.status }[st.tab];
    const count = (v) => v === "매칭 없음" ? base.filter(s => ACTIVE_SEEKER.includes(seekerState(s)) && !mOfSeeker(s.id).some(live)).length : base.filter(x => stOf(x) === v).length;
    const tabs = `<div class="bd-tabs">${Object.entries(TAB).map(([k, t]) => `<button type="button" data-tab="${k}" class="${st.tab === k ? "is-on" : ""}">${t.label}(${{ seekers: seekers().length, jobs: jobs().filter(openJob).length, matches: matches().filter(live).length }[k]})</button>`).join("")}</div>`;
    const views = st.tab === "matches" ? `<div class="bd-views"><button type="button" data-mview="current" class="${st.mview === "current" ? "is-on" : ""}">현재 매칭</button><button type="button" data-mview="history" class="${st.mview === "history" ? "is-on" : ""}">매칭 이력 <b>${events().length}</b></button><button type="button" data-mview="report" class="${st.mview === "report" ? "is-on" : ""}">📝 주간보고 프롬프트</button></div>` : "";
    if (st.tab === "matches" && st.mview === "report") return `${tabs}${views}${reportView()}`;
    if (st.tab === "matches" && st.mview === "history") return `${tabs}${views}
      <div class="bd-cond">
        <input type="search" id="bdQ" placeholder="구직자·기업·공고·변경 내용 검색" value="${esc(st.q)}" />
        <select id="bdHK"><option value="">구분 전체</option>${H_KINDS.map(k => `<option ${k === st.hk ? "selected" : ""}>${k}</option>`).join("")}</select>
        <select id="bdHP"><option value="">기간 전체</option>${[["1", "오늘(24시간)"], ["7", "최근 7일"], ["30", "최근 30일"]].map(([v, l]) => `<option value="${v}" ${v === st.hp ? "selected" : ""}>${l}</option>`).join("")}</select>
        <button type="button" class="btn btn-ghost" data-bd="export-history">JSON 내보내기</button>
      </div>
      <div id="bdTable"></div>`;
    return `${tabs}${views}
      <div class="bd-cond">
        <input type="search" id="bdQ" placeholder="${{ seekers: "이름·직무·역량·자격 검색", jobs: "기업·공고·직무·지역 검색", matches: "구직자·기업·공고 검색" }[st.tab]}" value="${esc(st.q)}" />
        <select id="bdF2"><option value="">${T.f2.label}</option>${T.f2.opts().map(o => `<option ${o === st.f2 ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
        <select id="bdSort">${T.sorts.map((s, i) => `<option value="${i}" ${i === st.sort ? "selected" : ""}>${s}</option>`).join("")}</select>
        ${st.tab === "jobs" ? `<button type="button" class="btn bd-collect" data-bd="collect" title="고용24·Notion·웹에서 채용공고 데이터를 새로 불러옴"><span class="bd-collect-ic">⟳</span><span>지금 수집<small>공고 데이터 호출</small></span></button>` : ""}
        ${st.tab === "matches" ? `<button type="button" class="btn btn-ghost" data-bd="export">JSON 내보내기</button><button type="button" class="btn btn-primary" data-bd="auto" title="현재 공고·구직자 정보로 다시 계산해 신규·점수 갱신·제외까지 반영">⚡ 자동 매칭</button>` : ""}
        ${st.tab === "seekers" ? `<button type="button" class="btn btn-ghost" data-bd="export-seekers">JSON 내보내기</button><button type="button" class="btn btn-primary" data-bd="new">＋ 구직자 등록</button>` : ""}
      </div>
      <div class="bd-chips"><button type="button" data-st="" class="${!st.status ? "is-on" : ""}">${st.tab === "matches" ? "진행 중 전체" : "전체"} <b>${st.tab === "matches" ? base.filter(live).length : base.length}</b></button>${T.statuses.map(v => `<button type="button" data-st="${esc(v)}" class="${st.status === v ? "is-on" : ""}">${esc(v)} <b>${count(v)}</b></button>`).join("")}</div>
      <div id="bdTable"></div>`;
  }
  function renderTable() {
    const el = $("#bdTable"); if (!el) return;
    if (st.tab === "matches" && st.mview === "history") return renderHistory(el);
    const all = rowsOf(st.tab);
    st.pg.list = Pager.clamp(st.pg.list, all.length);
    const rows = Pager.slice(all, st.pg.list), base0 = Pager.offset(st.pg.list, all.length);
    const no = (i) => `<td class="num bd-no">${base0 + i + 1}</td>`;
    const mBtn = (list, open) => { const n = list.filter(live).length; return n ? `<button type="button" class="bd-n" data-open="${open}" data-focus="bdMatched">${n}건 ▸</button>` : `<span class="bd-zero">0</span>`; };
    let head, body;
    if (st.tab === "seekers") {
      head = ["번호", "이름", "희망 직무", "거주 · 경력", "상태", "매칭", "추천 가능 공고", "수정일"];
      body = rows.map((s, i) => { const g = good(s); return `<tr data-open="s:${enc(s.id)}">${no(i)}
        <td><b>${esc(s.name)}</b><span class="sub">${esc(s.ageGroup)} · ${esc(s.education)}</span></td>
        <td>${esc((s.wish || []).join(", ") || "미입력")}</td>
        <td>${esc(s.region)}<span class="sub">${esc(s.recentJob || "신입")} ${s.careerYears}년</span></td>
        <td>${badge(seekerState(s))}</td>
        <td>${mBtn(mOfSeeker(s.id), `s:${enc(s.id)}`)}</td>
        <td>${g.length ? `<b class="num">${g.length}건</b><span class="sub">최고 ${g[0].total}점 · ${esc(g[0].posting.company)}</span>` : `<span class="bd-zero">조건 충족 없음</span>`}</td>
        <td class="num">${fmt(s.updatedAt)}</td></tr>`; });
    } else if (st.tab === "jobs") {
      head = ["번호", "기업 · 공고", "직무 · 지역", "급여", "상태", "D-day", "매칭", "적합 구직자"];
      body = rows.map((j, i) => { const k = jobKey(j), js = jobState(j), f = fitGood(j); return `<tr data-open="j:${enc(k)}">${no(i)}
        <td><b>${esc(j.company)}</b><span class="sub">${esc(j.title)}</span></td>
        <td>${esc(j.jobType || "직무 미상")}<span class="sub">${esc(j.region || "-")}</span></td>
        <td>${esc(Matcher.won(j))}</td>
        <td>${badge(js.label)}</td>
        <td class="num ${js.label === "마감 임박" ? "hot" : ""}">${esc(js.d)}</td>
        <td>${mBtn(mOfJob(k), `j:${enc(k)}`)}</td>
        <td>${f.length ? `<b class="num">${f.length}명</b><span class="sub">최고 ${f[0].r.total}점 · ${esc(f[0].s.name)}</span>` : `<span class="bd-zero">없음</span>`}</td></tr>`; });
    } else {
      head = ["번호", "매칭일", "구직자", "구인 공고", "D-day", "적합도", "방식", "진행 상태", ""];
      body = rows.map((m, i) => { const j = jobBy(m.jobKey), js = jobState(j), s = seekerBy(m.seekerId); return `<tr data-open="s:${enc(m.seekerId)}" data-focus="bdMatched">${no(i)}
        <td class="num">${fmtD(m.matchedAt || m.createdAt)}</td>
        <td><a href="#" data-open="s:${enc(m.seekerId)}">${esc(s?.name || m.seeker?.name || "삭제된 구직자")}</a><span class="sub">${s ? badge(seekerState(s)) : ""}</span></td>
        <td><a href="#" data-open="j:${enc(m.jobKey)}">${esc(m.job?.company)}</a><span class="sub">${esc(m.job?.title)}</span></td>
        <td class="num">${badge(js.label)}<span class="sub">${esc(js.d)}</span></td>
        <td class="num"><b>${m.score}점</b> ${esc(m.grade)}</td>
        <td>${esc(m.by)}</td>
        <td>${statusSelect(m)}</td>
        <td><button type="button" class="bd-x" data-del="${esc(m.id)}" title="매칭 삭제">✕</button></td></tr>`; });
    }
    el.innerHTML = all.length ? `<div class="bd-tbl-wrap"><table class="bd-tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body.join("")}</tbody></table></div>
      ${Pager.nav(all.length, st.pg.list, "list")}
      <p class="bd-foot">행을 누르면 상세로 이동 · 「매칭 n건」을 누르면 매칭된 목록으로 바로 이동</p>`
      : `<div class="bd-empty">${st.tab === "matches" && !matches().length ? "아직 매칭이 없습니다. 상단 「⚡ 자동 매칭」을 누르거나 구직자·공고 상세에서 직접 매칭하세요." : "조건에 맞는 결과가 없습니다."}</div>`;
  }
  function renderHistory(el) {
    const all = eventRows();
    st.pg.list = Pager.clamp(st.pg.list, all.length);
    const rows = Pager.slice(all, st.pg.list), off = Pager.offset(st.pg.list, all.length);
    el.innerHTML = all.length ? `<div class="bd-tbl-wrap"><table class="bd-tbl"><thead><tr><th>번호</th><th>일시</th><th>구분</th><th>구직자</th><th>구인 공고</th><th>변경 내용</th><th>처리</th></tr></thead><tbody>${rows.map((e, i) => { const s = seekerBy(e.m.seekerId); return `<tr data-open="s:${enc(e.m.seekerId)}" data-focus="bdMatched">
      <td class="num bd-no">${off + i + 1}</td><td class="num">${esc(fmtD(e.at))}</td>
      <td><span class="bd-badge ${H_CLS[e.kind] || ""}">${esc(e.kind)}</span></td>
      <td><a href="#" data-open="s:${enc(e.m.seekerId)}">${esc(s?.name || e.m.seeker?.name || "삭제된 구직자")}</a></td>
      <td><a href="#" data-open="j:${enc(e.m.jobKey)}">${esc(e.m.job?.company)}</a><span class="sub">${esc(e.m.job?.title)}</span></td>
      <td class="why">${esc(e.change)}</td><td>${esc(e.who)}</td></tr>`; }).join("")}</tbody></table></div>
      ${Pager.nav(all.length, st.pg.list, "list")}
      <p class="bd-foot">매칭 생성·상태 변경·재매칭(제외·복귀·점수 갱신)을 시간순으로 모두 보여 줌 · 재매칭으로 '불발'이 된 매칭도 여기와 「현재 매칭 › 불발」에서 확인 · 삭제(✕)한 매칭은 기록하지 않음</p>`
      : `<div class="bd-empty">조건에 맞는 매칭 이력이 없습니다.</div>`;
  }
  const sortM = (list) => [...list].sort((a, b) => Date.parse(b.matchedAt || b.createdAt) - Date.parse(a.matchedAt || a.createdAt));
  const statusSelect = (m) => `<select class="bd-mst" data-mst="${esc(m.id)}">${MATCH_ST.map(v => `<option ${v === m.status ? "selected" : ""}>${v}</option>`).join("")}</select>`;
  const field = (k, v) => `<div class="bd-f"><span>${k}</span><div>${v}</div></div>`;

  /* --- 구직자 상세(Read · Update · Delete): 요약 → 추천 공고 → 매칭된 공고·이력 → 연락 메시지 --- */
  function seekerDetail() {
    const s = seekerBy(st.detail.id); if (!s) { st.detail = null; return listView(); }
    const mine = mOfSeeker(s.id), all = recs(s), rq = st.recQ.trim().toLowerCase(),
      full = rq ? all.filter(r => `${r.posting.company} ${r.posting.title} ${r.posting.jobType} ${r.posting.region}`.toLowerCase().includes(rq)) : st.showAll ? all : all.filter(r => !r.blockers.length && r.total >= minOf(s)), off = Pager.offset(st.pg.rec, full.length), list = Pager.slice(full, st.pg.rec);
    return `
      <div class="bd-dhead">
        <div class="bd-dtitle"><h3>${esc(s.name)} ${badge(seekerState(s))}</h3><p>${esc(s.ageGroup)} · ${esc(s.education)} · ${esc(s.region)} · 희망 ${esc((s.wish || []).join(" > ") || "미입력")}</p></div>
        <div class="bd-dact">
          <label>상태 <select data-sst="${esc(s.id)}">${SEEKER_ST.map(v => `<option ${v === seekerState(s) ? "selected" : ""}>${v}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-primary btn-mini" data-bd="auto-seeker" data-id="${esc(s.id)}" title="현재 공고로 다시 계산해 TOP N 신규·점수 갱신·제외">⚡ 자동 매칭</button>
          <button type="button" class="btn btn-ghost btn-mini" data-bd="edit" data-id="${esc(s.id)}">수정</button>
          <button type="button" class="btn btn-ghost btn-mini bd-danger" data-bd="del-seeker" data-id="${esc(s.id)}">삭제</button>
        </div>
      </div>
      <div class="bd-sgrid">
        <section class="bd-card"><h4>① 구직자 정보</h4>
          ${field("경력", `${esc(s.recentJob || "신입")} ${s.careerYears}년`)}${field("역량", esc(s.skills || "-"))}${field("자격", esc((s.certs || []).join(", ") || "-"))}
          ${field("희망 조건", `${s.salary ? `${s.salary}만원` : "급여 무관"} · ${esc(s.emp)} · ${s.shiftOk ? "교대 가능" : "주간"} · 통근 ${esc(s.commute)}`)}
          ${field("매칭 설정", `최소 ${minOf(s)}점 · TOP ${topOf(s)} · 우선순위 ${esc(s.priority)}`)}${field("메모", esc(s.memo || "-"))}
          ${field("등록 · 수정", `${fmt(s.createdAt)} · ${fmt(s.updatedAt)}`)}</section>
        <section class="bd-card"><h4>적용 가중치</h4><div id="bdWeightHost"></div></section>
        <section class="bd-card"><h4>상담 포인트 · 자격 취득 효과</h4><div id="bdCertHost"></div></section>
      </div>
      <section class="bd-card"><h4>② 추천 구인 공고 · 직접 매칭 <small>진행 중 공고 ${jobs().filter(openJob).length}건 비교 · ${rq ? `검색 결과(추천 여부와 무관)` : st.showAll ? "전체 순위(필수조건 미충족 포함)" : `필수조건 충족 · ${minOf(s)}점 이상`}</small>
          <label class="bd-tog"><input type="checkbox" data-bd="showAll" ${st.showAll ? "checked" : ""}/> 필수조건 미충족·저점수 포함</label></h4>
        <div class="bd-recq"><input type="search" id="bdRecQ" value="${esc(st.recQ)}" placeholder="직접 매칭할 공고 검색 — 기업·공고명·직무·지역 (추천 목록에 없는 공고도 검색됨)" /><span>검색 결과에서 「＋ 매칭」을 누르면 담당자 직접 매칭으로 기록됨</span></div>
        ${!s.wish?.length ? `<div class="bd-empty sm">희망 직무가 없어 매칭할 수 없습니다. 「정보 수정」에서 희망 직무를 입력하세요.</div>`
          : list.length ? `<table class="bd-tbl"><thead><tr><th>순위</th><th>적합도</th><th>기업 · 공고</th><th>직무 · 지역 · 급여</th><th>상태 · D-day</th><th>추천 근거 / 확인할 점</th><th>매칭</th></tr></thead><tbody>${list.map((r, i) => { const p = r.posting, k = jobKey(p), js = jobState(p), m = findMatch(s.id, k); return `<tr>
            <td class="num">${off + i + 1}</td><td class="num"><b class="score" style="--v:${r.total}">${r.total}</b> ${r.grade}</td>
            <td><a href="#" data-open="j:${enc(k)}"><b>${esc(p.company)}</b></a><span class="sub">${esc(p.title)}</span></td>
            <td>${esc(p.jobType || "직무 미상")}<span class="sub">${esc(p.region || "-")} · ${esc(Matcher.won(p))}</span></td>
            <td>${badge(js.label)}<span class="sub num">${esc(js.d)}</span></td>
            <td class="why">${r.blockers.length ? `<span class="warn">⚠ ${esc(r.blockers.join(" · "))}</span>` : esc(r.pros.slice(0, 2).join(" · ") || "-")}</td>
            <td>${m ? badge(m.status) : `<button type="button" class="btn btn-primary btn-mini" data-add="${enc(s.id)}|${enc(k)}">＋ 매칭</button>`}</td></tr>`; }).join("")}</tbody></table>${Pager.nav(full.length, st.pg.rec, "rec")}`
          : `<div class="bd-empty sm">${rq ? `'${esc(st.recQ)}'에 맞는 진행 중 공고가 없습니다.` : "조건을 충족하는 공고가 없습니다. 「필수조건 미충족·저점수 포함」을 켜거나 위 검색으로 직접 매칭하세요."}</div>`}
      </section>
      <section class="bd-card" id="bdMatchedWrap"><div id="bdMatched"><h4>③ 매칭된 구인 공고 · 매칭 이력 <b class="num">${mine.filter(live).length}건</b>${mine.length > mine.filter(live).length ? ` <small>불발 ${mine.length - mine.filter(live).length}건 포함 표시</small>` : ""}</h4>
          ${mine.length ? `<table class="bd-tbl mini"><thead><tr><th>매칭일 · 방식</th><th>공고</th><th>D-day</th><th>적합도</th><th>진행 상태 · 이력</th><th></th></tr></thead><tbody>${sortM(mine).map(m => { const j = jobBy(m.jobKey), js = jobState(j); return `<tr>
            <td class="num">${esc(fmtD(m.matchedAt || m.createdAt))}<span class="sub">${esc(m.by)} 매칭</span></td>
            <td><a href="#" data-open="j:${enc(m.jobKey)}"><b>${esc(m.job?.company)}</b></a><span class="sub">${esc(m.job?.title)}</span></td>
            <td class="num">${badge(js.label)}<span class="sub">${esc(js.d)}</span></td><td class="num"><b>${m.score}점</b> ${esc(m.grade)}</td><td>${statusSelect(m)}<span class="sub bd-hist">${histLine(m)}</span></td>
            <td class="nowrap"><button type="button" class="btn btn-ghost btn-mini" data-msg="${enc(s.id)}|${enc(m.jobKey)}" ${j ? "" : "disabled"}>📨 연락 메시지</button> <button type="button" class="bd-x" data-del="${esc(m.id)}" title="매칭 삭제">✕</button></td></tr>`; }).join("")}</tbody></table>`
            : `<div class="bd-empty sm">아직 매칭된 공고가 없습니다. 아래 추천 공고에서 「＋ 매칭」을 누르세요.</div>`}</div></section>
      <section class="bd-card" id="bdMsgCard"><h4>④ 연락 메시지 추천 <small>③의 「📨 연락 메시지」를 누르면 그 공고 기준으로 바뀜</small></h4><div id="bdMsgHost"></div></section>`;
  }

  /* --- 구인 상세: 구직자 매칭 --- */
  function jobDetail() {
    const j = jobBy(st.detail.key);
    const mine = mOfJob(st.detail.key);
    if (!j) {
      const snap = mine[0]?.job;
      return `<div class="bd-dhead"><div class="bd-dtitle"><h3>${esc(snap?.company || "공고")} ${badge("공고 종료")}</h3><p>${esc(snap?.title || "")} · 이번 수집 목록에 없는 공고(마감 또는 삭제)</p></div></div>
        <section class="bd-card" id="bdMatched"><h4>매칭된 구직자 <b class="num">${mine.length}건</b></h4>${matchedSeekers(mine, null)}</section>`;
    }
    const js = jobState(j), yr = (v) => v ? `${v[0]}~${v[1] >= 40 ? "" : v[1]}년` : "원문 확인";
    const rq = st.recQ.trim().toLowerCase();
    const fits = fitSeekers(j, st.showAll),
      full = rq ? seekers().filter(s => `${s.name} ${(s.wish || []).join(" ")} ${s.skills} ${(s.certs || []).join(" ")} ${s.region} ${s.recentJob} ${s.memo}`.toLowerCase().includes(rq))
          .map(s => ({ s, r: scoreOf(s, j) || noScore(j) })).sort((a, b) => b.r.total - a.r.total)
        : st.showAll ? fits : fits.filter(x => !x.r.blockers.length && x.r.total >= minOf(x.s)), off = Pager.offset(st.pg.rec, full.length), list = Pager.slice(full, st.pg.rec);
    return `
      <div class="bd-dhead">
        <div class="bd-dtitle"><h3>${esc(j.company)} ${badge(js.label)} <span class="bd-dday ${js.label === "마감 임박" ? "hot" : ""}">${esc(js.d)}</span></h3><p>${esc(j.title)}</p></div>
        <div class="bd-dact">
          <a class="btn btn-ghost btn-mini" href="${esc(j.url)}" target="_blank" rel="noopener">원문 공고 ↗</a>
        </div>
      </div>
      <div class="bd-dgrid">
        <section class="bd-card"><h4>공고 정보 <small>정보 완성도 ${j.completeness}%</small></h4>
          ${field("직무", esc(j.jobType || "원문 확인"))}${field("근무지", `${esc(j.region || "-")}${j.location ? ` (${esc(j.location)})` : ""}`)}${field("급여", esc(Matcher.won(j)))}
          ${field("경력 · 학력", `${yr(j.career)} · ${esc(j.edu || "원문 확인")}`)}${field("고용 · 근무", `${esc(j.emp || "원문 확인")} · ${esc(j.shift || "원문 확인")}`)}
          ${field("필수 · 우대 자격", `${esc(j.certsReq.join(", ") || "-")} / ${esc(j.certsPref.join(", ") || "-")}`)}
          ${field("나이 · 제한", `${j.age ? `만 ${j.age[0]}~${j.age[1]}세` : "-"}${j.restricted ? ` · ${esc(j.restricted)}` : ""}`)}
          ${field("마감", `${esc(j.deadline || "미기재")} · ${esc(js.d)}`)}${field("출처", `${esc(j.channel)} · ${esc(j.source)}`)}${field("비고", esc(j.note || "-"))}</section>
        <section class="bd-card" id="bdMatched"><h4>매칭된 구직자 · 매칭 이력 <b class="num">${mine.filter(live).length}명</b> <small>matches.json 저장</small></h4>${matchedSeekers(mine, j)}</section>
      </div>
      <section class="bd-card"><h4>추천 구직자 · 직접 매칭 <small>${rq ? "검색 결과(추천·상태와 무관)" : st.showAll ? "등록 구직자 전체 순위" : "활성 구직자 중 필수조건 충족 · 개인별 최소 적합도 이상"}</small>
          <label class="bd-tog"><input type="checkbox" data-bd="showAll" ${st.showAll ? "checked" : ""}/> 미충족·비활성 구직자 포함</label></h4>
        <div class="bd-recq"><input type="search" id="bdRecQ" value="${esc(st.recQ)}" placeholder="직접 매칭할 구직자 검색 — 이름·희망 직무·역량·자격·거주지 (추천 목록에 없는 구직자도 검색됨)" /><span>검색 결과에서 「＋ 매칭」을 누르면 담당자 직접 매칭으로 기록됨</span></div>
        ${list.length ? `<table class="bd-tbl"><thead><tr><th>순위</th><th>적합도</th><th>구직자</th><th>희망 직무 · 경력</th><th>상태</th><th>추천 근거 / 확인할 점</th><th>매칭</th></tr></thead><tbody>${list.map((x, i) => { const s = x.s, r = x.r, m = findMatch(s.id, jobKey(j)); return `<tr>
            <td class="num">${off + i + 1}</td><td class="num"><b class="score" style="--v:${r.total}">${r.total}</b> ${r.grade}</td>
            <td><a href="#" data-open="s:${enc(s.id)}"><b>${esc(s.name)}</b></a><span class="sub">${esc(s.ageGroup)} · ${esc(s.education)} · ${esc(s.region)}</span></td>
            <td>${esc((s.wish || []).join(", "))}<span class="sub">${esc(s.recentJob || "신입")} ${s.careerYears}년</span></td>
            <td>${badge(seekerState(s))}</td>
            <td class="why">${r.blockers.length ? `<span class="warn">⚠ ${esc(r.blockers.join(" · "))}</span>` : esc(r.pros.slice(0, 2).join(" · ") || "-")}</td>
            <td>${m ? badge(m.status) : `<button type="button" class="btn btn-primary btn-mini" data-add="${enc(s.id)}|${enc(jobKey(j))}">＋ 매칭</button>`}</td></tr>`; }).join("")}</tbody></table>${Pager.nav(full.length, st.pg.rec, "rec")}`
          : `<div class="bd-empty sm">${rq ? `'${esc(st.recQ)}'에 맞는 등록 구직자가 없습니다.` : "조건을 충족하는 구직자가 없습니다. 「미충족·비활성 구직자 포함」을 켜거나 위 검색으로 직접 매칭하세요."}</div>`}
      </section>`;
  }
  function matchedSeekers(mine, j) {
    if (!mine.length) return `<div class="bd-empty sm">아직 매칭된 구직자가 없습니다. 아래 추천 구직자에서 「＋ 매칭」을 누르세요.</div>`;
    return `<table class="bd-tbl mini"><thead><tr><th>매칭일 · 방식</th><th>구직자</th><th>적합도</th><th>진행 상태 · 이력</th><th></th></tr></thead><tbody>${sortM(mine).map(m => { const s = seekerBy(m.seekerId); return `<tr>
      <td class="num">${esc(fmtD(m.matchedAt || m.createdAt))}<span class="sub">${esc(m.by)} 매칭</span></td>
      <td><a href="#" data-open="s:${enc(m.seekerId)}"><b>${esc(s?.name || m.seeker?.name)}</b></a><span class="sub">${s ? badge(seekerState(s)) : "삭제된 구직자"}</span></td>
      <td class="num"><b>${m.score}점</b> ${esc(m.grade)}</td><td>${statusSelect(m)}<span class="sub bd-hist">${histLine(m)}</span></td>
      <td class="nowrap"><button type="button" class="btn btn-ghost btn-mini" data-msg="${enc(m.seekerId)}|${enc(m.jobKey)}" ${s && j ? "" : "disabled"}>📨 연락 메시지</button> <button type="button" class="bd-x" data-del="${esc(m.id)}" title="매칭 삭제">✕</button></td></tr>`; }).join("")}</tbody></table>`;
  }

  /* ---------- 이벤트 ---------- */
  function open(v, focus) {
    const [t, id] = v.split(":");
    st.detail = t === "s" ? { type: "s", id: dec(id) } : { type: "j", key: dec(id) };
    st.showAll = false; st.recQ = ""; st.pg.rec = 1; st.focus = focus || ""; render();
    if (!focus) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function bind() {
    const root = $("#view-board");
    root.addEventListener("click", async (e) => {
      const t = e.target;
      const pg = t.closest("[data-pg]")?.dataset.pg;
      if (pg) { const [k, n] = pg.split("|"); st.pg[k] = Number(n); render(); const box = k === "list" ? $("#bdMain") : t.closest(".bd-card"); box?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      const kpi = t.closest("[data-kpi]")?.dataset.kpi;
      if (kpi) { const [tab, s] = kpi.split("|"); st.detail = null; st.tab = tab; st.status = s; st.f2 = ""; st.sort = 0; st.q = ""; st.pg.list = 1; return render(); }
      const tab = t.closest(".bd-tabs [data-tab]")?.dataset.tab;
      if (tab) { st.tab = tab; st.mview = "current"; st.status = ""; st.f2 = ""; st.sort = 0; st.q = ""; st.pg.list = 1; return render(); }
      const mv = t.closest("[data-mview]")?.dataset.mview;
      if (mv) { st.mview = mv; st.q = ""; st.pg.list = 1; return render(); }
      const sv = t.closest("[data-st]"); if (sv) { st.status = sv.dataset.st; st.pg.list = 1; return render(); }
      const del = t.closest("[data-del]")?.dataset.del;
      if (del) { if (!confirm("이 매칭을 삭제할까요?")) return; await Store.remove(del); A.toast("매칭을 삭제했습니다"); return render(); }
      const add = t.closest("[data-add]")?.dataset.add;
      if (add) {
        const [sid, key] = add.split("|").map(dec), s = seekerBy(sid), j = jobBy(key), r = s && j && (scoreOf(s, j) || noScore(j));
        if (!r) return;
        if (r.blockers.length && !confirm(`필수조건 미충족(${r.blockers.join(", ")}) 공고입니다. 그래도 매칭할까요?`)) return;
        await addMatch(s, r, "수동"); await afterAdd([s.id]); A.toast(`'${s.name}' × ${j.company} 매칭 등록`); return render();
      }
      const msg = t.closest("[data-msg]")?.dataset.msg;
      if (msg) { const [sid, key] = msg.split("|").map(dec), s = seekerBy(sid), j = jobBy(key); if (!s || !j) return;
        st.msgJob = j.id;
        if (st.detail?.type !== "s" || st.detail.id !== sid) { st.detail = { type: "s", id: sid }; st.showAll = false; st.pg.rec = 1; }
        st.focus = "outTabs"; return render(); }
      const rp = t.closest("[data-report]");
      if (rp) return A.analyze(seekerBy(rp.dataset.id), "", rp.dataset.report);
      const bd = t.closest("[data-bd]")?.dataset.bd;
      if (bd && bd !== "showAll") {
        if (bd === "back") { st.detail = null; return render(); }
        if (bd === "auto") return autoMatch();
        if (bd === "auto-seeker") return autoMatch({ seeker: seekerBy(t.closest("[data-id]").dataset.id) });
        if (bd === "del-seeker") {
          const s = seekerBy(t.closest("[data-id]").dataset.id); if (!s) return;
          if (!confirm(`'${s.name}' 구직자 정보를 삭제할까요? 매칭 기록은 이력으로 남습니다.`)) return;
          await SeekerStore.remove(s.id); cache.clear(); st.detail = null; st.tab = "seekers"; A.toast("구직자를 삭제했습니다"); return render();
        }
        if (bd === "copy-report") { navigator.clipboard.writeText($("#bdReportText").textContent).then(() => A.toast("주간보고 프롬프트를 복사했습니다")); return; }
        if (bd === "export-history") { exportEvents(); return A.toast("매칭 이력 JSON을 내려받았습니다"); }
        if (bd === "export-seekers") { SeekerStore.exportJson(); return A.toast("seekers.json을 내려받았습니다 — data 폴더의 파일과 교체하세요"); }
        if (bd === "edit") return A.edit(seekerBy(t.closest("[data-id]").dataset.id));
        if (bd === "new") return A.create();
        if (bd === "collect") return A.collect();
        if (bd === "export") return Store.exportJson();
      }
      if (t.closest("select,input,label,.bd-x")) return;
      const op = t.closest("[data-open]");
      if (op) { e.preventDefault(); open(op.dataset.open, op.dataset.focus || op.closest("tr")?.dataset.focus || ""); }
    });
    root.addEventListener("change", async (e) => {
      const t = e.target;
      if (t.dataset.mst) { const m = matches().find(x => x.id === t.dataset.mst); if (m) { await setMatchStatus(m, t.value); A.toast(`매칭 상태: ${t.value}`); render(); } return; }
      if (t.dataset.sst) { const s = seekerBy(t.dataset.sst); if (s) { await setSeekerStatus(s, t.value); A.toast(`'${s.name}' 상태: ${t.value}`); render(); } return; }
      if (t.dataset.bd === "showAll") { st.showAll = t.checked; st.pg.rec = 1; return render(); }
      if (t.id === "bdRW") { st.rw = Number(t.value); return render(); }
      if (t.id === "bdHK") { st.hk = t.value; st.pg.list = 1; return renderTable(); }
      if (t.id === "bdHP") { st.hp = t.value; st.pg.list = 1; return renderTable(); }
      if (t.id === "bdF2") { st.f2 = t.value; st.pg.list = 1; return renderTable(); }
      if (t.id === "bdSort") { st.sort = Number(t.value); st.pg.list = 1; return renderTable(); }
    });
    let recT = null;
    root.addEventListener("input", (e) => {
      if (e.target.id === "bdQ") { st.q = e.target.value; st.pg.list = 1; renderTable(); }
      if (e.target.id === "bdRecQ") {
        st.recQ = e.target.value; st.pg.rec = 1; clearTimeout(recT);
        recT = setTimeout(() => { const y = window.scrollY; render(); window.scrollTo(0, y); const i = $("#bdRecQ"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
      }
    });
  }

  async function mount(api) {
    A = api; await Store.load(); bind();
    document.querySelector(".topbar")?.addEventListener("click", (e) => {    // 헤더의 작은 버튼(어느 화면에서나)
      const hd = e.target.closest("[data-hd]")?.dataset.hd; if (!hd) return;
      if (hd === "collect") return A.collect();
      if (hd === "auto") { if ($("#view-board").classList.contains("is-hidden")) { st.detail = null; A.go("board"); } return autoMatch(); }
    });
  }
  const refresh = () => { cache.clear(); if (!$("#view-board").classList.contains("is-hidden")) render(); };
  function openSeeker(id) { cache.clear(); st.detail = { type: "s", id }; st.showAll = false; st.pg.rec = 1; show(); window.scrollTo({ top: 0 }); }
  return { mount, show, render, refresh, openSeeker, store: Store };
})();
