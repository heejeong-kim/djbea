/* =========================================================
   json-store.js - 서버 없이 쓰는 「JSON 파일 + 브라우저」 저장소(공용)
   ① data/<name>.js(= data/<name>.json)에서 불러옴 — 어느 PC에서 열어도 같은 목록
   ② 새로 저장한 항목은 브라우저(localStorage)에 보관 — 파일 미반영 표시
   ③ 'data 폴더 연결'(Chrome·Edge) 시 data/<name>.json·<name>.js 파일에 바로 저장
   ④ JSON 내보내기·불러오기로 다른 PC·GitHub 저장소와 공유
   사용: const store = JsonStore.create({ name: "surveys", varName: "Q4_SURVEYS", listKey: "surveys", localKey: "q4.surveys.v2", idPrefix: "V" })
   ========================================================= */
const JsonStore = (() => {
  function create(o) {
    const NOTE = o.note || "공개 저장소에는 실명·연락처 등 개인정보를 넣지 말고 비식별 정보만 저장";
    let fileItems = [], dirHandle = null;
    const ts = (v) => Date.parse(v) || 0;                 // 시간대 표기가 달라도(+09:00 · Z) 실제 시각으로 비교
    const readLocal = () => { try { return JSON.parse(localStorage.getItem(o.localKey) || "[]"); } catch { return []; } };
    const writeLocal = (l) => { try { localStorage.setItem(o.localKey, JSON.stringify(l)); return true; } catch { return false; } };
    const clean = (x) => { const { _from, ...rest } = x; return rest; };
    let seq = 0;                                          // 같은 밀리초에 여러 건 저장해도 id가 겹치지 않도록
    const newId = () => `${o.idPrefix || "S"}${Date.now().toString(36).toUpperCase()}${(seq++ % 1296).toString(36).toUpperCase().padStart(2, "0")}`;

    /** 파일 + 브라우저 보관분을 id 기준으로 합침(최근 수정본 우선, 삭제 표시는 숨김) */
    function all() {
      const map = new Map();
      [...fileItems.map(x => ({ ...x, _from: "file" })), ...readLocal().map(x => ({ ...x, _from: "local" }))].forEach(x => {
        const cur = map.get(x.id);
        if (!cur || ts(x.updatedAt) > ts(cur.updatedAt)) map.set(x.id, x);
      });
      return [...map.values()].filter(x => !x._deleted).sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
    }
    async function load() {
      const d = await DataLoader.load(`data/${o.name}.js`, o.varName);
      fileItems = d?.[o.listKey] || [];
      return all();
    }
    const doc = () => ({ _설명: `${o.title || o.name} 원본(JSON). ${NOTE}`, updatedAt: new Date().toISOString(), [o.listKey]: all().map(clean) });

    /** 저장: id가 없으면 match(항목)로 기존 항목을 찾고, 그래도 없으면 새 id */
    async function save(item, match) {
      const prev = item.id ? all().find(x => x.id === item.id) : (match ? all().find(match) : null);
      const now = new Date(Math.max(Date.now(), ts(prev?.updatedAt) + 1000)).toISOString();   // 수정본이 항상 최신이 되도록
      const next = { ...(prev ? clean(prev) : {}), ...clean(item), id: prev?.id || item.id || newId(), createdAt: prev?.createdAt || now, updatedAt: now };
      writeLocal([...readLocal().filter(x => x.id !== next.id), next]);
      const fileOk = await writeFolder();
      return { item: next, prev, where: fileOk ? "file" : "local" };
    }
    async function remove(id) {
      const t = all().find(x => x.id === id); if (!t) return;
      const local = readLocal().filter(x => x.id !== id);
      if (t._from === "file") local.push({ ...clean(t), _deleted: true, updatedAt: new Date().toISOString() });
      writeLocal(local); await writeFolder();
    }
    function exportJson() {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(doc(), null, 1)], { type: "application/json" }));
      a.download = `${o.name}.json`; a.click();
    }
    async function importJson(file) {
      const d = JSON.parse(await file.text());
      const list = Array.isArray(d) ? d : d[o.listKey];
      if (!Array.isArray(list)) throw new Error(`${o.listKey} 배열이 없는 JSON입니다`);
      writeLocal([...readLocal().filter(x => !list.some(n => n.id === x.id)), ...list.map(x => ({ ...x, id: x.id || newId(), updatedAt: x.updatedAt || new Date().toISOString() }))]);
      await writeFolder();
      return list.length;
    }
    /** 예전 브라우저 보관분을 옮겨 담기(한 번만) */
    function migrate(oldKey, mapFn) {
      try {
        const old = JSON.parse(localStorage.getItem(oldKey) || "[]");
        if (!old.length) return 0;
        writeLocal([...readLocal(), ...old.map(mapFn)]);
        localStorage.removeItem(oldKey);
        return old.length;
      } catch { return 0; }
    }
    async function connectFolder() {
      if (!window.showDirectoryPicker) throw new Error("이 브라우저는 폴더 직접 저장을 지원하지 않음 — JSON 내보내기를 사용하세요");
      const h = await window.showDirectoryPicker({ mode: "readwrite" });
      try { await h.getFileHandle(`${o.name}.json`); } catch { throw new Error(`${o.folderHint || "data"} 폴더를 선택하세요(${o.name}.json이 있는 폴더)`); }
      dirHandle = h; await writeFolder();
      return h.name;
    }
    async function writeFolder() {
      if (!dirHandle) return false;
      const d = doc();
      const put = async (n, t) => { const w = await (await dirHandle.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); };
      await put(`${o.name}.json`, JSON.stringify(d, null, 1));
      await put(`${o.name}.js`, `/* 자동 생성 — 웹뷰 저장(${new Date().toLocaleString("ko-KR")}) */\nwindow.${o.varName} = ${JSON.stringify(d)};\n`);
      fileItems = d[o.listKey]; writeLocal([]);
      return true;
    }
    const status = () => ({ file: fileItems.length, local: readLocal().filter(x => !x._deleted).length, connected: !!dirHandle, folderApi: !!window.showDirectoryPicker });
    return { load, all, save, remove, exportJson, importJson, connectFolder, migrate, status };
  }
  return { create };
})();
