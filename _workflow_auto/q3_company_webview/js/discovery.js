/* =========================================================
   discovery.js - Q3 첫 화면: 발굴 기업 목록 · 발굴 관리
   - 기업 목록: data/companies.js(실제 크롤링 대상만, 수집할 때마다 '신규'·'첫 발굴일' 표시)
   - 발굴 관리(담당자 체크·메모): 이 브라우저(localStorage)에 저장 + JSON 내보내기
     → 내보낸 파일을 data/discovery.json으로 올리면 다음 수집 때 discovery.js로 반영(모든 PC 공유)
   - 발굴 현황(전체 = 발굴완료 + 대기중): 체크하면 발굴완료, 해제하면 대기중
   - 신규(별도 표시): 「지금 기업 수집」에서 직전 수집 이후 처음 들어온 기업 — 발굴 현황과 상관없이 표시
   ========================================================= */
const Discovery = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const arr = (v) => Array.isArray(v) ? v : String(v || "").split(/[|,]/).map(s => s.trim()).filter(Boolean);
  const LS = "q3.discovery.v1", ME = "q3.manager";
  const SIZE = 30;
  const TABS = [["all", "전체"], ["done", "발굴완료"], ["wait", "대기중"], ["new", "신규"]];   // 전체 = 발굴완료 + 대기중 · 신규는 수집 기준 별도 보기
  const st = { picked: new Set(), tab: "all", q: "", region: "", field: "", type: "", src: "", sort: "new", page: 1, sel: null };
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
  // 발굴 현황 = 발굴완료 / 대기중(체크 해제 포함) · 신규는 수집 결과 표시(발굴 현황과 별개)
  const groupOf = (r) => mgOf(keyOf(r)).done ? "done" : "wait";
  const inTab = (r, tab) => tab === "all" || (tab === "new" ? !!r["신규"] : groupOf(r) === tab);
  const STATUS = { done: ["발굴완료", "chip-green"], wait: ["대기중", "chip-gray"] };
  const fmtD = (iso) => { if (!iso) return "-"; const d = new Date(iso); return isNaN(d) ? iso : `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const dday = (s) => { if (!s) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(s + "T00:00:00") - t) / 86400000); };
  const ddText = (s) => { const d = dday(s); return d == null ? "미기재" : d < 0 ? "마감" : d === 0 ? "오늘" : `D-${d}`; };

  function filtered(tab = st.tab) {
    const q = st.q.toLowerCase();
    let list = rows().filter(r => inTab(r, tab) &&
      (!st.region || r["지역"] === st.region) && (!st.field || arr(r["채용분야"]).includes(st.field)) &&
      (!st.type || r["기업유형"] === st.type) && (!st.src || arr(r["수집처"]).includes(st.src)) &&
      (!q || `${r["기업명"]} ${r["소재지"]} ${arr(r["채용분야"]).join(" ")} ${mgOf(keyOf(r)).memo || ""} ${mgOf(keyOf(r)).owner || ""}`.toLowerCase().includes(q)));
    const S = {
      new: (a, b) => (b["신규"] ? 1 : 0) - (a["신규"] ? 1 : 0) || String(b["첫 발굴일"] || "").localeCompare(String(a["첫 발굴일"] || "")) || (b["진행공고수"] || 0) - (a["진행공고수"] || 0),
      first: (a, b) => String(b["첫 발굴일"] || "").localeCompare(String(a["첫 발굴일"] || "")),
      deadline: (a, b) => String(a["가장 빠른 마감일"] || "9").localeCompare(String(b["가장 빠른 마감일"] || "9")),
      posts: (a, b) => (b["진행공고수"] || 0) - (a["진행공고수"] || 0),
      name: (a, b) => String(a["기업명"]).localeCompare(String(b["기업명"]), "ko")
    };
    return list.sort(S[st.sort] || S.new);
  }

  /* ---------- 목록 ---------- */
  function render() {
    const D = window.Q3_DATA || {}, all = rows();
    const cnt = { all: all.length, done: 0, new: 0, wait: 0 };
    all.forEach(r => { cnt[groupOf(r)]++; if (r["신규"]) cnt.new++; });
    const gone = all.filter(r => r["공고상태"] && r["공고상태"] !== "진행").length;
    $("#dvMeta").textContent = `※ 기업 ${all.length}개사 (${(D.source || "대전일자리정보망").replace(/ 구인정보$/, "")} 크롤링${gone ? ` · 이번 수집에서 공고 없음 ${gone}` : ""}) · 채용공고 ${D.postingCount ?? (D.postings || []).length}건 · 최근 기업 수집 ${fmtD(D.fetchedAt)} · 전체 = 발굴완료 + 대기중 · 신규 = 직전 수집 이후 처음 들어온 기업(발굴 현황과 별도)`;
    const kpi = (k, label, sub, cls = "") => `<button type="button" class="kpi dv-kpi ${cls} ${st.tab === k ? "is-on" : ""}" data-dv-tab="${k}"><span>${label}</span><b>${cnt[k]}<small>개사</small></b><small>${sub}</small></button>`;
    $("#dvKpis").innerHTML = kpi("all", "총 기업", "수집·등록된 전체 기업") +
      kpi("done", "발굴완료", `담당자 체크 · 전체의 ${cnt.all ? Math.round(cnt.done / cnt.all * 100) : 0}%`, "up") +
      kpi("wait", "대기중", "아직 발굴완료 체크 전(해제 포함)") +
      kpi("new", "신규", `지금 기업 수집으로 새로 들어옴 · 그중 대기중 ${all.filter(r => r["신규"] && groupOf(r) === "wait").length}`, "hot dv-kpi-new");
    $("#dvTabs").innerHTML = TABS.map(([k, l]) => `<button type="button" data-dv-tab="${k}" class="${st.tab === k ? "is-on" : ""} ${k === "new" ? "dv-tab-new" : ""}">${l}(${cnt[k]})</button>`).join("");
    const list = filtered(), pages = Math.max(1, Math.ceil(list.length / SIZE));
    st.page = Math.min(Math.max(1, st.page), pages);
    const off = (st.page - 1) * SIZE, view = list.slice(off, off + SIZE);
    st.view = view.map(keyOf);
    $("#dvCount").textContent = `조회 ${list.length}개사`;
    const allPicked = view.length > 0 && view.every(r => st.picked.has(keyOf(r))), noAll = st.tab === "all";
    renderBulk();
    $("#dvTable").innerHTML = `<thead><tr><th class="dv-ck"><label title="${noAll ? "전체 탭에서는 전체 선택을 쓸 수 없음 — 발굴완료·대기중·신규 탭에서 사용" : "이 페이지 기업 모두 선택"}"><input type="checkbox" data-dv-all ${allPicked && !noAll ? "checked" : ""} ${noAll ? "disabled" : ""} /><span>전체</span></label></th><th class="no">번호</th><th>기업명</th><th>지역 · 소재지</th><th>채용분야</th><th class="num">진행 공고</th><th>가장 빠른 마감</th><th>수집처</th><th>첫 발굴일</th><th>발굴 현황</th><th>메모</th></tr></thead><tbody>${view.map((r, i) => {
      const k = keyOf(r), m = mgOf(k), g = groupOf(r);
      return `<tr data-dv-key="${esc(k)}" class="${g === "done" ? "is-done" : ""} ${st.picked.has(k) ? "is-picked" : ""}">
        <td class="dv-ck"><input type="checkbox" data-dv-pick="${esc(k)}" ${st.picked.has(k) ? "checked" : ""} title="선택 후 위 버튼으로 발굴완료·대기중 처리" /></td>
        <td class="no">${off + i + 1}</td>
        <td><b>${esc(r["기업명"])}</b>${r["신규"] ? ' <span class="chip chip-red dv-new">NEW</span>' : ""}<div class="dv-sub">${esc(r["기업유형"] || "")}${r["공고상태"] && r["공고상태"] !== "진행" ? ` · ${esc(r["공고상태"])}` : ""}</div></td>
        <td>${esc(r["지역"] || "")}<div class="dv-sub">${esc(r["소재지"] || "")}</div></td>
        <td class="dv-fields">${arr(r["채용분야"]).map(esc).join(", ")}</td>
        <td class="num">${r["진행공고수"] ?? 0}</td>
        <td>${esc(r["가장 빠른 마감일"] || "-")}<div class="dv-sub">${ddText(r["가장 빠른 마감일"])}</div></td>
        <td class="dv-src">${arr(r["수집처"]).map(esc).join(", ")}</td>
        <td>${esc(r["첫 발굴일"] || "-")}</td>
        <td class="dv-check"><span class="chip ${STATUS[g][1]}">${STATUS[g][0]}</span>${m.done ? `<div class="dv-sub">${esc(m.owner || "담당자 미입력")} · ${fmtD(m.doneAt)}</div>` : m.releasedAt ? `<div class="dv-sub">발굴 해제 ${fmtD(m.releasedAt)}</div>` : ""}</td>
        <td class="dv-memo">${m.memo ? `📝 ${esc(m.memo.slice(0, 24))}${m.memo.length > 24 ? "…" : ""}` : '<span class="dv-sub">-</span>'}</td></tr>`;
    }).join("") || `<tr><td colspan="11" class="empty">조건에 맞는 기업이 없습니다.</td></tr>`}</tbody>`;
    $("#dvPager").innerHTML = pages > 1 ? [["‹", st.page - 1, st.page === 1], ...Array.from({ length: pages }, (_, i) => [i + 1, i + 1, false]), ["›", st.page + 1, st.page === pages]]
      .map(([l, p, dis]) => `<button type="button" data-dv-pg="${p}" class="${p === st.page && typeof l === "number" ? "is-on" : ""}" ${dis ? "disabled" : ""}>${l}</button>`).join("") : "";
  }

  // 선택 처리 막대: 탭에 맞는 처리 버튼(발굴완료 탭 → 대기중으로 / 대기중 탭 → 발굴완료로 / 전체·신규 → 둘 다)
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
      <div class="dv-dhead"><div><h2>${esc(r["기업명"])} <span class="chip ${badge[1]}">${badge[0]}</span>${r["신규"] ? ' <span class="chip chip-red">NEW 신규 수집</span>' : ""}</h2>
        <p>${esc(r["지역"] || "")} ${esc(r["소재지"] || "")} · ${esc(r["기업유형"] || "")} · 첫 발굴일 ${esc(r["첫 발굴일"] || "-")}</p></div>
        <div class="dv-dtools"><button type="button" class="btn btn-ghost btn-mini" data-dv="analyze">우선 접촉 지수 보기</button><button type="button" class="btn btn-ghost btn-mini" data-dv="back">← 목록</button></div></div>
      <div class="dv-grid">
        <section class="panel"><div class="panel-head"><h3>① 기업 정보</h3></div>
          <dl class="dv-dl">
            <dt>채용분야</dt><dd>${arr(r["채용분야"]).map(esc).join(", ") || "-"}</dd>
            <dt>고용형태</dt><dd>${arr(r["고용형태"]).map(esc).join(", ") || "-"}</dd>
            <dt>진행 공고</dt><dd>${r["진행공고수"] ?? 0}건${r["공고상태"] && r["공고상태"] !== "진행" ? ` · ${esc(r["공고상태"])}` : ""}</dd>
            <dt>모집인원</dt><dd>${r["모집인원"] ?? "미기재"}</dd>
            <dt>가장 빠른 마감</dt><dd>${esc(r["가장 빠른 마감일"] || "-")} (${ddText(r["가장 빠른 마감일"])})</dd>
            <dt>수집처</dt><dd>${arr(r["수집처"]).map(esc).join(", ")}</dd>
            <dt>첫 발굴일</dt><dd>${esc(r["첫 발굴일"] || "-")}${r["신규"] ? ` · 신규 수집 ${fmtD(r["신규 수집"])}` : ""}</dd>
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
      <section class="panel"><div class="panel-head"><h3>③ 채용공고 (${posts.length}건)</h3></div>
        ${posts.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="no">번호</th><th>공고명</th><th>고용형태</th><th>마감일</th><th>비고</th><th>원문</th></tr></thead><tbody>${posts.map((p, i) => `<tr><td class="no">${i + 1}</td><td><b>${esc(p["공고명"])}</b></td><td>${esc(p["고용형태"] || "원문 참조")}</td><td>${esc(p["마감일"] || "-")}</td><td class="dv-sub">${esc(String(p["비고"] || "").replace(/^수집처: [^.]+\.\s*/, ""))}</td><td>${link(p["출처"], "열기 ↗")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">연결된 공고가 없습니다.</p>`}
      </section>`;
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
    const out = [["번호", "발굴 현황", "신규", "기업명", "지역", "소재지", "기업유형", "채용분야", "진행공고", "가장 빠른 마감", "수집처", "첫 발굴일", "발굴완료", "담당자", "체크 일시", "진행 단계", "다음 조치", "메모", "대표 공고"]];
    filtered().forEach((r, i) => { const m = mgOf(keyOf(r)); out.push([i + 1, STATUS[groupOf(r)][0], r["신규"] ? "Y" : "", r["기업명"], r["지역"], r["소재지"], r["기업유형"], arr(r["채용분야"]).join(" / "), r["진행공고수"] ?? 0, r["가장 빠른 마감일"] || "", arr(r["수집처"]).join(" / "), r["첫 발굴일"] || "", m.done ? "Y" : "", m.owner || "", m.doneAt || "", m.stage || "", m.next || "", m.memo || "", r["대표 공고"] || ""]); });
    const csv = "﻿" + out.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `구인기업_발굴목록_${{ all: "전체", done: "발굴완료", new: "신규", wait: "대기중" }[st.tab]}.csv`; a.click();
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
      if (act === "reset") { Object.assign(st, { q: "", region: "", field: "", type: "", src: "", page: 1 }); ["#dvQ", "#dvRegion", "#dvField", "#dvType", "#dvSrc"].forEach(s => { $(s).value = ""; }); return render(); }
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
      const map = { dvRegion: "region", dvField: "field", dvType: "type", dvSrc: "src", dvSort: "sort" };
      if (map[e.target.id]) { st[map[e.target.id]] = e.target.value; st.page = 1; render(); }
    });
    let t; $("#dvQ").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; render(); }, 200); });
    show();
  }
  function refresh() { fillFilters(); if (document.body.classList.contains("is-dv")) show(); }

  return { mount, show, leave, refresh, open, keyOf };
})();
