/* =========================================================
   data.js - Q1 기준값(코드표·가중치)
   · 채용공고: data/jobs.js (Notion 일자별 채용정보 + 웹 검색 → collector/collect.py 정규화)
   · 구직자  : data/seekers.js (data/seekers.json → 웹뷰에서 저장·불러오기)
   ========================================================= */

// 직무군 + 연관 직무(유사 직무로 인정되는 범위)
const JOB_TYPES = [
  { name: "생산·품질관리", related: ["시설·안전관리", "연구개발", "물류·유통"] },
  { name: "사무·경영지원", related: ["회계·재무", "영업·고객관리", "공공·행정"] },
  { name: "회계·재무", related: ["사무·경영지원"] },
  { name: "영업·고객관리", related: ["사무·경영지원", "물류·유통"] },
  { name: "IT·개발", related: ["디자인·콘텐츠", "연구개발"] },
  { name: "디자인·콘텐츠", related: ["IT·개발", "영업·고객관리"] },
  { name: "물류·유통", related: ["생산·품질관리", "영업·고객관리"] },
  { name: "연구개발", related: ["생산·품질관리", "IT·개발", "공공·행정"] },
  { name: "시설·안전관리", related: ["생산·품질관리", "환경·미화", "건설·설계"] },
  { name: "환경·미화", related: ["시설·안전관리"] },
  { name: "돌봄·사회복지", related: ["사무·경영지원"] },
  { name: "공공·행정", related: ["사무·경영지원", "연구개발"] },
  { name: "건설·설계", related: ["시설·안전관리"] }
];

/* 지역 + 생활권
   group: 대전 / 인근(30분 안팎) / 원거리(충남 북부·서부, 1시간 이상) · home: 구직자 거주지 선택 목록에 표시 */
const REGIONS = [
  { name: "대전 동구", group: "대전", near: ["대전 중구", "대전 대덕구", "충남 금산"], home: true },
  { name: "대전 중구", group: "대전", near: ["대전 동구", "대전 서구"], home: true },
  { name: "대전 서구", group: "대전", near: ["대전 중구", "대전 유성구", "충남 계룡"], home: true },
  { name: "대전 유성구", group: "대전", near: ["대전 서구", "대전 대덕구", "세종", "충남 공주"], home: true },
  { name: "대전 대덕구", group: "대전", near: ["대전 동구", "대전 유성구", "충북 청주"], home: true },
  { name: "대전(구 미상)", group: "대전", near: [] },
  { name: "세종", group: "인근", near: ["대전 유성구", "충북 청주", "충남 공주"], home: true },
  { name: "충남 계룡", group: "인근", near: ["대전 서구", "충남 논산"], home: true },
  { name: "충남 금산", group: "인근", near: ["대전 동구"], home: true },
  { name: "충남 공주", group: "인근", near: ["대전 유성구", "세종"], home: true },
  { name: "충남 논산", group: "인근", near: ["충남 계룡"], home: true },
  { name: "충북 청주", group: "인근", near: ["세종", "대전 대덕구"], home: true },
  { name: "충남 천안", group: "원거리", near: ["충남 아산"], home: true },
  { name: "충남 아산", group: "원거리", near: ["충남 천안"], home: true },
  ...["서산", "보령", "당진", "홍성", "예산", "부여", "서천", "청양", "태안"].map(c => ({ name: `충남 ${c}`, group: "원거리", near: [] })),
  { name: "충남(복수 근무지)", group: "원거리", near: [] },
  { name: "충남(지역 미상)", group: "원거리", near: [] }
];

const EDU_LEVELS = ["무관", "고졸", "전문대졸", "대졸", "대학원졸"];

// 연령대 → 대략 나이 범위(공고 나이 제한 확인용)
const AGE_RANGE = { "20대": [20, 29], "30대": [30, 39], "40대": [40, 49], "50대": [50, 59], "60대 이상": [60, 75] };

const CERTS = [
  "지게차운전기능사", "품질경영산업기사", "산업안전기사", "전기기능사", "공조냉동기계기능사",
  "컴퓨터활용능력 1급", "컴퓨터활용능력 2급", "전산회계 1급", "전산세무 2급", "ERP정보관리사", "사회복지사 2급",
  "요양보호사", "정보처리기사", "GTQ 1급", "유통관리사 2급", "1종 보통운전면허"
];

/* ---------- 우선순위별 가중치(합 100) ---------- */
const WEIGHTS = {
  "균형":     { job: 30, career: 15, cert: 15, salary: 15, commute: 15, cond: 10 },
  "직무 우선": { job: 40, career: 15, cert: 15, salary: 10, commute: 10, cond: 10 },
  "급여 우선": { job: 25, career: 15, cert: 10, salary: 30, commute: 10, cond: 10 },
  "통근 우선": { job: 25, career: 10, cert: 15, salary: 10, commute: 30, cond: 10 }
};

const FACTOR_LABELS = { job: "직무 적합", career: "경력", cert: "자격", salary: "급여", commute: "통근", cond: "근무조건" };
