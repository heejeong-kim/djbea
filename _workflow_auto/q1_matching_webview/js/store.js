/* =========================================================
   store.js - Q1 데이터 입출력(서버 없음)
   · JobSource   : data/jobs.js(웹·Notion 수집 공고) 다시 불러오기
   · SeekerStore : 구직자 정보 JSON 저장·불러오기
       ① data/seekers.js(= data/seekers.json) 파일에서 불러옴
       ② 새로 저장한 구직자는 브라우저에 보관(localStorage) — 같은 PC·브라우저에서 유지
       ③ 'data 폴더 연결'(Chrome·Edge) 시 data/seekers.json·seekers.js 파일에 직접 저장
       ④ JSON 내보내기·불러오기로 다른 PC·GitHub 저장소와 공유
   ========================================================= */
const JobSource = (() => {
  async function load() {
    const d = await DataLoader.load("data/jobs.js", "Q1_JOBS");
    if (!d || !Array.isArray(d.jobs)) throw new Error("채용공고 데이터(data/jobs.js)가 없음 — GitHub Actions '주간 자동 수집'을 실행하세요");
    return d;
  }
  return { load };
})();

const SeekerStore = (() => {
  const KEY = "q1.seekers.v1";
  let fileSeekers = [], dirHandle = null;

  const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const writeLocal = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };

  const ts = (v) => Date.parse(v) || 0;                   // 시간대 표기가 달라도(+09:00 · Z) 실제 시각으로 비교
  /** 파일(seekers.js) + 브라우저 보관분을 id 기준으로 합침(최근 수정본 우선) */
  function all() {
    const map = new Map();
    [...fileSeekers.map(s => ({ ...s, _from: "file" })), ...readLocal().map(s => ({ ...s, _from: "local" }))].forEach(s => {
      const cur = map.get(s.id);
      if (!cur || ts(s.updatedAt) > ts(cur.updatedAt)) map.set(s.id, s);
    });
    return [...map.values()].filter(s => !s._deleted).sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
  }

  async function load() {
    const d = await DataLoader.load("data/seekers.js", "Q1_SEEKERS");
    fileSeekers = d?.seekers || [];
    return all();
  }

  const clean = (s) => { const { _from, ...rest } = s; return rest; };
  const doc = () => ({
    _설명: "Q1 구직자 정보 원본(JSON). 공개 저장소에는 실명·연락처 등 개인정보를 넣지 말고 비식별 정보만 저장",
    updatedAt: new Date().toISOString(), seekers: all().map(clean)
  });

  /** 저장: id 없으면 새로 부여. 폴더가 연결돼 있으면 파일에도 기록 */
  async function save(s) {
    const prev = s.id ? all().find(x => x.id === s.id) : null;
    const now = new Date(Math.max(Date.now(), ts(prev?.updatedAt) + 1000)).toISOString();   // 수정본이 항상 최신이 되도록
    // 기존 항목의 다른 값(상태 등)은 유지하고 새 값으로 덮어씀
    const item = { ...(prev ? clean(prev) : {}), ...clean(s), id: s.id || `S${Date.now().toString(36).toUpperCase()}`, createdAt: s.createdAt || prev?.createdAt || now, updatedAt: now };
    const local = readLocal().filter(x => x.id !== item.id);
    local.push(item);
    const ok = writeLocal(local);
    const fileOk = await writeFolder();
    return { item, where: fileOk ? "file" : ok ? "local" : "memory" };
  }

  async function remove(id) {
    const target = all().find(s => s.id === id);
    if (!target) return;
    const local = readLocal().filter(x => x.id !== id);
    if (target._from === "file") local.push({ ...clean(target), _deleted: true, updatedAt: new Date().toISOString() });
    writeLocal(local);
    await writeFolder();
  }

  /** seekers.json 내려받기 */
  function exportJson() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc(), null, 1)], { type: "application/json" }));
    a.download = "seekers.json"; a.click();
  }

  /** seekers.json 불러오기(브라우저 보관분에 합침) */
  async function importJson(file) {
    const d = JSON.parse(await file.text());
    const list = Array.isArray(d) ? d : d.seekers;
    if (!Array.isArray(list)) throw new Error("seekers 배열이 없는 JSON입니다");
    const local = readLocal().filter(x => !list.some(n => n.id === x.id));
    writeLocal([...local, ...list.map(s => ({ ...s, id: s.id || `S${Math.random().toString(36).slice(2, 8).toUpperCase()}`, updatedAt: s.updatedAt || new Date().toISOString() }))]);
    await writeFolder();
    return list.length;
  }

  /** data 폴더 연결(Chrome·Edge, File System Access API) */
  async function connectFolder() {
    if (!window.showDirectoryPicker) throw new Error("이 브라우저는 폴더 직접 저장을 지원하지 않음 — JSON 내보내기를 사용하세요");
    const h = await window.showDirectoryPicker({ mode: "readwrite" });
    try { await h.getFileHandle("jobs.js"); } catch { throw new Error("q1_matching_webview/data 폴더를 선택하세요(jobs.js가 있는 폴더)"); }
    dirHandle = h;
    await writeFolder();
    return h.name;
  }

  async function writeFolder() {
    if (!dirHandle) return false;
    const d = doc();
    const put = async (name, text) => { const w = await (await dirHandle.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); };
    await put("seekers.json", JSON.stringify(d, null, 1));
    await put("seekers.js", `/* 자동 생성 — 웹뷰 저장(${new Date().toLocaleString("ko-KR")}) */\nwindow.Q1_SEEKERS = ${JSON.stringify(d)};\n`);
    fileSeekers = d.seekers;
    writeLocal([]);                                   // 파일에 반영했으므로 브라우저 보관분 비움
    return true;
  }

  const status = () => ({ file: fileSeekers.length, local: readLocal().filter(s => !s._deleted).length, connected: !!dirHandle, folderApi: !!window.showDirectoryPicker });
  return { load, all, save, remove, exportJson, importJson, connectFolder, status };
})();
