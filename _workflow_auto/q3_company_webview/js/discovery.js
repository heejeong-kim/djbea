/* =========================================================
   discovery.js - Q3 첫 화면: 발굴 기업 목록 · 발굴 관리
   - 기업 목록: data/companies.js(실제 크롤링 대상만, 처음 수집된 날을 '첫 발굴일'로 표시)
   - 발굴 관리(담당자 체크·메모): 이 브라우저(localStorage)에 저장 + JSON 내보내기
     → 내보낸 파일을 data/discovery.json으로 올리면 다음 수집 때 discovery.js로 반영(모든 PC 공유)
   - 발굴 현황(전체 = 발굴완료 + 대기중): 목록에서 선택 → 「발굴완료로 변경」/「대기중으로 변경」 버튼으로 처리
   - 새로 수집된 기업은 '첫 발굴일'로 구분(별도 신규 구분은 두지 않음)
   ========================================================= */
const Discovery = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const arr = (v) => Array.isArray(v) ? v : String(v || "").split(/[|,]/).map(s => s.trim()).filter(Boolean);
  const LS = "q3.discovery.v1", ME = "q3.manager";
  const SIZE = 30;
  const TABS = [["all", "전체"], ["done", "발굴완료"], ["wait", "대기중"], ["report", "내부 보고"]];   // 전체 = 발굴완료 + 대기중 · 내부 보고 = 대시보드·추이·보고 문구
  const st = { score: "", msg: "sms", rp: 0, picked: new Set(), tab: "all", q: "", region: "", field: "", type: "", src: "", sort: "new", page: 1, sel: null };
  let opts = {};

  /* ---------- 저장소 ---------- */
  const normName = (s) => String(s || "").replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|\(사\)|사단법인|\(재\)|재단법인|\(합\)|합자회사/g, "")
    .replace(/[\s·\-_()[\]]/g, "").toLowerCase();
  const keyOf = (r) => r.key || normName(r["기업명"]);
  function local() { try { return JSON.parse(localStorage.getItem(LS) || "{}"); } catch { return {}; } }
  function saveLocal(m) { try { localStorage.setItem(LS, JSON.stringify(m)); } catch { /* 저장 불가 */ } }
  const base = () => (window.Q3_DISCOVERY && window.Q3_DISCOVERY.items) || {};
  const mgOf = (k) => ({ ...(base()[k] || {}), ...(local()[k] || {}) });
  function setMg(k, patch) { const m = local(); m[k] = { ...mgOf(k), ...patch, updatedAt: new Date().toISOString() }; saveLocal(m); }
  const me = () => { try { return localStorage.getItem(ME) || ""; } catch { return ""; } };
  const setMe = (v) => { try { localStorage.setItem(ME, v); } catch { /* */ } };

  const rows = () => (window.Q3_DATA?.rows || []);
  // 우선 접촉 지수(scorer.js) — 기업별 점수·등급을 목록·대시보드에 바로 표시
  let SC = {};
  async function loadScores() {
    try { const d = await NotionSource.load(); SC = {}; Scorer.run(d.companies).forEach((x, i) => { SC[normName(x.company.name)] = { total: x.total, grade: x.grade, rank: i + 1 }; }); }
    catch { SC = {}; }
  }
  const scOf = (r) => SC[keyOf(r)] || SC[normName(r["기업명"])] || null;
  const GO = { S: 3, A: 2, B: 1, C: 0 };
  // 발굴 현황 = 발굴완료 / 대기중(해제 포함)
  const groupOf = (r) => mgOf(keyOf(r)).done ? "done" : "wait";      // 발굴 현황
  const inTab = (r, tab) => tab === "all" || groupOf(r) === tab;
  const STATUS = { done: ["발굴완료", "chip-green"], wait: ["대기중", "chip-gray"] };
  const fmtD = (iso) => { if (!iso) return "-"; const d = new Date(iso); return isNaN(d) ? iso : `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const dday = (s) => { if (!s) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(s + "T00:00:00") - t) / 86400000); };
  const ddText = (s) => { const d = dday(s); return d == null ? "미기재" : d < 0 ? "마감" : d === 0 ? "오늘" : `D-${d}`; };

  function filtered(tab = st.tab) {
    const q = st.q.toLowerCase();
    let list = rows().filter(r => inTab(r, tab) &&
      (!st.region || r["지역"] === st.region) && (!st.field || arr(r["채용분야"]).includes(st.field)) &&
      (!st.type || r["기업유형"] === st.type) && (!st.score || (scOf(r)?.total ?? -1) >= Number(st.score)) && (!st.src || arr(r["수집처"]).includes(st.src)) &&
      (!q || `${r["기업명"]} ${r["소재지"]} ${arr(r["채용분야"]).join(" ")} ${mgOf(keyOf(r)).memo || ""} ${mgOf(keyOf(r)).owner || ""}`.toLowerCase().includes(q)));
    const S = {
      new: (a, b) => String(b["첫 발굴일"] || "").localeCompare(String(a["첫 발굴일"] || "")) || (b["진행공고수"] || 0) - (a["진행공고수"] || 0),
      first: (a, b) => String(b["첫 발굴일"] || "").localeCompare(String(a["첫 발굴일"] || "")),
      deadline: (a, b) => String(a["가장 빠른 마감일"] || "9").localeCompare(String(b["가장 빠른 마감일"] || "9")),
      posts: (a, b) => (b["진행공고수"] || 0) - (a["진행공고수"] || 0),
      name: (a, b) => String(a["기업명"]).localeCompare(String(b["기업명"]), "ko"),
      score: (a, b) => (scOf(b)?.total ?? -1) - (scOf(a)?.total ?? -1)
    };
    return list.sort(S[st.sort] || S.new);
  }

  /* ---------- 목록 ---------- */
  function render() {
    const D = window.Q3_DATA || {}, all = rows();
    const cnt = { all: all.length, done: 0, new: 0, wait: 0 };
    all.forEach(r => { cnt[groupOf(r)]++; });
    const gone = all.filter(r => r["공고상태"] && r["공고상태"] !== "진행").length;
    $("#dvMeta").textContent = `※ 기업 ${all.length}개사 (${(D.source || "대전일자리정보망").replace(/ 구인정보$/, "")} 크롤링${gone ? ` · 이번 수집에서 공고 없음 ${gone}` : ""}) · 채용공고 ${D.postingCount ?? (D.postings || []).length}건 · 최근 기업 수집 ${fmtD(D.fetchedAt)} · 전체 = 발굴완료 + 대기중`;
    const kpi = (k, label, sub, cls = "") => `<button type="button" class="kpi dv-kpi ${cls} ${st.tab === k ? "is-on" : ""}" data-dv-tab="${k}"><span>${label}</span><b>${cnt[k]}<small>개사</small></b><small>${sub}</small></button>`;
    $("#dvKpis").innerHTML = kpi("all", "총 기업", "수집·등록된 전체 기업") +
      kpi("done", "발굴완료", `담당자 체크 · 전체의 ${cnt.all ? Math.round(cnt.done / cnt.all * 100) : 0}%`, "up") +
      kpi("wait", "대기중", "아직 발굴완료 처리 전(해제 포함)") +
      `<button type="button" class="kpi dv-kpi dv-kpi-score" data-dv="analyze-all" title="우선 접촉기업 순위(우선 접촉 지수 분석) 바로 보기"><span>우선 접촉기업 <em class="dv-kpi-go">바로 보기 →</em></span><b>${all.filter(r => groupOf(r) === "wait" && GO[scOf(r)?.grade] >= 2).length}<small>개사</small></b><small>대기중 중 우선 접촉 지수 S·A(65점 이상)</small></button>`;
    $("#dvTabs").innerHTML = TABS.map(([k, l]) => `<button type="button" data-dv-tab="${k}" class="${st.tab === k ? "is-on" : ""} ${k === "report" ? "dv-tab-report" : ""}">${k === "report" ? `📊 ${l}` : `${l}(${cnt[k]})`}</button>`).join("");
    const isRp = st.tab === "report";
    ["#dvCond", "#dvListbar", "#dvTableWrap", "#dvPager"].forEach(id => $(id).classList.toggle("is-hidden", isRp));
    $("#dvReport").classList.toggle("is-hidden", !isRp);
    if (isRp) return renderReport();
    const list = filtered(), pages = Math.max(1, Math.ceil(list.length / SIZE));
    st.page = Math.min(Math.max(1, st.page), pages);
    const off = (st.page - 1) * SIZE, view = list.slice(off, off + SIZE);
    st.view = view.map(keyOf);
    $("#dvCount").textContent = `조회 ${list.length}개사`;
    const allPicked = view.length > 0 && view.every(r => st.picked.has(keyOf(r))), noAll = st.tab === "all";
    renderBulk();
    $("#dvTable").innerHTML = `<thead><tr><th class="dv-ck"><label title="${noAll ? "전체 탭에서는 전체 선택을 쓸 수 없음 — 발굴완료·대기중 탭에서 사용" : "이 페이지 기업 모두 선택"}"><input type="checkbox" data-dv-all ${allPicked && !noAll ? "checked" : ""} ${noAll ? "disabled" : ""} /><span>전체</span></label></th><th class="no">번호</th><th>기업명</th><th>지역 · 소재지</th><th>채용분야</th><th class="num">진행 공고</th><th>가장 빠른 마감</th><th>수집처</th><th>첫 발굴일</th><th>접촉 지수</th><th>발굴 현황</th><th>메모</th></tr></thead><tbody>${view.map((r, i) => {
      const k = keyOf(r), m = mgOf(k), g = groupOf(r);
      return `<tr data-dv-key="${esc(k)}" class="${g === "done" ? "is-done" : ""} ${st.picked.has(k) ? "is-picked" : ""}">
        <td class="dv-ck"><input type="checkbox" data-dv-pick="${esc(k)}" ${st.picked.has(k) ? "checked" : ""} title="선택 후 위 버튼으로 발굴완료·대기중 처리" /></td>
        <td class="no">${off + i + 1}</td>
        <td><b>${esc(r["기업명"])}</b><div class="dv-sub">${esc(r["기업유형"] || "")}${r["공고상태"] && r["공고상태"] !== "진행" ? ` · ${esc(r["공고상태"])}` : ""}</div></td>
        <td>${esc(r["지역"] || "")}<div class="dv-sub">${esc(r["소재지"] || "")}</div></td>
        <td class="dv-fields">${arr(r["채용분야"]).map(esc).join(", ")}</td>
        <td class="num">${r["진행공고수"] ?? 0}</td>
        <td>${esc(r["가장 빠른 마감일"] || "-")}<div class="dv-sub">${ddText(r["가장 빠른 마감일"])}</div></td>
        <td class="dv-src">${arr(r["수집처"]).map(esc).join(", ")}</td>
        <td>${esc(r["첫 발굴일"] || "-")}</td>
        <td class="dv-score">${scOf(r) ? `<button type="button" class="dv-sc" data-dv-score="${esc(r["기업명"])}" title="우선 접촉 지수 분석에서 보기"><span class="grade grade-${scOf(r).grade}">${scOf(r).grade}</span><b>${scOf(r).total}</b></button>` : '<span class="dv-sub">-</span>'}</td>
        <td class="dv-check"><span class="chip ${STATUS[g][1]}">${STATUS[g][0]}</span>${m.done ? `<div class="dv-sub">${esc(m.owner || "담당자 미입력")} · ${fmtD(m.doneAt)}</div>` : m.releasedAt ? `<div class="dv-sub">발굴 해제 ${fmtD(m.releasedAt)}</div>` : ""}</td>
        <td class="dv-memo">${m.memo ? `📝 ${esc(m.memo.slice(0, 24))}${m.memo.length > 24 ? "…" : ""}` : '<span class="dv-sub">-</span>'}</td></tr>`;
    }).join("") || `<tr><td colspan="12" class="empty">조건에 맞는 기업이 없습니다.</td></tr>`}</tbody>`;
    $("#dvPager").innerHTML = pages > 1 ? [["‹", st.page - 1, st.page === 1], ...Array.from({ length: pages }, (_, i) => [i + 1, i + 1, false]), ["›", st.page + 1, st.page === pages]]
      .map(([l, p, dis]) => `<button type="button" data-dv-pg="${p}" class="${p === st.page && typeof l === "number" ? "is-on" : ""}" ${dis ? "disabled" : ""}>${l}</button>`).join("") : "";
  }

  // 선택 처리 막대: 탭에 맞는 처리 버튼(발굴완료 탭 → 대기중으로 / 대기중 탭 → 발굴완료로 / 전체 → 둘 다)
  function renderBulk() {
    const n = st.picked.size, el = $("#dvBulk");
    const btn = (act, label, primary) => `<button type="button" class="btn ${primary ? "btn-primary" : "btn-ghost"} btn-mini" data-dv="${act}" ${n ? "" : "disabled"}>${label}</button>`;
    const acts = st.tab === "done" ? [["to-wait", "대기중으로 변경", true]] : st.tab === "wait" ? [["to-done", "발굴완료로 변경", true]] : [["to-done", "발굴완료로 변경", true], ["to-wait", "대기중으로 변경", false]];
    el.innerHTML = `<span class="dv-bulk-n">${n ? `<b>${n}</b>개 선택` : "체크박스로 기업을 선택한 뒤 처리하세요"}</span>${acts.map(a => btn(...a)).join("")}${n ? `<button type="button" class="btn btn-ghost btn-mini" data-dv="unpick">선택 해제</button>` : ""}`;
    el.classList.toggle("is-on", n > 0);
  }

  /* ---------- 상세 · 발굴 관리 ---------- */
  function renderDetail() {
    const r = rows().find(x => keyOf(x) === st.sel);
    if (!r) { st.sel = null; return show(); }
    const k = keyOf(r), m = mgOf(k), g = groupOf(r);
    const posts = (window.Q3_DATA.postings || []).filter(p => normName(p["기업"]) === k);
    const badge = STATUS[g];
    const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : "-";
    $("#dvDetail").innerHTML = `
      <div class="dv-dhead"><div><h2>${esc(r["기업명"])} <span class="chip ${badge[1]}">${badge[0]}</span></h2>
        <p>${esc(r["지역"] || "")} ${esc(r["소재지"] || "")} · ${esc(r["기업유형"] || "")} · 첫 발굴일 ${esc(r["첫 발굴일"] || "-")}</p></div>
        <div class="dv-dtools">${scOf(r) ? `<span class="dv-dscore">우선 접촉 지수 <span class="grade grade-${scOf(r).grade}">${scOf(r).grade}</span><b>${scOf(r).total}</b>점 · ${scOf(r).rank}위</span>` : ""}<button type="button" class="btn btn-ghost btn-mini" data-dv="analyze">우선 접촉 지수 보기</button><button type="button" class="btn btn-ghost btn-mini" data-dv="back">← 목록</button></div></div>
      <div class="dv-grid">
        <section class="panel"><div class="panel-head"><h3>① 기업 정보</h3></div>
          <dl class="dv-dl">
            <dt>채용분야</dt><dd>${arr(r["채용분야"]).map(esc).join(", ") || "-"}</dd>
            <dt>고용형태</dt><dd>${arr(r["고용형태"]).map(esc).join(", ") || "-"}</dd>
            <dt>진행 공고</dt><dd>${r["진행공고수"] ?? 0}건${r["공고상태"] && r["공고상태"] !== "진행" ? ` · ${esc(r["공고상태"])}` : ""}</dd>
            <dt>모집인원</dt><dd>${r["모집인원"] ?? "미기재"}</dd>
            <dt>가장 빠른 마감</dt><dd>${esc(r["가장 빠른 마감일"] || "-")} (${ddText(r["가장 빠른 마감일"])})</dd>
            <dt>수집처</dt><dd>${arr(r["수집처"]).map(esc).join(", ")}</dd>
            <dt>첫 발굴일</dt><dd>${esc(r["첫 발굴일"] || "-")}</dd>
            <dt>최근 확인</dt><dd>${esc(r["확인일"] || "-")}</dd>
            <dt>대표 공고</dt><dd>${link(r["대표 공고"], "공고 열기 ↗")}</dd>
          </dl></section>
        <section class="panel dv-mg"><div class="panel-head"><h3>② 발굴 관리</h3><small>${m.updatedAt ? `최근 저장 ${fmtD(m.updatedAt)}` : "아직 기록 없음"}</small></div>
          <label class="dv-done"><input type="checkbox" id="dvDone" ${m.done ? "checked" : ""} /> <b>발굴완료</b> — 담당자가 이미 발굴(접촉·등록)한 기업</label>
          <p class="dv-sub dv-donewho">발굴 현황: ${badge[0]} · ${m.done ? `체크 ${esc(m.owner || "담당자 미입력")} · ${fmtD(m.doneAt)}` : m.releasedAt ? `발굴 해제 ${fmtD(m.releasedAt)}` : "아직 발굴완료 체크 전"}</p>
          <div class="dv-form">
            <label>담당자<input id="dvOwner" value="${esc(m.owner || me())}" placeholder="예) 기업지원팀 김OO" /></label>
            <label>진행 단계<select id="dvStage">${["", "접촉 전", "전화 완료", "방문 예정", "구인 신청 접수", "보류"].map(s => `<option ${m.stage === s ? "selected" : ""} value="${s}">${s || "선택"}</option>`).join("")}</select></label>
            <label>기업 담당 부서·대표 연락처<input id="dvContact" value="${esc(m.contact || "")}" placeholder="예) 인사팀 042-000-0000 (기업 대표번호)" /></label>
            <label>다음 조치·일정<input id="dvNext" value="${esc(m.next || "")}" placeholder="예) 12/10 방문 상담" /></label>
            <label class="dv-full">메모<textarea id="dvMemo" rows="5" placeholder="통화 결과, 채용 계획, 요청 사항 등">${esc(m.memo || "")}</textarea></label>
          </div>
          <div class="btn-row"><button type="button" class="btn btn-primary btn-mini" data-dv="save">저장</button></div>
          <p class="dv-sub">이 브라우저에 저장됨 · 목록의 「JSON 내보내기」로 파일을 받아 data/discovery.json으로 올리면 모든 PC에 공유</p></section>
      </div>
      <section class="panel dv-out"><div class="panel-head"><h3>③ 발송 자료 <small>발굴 관리 · 기업 연락용</small></h3>
          <div class="dv-out-tools"><div class="dv-seg">${[["sms", "문자"], ["mail", "이메일"], ["prompt", "AI 작성 프롬프트"]].map(([k, l]) => `<button type="button" data-dv-msg="${k}" class="${st.msg === k ? "is-on" : ""}">${l}</button>`).join("")}</div>
          <button type="button" class="dv-copy" data-dv="copy-msg" title="복사" aria-label="복사"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg></button></div></div>
        <pre class="dv-msgbox" id="dvMsg">${esc(outText(st.msg, r, m, posts))}</pre>
        <p class="dv-sub">${st.msg === "prompt" ? "ChatGPT·Claude에 붙여 넣으면 이 기업 맞춤 문자·이메일·통화 스크립트를 만들어 줌" : "발송 전 확인: 공고 원문(마감·조건), 연락처는 기업 대표번호·담당 부서만 사용, 발송 후 위 메모에 기록"} · ${(st.msg === "sms" ? outText("sms", r, m, posts).length + "자" : "")}</p>
      </section>
      <section class="panel"><div class="panel-head"><h3>④ 채용공고 (${posts.length}건)</h3></div>
        ${posts.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="no">번호</th><th>공고명</th><th>고용형태</th><th>마감일</th><th>비고</th><th>원문</th></tr></thead><tbody>${posts.map((p, i) => `<tr><td class="no">${i + 1}</td><td><b>${esc(p["공고명"])}</b></td><td>${esc(p["고용형태"] || "원문 참조")}</td><td>${esc(p["마감일"] || "-")}</td><td class="dv-sub">${esc(String(p["비고"] || "").replace(/^수집처: [^.]+\.\s*/, ""))}</td><td>${link(p["출처"], "열기 ↗")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">연결된 공고가 없습니다.</p>`}
      </section>`;
  }

  /* ---------- 발송 자료(문자·이메일·프롬프트) ---------- */
  function outText(kind, r, m, posts) {
    const name = r["기업명"], fields = arr(r["채용분야"]).filter(f => f !== "기타").join(", ") || "채용";
    const p0 = posts[0]?.["공고명"] || "채용", dl = r["가장 빠른 마감일"];
    const who = m.owner || "○○○", tel = "042-000-0000";
    const soon = dl && dday(dl) != null && dday(dl) >= 0;
    if (kind === "sms") return `[대전일자리경제진흥원] ${name} 채용 담당자님께
대전일자리정보망에 올리신 '${p0}' 공고를 보고 연락드립니다.${soon ? `
마감(${dl}) 전에 조건에 맞는 구직자를 먼저 추천해 드릴 수 있습니다.` : ""}
진흥원은 ${fields} 분야 구직자 추천·채용행사 참여·채용 지원사업 안내를 무료로 돕고 있습니다.
상담 원하시면 회신 또는 ${tel}(기업지원팀 ${who})로 연락 주세요.
※ 수신을 원치 않으시면 '거부'라고 회신해 주세요.`;
    if (kind === "mail") return `제목: [대전일자리경제진흥원] ${name} 채용 지원 서비스 안내

${name} 인사·채용 담당자님께

안녕하십니까, 대전일자리경제진흥원 기업지원팀 ${who}입니다.
대전일자리정보망에 게시된 귀사의 채용공고(${posts.slice(0, 3).map(p => `'${p["공고명"]}'`).join(", ") || `'${p0}'`})를 보고 연락드립니다.${soon ? `
공고 마감(${dl}) 전에 조건에 맞는 구직자를 먼저 추천해 드릴 수 있습니다.` : ""}

진흥원은 대전 지역 구직자 풀을 바탕으로 아래 지원을 무료로 제공하고 있습니다.
 · 맞춤 구직자 추천: ${fields} 분야 희망 구직자 중 조건에 맞는 분을 선별해 추천
 · 채용행사 참여: 현장 면접·채용박람회 부스 참여 지원
 · 채용 지원사업 안내: 고용장려금 등 활용 가능한 지원사업 안내

편하신 시간에 10~15분 정도 채용 계획을 여쭙고 맞춤 지원 방안을 안내드리고자 합니다.
회신 주시면 일정 맞춰 연락드리겠습니다.

대전일자리경제진흥원 기업지원팀 ${who} 드림
전화 ${tel}`;
    return `# 역할
너는 대전일자리경제진흥원 기업지원팀 담당자다. 아래 [기업 정보]만 근거로 이 기업에 보낼 연락 자료를 작성해.

# 작성할 것
1. 문자(90자 이내 단문 1개 + 300자 이내 장문 1개)
2. 이메일(제목 + 본문, 정중한 공문체, 500자 내외)
3. 첫 통화 스크립트(도입 → 공고 언급 → 확인 질문 3개 → 지원 제안 → 마무리)

# 규칙
- [기업 정보]에 없는 사실(매출·직원 수·대표자 등)은 쓰지 않는다.
- 진흥원 지원 내용은 '맞춤 구직자 추천, 채용행사 참여, 채용 지원사업 안내' 범위에서만 제안한다.
- 개인 연락처는 쓰지 않고, 연락처 자리는 [기업지원팀 대표번호]로 남긴다.
- 문자에는 수신거부 안내 문구를 넣는다.

# 기업 정보
- 기업명: ${name}
- 지역·소재지: ${r["지역"] || ""} ${r["소재지"] || ""}
- 기업유형: ${r["기업유형"] || "-"}
- 채용분야: ${arr(r["채용분야"]).join(", ") || "-"} / 고용형태: ${arr(r["고용형태"]).join(", ") || "-"}
- 진행 공고 ${r["진행공고수"] ?? 0}건 · 가장 빠른 마감 ${dl || "미기재"}
- 공고 목록:
${posts.slice(0, 8).map(p => `  - ${p["공고명"]} | ${p["고용형태"] || "원문 참조"} | 마감 ${p["마감일"] || "-"} | ${String(p["비고"] || "").replace(/^수집처: [^.]+\.\s*/, "")}`).join("\n") || "  - (공고 정보 없음)"}
- 발굴 관리: ${m.done ? "발굴완료" : "대기중"}${m.stage ? ` · 진행 단계 ${m.stage}` : ""}${m.memo ? ` · 메모 ${m.memo}` : ""}`;
  }

  /* ---------- 내부 보고: 대시보드·추이·보고 문구·프롬프트 ---------- */
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  function weekOf(off) {
    const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() - ((t.getDay() + 6) % 7) + off * 7);
    const e = new Date(t); e.setDate(t.getDate() + 6);
    return { from: ymd(t), to: ymd(e), label: `${t.getMonth() + 1}.${t.getDate()}~${e.getMonth() + 1}.${e.getDate()}` };
  }
  function reportData() {
    const all = rows(), w = weekOf(st.rp), inW = (d) => d && d >= w.from && d <= w.to;
    const done = all.filter(r => groupOf(r) === "done");
    const doneW = done.filter(r => inW((mgOf(keyOf(r)).doneAt || "").slice(0, 10) && ymd(new Date(mgOf(keyOf(r)).doneAt))));
    const newW = all.filter(r => inW(r["첫 발굴일"]));
    const cnt = (list, f) => { const o = {}; list.forEach(r => [].concat(f(r)).forEach(k => { if (k) o[k] = (o[k] || 0) + 1; })); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
    const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(ymd(d)); }
    const trend = days.map(d => ({ d, found: all.filter(r => r["첫 발굴일"] === d).length, done: done.filter(r => { const a = mgOf(keyOf(r)).doneAt; return a && ymd(new Date(a)) === d; }).length }));
    const soon = all.filter(r => { const x = dday(r["가장 빠른 마감일"]); return x != null && x >= 0 && x <= 7; });
    return { all, w, done, doneW, newW, wait: all.length - done.length, trend, soon,
      byField: cnt(all, r => arr(r["채용분야"])), byArea: cnt(all, r => r["소재지"] || r["지역"]), byType: cnt(all, r => r["기업유형"]),
      byOwner: cnt(done, r => mgOf(keyOf(r)).owner || "담당자 미입력"), byStage: cnt(all.filter(r => mgOf(keyOf(r)).stage), r => mgOf(keyOf(r)).stage),
      posts: all.reduce((s2, r) => s2 + (r["진행공고수"] || 0), 0) };
  }
  function reportText(R) {
    const pct = (a, b) => b ? `${Math.round(a / b * 100)}%` : "0%";
    const top = (list, n = 3) => list.slice(0, n).map(([k, v]) => `${k} ${v}`).join(", ") || "없음";
    return `□ 신규 구인기업 발굴 주간 보고 (${R.w.label})

1. 발굴 현황
 - 발굴 대상 기업 ${R.all.length}개사(대전일자리정보망 크롤링) 중 발굴완료 ${R.done.length}개사(${pct(R.done.length, R.all.length)}), 대기중 ${R.wait}개사
 - 이번 기간 신규 수집 ${R.newW.length}개사 · 발굴완료 처리 ${R.doneW.length}개사
 - 진행 중 채용공고 ${R.posts}건, 7일 내 마감 기업 ${R.soon.length}개사

2. 분포
 - 채용분야 상위: ${top(R.byField)}
 - 소재지 상위: ${top(R.byArea)}
 - 기업유형: ${top(R.byType)}

3. 담당자별 발굴완료
 - ${top(R.byOwner, 6)}${R.byStage.length ? `
 - 진행 단계: ${top(R.byStage, 6)}` : ""}

4. 향후 계획(안)
 - 7일 내 마감 기업(${R.soon.slice(0, 5).map(r => r["기업명"]).join(", ") || "해당 없음"}) 우선 연락
 - 대기중 기업 중 진행 공고 2건 이상 기업 집중 발굴
 - 발굴완료 기업 구인 신청 접수 여부 확인

※ 웹 크롤링 기반 자동 수집 · 발굴 체크는 담당자 기록 기준(공유 전 JSON 반영 필요)`;
  }
  function reportPrompt(R) {
    return `# 역할
너는 대전일자리경제진흥원 기업지원팀의 내부 주간보고서 작성을 돕는 담당자다.

# 작업
아래 [데이터]만 근거로 「신규 구인기업 발굴 주간보고서」를 결재용 내부 보고 문서로 작성해. 개조식(~함, ~임)으로 쓴다.

# 보고서 구성
1. 보고 개요(보고 기간, 데이터 기준 시각, 한 줄 요약)
2. 주요 실적 표(발굴 대상 · 발굴완료 · 대기중 · 발굴률 · 기간 내 신규 수집 · 기간 내 발굴완료 · 진행 공고 · 7일 내 마감)
3. 분포 분석(채용분야·소재지·기업유형)
4. 담당자별 실적
5. 이슈 및 다음 주 계획(3가지 이내, 확정 필요 항목은 [확인 필요])

# 규칙
- [데이터]에 없는 숫자는 만들지 않는다. 비율은 계산식을 괄호로 함께 적는다.
- 기업 개인정보·담당자 개인 연락처는 넣지 않는다.
- 마지막에 검증 체크리스트 3줄(숫자 대조, 마감 확인, 발굴 체크 반영 여부)을 붙인다.
- 한글(HWPX)·워드에 붙여 넣기 쉬운 표·문단으로 출력한다.

# 데이터 (Q3 발굴 기업 목록 · ${new Date().toLocaleString("ko-KR")} 기준)
- 보고 기간: ${R.w.label} (${R.w.from} ~ ${R.w.to})
- 수집: 대전일자리정보망 웹 크롤링 · 최근 수집 ${fmtD(window.Q3_DATA?.fetchedAt)}
- 발굴 대상 ${R.all.length}개사 / 발굴완료 ${R.done.length} / 대기중 ${R.wait}
- 기간 내 신규 수집 ${R.newW.length}개사 / 기간 내 발굴완료 ${R.doneW.length}개사
- 진행 공고 ${R.posts}건 / 7일 내 마감 ${R.soon.length}개사
- 채용분야: ${R.byField.map(([k, v]) => `${k} ${v}`).join(", ")}
- 소재지: ${R.byArea.slice(0, 10).map(([k, v]) => `${k} ${v}`).join(", ")}
- 기업유형: ${R.byType.map(([k, v]) => `${k} ${v}`).join(", ")}
- 담당자별 발굴완료: ${R.byOwner.map(([k, v]) => `${k} ${v}`).join(", ") || "없음"}
- 최근 14일 추이(일자: 수집/발굴완료): ${R.trend.map(t => `${t.d.slice(5)} ${t.found}/${t.done}`).join(", ")}
- 기간 내 발굴완료 기업: ${R.doneW.slice(0, 30).map(r => r["기업명"]).join(", ") || "없음"}`;
  }
  function renderReport() {
    const R = reportData(), maxT = Math.max(1, ...R.trend.map(t => Math.max(t.found, t.done)));
    const bars = (list, n = 8) => { const mx = Math.max(1, ...list.map(x => x[1])); return list.slice(0, n).map(([k, v]) => `<div class="dv-bar"><span>${esc(k)}</span><i><s style="width:${v / mx * 100}%"></s></i><em>${v}</em></div>`).join("") || `<p class="dv-sub">데이터 없음</p>`; };
    const k = (label, v, sub, cls = "") => `<div class="dv-rk ${cls}"><span>${label}</span><b>${v}</b><small>${sub}</small></div>`;
    const text = st.rpOut === "prompt" ? reportPrompt(R) : reportText(R);
    $("#dvReport").innerHTML = `
      <div class="dv-rp-head"><h3>내부 보고 <small>${R.w.label}</small></h3>
        <select id="dvRp"><option value="0" ${st.rp === 0 ? "selected" : ""}>이번 주</option><option value="-1" ${st.rp === -1 ? "selected" : ""}>지난주</option></select></div>
      <div class="dv-rks">
        ${k("발굴 대상", `${R.all.length}개사`, "크롤링 수집 기업")}
        ${k("발굴완료", `${R.done.length}개사`, `발굴률 ${R.all.length ? Math.round(R.done.length / R.all.length * 100) : 0}%`, "up")}
        ${k("대기중", `${R.wait}개사`, "발굴완료 처리 전")}
        ${k("기간 내 신규 수집", `${R.newW.length}개사`, "첫 발굴일 기준")}
        ${k("기간 내 발굴완료", `${R.doneW.length}개사`, "담당자 처리 기준", "up")}
        ${k("7일 내 마감", `${R.soon.length}개사`, `진행 공고 ${R.posts}건`, "hot")}
      </div>
      <div class="dv-rgrid">
        <section class="dv-card dv-trend-card"><h4>최근 14일 추이 <small>수집(첫 발굴) · 발굴완료</small></h4>
          <div class="dv-trend">${R.trend.map(t => `<div class="dv-tw" title="${t.d} 수집 ${t.found} · 발굴완료 ${t.done}"><div class="dv-tw-bars"><s class="f" style="height:${t.found / maxT * 120}px"></s><s class="d" style="height:${t.done / maxT * 120}px"></s></div><em>${t.found || t.done ? `${t.found}/${t.done}` : ""}</em><span>${Number(t.d.slice(5, 7))}.${Number(t.d.slice(8))}</span></div>`).join("")}</div>
          <div class="dv-legend"><span><i class="f"></i>수집(첫 발굴)</span><span><i class="d"></i>발굴완료</span></div></section>
        <section class="dv-card"><h4>채용분야별</h4>${bars(R.byField)}</section>
        <section class="dv-card"><h4>소재지별</h4>${bars(R.byArea)}</section>
        <section class="dv-card"><h4>기업유형 · 담당자별 발굴완료</h4>${bars(R.byType, 4)}<div class="dv-hr"></div>${bars(R.byOwner, 5)}</section>
      </div>
      <section class="dv-card dv-rp-out"><div class="dv-rp-outhead"><div class="dv-seg">${[["text", "보고 문구"], ["prompt", "보고서 작성 프롬프트"]].map(([kk, l]) => `<button type="button" data-dv-rpout="${kk}" class="${(st.rpOut || "text") === kk ? "is-on" : ""}">${l}</button>`).join("")}</div>
        <button type="button" class="dv-copy" data-dv="copy-rp" title="복사" aria-label="복사"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg></button></div>
        <pre class="dv-msgbox" id="dvRpText">${esc(text)}</pre>
        <p class="dv-sub">${st.rpOut === "prompt" ? "ChatGPT·Claude에 붙여 넣으면 결재용 주간보고서 초안이 만들어짐" : "개조식 보고 문구 · 한글·메일에 바로 붙여 넣기"} · 발굴 체크는 이 브라우저 기록 기준</p></section>`;
  }

  function show() {
    document.body.classList.add("is-dv");
    $("#dvListWrap").classList.toggle("is-hidden", !!st.sel);
    $("#dvDetail").classList.toggle("is-hidden", !st.sel);
    st.sel ? renderDetail() : render();
    opts.onShow?.();
  }
  function leave() { document.body.classList.remove("is-dv"); }
  function open(k) { st.sel = k; show(); window.scrollTo({ top: 0 }); }

  function toggleDone(k, on) {
    let owner = me();
    if (on && !owner) { owner = (prompt("담당자 이름을 입력하세요(다음부터 자동 입력)", "") || "").trim(); if (owner) setMe(owner); }
    setMg(k, on ? { done: true, doneAt: new Date().toISOString(), owner: mgOf(k).owner || owner } : { done: false, doneAt: "", releasedAt: new Date().toISOString() });
  }

  function exportJson() {
    const items = {}; const L = local(), B = base();
    new Set([...Object.keys(B), ...Object.keys(L)]).forEach(k => { const v = mgOf(k); const r = rows().find(x => keyOf(x) === k); items[k] = { name: r?.["기업명"] || v.name || k, ...v }; });
    const blob = new Blob([JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), items }, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "discovery.json"; a.click();
  }
  function exportCsv() {
    const out = [["번호", "발굴 현황", "기업명", "지역", "소재지", "기업유형", "채용분야", "진행공고", "가장 빠른 마감", "수집처", "첫 발굴일", "접촉 지수", "등급", "발굴완료", "담당자", "체크 일시", "진행 단계", "다음 조치", "메모", "대표 공고"]];
    filtered().forEach((r, i) => { const m = mgOf(keyOf(r)); out.push([i + 1, STATUS[groupOf(r)][0], r["기업명"], r["지역"], r["소재지"], r["기업유형"], arr(r["채용분야"]).join(" / "), r["진행공고수"] ?? 0, r["가장 빠른 마감일"] || "", arr(r["수집처"]).join(" / "), r["첫 발굴일"] || "", scOf(r)?.total ?? "", scOf(r)?.grade ?? "", m.done ? "Y" : "", m.owner || "", m.doneAt || "", m.stage || "", m.next || "", m.memo || "", r["대표 공고"] || ""]); });
    const csv = "﻿" + out.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `구인기업_발굴목록_${{ all: "전체", done: "발굴완료", wait: "대기중" }[st.tab]}.csv`; a.click();
  }

  function fillFilters() {
    const uniq = (f) => [...new Set(rows().flatMap(f))].filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
    const opt = (id, label, list) => { $(id).innerHTML = `<option value="">${label}</option>` + list.map(v => `<option>${esc(v)}</option>`).join(""); };
    opt("#dvRegion", "전체 지역", uniq(r => [r["지역"]]));
    opt("#dvField", "전체 분야", uniq(r => arr(r["채용분야"])));
    opt("#dvType", "전체 유형", uniq(r => [r["기업유형"]]));
    opt("#dvSrc", "전체 수집처", uniq(r => arr(r["수집처"])));
  }

  function mount(o = {}) {
    opts = o;
    fillFilters();
    const host = $("#view-companies");
    host.addEventListener("click", e => {
      const tab = e.target.closest("[data-dv-tab]")?.dataset.dvTab;
      if (tab) { st.tab = tab; st.page = 1; st.picked.clear(); return render(); }
      const pg = e.target.closest("[data-dv-pg]")?.dataset.dvPg;
      if (pg) { st.page = Number(pg); render(); return $("#dvTabs").scrollIntoView({ block: "start" }); }
      const act = e.target.closest("[data-dv]")?.dataset.dv;
      if (act === "back") { st.sel = null; return show(); }
      if (act === "unpick") { st.picked.clear(); return render(); }
      const mk = e.target.closest("[data-dv-msg]")?.dataset.dvMsg; if (mk) { st.msg = mk; return renderDetail(); }
      const ro = e.target.closest("[data-dv-rpout]")?.dataset.dvRpout; if (ro) { st.rpOut = ro; return renderReport(); }
      if (act === "copy-msg" || act === "copy-rp") { navigator.clipboard.writeText($(act === "copy-msg" ? "#dvMsg" : "#dvRpText").textContent).then(() => opts.toast?.("복사했습니다")); return; }
      if (act === "to-done" || act === "to-wait") {
        const on = act === "to-done", keys = [...st.picked].filter(x => !!mgOf(x).done !== on);
        if (!st.picked.size) return opts.toast?.("먼저 기업을 선택하세요");
        if (!keys.length) { st.picked.clear(); render(); return opts.toast?.(`선택한 기업이 이미 ${on ? "발굴완료" : "대기중"}입니다`); }
        if (!confirm(`선택한 ${keys.length}개 기업을 ${on ? "발굴완료" : "대기중"}으로 변경할까요?`)) return;
        keys.forEach(x => toggleDone(x, on));
        st.picked.clear(); render();
        return opts.toast?.(`${keys.length}개 기업을 ${on ? "발굴완료" : "대기중"}으로 변경했습니다`);
      }
      if (act === "export") return exportJson();
      if (act === "csv") return exportCsv();
      if (act === "reset") { Object.assign(st, { q: "", region: "", field: "", type: "", src: "", score: "", page: 1 }); ["#dvQ", "#dvRegion", "#dvField", "#dvType", "#dvSrc", "#dvScore"].forEach(s => { $(s).value = ""; }); return render(); }
      if (act === "analyze-all") return opts.onAnalyze?.(null, { grade: "A", skip: rows().filter(r => groupOf(r) === "done").map(r => r["기업명"]) });
      const scn = e.target.closest("[data-dv-score]")?.dataset.dvScore; if (scn) return opts.onAnalyze?.(scn);
      if (act === "analyze") { const r = rows().find(x => keyOf(x) === st.sel); return opts.onAnalyze?.(r["기업명"]); }
      if (act === "save") {
        const done = $("#dvDone").checked, prev = mgOf(st.sel);
        let owner = $("#dvOwner").value.trim();
        if (done && !owner) { owner = (prompt("발굴완료 체크한 담당자 이름을 입력하세요", "") || "").trim(); }
        if (owner) setMe(owner);
        setMg(st.sel, { name: rows().find(x => keyOf(x) === st.sel)?.["기업명"], owner, stage: $("#dvStage").value, contact: $("#dvContact").value.trim(), next: $("#dvNext").value.trim(), memo: $("#dvMemo").value.trim(),
          done, doneAt: done ? (prev.done ? prev.doneAt : new Date().toISOString()) : "",
          ...(!done && prev.done ? { releasedAt: new Date().toISOString() } : {}) });
        renderDetail(); return opts.toast?.("발굴 관리 정보를 저장했습니다");
      }
      if (e.target.matches("input[type=checkbox]") || e.target.closest("label.dv-done, td.dv-ck, th.dv-ck")) return;
      const k = e.target.closest("tr[data-dv-key]")?.dataset.dvKey;
      if (k) open(k);
    });
    host.addEventListener("change", e => {
      const k = e.target.dataset.dvPick;
      if (k) { e.target.checked ? st.picked.add(k) : st.picked.delete(k); e.target.closest("tr")?.classList.toggle("is-picked", e.target.checked); return renderBulk(); }
      if (e.target.matches("[data-dv-all]")) {
        (st.view || []).forEach(x => e.target.checked ? st.picked.add(x) : st.picked.delete(x));
        return render();
      }
      if (e.target.id === "dvDone") { $(".dv-donewho").textContent = e.target.checked ? "저장하면 발굴완료로 기록됨" : "저장하면 대기중으로 변경됨"; return; }
      if (e.target.id === "dvRp") { st.rp = Number(e.target.value); return renderReport(); }
      const map = { dvRegion: "region", dvField: "field", dvType: "type", dvSrc: "src", dvSort: "sort", dvScore: "score" };
      if (map[e.target.id]) { st[map[e.target.id]] = e.target.value; st.page = 1; render(); }
    });
    let t; $("#dvQ").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; render(); }, 200); });
    show();
    loadScores().then(() => { if (document.body.classList.contains("is-dv")) show(); });
  }
  function refresh() { fillFilters(); loadScores().then(() => { if (document.body.classList.contains("is-dv")) show(); }); }

  return { mount, show, leave, refresh, open, keyOf };
})();
