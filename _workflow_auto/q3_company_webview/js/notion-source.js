/* =========================================================
   notion-source.js - Notion '기업 DB' + '일자별 채용정보' → 화면용 기업 객체
   - 서버 없음: GitHub Actions(collector/collect.py)가 Notion API로 두 DB를 조회해 data/companies.js 로 저장
   - 데이터가 없으면 오류 사유를 그대로 화면에 보여 줌(가짜 데이터로 대체하지 않음)
   ========================================================= */
const NotionSource = (() => {
  const arr = (v) => Array.isArray(v) ? v : String(v || "").split(/[|,]/).map(s => s.trim()).filter(Boolean);

  // 소재지 → 세부 지역(대전: 구 / 충남: 시·군)
  function areaOf(region, loc) {
    const s = String(loc || "");
    if (region === "대전") return (s.match(/(유성구|대덕구|동구|서구|중구)/) || [])[1] || "대전 기타";
    const m = s.match(/([가-힣]{1,4}(?:시|군))(?![가-힣])/);
    return m ? m[1] : "충남 기타";
  }

  // 오늘 기준 남은 일수(마감일 없으면 null)
  function daysLeft(date) {
    if (!date) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((new Date(date + "T00:00:00") - t) / 86400000);
  }

  // Notion 공고 행 → 공고 객체
  const toPosting = (p) => ({
    title: p["공고명"] || "(공고명 없음)", company: p["기업"] || "", empType: p["고용형태"] || "",
    deadline: p["마감일"] || "", url: p["출처"] || "", note: p["비고"] || "", companyIds: arr(p["기업정보"])
  });

  // Notion 기업 행 → scorer.js가 쓰는 기업 객체
  function toCompany(r, i, postings) {
    const id = r.id || `N${String(i + 1).padStart(2, "0")}`;
    const name = r["기업명"] || "(기업명 없음)";
    const region = r["지역"] || "";
    const posts = postings.filter(p => p.companyIds.includes(id) || p.company === name)
      .sort((a, b) => (a.deadline || "9").localeCompare(b.deadline || "9"));
    const deadline = r["가장 빠른 마감일"] || posts[0]?.deadline || "";
    return {
      id, url: r.url || "", name, region,
      area: areaOf(region, r["소재지"]),
      location: r["소재지"] || "",
      type: r["기업유형"] || "기타",
      fields: arr(r["채용분야"]).length ? arr(r["채용분야"]) : ["기타"],
      empTypes: arr(r["고용형태"]),
      postCount: Number(r["진행공고수"]) || posts.length || 0,
      headcount: r["모집인원"] == null || r["모집인원"] === "" ? null : Number(r["모집인원"]),
      sources: arr(r["수집처"]),
      repUrl: r["대표 공고"] || posts[0]?.url || "",
      deadline, dday: daysLeft(deadline),
      checkedAt: r["확인일"] || "",
      postings: posts,
      postSample: posts[0]?.title || "채용공고"
    };
  }

  /** GitHub Actions가 Notion에서 받아 둔 data/companies.js 를 새로 읽음 */
  async function load() {
    const data = await DataLoader.load("data/companies.js", "Q3_DATA");
    if (!data || !Array.isArray(data.rows)) {
      throw new Error("아직 Notion 수집 데이터가 없음 — GitHub 저장소 › Actions › '주간 자동 수집' › Run workflow로 실행하세요");
    }
    const postings = (data.postings || []).map(toPosting);
    return {
      companies: data.rows.map((r, i) => toCompany(r, i, postings)),
      postingCount: postings.length,
      source: data.source, postingSource: data.postingSource || "", databaseId: data.databaseId, fetchedAt: data.fetchedAt
    };
  }

  return { load };
})();
