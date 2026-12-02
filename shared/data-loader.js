/* =========================================================
   data-loader.js (Q2·Q3 공용) — 서버 없이 '수집 데이터 파일'을 읽는 도구
   - GitHub Actions(collector/collect.py)가 매주 만든 data/*.js 를 <script>로 다시 불러옴
     (GitHub Pages·로컬 파일 열기 모두 동작)
   - 데이터 원천 버튼: 마지막 수집 시각 표시, 누르면 자동 수집 안내창
   ========================================================= */
const DataLoader = (() => {
  const $ = (s) => document.querySelector(s);

  /** data 파일을 새로 읽어 window[varName] 반환(없으면 null) */
  function load(src, varName) {
    return new Promise((resolve) => {
      document.querySelectorAll(`script[data-loader="${varName}"]`).forEach(s => s.remove());
      try { delete window[varName]; } catch { window[varName] = undefined; }
      const s = document.createElement("script");
      s.src = `${src}?t=${Date.now()}`;
      s.dataset.loader = varName;
      s.onload = () => resolve(window[varName] || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }

  /** GitHub Pages 주소(https://아이디.github.io/저장소/…)에서 Actions 실행 페이지 주소 추정 */
  function actionsUrl() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    if (!m) return "";
    const repo = location.pathname.split("/").filter(Boolean)[0] || `${m[1]}.github.io`;
    return `https://github.com/${m[1]}/${repo}/actions/workflows/collect.yml`;
  }

  const fmt = (iso) => iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "-";

  function injectUi() {
    if ($("#dlModal")) return;
    document.head.insertAdjacentHTML("beforeend", `<style>
      .srv-chip{width:100%;margin-bottom:12px;padding:10px 14px;border-radius:10px;border:1px solid;font-size:14px;font-weight:800;text-align:left;cursor:pointer;font-family:inherit;line-height:1.5}
      .srv-chip small{display:block;font-weight:600;font-size:12px;opacity:.85}
      .srv-chip.off{background:#fde9ec;border-color:#f6c3cb;color:#e2475b}.srv-chip.on{background:#e3f6ee;border-color:#b5e6d0;color:#12a46b}.srv-chip:hover{filter:brightness(.97)}
      .dl-modal{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(15,23,42,.45)}.dl-modal.is-hidden{display:none}
      .dl-box{width:640px;max-width:calc(100vw - 40px);background:#fff;border-radius:18px;padding:26px 28px;box-shadow:0 24px 60px rgba(15,23,42,.25);display:grid;gap:14px}
      .dl-head{display:flex;justify-content:space-between;align-items:center}.dl-head h2{font-size:20px;font-weight:800;margin:0}
      .dl-x{border:0;background:none;font-size:26px;line-height:1;color:#8a94a6;cursor:pointer}
      .dl-box p{margin:0;font-size:14px;color:#5b6678;line-height:1.6}
      .dl-grid{display:grid;grid-template-columns:120px 1fr;gap:8px 12px;font-size:13.5px}.dl-grid b{color:#1b2433}.dl-grid span{color:#5b6678;word-break:break-all}
      .dl-steps{margin:0;padding-left:20px;display:grid;gap:6px;font-size:13.5px;color:#1b2433;line-height:1.6}
      .dl-steps code,.dl-grid code{background:#f1f4f9;padding:1px 6px;border-radius:5px;font-size:12.5px}
    </style>`);
    document.body.insertAdjacentHTML("beforeend", `<div class="dl-modal is-hidden" id="dlModal"><div class="dl-box" role="dialog">
      <div class="dl-head"><h2>자동 수집 안내</h2><button type="button" class="dl-x" id="dlClose" aria-label="닫기">×</button></div>
      <p>서버를 켜지 않습니다. <b>GitHub Actions</b>가 매주 월요일 09:00에 자동으로 수집해 데이터 파일을 갱신하고, 이 화면은 그 파일을 읽어 보여줍니다.</p>
      <div class="dl-grid" id="dlInfo"></div>
      <b style="font-size:14px">지금 바로 새로 수집하려면</b>
      <ol class="dl-steps" id="dlSteps"></ol>
      <div class="btn-row" style="margin-top:0"><a class="btn btn-ghost btn-mini" id="dlActions" target="_blank" rel="noopener">GitHub Actions 열기 ↗</a><button type="button" class="btn btn-primary btn-mini" id="dlReload">데이터 다시 불러오기</button></div>
    </div></div>`);
    $("#dlClose").addEventListener("click", () => $("#dlModal").classList.add("is-hidden"));
    $("#dlModal").addEventListener("click", e => { if (e.target.id === "dlModal") $("#dlModal").classList.add("is-hidden"); });
  }

  /**
   * 데이터 원천 버튼 연결
   * @param {{chip:string, file:string, secrets:string, getStatus:()=>({at?:string, label?:string}), onReload:()=>void}} opt
   */
  function bindChip(opt) {
    injectUi();
    const url = actionsUrl();
    const chip = $(opt.chip);
    const render = () => {
      const st = opt.getStatus() || {};
      chip.className = `srv-chip ${st.at ? "on" : "off"}`;
      chip.innerHTML = st.at ? `● 마지막 수집 ${fmt(st.at)}<small>${st.label || ""} · 매주 월 09:00 자동 ▸ 안내</small>`
        : `○ 아직 수집 데이터 없음<small>GitHub Actions 첫 실행 필요 ▸ 안내</small>`;
    };
    chip.addEventListener("click", () => {
      const st = opt.getStatus() || {};
      $("#dlInfo").innerHTML = `<b>데이터 파일</b><span><code>${opt.file}</code></span><b>마지막 수집</b><span>${fmt(st.at)}</span><b>자동 수집</b><span>매주 월요일 09:00(KST) · <code>.github/workflows/collect.yml</code></span><b>필요한 Secrets</b><span>${opt.secrets}</span>`;
      $("#dlSteps").innerHTML = `<li>GitHub 저장소 › <b>Actions</b> 탭 › <b>주간 자동 수집</b> 선택</li><li><b>Run workflow</b> 버튼 클릭(1~2분 소요)</li><li>완료 후 Pages 반영(약 1분)까지 기다렸다가 아래 <b>데이터 다시 불러오기</b></li>`;
      const a = $("#dlActions");
      if (url) { a.href = url; a.style.display = ""; } else a.style.display = "none";
      $("#dlReload").onclick = () => { $("#dlModal").classList.add("is-hidden"); opt.onReload(); };
      $("#dlModal").classList.remove("is-hidden");
    });
    render();
    return { render };
  }

  return { load, bindChip, actionsUrl, fmt };
})();
