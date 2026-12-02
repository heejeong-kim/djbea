/* =========================================================
   data.js - 샘플 데이터 (가상 기업 · 가상 채용공고 · 가상 구직자)
   ※ 실습용 가상 데이터이며 실제 기업·개인 정보와 무관함
   ========================================================= */

// 직무군 + 연관 직무(유사 직무로 인정되는 범위)
const JOB_TYPES = [
  { name: "생산·품질관리", related: ["시설·안전관리", "연구개발", "물류·유통"] },
  { name: "사무·경영지원", related: ["회계·재무", "영업·고객관리"] },
  { name: "회계·재무", related: ["사무·경영지원"] },
  { name: "영업·고객관리", related: ["사무·경영지원", "물류·유통"] },
  { name: "IT·개발", related: ["디자인·콘텐츠", "연구개발"] },
  { name: "디자인·콘텐츠", related: ["IT·개발", "영업·고객관리"] },
  { name: "물류·유통", related: ["생산·품질관리", "영업·고객관리"] },
  { name: "연구개발", related: ["생산·품질관리", "IT·개발"] },
  { name: "시설·안전관리", related: ["생산·품질관리"] },
  { name: "돌봄·사회복지", related: ["사무·경영지원"] }
];

// 근무지역 + 생활권(인접 지역)
const REGIONS = [
  { name: "대전 동구", group: "대전", near: ["대전 중구", "대전 대덕구"] },
  { name: "대전 중구", group: "대전", near: ["대전 동구", "대전 서구"] },
  { name: "대전 서구", group: "대전", near: ["대전 중구", "대전 유성구", "충남 계룡"] },
  { name: "대전 유성구", group: "대전", near: ["대전 서구", "대전 대덕구", "세종"] },
  { name: "대전 대덕구", group: "대전", near: ["대전 동구", "대전 유성구", "충북 청주"] },
  { name: "세종", group: "인근", near: ["대전 유성구", "충북 청주"] },
  { name: "충남 계룡", group: "인근", near: ["대전 서구"] },
  { name: "충남 금산", group: "인근", near: ["대전 동구"] },
  { name: "충북 청주", group: "인근", near: ["세종", "대전 대덕구"] }
];

const EDU_LEVELS = ["무관", "고졸", "전문대졸", "대졸", "대학원졸"];

const CERTS = [
  "지게차운전기능사", "품질경영산업기사", "산업안전기사", "전기기능사", "공조냉동기계기능사",
  "컴퓨터활용능력 1급", "컴퓨터활용능력 2급", "전산회계 1급", "ERP정보관리사", "사회복지사 2급",
  "요양보호사", "정보처리기사", "GTQ 1급", "유통관리사 2급", "1종 보통운전면허"
];

/* ---------- 가상 채용공고 18건 ----------
   salary: 연봉(만원) / career: 요구 경력(년) / edu: 최소 학력
   certsReq: 필수 자격 / certsPref: 우대 자격 / skills: 직무 키워드 */
const POSTINGS = [
  { id: "J01", company: "한밭정밀(주)", title: "생산관리 담당자(공정·일정관리)", jobType: "생산·품질관리", region: "대전 대덕구",
    salary: [3600, 4400], career: [5, 15], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중소기업(120명)",
    certsReq: [], certsPref: ["품질경영산업기사"], skills: ["생산관리", "공정개선", "MES", "협력사"], deadline: "12.20" },
  { id: "J02", company: "대덕소재테크", title: "품질검사원(수입·출하검사)", jobType: "생산·품질관리", region: "대전 대덕구",
    salary: [3000, 3500], career: [1, 10], edu: "고졸", emp: "정규직", shift: "교대", size: "중소기업(80명)",
    certsReq: [], certsPref: ["품질경영산업기사"], skills: ["품질검사", "측정", "불량분석"], deadline: "12.15" },
  { id: "J03", company: "유성바이오랩", title: "연구지원 품질관리(QC)", jobType: "연구개발", region: "대전 유성구",
    salary: [3400, 4000], career: [2, 8], edu: "대졸", emp: "정규직", shift: "주간", size: "벤처기업(45명)",
    certsReq: [], certsPref: ["품질경영산업기사"], skills: ["QC", "시험분석", "문서관리", "GMP"], deadline: "12.31" },
  { id: "J04", company: "중앙물류센터(주)", title: "물류센터 입출고 관리자", jobType: "물류·유통", region: "대전 대덕구",
    salary: [3200, 3800], career: [3, 20], edu: "고졸", emp: "정규직", shift: "교대", size: "중견기업(300명)",
    certsReq: ["지게차운전기능사"], certsPref: ["유통관리사 2급"], skills: ["재고관리", "입출고", "WMS"], deadline: "12.18" },
  { id: "J05", company: "세종스마트팩토리", title: "설비·안전관리 담당", jobType: "시설·안전관리", region: "세종",
    salary: [3800, 4800], career: [5, 20], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중견기업(220명)",
    certsReq: ["산업안전기사"], certsPref: ["전기기능사"], skills: ["설비보전", "안전점검", "중대재해"], deadline: "12.22" },
  { id: "J06", company: "둔산경영컨설팅", title: "경영지원 사무원(총무·인사)", jobType: "사무·경영지원", region: "대전 서구",
    salary: [2900, 3400], career: [0, 5], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중소기업(35명)",
    certsReq: [], certsPref: ["컴퓨터활용능력 2급", "컴퓨터활용능력 1급"], skills: ["엑셀", "총무", "인사", "문서작성"], deadline: "12.12" },
  { id: "J07", company: "대전세무회계법인", title: "회계 사무원(기장·부가세)", jobType: "회계·재무", region: "대전 서구",
    salary: [3000, 3600], career: [1, 7], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중소기업(25명)",
    certsReq: ["전산회계 1급"], certsPref: ["ERP정보관리사"], skills: ["기장", "부가세", "결산", "엑셀"], deadline: "12.19" },
  { id: "J08", company: "은행동커머스", title: "온라인몰 고객상담·CS", jobType: "영업·고객관리", region: "대전 중구",
    salary: [2700, 3100], career: [0, 3], edu: "고졸", emp: "계약직", shift: "주간", size: "소기업(18명)",
    certsReq: [], certsPref: ["컴퓨터활용능력 2급"], skills: ["CS", "상담", "주문관리"], deadline: "상시" },
  { id: "J09", company: "한빛소프트웨어", title: "웹 서비스 개발자(프론트엔드)", jobType: "IT·개발", region: "대전 유성구",
    salary: [3800, 5200], career: [2, 7], edu: "대졸", emp: "정규직", shift: "주간", size: "벤처기업(40명)",
    certsReq: [], certsPref: ["정보처리기사"], skills: ["React", "JavaScript", "웹개발", "API"], deadline: "12.25" },
  { id: "J10", company: "대전디지털미디어", title: "콘텐츠 디자이너(SNS·홍보물)", jobType: "디자인·콘텐츠", region: "대전 중구",
    salary: [2900, 3500], career: [1, 5], edu: "전문대졸", emp: "정규직", shift: "주간", size: "소기업(15명)",
    certsReq: [], certsPref: ["GTQ 1급"], skills: ["포토샵", "일러스트", "SNS", "영상편집"], deadline: "12.14" },
  { id: "J11", company: "행복나눔복지관", title: "사회복지사(사례관리)", jobType: "돌봄·사회복지", region: "대전 동구",
    salary: [2800, 3300], career: [0, 10], edu: "전문대졸", emp: "정규직", shift: "주간", size: "비영리기관(30명)",
    certsReq: ["사회복지사 2급"], certsPref: ["1종 보통운전면허"], skills: ["사례관리", "상담", "프로그램기획"], deadline: "12.16" },
  { id: "J12", company: "늘봄재가센터", title: "방문요양보호사(시간제)", jobType: "돌봄·사회복지", region: "대전 중구",
    salary: [1800, 2400], career: [0, 30], edu: "무관", emp: "시간제", shift: "주간", size: "소기업(12명)",
    certsReq: ["요양보호사"], certsPref: ["1종 보통운전면허"], skills: ["돌봄", "방문요양"], deadline: "상시" },
  { id: "J13", company: "계룡산업기계", title: "영업관리(B2B 납품·거래처 관리)", jobType: "영업·고객관리", region: "충남 계룡",
    salary: [3400, 4200], career: [3, 15], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중소기업(60명)",
    certsReq: ["1종 보통운전면허"], certsPref: [], skills: ["B2B영업", "거래처관리", "견적", "협력사"], deadline: "12.28" },
  { id: "J14", company: "청주배터리솔루션", title: "생산라인 반장(셀 조립)", jobType: "생산·품질관리", region: "충북 청주",
    salary: [4000, 5000], career: [7, 25], edu: "고졸", emp: "정규직", shift: "교대", size: "대기업 협력사(450명)",
    certsReq: [], certsPref: ["품질경영산업기사", "산업안전기사"], skills: ["생산관리", "인력관리", "공정개선"], deadline: "12.24" },
  { id: "J15", company: "대전시설관리공단(가상)", title: "공공시설 설비관리원(기간제)", jobType: "시설·안전관리", region: "대전 중구",
    salary: [3000, 3400], career: [2, 30], edu: "고졸", emp: "계약직", shift: "교대", size: "공공기관",
    certsReq: ["전기기능사"], certsPref: ["공조냉동기계기능사"], skills: ["설비보전", "전기", "공조"], deadline: "12.10" },
  { id: "J16", company: "유성ICT서비스", title: "IT 헬프데스크·전산지원", jobType: "IT·개발", region: "대전 유성구",
    salary: [2900, 3400], career: [0, 5], edu: "전문대졸", emp: "정규직", shift: "주간", size: "중소기업(55명)",
    certsReq: [], certsPref: ["정보처리기사", "컴퓨터활용능력 1급"], skills: ["PC유지보수", "네트워크", "엑셀"], deadline: "12.21" },
  { id: "J17", company: "금산인삼유통", title: "유통·재고 관리(온·오프라인)", jobType: "물류·유통", region: "충남 금산",
    salary: [2800, 3300], career: [1, 15], edu: "고졸", emp: "정규직", shift: "주간", size: "소기업(20명)",
    certsReq: [], certsPref: ["유통관리사 2급", "지게차운전기능사"], skills: ["재고관리", "온라인판매", "입출고"], deadline: "12.30" },
  { id: "J18", company: "대덕연구단지 협력센터", title: "연구행정 사무원(과제·정산)", jobType: "사무·경영지원", region: "대전 유성구",
    salary: [3100, 3700], career: [1, 8], edu: "대졸", emp: "계약직", shift: "주간", size: "연구기관",
    certsReq: [], certsPref: ["컴퓨터활용능력 1급", "ERP정보관리사"], skills: ["연구비정산", "문서작성", "엑셀", "과제관리"], deadline: "12.17" }
];

/* ---------- 샘플 구직자 프리셋 ---------- */
const PRESETS = [
  { label: "50대 생산관리 경력", data: {
    name: "김OO", ageGroup: "50대", education: "전문대졸", region: "대전 동구", commute: "대전+인근",
    careerYears: 18, recentJob: "생산·품질관리", wish: ["생산·품질관리", "시설·안전관리"],
    certs: ["품질경영산업기사", "1종 보통운전면허"], skills: "생산관리, 공정개선, 협력사 관리, 인력관리",
    salary: 3800, emp: "정규직", shiftOk: true, priority: "균형" } },
  { label: "20대 사무직 신입", data: {
    name: "이OO", ageGroup: "20대", education: "대졸", region: "대전 서구", commute: "대전 전역",
    careerYears: 0, recentJob: "사무·경영지원", wish: ["사무·경영지원", "회계·재무", "영업·고객관리"],
    certs: ["컴퓨터활용능력 1급"], skills: "엑셀, 문서작성, 인사",
    salary: 3000, emp: "정규직", shiftOk: false, priority: "직무 우선" } },
  { label: "40대 경력단절 여성", data: {
    name: "박OO", ageGroup: "40대", education: "전문대졸", region: "대전 중구", commute: "구 인접",
    careerYears: 4, recentJob: "회계·재무", wish: ["회계·재무", "사무·경영지원", "돌봄·사회복지"],
    certs: ["컴퓨터활용능력 2급", "요양보호사"], skills: "기장, 엑셀, 상담",
    salary: 2800, emp: "무관", shiftOk: false, priority: "통근 우선" } },
  { label: "30대 IT 전직 희망", data: {
    name: "최OO", ageGroup: "30대", education: "대졸", region: "대전 유성구", commute: "대전+인근",
    careerYears: 3, recentJob: "디자인·콘텐츠", wish: ["IT·개발", "디자인·콘텐츠"],
    certs: ["GTQ 1급"], skills: "React, JavaScript, 포토샵, SNS",
    salary: 3600, emp: "정규직", shiftOk: true, priority: "급여 우선" } }
];

/* ---------- 우선순위별 가중치(합 100) ---------- */
const WEIGHTS = {
  "균형":     { job: 30, career: 15, cert: 15, salary: 15, commute: 15, cond: 10 },
  "직무 우선": { job: 40, career: 15, cert: 15, salary: 10, commute: 10, cond: 10 },
  "급여 우선": { job: 25, career: 15, cert: 10, salary: 30, commute: 10, cond: 10 },
  "통근 우선": { job: 25, career: 10, cert: 15, salary: 10, commute: 30, cond: 10 }
};

const FACTOR_LABELS = { job: "직무 적합", career: "경력", cert: "자격", salary: "급여", commute: "통근", cond: "근무조건" };
