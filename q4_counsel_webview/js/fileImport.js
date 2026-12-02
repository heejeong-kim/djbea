/* =========================================================
   fileImport.js - 파일 등록으로 구직자 정보 입력
   지원: CSV · XLSX/XLS · JSON · TXT · DOCX · PDF · HWPX
   1) 표 형식(CSV/XLSX/JSON) → 헤더 매핑, 여러 행이면 일괄 분석
   2) 문서 형식(TXT/DOCX/PDF/HWPX) → 텍스트 추출 후 항목 인식(Rule-based Extraction)
   ※ 실제 서비스에서는 추출 텍스트를 Claude API에 전달해 구조화(Structured Output)함
   ========================================================= */
const FileImport = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const norm = (s) => String(s ?? "").replace(/[\s()（）\[\]{}_·.\-:：*※/]/g, "").toLowerCase();
  const THIS_YEAR = new Date().getFullYear();

  /* ---------- 외부 라이브러리 지연 로딩 (필요한 형식일 때만 CDN 로드) ---------- */
  const LIBS = {
    xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
    mammoth: "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",
    pdf: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
    jszip: "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"
  };
  const loaded = {};
  function loadLib(key) {
    if (loaded[key]) return loaded[key];
    loaded[key] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = LIBS[key]; s.onload = res;
      s.onerror = () => { loaded[key] = null; rej(new Error("라이브러리 로드 실패(인터넷 연결 확인 필요)")); };
      document.head.appendChild(s);
    });
    return loaded[key];
  }

  /* ---------- 항목(필드) 별칭 사전 ---------- */
  const FIELD_ALIASES = {
    name:         ["이름", "성명", "성함", "구직자명", "name"],
    ageGroup:     ["연령대", "연령", "나이", "만나이", "age", "agegroup"],
    birth:        ["생년월일", "생년", "출생연도", "출생년도", "birth"],
    education:    ["최종학력", "학력", "education"],
    major:        ["전공", "전공계열", "계열", "학과", "major"],
    careerYears:  ["총경력", "경력년수", "경력연수", "경력기간", "총경력년", "careeryears", "경력"],
    recentJob:    ["최근직무", "최근직종", "직전직무", "이전직무", "최근경력직무", "recentjob", "직종", "직무"],
    careerDetail: ["주요경력", "경력내용", "업무내용", "경력사항", "경력상세", "담당업무", "주요업무", "careerdetail"],
    certs:        ["보유자격증", "자격증", "자격면허", "자격사항", "자격", "certs", "certificate"],
    digital:      ["디지털활용수준", "디지털활용", "컴퓨터활용수준", "pc활용", "디지털", "digital"],
    wish:         ["희망직무", "희망직종", "희망업무", "희망분야", "wish", "wishes"],
    region:       ["희망지역", "근무희망지역", "희망근무지", "거주지", "지역", "region"],
    salary:       ["희망월급여", "희망급여", "희망임금", "희망연봉", "희망월급", "급여", "salary"],
    workType:     ["희망근무형태", "근무형태", "고용형태", "worktype"],
    concern:      ["구직시가장고민되는점", "구직고민", "고민", "애로사항", "상담희망내용", "상담요청사항", "concern"]
  };
  const FIELD_LABEL = {
    name: "이름", ageGroup: "연령대", education: "최종학력", major: "전공", careerYears: "총 경력",
    recentJob: "최근 직무", careerDetail: "주요 경력", certs: "자격증", digital: "디지털 수준",
    wish: "희망 직무", region: "희망 지역", salary: "희망 급여", workType: "근무 형태", concern: "구직 고민"
  };
  // 긴 별칭 우선 매칭 (예: '희망직무'가 '직무'보다 먼저)
  const ALIAS_LIST = Object.entries(FIELD_ALIASES)
    .flatMap(([f, arr]) => arr.map(a => ({ f, a: norm(a) })))
    .sort((x, y) => y.a.length - x.a.length);

  function mapHeader(h) {
    const k = norm(h);
    if (!k || k.length > 20) return null;
    const exact = ALIAS_LIST.find(x => x.a === k);
    if (exact) return exact.f;
    const part = ALIAS_LIST.find(x => k.includes(x.a));
    return part ? part.f : null;
  }

  /* ---------- 값 정규화(Normalization) ---------- */
  const CERT_ALIASES = [
    ["컴활", "컴퓨터활용능력"], ["컴퓨터활용", "컴퓨터활용능력"], ["정처기", "정보처리기사"], ["정보처리", "정보처리기사"],
    ["지게차", "지게차운전기능사"], ["1종", "운전면허(1종)"], ["요양보호", "요양보호사"], ["사회복지", "사회복지사"],
    ["소방안전", "소방안전관리자"], ["공조냉동", "공조냉동기계기능사"], ["전기기능", "전기기능사"], ["품질경영", "품질경영기사"],
    ["산업안전", "산업안전기사"], ["전산회계", "전산회계"], ["전산세무", "전산세무"], ["물류관리", "물류관리사"],
    ["직업상담", "직업상담사"], ["평생교육", "평생교육사"], ["경비지도", "경비지도사"], ["cs리더스", "CS리더스관리사"],
    ["sqld", "SQLD"], ["itq", "ITQ"]
  ];
  function parseCerts(v) {
    const t = norm(Array.isArray(v) ? v.join(",") : v);
    const out = new Set();
    CERTS.forEach(c => { if (t.includes(norm(c))) out.add(c); });
    CERT_ALIASES.forEach(([a, c]) => { if (t.includes(a)) out.add(c); });
    return [...out];
  }

  function toAgeGroup(v) {
    const s = String(v ?? "").trim();
    if (!s) return "";
    if (AGE_GROUPS.includes(s)) return s;
    const dec = s.match(/([2-9])0\s*대/);
    if (dec) return Number(dec[1]) >= 6 ? "60대 이상" : `${dec[1]}0대`;
    const year = s.match(/(19[3-9]\d|200\d)/);
    const ageNum = s.match(/(?<!\d)(\d{2})\s*(세|살)?(?!\d)/);
    let age = year ? THIS_YEAR - Number(year[1]) : ageNum ? Number(ageNum[1]) : null;
    if (!age || age < 15 || age > 99) return "";
    if (age >= 60) return "60대 이상";
    return `${Math.max(2, Math.floor(age / 10))}0대`;
  }

  function toEducation(v) {
    const s = String(v ?? "");
    if (/대학원|석사|박사/.test(s)) return "대학원졸";
    if (/전문대|전문학사|2년제|3년제/.test(s)) return "전문대졸";
    if (/대졸|대학교|학사|4년제|대학\s*졸/.test(s)) return "대졸";
    if (/고졸|고등학교|검정고시/.test(s)) return "고졸";
    return "";
  }

  function toNumber(v) {
    const m = String(v ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  function toCareerYears(v) {
    const s = String(v ?? "");
    const y = s.match(/(\d+(?:\.\d+)?)\s*년/), mo = s.match(/(\d+)\s*개월/);
    if (y || mo) return Math.round((y ? Number(y[1]) : 0) + (mo ? Number(mo[1]) / 12 : 0));
    const n = toNumber(s);
    return n !== null && n <= 45 ? Math.round(n) : null;
  }

  function toSalary(v) {
    const s = String(v ?? "");
    let n = toNumber(s);
    if (n === null) return null;
    if (n >= 100000) n = n / 10000;           // 원 단위 → 만원
    if (/연봉/.test(s) || n >= 1000) n = n / 12; // 연봉 → 월급여
    return Math.max(150, Math.min(800, Math.round(n / 10) * 10));
  }

  function toDigital(v) {
    const s = String(v ?? "").trim();
    if (/^[1-4]$/.test(s)) return s;
    if (/전문|고급|매우/.test(s)) return "4";
    if (/능숙|상|우수|활용가능/.test(s)) return "3";
    if (/기초|하|초급|미숙|부족/.test(s)) return "1";
    if (/보통|중/.test(s)) return "2";
    return "";
  }

  function toRegion(v) {
    const s = String(v ?? "");
    const gu = ["유성구", "대덕구", "서구", "중구", "동구"].find(g => s.includes(g));
    if (gu) return gu;
    if (/세종|충남|충청|천안|공주|논산|계룡|금산/.test(s)) return "세종·충남 포함";
    if (/대전|무관|전역/.test(s)) return "대전 전역";
    return "";
  }

  function toWorkType(v) {
    const s = String(v ?? "");
    if (/정규/.test(s)) return "정규직";
    if (/계약|기간제/.test(s)) return "계약직";
    if (/시간제|파트|단시간|알바|아르바이트/.test(s)) return "시간제";
    if (/무관|상관/.test(s)) return "무관";
    return "";
  }

  // 텍스트 → 최근 직무(RECENT_JOBS) 추정
  function matchRecentJob(v) {
    const s = String(v ?? "");
    if (!s.trim()) return "";
    const exact = RECENT_JOBS.find(r => norm(s) === norm(r.name));
    if (exact) return exact.name;
    let best = "", bestScore = 0;
    RECENT_JOBS.forEach(r => {
      let score = 0;
      r.name.split("·").map(p => p.replace(/직$/, "")).forEach(p => { if (p && s.includes(p)) score += 3; });
      Object.entries(r.next).filter(([, w]) => w >= 5).forEach(([id]) => {
        const c = JOB_CLUSTERS.find(c => c.id === id);
        c.keywords.forEach(k => { if (s.includes(k)) score += 1; });
      });
      if (r.name.startsWith("경력단절") && /경력\s*단절|육아|공백|무경력|전업주부/.test(s)) score += 6;
      if (score > bestScore) { bestScore = score; best = r.name; }
    });
    return best;
  }

  // 텍스트 → 희망 직무(JOB_CLUSTERS) 최대 3개
  function matchWish(v) {
    const s = Array.isArray(v) ? v.join(",") : String(v ?? "");
    if (!s.trim()) return [];
    const scored = JOB_CLUSTERS.map(c => {
      let score = s.includes(c.name) ? 10 : 0;
      c.name.split("·").forEach(p => { if (s.includes(p)) score += 3; });
      c.keywords.forEach(k => { if (s.includes(k)) score += 1; });
      return { name: c.name, score };
    }).filter(x => x.score >= 3).sort((a, b) => b.score - a.score);
    return scored.slice(0, 3).map(x => x.name);
  }

  // 필드별 원본 값 → 설문 양식 값
  function normalizeField(f, v) {
    switch (f) {
      case "name": return String(v).trim().slice(0, 20);
      case "ageGroup": return toAgeGroup(v);
      case "birth": return toAgeGroup(v);
      case "education": return toEducation(v);
      case "major": return String(v).trim().slice(0, 30);
      case "careerYears": return toCareerYears(v);
      case "recentJob": return matchRecentJob(v);
      case "careerDetail": return String(v).trim().slice(0, 400);
      case "certs": return parseCerts(v);
      case "digital": return toDigital(v);
      case "wish": return matchWish(v);
      case "region": return toRegion(v);
      case "salary": return toSalary(v);
      case "workType": return toWorkType(v);
      case "concern": return String(v).trim().slice(0, 300);
      default: return "";
    }
  }
  const isEmpty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

  // 레코드 객체에 값 넣기 (출처 기록)
  function put(rec, f, raw, source) {
    if (f === "birth") f = "ageGroup";
    if (!FIELD_LABEL[f] || !isEmpty(rec.data[f])) return;
    const v = normalizeField(f, raw);
    if (isEmpty(v)) return;
    rec.data[f] = f === "careerYears" || f === "salary" ? String(v) : v;
    rec.source[f] = source;
  }
  const newRecord = () => ({ data: {}, source: {} });

  /* ---------- 1) 표 형식 처리 ---------- */
  function fromRows(rows) {
    rows = rows.filter(r => r.some(c => String(c ?? "").trim()));
    if (!rows.length) return [];
    // 가로형(첫 행 = 헤더) 판별
    const headerMap = rows[0].map(mapHeader);
    const hits = headerMap.filter(Boolean).length;
    if (hits >= 2) {
      return rows.slice(1).map(r => {
        const rec = newRecord();
        headerMap.forEach((f, i) => { if (f && !isEmpty(r[i])) put(rec, f, r[i], "표 헤더"); });
        // 경력 상세에서 최근 직무 · 자격증 보완 추론
        enrichFromText(rec, Object.values(r).join(" "));
        return rec;
      }).filter(rec => Object.keys(rec.data).length);
    }
    // 세로형(1열 = 항목명, 2열 = 값) 판별 → 상담신청서형 엑셀
    const kv = rows.filter(r => mapHeader(r[0]) && r.length > 1);
    if (kv.length >= 2) {
      const rec = newRecord();
      kv.forEach(r => put(rec, mapHeader(r[0]), r.slice(1).filter(Boolean).join(" "), "항목 라벨"));
      enrichFromText(rec, rows.map(r => r.join(" ")).join("\n"));
      return [rec];
    }
    // 인식 실패 → 전체를 텍스트로 처리
    return fromText(rows.map(r => r.join(" ")).join("\n"));
  }

  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    const delim = (text.split("\n")[0].match(/\t/g) || []).length > (text.split("\n")[0].match(/,/g) || []).length ? "\t" : ",";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch !== "\r") cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // 우리 시스템의 구조화 JSON(→ jsonPreview 형식)도 역변환 지원
  function fromJSON(text) {
    let obj = JSON.parse(text);
    const list = Array.isArray(obj) ? obj : Array.isArray(obj.applicants) ? obj.applicants : [obj];
    return list.map(o => {
      const flat = o.career && o.conditions ? {
        name: o.name, ageGroup: o.ageGroup, education: o.education, major: o.major,
        careerYears: o.career.years, recentJob: o.career.recentJob, careerDetail: o.career.detail,
        certs: o.certs, digital: o.digitalLevel, wish: o.wishes,
        region: o.conditions.region, salary: o.conditions.salary, workType: o.conditions.workType, concern: o.concern
      } : o;
      const rec = newRecord();
      Object.entries(flat).forEach(([k, v]) => {
        const f = FIELD_LABEL[k] ? k : mapHeader(k);
        if (f && !isEmpty(v)) put(rec, f, Array.isArray(v) ? v.join(",") : v, "JSON 키");
      });
      return rec;
    }).filter(rec => Object.keys(rec.data).length);
  }

  /* ---------- 2) 문서(비정형 텍스트) 처리 ---------- */
  const LABEL_RE = /^\s*[■□●○▶▷◆◇\-*•·\d.)]*\s*([가-힣A-Za-z ()/]{1,16}?)\s*[:：|]\s*(.+)$/;

  function fromText(text, fileName = "") {
    const rec = newRecord();
    const lines = text.split(/\r?\n/).map(l => l.replace(/\t+/g, " | ").trim()).filter(Boolean);
    // (a) '항목: 값' 형식
    lines.forEach(l => {
      const m = l.match(LABEL_RE);
      if (m) { const f = mapHeader(m[1]); if (f) put(rec, f, m[2], "항목 라벨"); }
      // 표 셀이 ' | '로 이어진 경우: 성명 | 김정호 | 연령 | 54세
      if (l.includes(" | ")) {
        const cells = l.split(" | ").map(c => c.trim());
        for (let i = 0; i < cells.length - 1; i++) {
          const f = mapHeader(cells[i]);
          if (f && cells[i].length <= 12 && !mapHeader(cells[i + 1])) put(rec, f, cells[i + 1], "표 셀");
        }
      }
    });
    // (b) 섹션 단위 수집: [경력 사항] 다음 줄들 → 다음 섹션 전까지 (여러 줄 경력 · 고민 대응)
    const isHeader = (l) => /^\s*[\[【<〈]/.test(l) || (/^[■□●▶◆]/.test(l) && !l.includes(":")) || (l.length <= 12 && !l.includes(":") && !!mapHeader(l));
    lines.forEach((l, i) => {
      if (!isHeader(l)) return;
      const f = mapHeader(l.replace(/[\[\]【】<>〈〉■□●▶◆]/g, ""));
      if (!["careerDetail", "certs", "concern"].includes(f) || !isEmpty(rec.data[f])) return;
      const body = [];
      for (let j = i + 1; j < lines.length && !isHeader(lines[j]); j++) body.push(lines[j]);
      if (body.length) put(rec, f, body.join(" / "), "섹션");
    });
    // (c) 라벨만 한 줄, 값은 다음 줄 (DOCX/PDF 표)
    lines.forEach((l, i) => {
      if (l.length > 12 || l.includes(":")) return;
      const f = mapHeader(l);
      const next = lines[i + 1];
      if (f && next && !mapHeader(next.length <= 12 ? next : "")) put(rec, f, next, "표 셀");
    });
    enrichFromText(rec, text, fileName);
    return Object.keys(rec.data).length ? [rec] : [];
  }

  // 본문 전체에서 누락 항목 추론 (Fallback)
  function enrichFromText(rec, text, fileName = "") {
    const T = text.replace(/\s+/g, " ");
    const infer = (f, v) => put(rec, f, v, "본문 추론");

    if (isEmpty(rec.data.name)) {
      const m = fileName.replace(/\.[^.]+$/, "").match(/[가-힣]{2,4}/g) || [];
      const stop = /이력서|자기소개|상담|신청|설문|구직자|양식|샘플|최종|수정|경력|기술서/;
      const cand = m.find(w => !stop.test(w));
      if (cand) put(rec, "name", cand, "파일명 추론");
    }
    if (isEmpty(rec.data.ageGroup)) {
      // 생년(라벨 필수) → 만 나이 → ○○대 → ○○년생 순으로 탐색 (재직기간 연도 오인 방지)
      const b = T.match(/(?:생년월일|생년|출생)\s*[:：]?\s*((?:19|20)\d{2})/) || T.match(/(?:만\s*)?(\d{2})\s*세/)
        || T.match(/([2-6]0)\s*대/) || T.match(/(19[4-9]\d|200\d)\s*년생/);
      if (b) infer("ageGroup", b[1].length === 4 ? b[1] : b[0]);
    }
    if (isEmpty(rec.data.education)) infer("education", T);
    if (isEmpty(rec.data.major)) {
      const m = T.match(/([가-힣]{2,10}(?:학과|공학|학부|전공))/);
      if (m) infer("major", m[1].replace(/학부|전공$/, ""));
    }
    if (isEmpty(rec.data.careerYears)) {
      const total = T.match(/총\s*경력\s*[:：]?\s*(\d+\s*년(?:\s*\d+\s*개월)?)/);
      if (total) infer("careerYears", total[1]);
      else {
        // 재직 기간(2003.03 ~ 2018.02 / 현재) 합산
        let months = 0;
        const re = /((?:19|20)\d{2})\s*[.\-/년]\s*(\d{1,2})?\s*월?\s*[~∼\-–]\s*(?:((?:19|20)\d{2})\s*[.\-/년]\s*(\d{1,2})?|(현재|재직))/g;
        let m;
        while ((m = re.exec(T))) {
          // 학력 · 교육 기간은 경력 합산에서 제외
          if (/학교|대학|졸업|입학|교육과정|훈련/.test(T.slice(m.index, m.index + m[0].length + 30))) continue;
          const s = Number(m[1]) * 12 + Number(m[2] || 1);
          const e = m[5] ? THIS_YEAR * 12 + new Date().getMonth() + 1 : Number(m[3]) * 12 + Number(m[4] || 12);
          if (e > s) months += e - s;
        }
        if (months) infer("careerYears", `${Math.round(months / 12)}년`);
        else {
          const ys = [...T.matchAll(/(?<!\d)(\d{1,2})\s*년\s*(간|동안|근무|재직|경력)?/g)].map(x => Number(x[1])).filter(n => n > 0 && n <= 45);
          if (ys.length) infer("careerYears", `${Math.max(...ys)}년`);
        }
      }
    }
    if (isEmpty(rec.data.certs)) infer("certs", T);
    if (isEmpty(rec.data.recentJob)) {
      // 경력 항목 중 연도가 가장 늦은(또는 '현재') 항목을 최근 직무 근거로 우선 사용
      const entries = String(rec.data.careerDetail || "").split(" / ").filter(Boolean);
      const yearOf = (e) => /현재|재직/.test(e) ? 9999 : Math.max(0, ...[...e.matchAll(/(19|20)\d{2}/g)].map(m => Number(m[0])));
      const latest = entries.sort((a, b) => yearOf(b) - yearOf(a))[0];
      const pick = latest && matchRecentJob(latest);
      if (pick) put(rec, "recentJob", pick, "최근 경력 추론");
      else infer("recentJob", rec.data.careerDetail ? `${rec.data.careerDetail} ${T}` : T);
    }
    if (isEmpty(rec.data.careerDetail)) {
      const kws = JOB_CLUSTERS.flatMap(c => c.keywords);
      const sents = T.split(/(?<=[.!?。]|다\.|함\.|음\.)\s+|\s\|\s/).filter(s => s.length > 8 && kws.some(k => s.includes(k)) && !LABEL_RE.test(s));
      if (sents.length) infer("careerDetail", sents.slice(0, 3).join(" "));
    }
    if (isEmpty(rec.data.digital)) {
      const m = T.match(/(디지털|컴퓨터|PC)\s*(활용)?\s*(능력|수준)?\s*[은는이가]?\s*[:：]?\s*(기초|보통|능숙|전문|상|중|하)/);
      if (m) infer("digital", m[4]);
    }
    if (isEmpty(rec.data.wish)) {
      const m = T.match(/희망\s*(직무|직종|분야|업무)\s*[:：]?\s*([^|\n]{2,60})/);
      if (m) infer("wish", m[2]);
    }
    if (isEmpty(rec.data.region)) {
      const m = T.match(/희망\s*(근무)?\s*지역\s*[:：]?\s*([^|\n]{2,30})/);
      infer("region", m ? m[2] : (/(유성구|대덕구|서구|중구|동구)/.exec(T) || [""])[0]);
    }
    if (isEmpty(rec.data.salary)) {
      const m = T.match(/희망\s*(월\s*급여|급여|연봉|임금|월급)\s*[:：]?\s*(?:월\s*)?([\d,]+\s*(만\s*원|원|만)?)/);
      if (m) infer("salary", `${m[1].includes("연봉") ? "연봉 " : ""}${m[2]}`);
    }
    if (isEmpty(rec.data.workType)) {
      const m = T.match(/(정규직|계약직|기간제|시간제|파트타임|단시간)/);
      if (m) infer("workType", m[1]);
    }
    if (isEmpty(rec.data.concern)) {
      const s = T.split(/(?<=[.!?]|함\.|음\.|다\.)\s+/).filter(x => /고민|걱정|어려움|애로|불안/.test(x));
      if (s.length) infer("concern", s.slice(0, 2).join(" "));
    }
  }

  /* ---------- 파일 형식별 텍스트 · 행 추출 ---------- */
  function decodeText(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); }
    catch { return new TextDecoder("euc-kr").decode(buf); } // 엑셀 저장 CSV(CP949) 대응
  }

  async function readFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const buf = await file.arrayBuffer();
    switch (ext) {
      case "csv": case "tsv": {
        const text = decodeText(buf);
        return { kind: "표(CSV)", records: fromRows(parseCSV(text)), text };
      }
      case "xlsx": case "xls": {
        await loadLib("xlsx");
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
        return { kind: `표(Excel · ${wb.SheetNames[0]} 시트)`, records: fromRows(rows), text: rows.map(r => r.join("\t")).join("\n") };
      }
      case "json": {
        const text = decodeText(buf);
        return { kind: "JSON", records: fromJSON(text), text };
      }
      case "txt": case "md": {
        const text = decodeText(buf);
        return { kind: "문서(텍스트)", records: fromText(text, file.name), text };
      }
      case "docx": {
        await loadLib("mammoth");
        const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
        return { kind: "문서(Word)", records: fromText(value, file.name), text: value };
      }
      case "pdf": {
        await loadLib("pdf");
        pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdf.replace("pdf.min.js", "pdf.worker.min.js");
        const doc = await pdfjsLib.getDocument({ data: buf }).promise;
        let text = "";
        for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
          const page = await doc.getPage(p);
          const tc = await page.getTextContent();
          // y좌표 기준으로 줄 단위 복원
          // y좌표로 줄 구분, x 간격이 글자 크기의 25% 이상일 때만 띄어쓰기 (글자 단위 분리 PDF 대응)
          let prev = null;
          tc.items.forEach(it => {
            if (!it.str) return;
            const [, , , h, x, y] = it.transform;
            if (prev) {
              if (Math.abs(y - prev.y) > 3) text += "\n";
              else if (x - prev.end > Math.abs(h) * 0.25 && !/\s$/.test(text) && !/^\s/.test(it.str)) text += " ";
            }
            text += it.str; prev = { y, end: x + it.width };
          });
          text += "\n";
        }
        if (text.replace(/\s/g, "").length < 20) throw new Error("PDF에서 텍스트를 찾지 못함(스캔 이미지 PDF는 OCR 필요)");
        return { kind: `문서(PDF · ${doc.numPages}쪽)`, records: fromText(text, file.name), text };
      }
      case "hwpx": {
        await loadLib("jszip");
        const zip = await JSZip.loadAsync(buf);
        const secs = Object.keys(zip.files).filter(n => /Contents\/section\d+\.xml$/i.test(n)).sort();
        let text = "";
        for (const n of secs) {
          const xml = await zip.file(n).async("string");
          // 문단(<hp:p>) 단위 줄바꿈, 텍스트(<hp:t>)만 추출
          text += xml.replace(/<\/hp:p>/g, "\n").replace(/<hp:tab\/>/g, "\t").replace(/<[^>]+>/g, "")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") + "\n";
        }
        return { kind: "문서(한글 HWPX)", records: fromText(text, file.name), text };
      }
      case "hwp":
        throw new Error("HWP(구형)는 브라우저에서 읽을 수 없음 → 한글에서 'HWPX' 또는 'PDF'로 저장 후 등록 필요");
      default:
        throw new Error(`지원하지 않는 형식임(.${ext})`);
    }
  }

  /* ---------- 화면 렌더링 ---------- */
  let current = [];   // 현재 파일에서 추출된 레코드 목록
  let lastBatch = []; // 일괄 분석 결과

  const DEFAULTS = { region: "대전 전역", salary: "250", workType: "정규직", digital: "2", careerYears: "0", certs: [], wish: [] };
  const fmt = (f, v) => Array.isArray(v) ? v.join(", ")
    : f === "careerYears" ? `${v}년` : f === "salary" ? `${v}만원`
    : f === "digital" ? Analyzer.DIGITAL_LABEL[v] : v;

  function renderReview(rec, file) {
    const fields = Object.keys(FIELD_LABEL);
    const found = fields.filter(f => !isEmpty(rec.data[f])).length;
    const srcCls = (s) => /추론/.test(s) ? "src-guess" : "src-sure";
    return `
      <div class="review-head">
        <div><b>${esc(file.name)}</b><span>${esc(file.kind)} · ${fields.length}개 항목 중 <em>${found}개 인식</em></span></div>
        <div class="review-actions">
          <button type="button" class="btn btn-ghost" data-act="apply" data-i="0">설문에 반영 후 검토</button>
          <button type="button" class="btn btn-primary" data-act="analyze" data-i="0">바로 AI 분석 →</button>
        </div>
      </div>
      <table class="review-table">
        <thead><tr><th>항목</th><th>추출 값</th><th>인식 근거</th></tr></thead>
        <tbody>${fields.map(f => {
          const v = rec.data[f];
          return `<tr class="${isEmpty(v) ? "is-miss" : ""}">
            <th>${FIELD_LABEL[f]}</th>
            <td>${isEmpty(v) ? "확인 필요" : esc(fmt(f, v))}</td>
            <td>${isEmpty(v) ? `<span class="src src-miss">미인식</span>` : `<span class="src ${srcCls(rec.source[f])}">${rec.source[f]}</span>`}</td>
          </tr>`;
        }).join("")}</tbody>
      </table>
      <p class="review-note">※ '본문 추론' 항목은 상담사가 설문 화면에서 확인 후 수정 권장함. 실제 서비스에서는 Claude API가 문맥 기반으로 추출함</p>`;
  }

  function renderBatch(recs, file) {
    lastBatch = recs.map(rec => {
      const raw = { ...DEFAULTS, ...rec.data };
      const r = raw.recentJob ? Analyzer.run(raw) : null;
      return { rec, r };
    });
    const ok = lastBatch.filter(x => x.r).length;
    return `
      <div class="review-head">
        <div><b>${esc(file.name)}</b><span>${esc(file.kind)} · 구직자 <em>${recs.length}명</em> 인식 · 분석 가능 ${ok}명</span></div>
        <div class="review-actions">
          <button type="button" class="btn btn-ghost" data-act="export">일괄 결과 CSV 저장</button>
        </div>
      </div>
      <div class="batch-wrap">
      <table class="batch-table">
        <thead><tr><th>#</th><th>이름</th><th>연령대</th><th>최근 직무</th><th>추천 1순위 직업군</th><th>적합도</th><th>준비도</th><th></th></tr></thead>
        <tbody>${lastBatch.map(({ rec, r }, i) => {
          const d = rec.data;
          return `<tr>
            <td>${i + 1}</td>
            <td><b>${esc(d.name || "-")}</b></td>
            <td>${esc(d.ageGroup || "-")}</td>
            <td>${d.recentJob ? esc(d.recentJob) : `<span class="src src-miss">확인 필요</span>`}</td>
            <td>${r ? `<b>${r.ranks[0].name}</b><small> · ${r.ranks[1].name}</small>` : "-"}</td>
            <td>${r ? `<span class="score-pill">${r.ranks[0].score}</span>` : "-"}</td>
            <td>${r ? `${r.readiness.total}점` : "-"}</td>
            <td class="row-act">
              <button type="button" class="btn-line" data-act="apply" data-i="${i}">불러오기</button>
              <button type="button" class="btn-line is-primary" data-act="analyze" data-i="${i}" ${r ? "" : "disabled"}>리포트</button>
            </td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
      <p class="review-note">※ 행을 '불러오기'하면 설문 양식에 채워지고, '리포트'를 누르면 해당 구직자 상담 리포트를 바로 생성함</p>`;
  }

  async function handleFile(file) {
    const box = $("#importResult");
    if (file.size > 15 * 1024 * 1024) return CounselApp.toast("15MB 이하 파일만 등록 가능함");
    box.innerHTML = `<div class="import-loading"><div class="spinner sm"></div>‘${esc(file.name)}’ 파일을 읽고 항목을 추출하는 중…</div>`;
    try {
      const { kind, records, text } = await readFile(file);
      current = records;
      const info = { name: file.name, kind };
      if (!records.length) {
        box.innerHTML = `<div class="import-error">인식된 구직자 정보가 없음. 양식 파일(CSV)을 내려받아 항목명을 맞춰 다시 등록해야 함</div>`;
      } else if (records.length === 1) {
        box.innerHTML = renderReview(records[0], info);
      } else {
        box.innerHTML = renderBatch(records, info);
      }
      box.insertAdjacentHTML("beforeend", `
        <details class="raw-text"><summary>추출 원문 보기 (${text.length.toLocaleString()}자)</summary><pre>${esc(text.slice(0, 5000))}</pre></details>`);
      CounselApp.toast(`${records.length}명의 구직자 정보를 인식함`);
    } catch (err) {
      console.error(err);
      box.innerHTML = `<div class="import-error">${esc(err.message || "파일을 읽지 못함")}</div>`;
    }
  }

  /* ---------- 양식 · 결과 내려받기 ---------- */
  const TEMPLATE_HEADERS = ["이름", "연령대", "최종학력", "전공", "총경력(년)", "최근직무", "주요경력", "보유자격증", "디지털활용수준", "희망직무", "희망지역", "희망월급여(만원)", "근무형태", "구직고민"];
  const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  function download(name, content, type) {
    const blob = new Blob(["﻿" + content], { type });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function downloadTemplate() {
    const rows = PRESETS.map(({ data: d }) => [d.name, d.ageGroup, d.education, d.major, d.careerYears, d.recentJob, d.careerDetail,
      d.certs.join(", "), Analyzer.DIGITAL_LABEL[d.digital], d.wish.join(", "), d.region, d.salary, d.workType, d.concern]);
    download("구직자_일괄등록_양식.csv", [TEMPLATE_HEADERS, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  }
  function exportBatch() {
    if (!lastBatch.length) return;
    const head = ["이름", "연령대", "최근직무", "추천1순위", "적합도1", "추천2순위", "추천3순위", "준비도", "강점(S)", "약점(W)", "상담 질문 1"];
    const rows = lastBatch.map(({ rec, r }) => {
      const d = rec.data;
      return r ? [d.name, d.ageGroup, d.recentJob, r.ranks[0].name, r.ranks[0].score, r.ranks[1].name, r.ranks[2].name,
        r.readiness.total, r.swot.S.join(" / "), r.swot.W.join(" / "), r.questions[0]]
        : [d.name, d.ageGroup, "확인 필요", "", "", "", "", "", "", "", ""];
    });
    const stamp = new Date().toISOString().slice(0, 10);
    download(`상담사전분석_일괄결과_${stamp}.csv`, [head, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
    CounselApp.toast("일괄 분석 결과 CSV를 저장함");
  }

  /* ---------- 초기화 ---------- */
  function init() {
    const drop = $("#dropZone"), input = $("#fileInput");
    drop.addEventListener("click", () => input.click());
    drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("change", () => { if (input.files[0]) handleFile(input.files[0]); input.value = ""; });
    ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("is-over"); }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("is-over"); }));
    drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });

    $("#btnTemplate").addEventListener("click", downloadTemplate);
    $("#importResult").addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act, rec = current[Number(btn.dataset.i)];
      if (act === "export") return exportBatch();
      if (!rec) return;
      CounselApp.fill(rec.data, { highlight: Object.keys(rec.data), label: rec.data.name || "구직자" });
      if (act === "apply") CounselApp.setMode("manual");
      if (act === "analyze") CounselApp.analyze();
    });
  }

  return { init, readFile, fromText, fromRows };
})();
