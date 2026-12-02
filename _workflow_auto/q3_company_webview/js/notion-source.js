/* =========================================================
   notion-source.js - Notion 페이지의 '기업 DB' 데이터를 화면용 기업 객체로 변환
   - 서버 없음: GitHub Actions(collector/collect.py)가 Notion API로 조회해 data/companies.js 로 저장
   - 데이터가 없으면 오류 사유를 그대로 화면에 보여 줌(가짜 데이터로 대체하지 않음)
   ========================================================= */
const NotionSource = (() => {
  // Notion 행(한글 컬럼) → scorer.js가 쓰는 기업 객체
  function toCompany(r, i) {
    const events = Array.isArray(r["성장이벤트"]) ? r["성장이벤트"]
      : String(r["성장이벤트"] || "").split("|").map(s => s.trim()).filter(Boolean);
    return {
      id: r.id || `N${String(i + 1).padStart(2, "0")}`,
      url: r.url || "",
      name: r["기업명"] || "(기업명 없음)",
      industry: r["업종"] || "기타",
      district: r["구"] || "",
      employees: Number(r["인원"]) || 0,
      founded: Number(r["설립연도"]) || "",
      existing: r["기존구인처"] === true,
      posts: Number(r["90일공고수"]) || 0,
      growth: Number(r["고용증감률"]) || 0,
      events,
      roles: Array.isArray(r["채용직무"]) ? r["채용직무"] : [],
      postSample: r["최근공고"] || "-",
      sources: Array.isArray(r["수집출처"]) ? r["수집출처"] : [],
      collectedAt: r["수집일"] || ""
    };
  }

  /** GitHub Actions가 Notion에서 받아 둔 data/companies.js 를 새로 읽음 */
  async function load() {
    const data = await DataLoader.load("data/companies.js", "Q3_DATA");
    if (!data || !Array.isArray(data.rows)) {
      throw new Error("아직 Notion 수집 데이터가 없음 — GitHub 저장소 › Actions › '주간 자동 수집' › Run workflow로 실행하세요");
    }
    return { companies: data.rows.map(toCompany), source: data.source, databaseId: data.databaseId, fetchedAt: data.fetchedAt };
  }

  return { load };
})();
