/* =========================================================
   scorer.js - 신규 구인 가능성 지수 계산
   채용 신호 30 · 고용 증가 25 · 성장 이벤트 20 · 업종 수요 15 · 구직자 매칭 10
   ========================================================= */
const Scorer = (() => {
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

  function evaluate(c) {
    const f = {
      post: clamp(c.posts * 12),                                   // 90일 공고 8건 이상이면 만점에 근접
      growth: clamp(50 + c.growth * 2),                            // 증감률 0% = 50점, +25% = 100점
      event: clamp(c.events.length * 45),                          // 성장 이벤트 1건 45점
      demand: INDUSTRIES[c.industry] ?? 50,
      fit: clamp(c.roles.filter(r => SEEKER_POOL.includes(r)).length * 50)
    };
    const total = clamp(Object.keys(WEIGHTS).reduce((s, k) => s + f[k] * WEIGHTS[k] / 100, 0));
    const grade = total >= 80 ? "S" : total >= 65 ? "A" : total >= 50 ? "B" : "C";
    return { company: c, factors: f, total, grade, reasons: reasons(c, f), actions: actions(c, f) };
  }

  // 발굴 근거(자연어)
  function reasons(c, f) {
    const r = [];
    if (c.posts >= 5) r.push(`최근 90일 외부 채용공고 ${c.posts}건 — 지속 채용 중`);
    else if (c.posts > 0) r.push(`최근 90일 외부 채용공고 ${c.posts}건`);
    if (c.growth >= 15) r.push(`6개월 고용인원 ${c.growth}% 증가 — 빠른 성장`);
    else if (c.growth < 0) r.push(`6개월 고용인원 ${c.growth}% 감소 — 이직 충원 수요 확인 필요`);
    c.events.forEach(e => r.push(`성장 이벤트: ${e}`));
    if (f.demand >= 85) r.push(`${c.industry} 업종 지역 채용수요 높음`);
    const fit = c.roles.filter(x => SEEKER_POOL.includes(x));
    if (fit.length) r.push(`진흥원 구직자 풀과 겹치는 직무: ${fit.join(", ")}`);
    return r;
  }

  // 추천 접촉 방안
  function actions(c, f) {
    const a = [];
    if (c.posts >= 5) a.push({ t: "일자리 매칭·채용대행", d: `반복 채용 중인 '${c.postSample}'에 맞는 구직자 추천` });
    if (c.events.some(e => /사업장|센터|증설|가동|오픈/.test(e))) a.push({ t: "채용박람회·현장면접 참여", d: "신규 사업장 인력 일괄 채용 수요 대응" });
    if (c.employees < 50 && c.growth >= 10) a.push({ t: "고용장려금·인건비 지원 안내", d: "소규모 성장기업 신규 채용 부담 완화" });
    if (c.industry === "바이오·헬스" || c.industry === "IT·소프트웨어" || c.industry === "연구개발 서비스") a.push({ t: "청년·중장년 직무교육 연계", d: "채용 예정 직무 맞춤 교육 후 채용 연계" });
    if (!a.length) a.push({ t: "기업 인사담당자 기초 상담", d: "채용 계획 파악 후 구인처 등록 권유" });
    return a.slice(0, 3);
  }

  const run = (list) => list.map(evaluate).sort((a, b) => b.total - a.total);
  return { run };
})();
