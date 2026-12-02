/* =========================================================
   collect-now.js - 「⟳ 지금 수집」(Q1~Q3 공용)
   매주 월 09:00 자동 수집을 기다리지 않고, 버튼으로 GitHub Actions '주간 자동 수집'을 바로 실행
   ① 수집 요청: GitHub API workflow_dispatch(target = q1·q2·q3)
   ② 실행 확인: Actions 실행 상태를 5초마다 확인(대기 → 실행 중 → 완료)
   ③ 반영 확인: 수집 결과가 커밋되면 GitHub Pages가 다시 배포됨 → 데이터 파일이 바뀔 때까지 확인 후 화면 갱신
   · 필요한 것: GitHub 토큰(Fine-grained · 이 저장소만 · Actions: Read and write) — 이 브라우저에만 저장, 코드·저장소에는 저장하지 않음
   · 로컬(file://)로 열었을 때: GitHub 저장소 데이터만 갱신됨 → 로컬 폴더는 git pull 또는 로컬 수집 명령으로 반영
   ========================================================= */
const CollectNow = (() => {
  const TOKEN_KEY = "gh.collect.token";
  const WORKFLOW = "collect.yml";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // 저장소: GitHub Pages 주소에서 추출(로컬이면 기본 저장소)
  function repo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    const seg = location.pathname.split("/").filter(Boolean);
    return m ? { owner: m[1], name: seg[0] || `${m[1]}.github.io` } : { owner: "heejeong-kim", name: "djbea" };
  }
  const token = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
  const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* 저장 불가 */ } };

  async function gh(path, opt = {}) {
    const { owner, name } = repo();
    const res = await fetch(`https://api.github.com/repos/${owner}/${name}${path}`, {
      ...opt, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token()}`, "X-GitHub-Api-Version": "2022-11-28", ...(opt.headers || {}) }
    });
    if (res.status === 401) throw new Error("토큰이 유효하지 않음(만료·오타) — 토큰을 다시 입력하세요");
    if (res.status === 403 || res.status === 404) throw new Error("권한 없음 — 토큰의 저장소 범위와 'Actions: Read and write' 권한을 확인하세요");
    if (!res.ok) throw new Error(`GitHub API 오류 ${res.status}`);
    return res.status === 204 ? null : res.json();
  }

  /* ---------- 진행 창 ---------- */
  function css() {
    if (document.getElementById("cn-style")) return;
    document.head.insertAdjacentHTML("beforeend", `<style id="cn-style">
      .cn-mask{position:fixed;inset:0;z-index:90;background:rgba(15,23,42,.4);display:grid;place-items:center}
      .cn-box{width:560px;max-width:92vw;background:var(--panel,#fff);color:var(--text,#111);border:1px solid var(--line,#ddd);border-radius:var(--radius,14px);padding:26px;box-shadow:0 24px 60px rgba(15,23,42,.25);display:grid;gap:14px}
      .cn-box h3{font-size:19px;font-weight:700}
      .cn-box p,.cn-box li{font-size:14px;line-height:1.65;color:var(--sub,#555)}
      .cn-box ol{padding-left:18px;display:grid;gap:4px}
      .cn-box input{width:100%;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:13px}
      .cn-steps{list-style:none;padding:0;display:grid;gap:8px}
      .cn-steps li{display:grid;grid-template-columns:24px 1fr;gap:8px;align-items:start;color:var(--muted,#999)}
      .cn-steps li i{font-style:normal;text-align:center}
      .cn-steps li.run{color:var(--text,#111);font-weight:600} .cn-steps li.ok{color:var(--green,#16a34a)} .cn-steps li.err{color:var(--red,#dc2626)}
      .cn-steps small{display:block;font-weight:400;color:var(--muted,#999);font-size:12.5px}
      .cn-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
      .cn-row .cn-left{margin-right:auto;font-size:12.5px;color:var(--muted,#999);align-self:center}
      .cn-box a{color:var(--primary,#2563eb)}
      .cn-code{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:12.5px;background:var(--bg,#f5f5f5);border:1px solid var(--line,#ddd);border-radius:8px;padding:10px;word-break:break-all}
    </style>`);
  }
  function modal(html) {
    css();
    document.querySelector(".cn-mask")?.remove();
    document.body.insertAdjacentHTML("beforeend", `<div class="cn-mask"><div class="cn-box">${html}</div></div>`);
    const box = document.querySelector(".cn-box");
    box.addEventListener("click", e => { if (e.target.dataset.cn === "close") document.querySelector(".cn-mask")?.remove(); });
    return box;
  }

  // 토큰 입력(최초 1회)
  function askToken(label) {
    const { owner, name } = repo();
    return new Promise(resolve => {
      const box = modal(`<h3>⟳ ${esc(label)} 지금 수집 · GitHub 연결</h3>
        <p>지금 수집은 GitHub Actions의 '주간 자동 수집'을 바로 실행함. 처음 한 번 <b>GitHub 토큰</b>이 필요함.</p>
        <ol><li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Fine-grained 토큰 만들기 ↗</a></li>
          <li>Repository access: <b>Only select repositories → ${esc(owner)}/${esc(name)}</b></li>
          <li>Permissions › Repository › <b>Actions: Read and write</b> (나머지는 그대로)</li>
          <li>생성된 토큰(github_pat_…)을 아래에 붙여 넣기</li></ol>
        <input type="password" placeholder="github_pat_..." autocomplete="off" data-cn="token" />
        <p style="font-size:12.5px">토큰은 <b>이 브라우저에만</b> 저장되고 코드·저장소에는 저장되지 않음. 공용 PC에서는 사용 후 '토큰 지우기'를 누르세요.</p>
        <div class="cn-row"><button type="button" class="btn btn-ghost btn-mini" data-cn="close">취소</button><button type="button" class="btn btn-primary btn-mini" data-cn="save">저장하고 수집 시작</button></div>`);
      box.querySelector("[data-cn=save]").addEventListener("click", () => {
        const v = box.querySelector("[data-cn=token]").value.trim();
        if (!v) return;
        setToken(v); resolve(true);
      });
      box.querySelector("[data-cn=close]").addEventListener("click", () => resolve(false));
    });
  }

  /**
   * now({ target: "q1", label: "Q1 매칭 공고", file: "data/jobs.js", varName: "Q1_JOBS", stamp: d => d.generatedAt, onDone: async () => {} })
   */
  async function now(o) {
    if (!token() && !(await askToken(o.label))) return;
    const { owner, name } = repo();
    const local = location.protocol === "file:";
    const steps = ["수집 요청(GitHub Actions)", "수집 실행 중", local ? "GitHub 저장소 데이터 갱신" : "GitHub Pages 반영 확인", "화면 데이터 갱신"];
    const box = modal(`<h3>⟳ ${esc(o.label)} 지금 수집</h3>
      <ul class="cn-steps">${steps.map(s => `<li><i>○</i><span>${esc(s)}<small></small></span></li>`).join("")}</ul>
      <div class="cn-msg"></div>
      <div class="cn-row"><span class="cn-left"><a href="#" data-cn="forget">토큰 지우기</a></span>
        <a class="btn btn-ghost btn-mini" target="_blank" rel="noopener" href="https://github.com/${owner}/${name}/actions/workflows/${WORKFLOW}">Actions 보기 ↗</a>
        <button type="button" class="btn btn-primary btn-mini" data-cn="close">닫기</button></div>`);
    box.querySelector("[data-cn=forget]").addEventListener("click", e => { e.preventDefault(); setToken(""); e.target.textContent = "토큰을 지웠습니다"; });
    const li = [...box.querySelectorAll(".cn-steps li")];
    const set = (i, cls, note) => { li[i].className = cls; li[i].querySelector("i").textContent = cls === "ok" ? "✓" : cls === "err" ? "✕" : cls === "run" ? "●" : "○"; if (note !== undefined) li[i].querySelector("small").innerHTML = note; };
    const msg = (html) => { box.querySelector(".cn-msg").innerHTML = html; };
    const before = o.stamp(window[o.varName] || {});
    const t0 = Date.now();
    try {
      // ① 수집 요청
      set(0, "run");
      await gh(`/actions/workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main", inputs: { target: o.target } }) });
      set(0, "ok", `${esc(owner)}/${esc(name)} · 대상 ${esc(o.target)}`);

      // ② 실행 상태 확인(방금 요청한 실행 찾기)
      set(1, "run", "실행 대기 중…");
      let runInfo = null;
      for (let i = 0; i < 120 && !(runInfo && runInfo.status === "completed"); i++) {
        await sleep(5000);
        const d = await gh(`/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=5`);
        runInfo = (d.workflow_runs || []).find(r => new Date(r.created_at).getTime() >= t0 - 60000) || runInfo;
        const sec = Math.round((Date.now() - t0) / 1000);
        if (runInfo) set(1, "run", `${runInfo.status === "queued" ? "대기" : "실행 중"} · ${sec}초 · <a href="${runInfo.html_url}" target="_blank" rel="noopener">실행 로그 ↗</a>`);
      }
      if (!runInfo || runInfo.status !== "completed") throw new Error("10분 안에 끝나지 않음 — Actions 화면에서 진행 상황을 확인하세요");
      if (runInfo.conclusion !== "success") throw new Error(`수집 실패(${runInfo.conclusion}) — 실행 로그에서 원인 확인(Secrets 미등록·권한 등)`);
      set(1, "ok", `완료 · ${Math.round((Date.now() - t0) / 1000)}초 · <a href="${runInfo.html_url}" target="_blank" rel="noopener">실행 로그 ↗</a>`);

      // ③ 반영 확인
      if (local) {
        set(2, "ok", "저장소의 data 파일이 갱신됨(커밋)");
        set(3, "err", "로컬 폴더에는 아직 반영되지 않음");
        msg(`<p>지금 로컬 파일로 열려 있음. 로컬 폴더에 반영하려면 둘 중 하나를 실행하세요.</p>
          <div class="cn-code">git pull</div><p style="font-size:12.5px">또는 로컬에서 직접 수집(키가 담긴 collector/.env 필요):</p>
          <div class="cn-code">python3 _workflow_auto/collector/collect.py ${esc(o.target)}</div>`);
        return;
      }
      set(2, "run", "GitHub Pages 재배포 대기(보통 1~2분)…");
      let changed = false, data = null;
      for (let i = 0; i < 30 && !changed; i++) {
        await sleep(i ? 10000 : 5000);
        data = await DataLoader.load(o.file, o.varName).catch(() => null);
        changed = data && o.stamp(data) !== before;
      }
      if (!changed) {
        set(2, "err", "데이터가 바뀌지 않음");
        msg(`<p>수집은 끝났지만 새 데이터가 없음. 실행 로그에 <b>'건너뜀 — 키 없음'</b>이 있으면 저장소 Settings › Secrets에 키를 등록하세요. 수집 결과가 이전과 같아 '변경 없음'일 수도 있음.</p>`);
        return;
      }
      set(2, "ok", `반영됨 · ${esc(o.stamp(data))}`);
      // ④ 화면 갱신
      set(3, "run");
      await o.onDone?.(data);
      set(3, "ok", "최신 데이터로 다시 불러옴");
      msg(`<p>수집이 끝나고 화면을 최신 데이터로 바꿨음. (${Math.round((Date.now() - t0) / 1000)}초)</p>`);
    } catch (err) {
      const i = li.findIndex(x => x.className === "run");
      set(i < 0 ? 0 : i, "err", esc(err.message));
      if (/토큰/.test(err.message)) setToken("");
      msg(`<p>${esc(err.message)}</p>`);
    }
  }

  return { now, repo, forget: () => setToken("") };
})();
