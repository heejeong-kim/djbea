/* =========================================================
   scorer.js - 구인 가능성(우선 접촉) 지수 계산
   마감 임박 25 · 채용 규모 25 · 고용 안정성 20 · 구직자 매칭 20 · 정보 확인도 10
   ※ Notion 기업 DB·채용정보 DB에 실제로 있는 값만 사용함
   ========================================================= */
const Scorer = (() => {
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const LIMITED = /상세 본문 수집 제한|접근 제한|공고 목록/;

  function urgencyScore(d) {
    if (d == null) return 30;
    if (d < 0) return 0;
    if (d <= 3) return 100;
    if (d <= 7) return 85;
    if (d <= 14) return 65;
    if (d <= 21) return 45;
    return 30;
  }
  function stableScore(types) {
    if (types.some(t => /정규직|무기계약직/.test(t) && !/비정규/.test(t))) return 100;
    if (types.some(t => /계약직|기간제/.test(t))) return 60;
    if (types.some(t => /인턴/.test(t))) return 50;
    return 40;                                                   // 원문 참조 등 미확인
  }

  function evaluate(c) {
    const fit = c.fields.filter(f => SEEKER_POOL.includes(f));
    const limited = !c.postings.length || c.postings.every(p => LIMITED.test(p.note));
    const f = {
      urgency: urgencyScore(c.dday),
      volume: c.headcount ? clamp(35 + c.headcount * 5) : clamp(c.postCount * 35),
      stable: stableScore(c.empTypes),
      fit: fit.length ? 100 : c.fields.includes("기타") ? 30 : 50,
      detail: limited ? 40 : 100
    };
    const total = clamp(Object.keys(WEIGHTS).reduce((s, k) => s + f[k] * WEIGHTS[k] / 100, 0));
    const grade = total >= 80 ? "S" : total >= 65 ? "A" : total >= 50 ? "B" : "C";
    return { company: c, factors: f, total, grade, reasons: reasons(c, fit, limited), actions: actions(c, fit) };
  }

  // 발굴 근거(자연어)
  function reasons(c, fit, limited) {
    const r = [];
    if (c.dday != null) r.push(c.dday < 0 ? `가장 빠른 마감일 ${c.deadline} — 이미 마감` : `가장 빠른 마감 ${c.deadline} (D-${c.dday})`);
    r.push(c.headcount ? `모집인원 ${c.headcount}명 · 진행공고 ${c.postCount}건` : `진행공고 ${c.postCount}건 (모집인원 공고 미기재)`);
    if (c.empTypes.length) r.push(`고용형태: ${c.empTypes.join(", ")}`);
    if (fit.length) r.push(`진흥원 구직자 풀과 겹치는 분야: ${fit.join(", ")}`);
    c.postings.slice(0, 2).forEach(p => { if (p.note) r.push(`공고 메모 · ${p.note.split(/(?<=\.)\s/)[0].replace(/^수집처: [^.]+\.\s*/, "")}`); });
    if (limited) r.push("공고 상세 본문 미확인 — 원문 대조 필요");
    return r;
  }

  // 추천 접촉 방안
  function actions(c, fit) {
    const a = [];
    if (c.dday != null && c.dday >= 0 && c.dday <= 7) a.push({ t: "마감 전 긴급 구직자 추천", d: `D-${c.dday} 마감 — 적합 구직자 이력서 우선 전달` });
    if (c.type === "사회복지시설" || c.fields.includes("돌봄")) a.push({ t: "자격 보유 구직자 매칭", d: "요양보호사 등 자격 보유 구직자 풀 조회 후 추천" });
    if (c.type === "공공기관") a.push({ t: "공공기관 채용정보 공유·지원 컨설팅", d: "구직자 대상 공고 안내와 지원서·면접 준비 지원" });
    if (c.headcount >= 10) a.push({ t: "합동 채용설명회 연계", d: `모집 ${c.headcount}명 — 설명회·지원서 작성 특강 연계` });
    if (c.type === "민간기업" && c.fields.some(f => ["생산·품질", "설비·안전"].includes(f))) a.push({ t: "현장면접·채용대행", d: `'${c.postSample}' 맞춤 구직자 현장면접 주선` });
    if (c.type === "민간기업" && c.fields.some(f => ["영업·CS", "사무·회계", "디자인", "연구·개발", "IT·데이터"].includes(f))) a.push({ t: "구인처 등록·맞춤 알선", d: "구인 신청서 접수 후 직무 맞춤 구직자 알선" });
    if (!a.length) a.push({ t: "인사담당자 기초 상담", d: "채용 계획 파악 후 구인처 등록 권유" });
    return a.slice(0, 3);
  }

  const run = (list) => list.map(evaluate).sort((a, b) => b.total - a.total || (a.company.dday ?? 999) - (b.company.dday ?? 999));
  return { run };
})();
