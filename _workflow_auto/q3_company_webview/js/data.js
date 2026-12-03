/* =========================================================
   data.js - Q3 기준값(코드표·가중치)
   기업·공고 데이터는 대전일자리정보망 웹 크롤링 결과(data/sources.json 크롤링 대상)를
   「기업 DB」·「대전·충남 일자별 채용정보」에서 가져옴 → data/companies.js
   ========================================================= */

// 대상 지역
const REGIONS = ["대전", "충남"];

// 채용분야(sources.json fieldRules와 동일)
const FIELDS = ["생산·품질", "설비·안전", "사무·회계", "영업·CS", "연구·개발", "IT·데이터", "돌봄", "시설·환경", "공공·행정", "디자인", "기타"];

// 기업유형(sources.json typeRules · 그 외 민간기업)
const COMPANY_TYPES = ["공공기관", "민간기업", "사회복지시설"];

// 진흥원 구직자 풀에서 수요가 많은 직무(구직자 매칭 점수 계산용)
const SEEKER_POOL = ["생산·품질", "설비·안전", "사무·회계", "영업·CS", "돌봄", "시설·환경"];

// 수집처(크롤링 대상) — 설정 화면에서 포함 여부 선택
const SOURCES = [
  { id: "대전일자리정보망", name: "대전일자리정보망", desc: "웹 크롤링 · 대전 구인기업(자동 수집)" }
];

// 점수 가중치(합 100)
const WEIGHTS = { urgency: 25, volume: 25, stable: 20, fit: 20, detail: 10 };
const FACTOR_LABELS = { urgency: "마감 임박", volume: "채용 규모", stable: "고용 안정성", fit: "구직자 매칭", detail: "정보 확인도" };
const FACTOR_DESC = {
  urgency: "가장 빠른 마감일까지 남은 기간",
  volume: "모집인원(명시분) · 진행공고수",
  stable: "정규직·무기계약직 여부",
  fit: "진흥원 구직자 풀과 채용분야 일치",
  detail: "공고 상세 원문 확인 가능 여부"
};
