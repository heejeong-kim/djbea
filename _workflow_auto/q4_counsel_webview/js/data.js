/* =========================================================
   data.js - 샘플 데이터 (자격증 · 직업군 · 경력 · 유사 구직자 풀)
   ※ 실제 서비스에서는 상담 이력 DB / 고용24 데이터로 대체함
   ========================================================= */

// 자격증 목록 (선택용)
const CERTS = [
  "컴퓨터활용능력", "ITQ", "전산회계", "전산세무", "품질경영기사", "산업안전기사",
  "지게차운전기능사", "전기기능사", "공조냉동기계기능사", "소방안전관리자",
  "사회복지사", "요양보호사", "물류관리사", "정보처리기사", "SQLD",
  "직업상담사", "평생교육사", "운전면허(1종)", "경비지도사", "CS리더스관리사"
];

// 직업군(Job Cluster) 정의
// demand: 대전 지역 채용 수요(1~5), digital: 요구 디지털 수준(1~4), ageFriendly: 중장년 친화도(1~5)
const JOB_CLUSTERS = [
  { id: "prod",   name: "생산·품질관리",     desc: "제조 현장 공정·품질 검사, 생산계획 관리",
    certs: ["품질경영기사", "산업안전기사", "지게차운전기능사"], keywords: ["생산", "제조", "품질", "공정", "검사", "현장"],
    salary: 300, demand: 5, digital: 2, ageFriendly: 4 },
  { id: "facility", name: "시설·건물관리",   desc: "건물·설비 유지보수, 전기·냉난방 설비 관리",
    certs: ["전기기능사", "공조냉동기계기능사", "소방안전관리자"], keywords: ["설비", "전기", "시설", "유지보수", "건물", "기계"],
    salary: 280, demand: 4, digital: 1, ageFriendly: 5 },
  { id: "office", name: "사무·행정지원",     desc: "문서 작성, 일정·자료 관리, 공공기관 행정 지원",
    certs: ["컴퓨터활용능력", "ITQ"], keywords: ["사무", "행정", "문서", "총무", "엑셀", "관리"],
    salary: 250, demand: 4, digital: 3, ageFriendly: 3 },
  { id: "account", name: "회계·경리",        desc: "전표·급여·세무 신고 지원, 중소기업 경리 업무",
    certs: ["전산회계", "전산세무", "컴퓨터활용능력"], keywords: ["회계", "경리", "세무", "급여", "재무", "정산"],
    salary: 270, demand: 3, digital: 3, ageFriendly: 4 },
  { id: "care",   name: "사회복지·돌봄",     desc: "요양·돌봄 서비스, 복지관 사례관리 지원",
    certs: ["사회복지사", "요양보호사"], keywords: ["복지", "돌봄", "요양", "상담", "봉사", "어르신"],
    salary: 240, demand: 5, digital: 1, ageFriendly: 5 },
  { id: "lab",    name: "연구지원·실험보조", desc: "대덕특구 연구소 실험 보조, 장비·시료 관리",
    certs: ["정보처리기사", "산업안전기사"], keywords: ["연구", "실험", "분석", "장비", "시료", "기술"],
    salary: 290, demand: 3, digital: 3, ageFriendly: 2 },
  { id: "logis",  name: "물류·유통관리",     desc: "입출고·재고 관리, 물류센터 운영",
    certs: ["물류관리사", "지게차운전기능사", "운전면허(1종)"], keywords: ["물류", "재고", "입출고", "배송", "유통", "창고"],
    salary: 270, demand: 4, digital: 2, ageFriendly: 4 },
  { id: "sales",  name: "영업·고객상담",     desc: "B2B 영업, 고객센터 상담, 매장 관리",
    certs: ["CS리더스관리사", "운전면허(1종)"], keywords: ["영업", "고객", "판매", "상담", "매장", "거래처"],
    salary: 280, demand: 4, digital: 2, ageFriendly: 3 },
  { id: "it",     name: "IT·데이터 지원",    desc: "전산 운영 지원, 데이터 입력·정리, 헬프데스크",
    certs: ["정보처리기사", "SQLD", "컴퓨터활용능력"], keywords: ["IT", "전산", "데이터", "개발", "시스템", "프로그램"],
    salary: 330, demand: 3, digital: 4, ageFriendly: 2 },
  { id: "edu",    name: "교육·직업상담",     desc: "직업훈련 강사, 취업 상담, 평생교육 프로그램 운영",
    certs: ["직업상담사", "평생교육사"], keywords: ["교육", "강의", "상담", "코칭", "훈련", "멘토"],
    salary: 260, demand: 3, digital: 2, ageFriendly: 4 },
  { id: "security", name: "경비·안전관리",   desc: "시설 경비, 현장 안전관리 감독",
    certs: ["경비지도사", "산업안전기사", "소방안전관리자"], keywords: ["경비", "안전", "보안", "순찰", "감독"],
    salary: 230, demand: 4, digital: 1, ageFriendly: 5 }
];

// 최근 직무 → 전환 경향(직업군별 가중치) + 보유 경향 자격증
const RECENT_JOBS = [
  { name: "제조·생산직",     next: { prod: 5, logis: 3, facility: 3, security: 2 }, certs: ["지게차운전기능사", "품질경영기사", "산업안전기사"] },
  { name: "사무·경영지원",   next: { office: 5, account: 3, edu: 2, sales: 1 },     certs: ["컴퓨터활용능력", "ITQ"] },
  { name: "영업·판매",       next: { sales: 5, logis: 2, office: 2, edu: 1 },       certs: ["운전면허(1종)", "CS리더스관리사"] },
  { name: "건설·현장직",     next: { facility: 5, security: 3, prod: 2, logis: 2 }, certs: ["전기기능사", "산업안전기사", "소방안전관리자"] },
  { name: "서비스·요식업",   next: { care: 4, sales: 3, logis: 2, office: 1 },      certs: ["요양보호사", "운전면허(1종)"] },
  { name: "회계·재무",       next: { account: 6, office: 3, edu: 1 },               certs: ["전산회계", "전산세무", "컴퓨터활용능력"] },
  { name: "IT·개발",         next: { it: 6, lab: 2, edu: 2, office: 1 },            certs: ["정보처리기사", "SQLD"] },
  { name: "교육·강의",       next: { edu: 5, care: 2, office: 2 },                  certs: ["평생교육사", "직업상담사"] },
  { name: "연구·기술직",     next: { lab: 5, it: 2, prod: 2, edu: 1 },              certs: ["정보처리기사", "산업안전기사"] },
  { name: "운송·물류",       next: { logis: 5, security: 2, facility: 2 },          certs: ["운전면허(1종)", "지게차운전기능사", "물류관리사"] },
  { name: "경력단절·무경력", next: { care: 4, office: 3, sales: 2, logis: 1 },      certs: ["요양보호사", "컴퓨터활용능력"] }
];

const AGE_GROUPS = ["20대", "30대", "40대", "50대", "60대 이상"];

// 샘플 구직자 프리셋 (시연용)
const PRESETS = [
  { label: "50대 생산관리", data: {
      name: "김OO", ageGroup: "50대", education: "전문대졸", major: "기계공학",
      careerYears: 22, recentJob: "제조·생산직",
      careerDetail: "자동차 부품 제조업 생산관리 15년, 품질검사 및 공정개선 담당, 협력사 관리와 현장 안전교육 진행",
      certs: ["지게차운전기능사", "산업안전기사"], digital: "2",
      wish: ["생산·품질관리", "시설·건물관리"], region: "대덕구", salary: 330, workType: "정규직",
      concern: "나이 때문에 서류 단계에서 계속 떨어짐. 컴퓨터 활용이 약한 편임" } },
  { label: "40대 경력단절", data: {
      name: "이OO", ageGroup: "40대", education: "대졸", major: "경영학",
      careerYears: 6, recentJob: "경력단절·무경력",
      careerDetail: "결혼 전 중소기업 총무·경리 6년, 이후 10년 육아로 경력 공백. 아파트 입주자대표회의 회계 봉사",
      certs: ["컴퓨터활용능력", "전산회계"], digital: "2",
      wish: ["회계·경리", "사무·행정지원"], region: "유성구", salary: 230, workType: "시간제",
      concern: "경력 공백이 길어서 최신 업무 프로그램을 다룰 수 있을지 걱정됨" } },
  { label: "60대 은퇴 후", data: {
      name: "박OO", ageGroup: "60대 이상", education: "대졸", major: "행정학",
      careerYears: 30, recentJob: "사무·경영지원",
      careerDetail: "공기업 행정·인사 업무 30년, 신입 교육 담당 및 노무 관리 경험",
      certs: ["운전면허(1종)", "직업상담사"], digital: "3",
      wish: ["교육·직업상담", "사회복지·돌봄"], region: "대전 전역", salary: 220, workType: "계약직",
      concern: "경험을 살려 사회에 기여하고 싶은데 어떤 일이 맞는지 모르겠음" } }
];

/* ---------------------------------------------------------
   유사 구직자 샘플 풀 생성 (시드 고정 → 매번 같은 결과)
   --------------------------------------------------------- */
function seededRandom(seed) {
  let s = seed;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

function weightedPick(weights, rnd) {
  const entries = Object.entries(weights);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rnd() * total;
  for (const [key, w] of entries) { r -= w; if (r <= 0) return key; }
  return entries[entries.length - 1][0];
}

const PEER_POOL = (() => {
  const rnd = seededRandom(1204);
  const pool = [];
  for (let i = 0; i < 1200; i++) {
    const job = RECENT_JOBS[Math.floor(rnd() * RECENT_JOBS.length)];
    const age = AGE_GROUPS[Math.min(4, Math.floor(rnd() * 5.6))];
    // 최근 직무 경향 자격증 + 랜덤 자격증 일부
    const certs = job.certs.filter(() => rnd() < 0.55);
    if (rnd() < 0.3) certs.push(CERTS[Math.floor(rnd() * CERTS.length)]);
    // 연령대에 따른 전환 경향 보정 (중장년은 친화 직업군 선택 확률↑)
    const ageIdx = AGE_GROUPS.indexOf(age);
    const weights = {};
    JOB_CLUSTERS.forEach(c => {
      const base = job.next[c.id] || 0.4;
      const ageBoost = ageIdx >= 3 ? c.ageFriendly / 3 : (6 - c.ageFriendly) / 3;
      const certBoost = c.certs.some(ct => certs.includes(ct)) ? 1.8 : 1;
      weights[c.id] = base * ageBoost * certBoost;
    });
    pool.push({ id: i + 1, recentJob: job.name, ageGroup: age, certs: [...new Set(certs)], chosen: weightedPick(weights, rnd) });
  }
  return pool;
})();
