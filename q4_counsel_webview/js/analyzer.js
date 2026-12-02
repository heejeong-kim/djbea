/* =========================================================
   analyzer.js - 상담 사전 분석 엔진 (규칙 기반 시뮬레이션)
   1) 설문 구조화  2) 유사 구직자 탐색  3) 직업군 순위
   4) SWOT  5) 준비도  6) 상담 질문 · 액션 플랜
   ※ 실제 서비스에서는 buildPrompt() 결과를 Claude API에 전달해 분석함
   ========================================================= */
const Analyzer = (() => {
  const DIGITAL_LABEL = { 1: "기초", 2: "보통", 3: "능숙", 4: "전문" };
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
  const ageIndex = (age) => AGE_GROUPS.indexOf(age);
  const findCluster = (id) => JOB_CLUSTERS.find(c => c.id === id);

  /* 1) 설문 응답 → 구조화 프로필(JSON) */
  function structure(raw) {
    const detail = (raw.careerDetail || "").trim();
    // 경력 서술에서 직무 키워드 추출
    const keywords = [...new Set(JOB_CLUSTERS.flatMap(c => c.keywords).filter(k => detail.includes(k)))];
    return {
      name: raw.name || "",
      ageGroup: raw.ageGroup || "",
      education: raw.education || "",
      major: raw.major || "",
      career: {
        years: Number(raw.careerYears) || 0,
        recentJob: raw.recentJob || "",
        detail,
        keywords
      },
      certs: raw.certs || [],
      digitalLevel: Number(raw.digital) || 2,
      wishes: raw.wish || [],
      conditions: {
        region: raw.region || "",
        salary: Number(raw.salary) || 0,
        workType: raw.workType || ""
      },
      concern: (raw.concern || "").trim()
    };
  }

  /* 2) 유사 구직자 탐색 (연령대 · 최근 직무 · 자격증 유사도) */
  function findPeers(p) {
    const myAge = ageIndex(p.ageGroup);
    const scored = PEER_POOL.map(peer => {
      const gap = Math.abs(ageIndex(peer.ageGroup) - myAge);
      const ageSim = gap === 0 ? 3 : gap === 1 ? 1.5 : 0;
      const jobSim = peer.recentJob === p.career.recentJob ? 4 : 0;
      const union = new Set([...peer.certs, ...p.certs]).size || 1;
      const inter = peer.certs.filter(c => p.certs.includes(c)).length;
      const certSim = (inter / union) * 3;
      return { peer, sim: ageSim + jobSim + certSim };
    });
    return scored.filter(s => s.sim > 0).sort((a, b) => b.sim - a.sim).slice(0, 80).map(s => s.peer);
  }

  /* 3) 직업군 순위 = 유사 구직자 선택 비율(45%) + 개인 적합도(55%) */
  function rankJobs(p, peers) {
    const counts = {};
    peers.forEach(pe => { counts[pe.chosen] = (counts[pe.chosen] || 0) + 1; });
    const maxCount = Math.max(1, ...Object.values(counts));
    const myAge = ageIndex(p.ageGroup);

    return JOB_CLUSTERS.map(c => {
      const matched = c.certs.filter(ct => p.certs.includes(ct));
      const missing = c.certs.filter(ct => !p.certs.includes(ct));
      const kwHits = c.keywords.filter(k => p.career.detail.includes(k)).length;

      const fit = {
        cert: matched.length / c.certs.length,
        keyword: clamp(kwHits / 2),
        wish: p.wishes.includes(c.name) ? 1 : 0,
        digital: p.digitalLevel >= c.digital ? 1 : clamp(1 - (c.digital - p.digitalLevel) * 0.35),
        salary: p.conditions.salary <= c.salary ? 1 : clamp(1 - (p.conditions.salary - c.salary) / 150),
        age: myAge >= 3 ? c.ageFriendly / 5 : 1
      };
      const fitScore = fit.cert * .25 + fit.keyword * .2 + fit.wish * .15 + fit.digital * .15 + fit.salary * .1 + fit.age * .15;
      const peerShare = (counts[c.id] || 0) / Math.max(1, peers.length);
      const score = Math.round(100 * (0.45 * ((counts[c.id] || 0) / maxCount) + 0.55 * fitScore));

      return { ...c, score, peerShare, fit, matched, missing };
    }).sort((a, b) => b.score - a.score);
  }

  /* 4) SWOT 분석 */
  function swot(p, ranks) {
    const top = ranks[0];
    const S = [], W = [], O = [], T = [];
    const myAge = ageIndex(p.ageGroup);

    // 강점(Strength)
    if (p.career.years >= 10) S.push(`${p.career.years}년 장기 경력으로 직무 숙련도와 성실성 입증 가능`);
    else if (p.career.years >= 3) S.push(`${p.career.years}년 실무 경력 보유로 즉시 투입 가능`);
    if (top.matched.length) S.push(`${top.name} 핵심 자격증(${top.matched.join(", ")}) 보유`);
    if (p.career.keywords.length >= 2) S.push(`경력 키워드(${p.career.keywords.slice(0, 4).join("·")})가 목표 직무와 연결됨`);
    if (p.digitalLevel >= 3) S.push(`디지털 활용 수준 '${DIGITAL_LABEL[p.digitalLevel]}'으로 사무 자동화 적응 유리`);
    if (["대졸", "대학원졸"].includes(p.education)) S.push(`${p.education}${p.major ? `(${p.major})` : ""} 학력 기반 이론 역량`);
    if (!S.length) S.push("새로운 직무에 대한 학습 의지와 유연성");

    // 약점(Weakness)
    if (p.digitalLevel <= 2 && top.digital >= 2) W.push("문서·엑셀 등 디지털 실무 역량 보완 필요");
    if (top.missing.length) W.push(`목표 직군 권장 자격 미보유: ${top.missing.slice(0, 2).join(", ")}`);
    if (p.career.recentJob === "경력단절·무경력") W.push("경력 공백으로 최근 실무 감각 증빙 부족");
    if (p.conditions.salary > top.salary) W.push(`희망 급여(${p.conditions.salary}만원)가 직군 평균(${top.salary}만원)보다 높음`);
    if (!p.certs.length) W.push("보유 자격증이 없어 서류 경쟁력 낮음");
    if (!W.length) W.push("목표 직무 관련 최신 트렌드 파악 필요");

    // 기회(Opportunity)
    if (top.demand >= 4) O.push(`대전 지역 ${top.name} 채용 수요 많음`);
    if (myAge >= 3) O.push("신중년 경력형 일자리 · 고령자 고용지원금 등 중장년 지원 제도 활용 가능");
    if (top.ageFriendly >= 4 && myAge >= 3) O.push(`${top.name} 직군은 중장년 채용 비중이 높음`);
    O.push("국민내일배움카드로 부족 역량 단기 보완 가능");
    if (top.id === "lab" || top.id === "it") O.push("대덕연구개발특구 연구기관 지원 인력 수요");

    // 위협(Threat)
    if (myAge >= 3) T.push("서류 단계 연령 편견 가능성 → 경력 중심 이력서 필요");
    if (top.demand <= 3) T.push(`${top.name} 직군은 지원자 대비 채용 규모가 작아 경쟁 치열`);
    if (top.digital >= 3) T.push("직무 디지털화 가속으로 요구 역량 상승 중");
    if (p.conditions.workType === "정규직" && myAge >= 3) T.push("중장년 정규직 공고 비중이 낮아 선택지 제한");
    if (!T.length) T.push("동일 직군 청년층 지원자와의 경쟁");

    return { S: S.slice(0, 4), W: W.slice(0, 4), O: O.slice(0, 4), T: T.slice(0, 4) };
  }

  /* 5) 취업 준비도 점수 */
  function readiness(p, ranks) {
    const top = ranks[0];
    const items = [
      { label: "경력", v: Math.min(100, p.career.years * 5 + 20) },
      { label: "자격", v: Math.round(clamp(top.matched.length / top.certs.length + p.certs.length * 0.1) * 100) },
      { label: "디지털", v: p.digitalLevel * 25 },
      { label: "조건현실성", v: Math.round(top.fit.salary * 100) },
      { label: "목표명확성", v: !p.wishes.length ? 40 : ranks.slice(0, 3).some(r => p.wishes.includes(r.name)) ? 90 : 60 }
    ];
    const total = Math.round(items.reduce((a, b) => a + b.v, 0) / items.length);
    return { total, items };
  }

  /* 6) 상담사 추천 질문 · 액션 플랜 */
  function guide(p, ranks, sw) {
    const [r1, r2] = ranks;
    const q = [
      `${p.career.recentJob} 경력 중 가장 성과를 낸 경험은 무엇인지, 수치로 말할 수 있는지?`,
      `추천 1순위 '${r1.name}'과 희망 직무(${p.wishes.join(", ") || "미정"})의 차이를 어떻게 생각하는지?`
    ];
    if (r1.missing.length) q.push(`'${r1.missing[0]}' 취득 계획이 있는지, 학습 가능한 시간은 주당 몇 시간인지?`);
    if (p.conditions.salary > r1.salary) q.push(`초기 급여 ${r1.salary}만원 수준에서 시작하는 것도 고려 가능한지?`);
    if (p.concern) q.push(`'${p.concern.slice(0, 30)}${p.concern.length > 30 ? "…" : ""}' 고민이 구직 활동에 어떤 영향을 주고 있는지?`);
    q.push("출퇴근 가능 시간·거리와 근무 형태의 우선순위는 무엇인지?");

    const a = [
      { term: "1주", text: `경력 성과 중심 이력서 재작성 (${sw.S[0] ? "강점: " + sw.S[0].slice(0, 22) + "…" : "핵심 성과 3개 정리"})` },
      { term: "2주", text: `${r1.name} · ${r2.name} 직군 대전 지역 공고 5건 이상 지원` },
      { term: "1개월", text: r1.missing.length ? `${r1.missing[0]} 과정 국민내일배움카드로 수강 신청` : "직무 심화 교육 과정 탐색 및 수강" },
      { term: "3개월", text: p.digitalLevel <= 2 ? "컴퓨터활용능력 · 생성형 AI 기초 활용 교육 이수" : "현직자 네트워킹 및 모의 면접 2회 진행" }
    ];
    return { questions: q.slice(0, 5), actions: a };
  }

  /* Claude API 연동용 프롬프트 (차기 버전) */
  function buildPrompt(profile) {
    return `당신은 대전일자리진흥원의 직업상담 보조 AI임.
아래 구직자 구조화 정보를 바탕으로 JSON으로만 응답할 것.
{ "topJobs":[{"name":"","reason":"","missingCerts":[]}], "swot":{"S":[],"W":[],"O":[],"T":[]}, "questions":[], "actions":[] }

[구직자 정보]
${JSON.stringify(profile, null, 2)}`;
  }

  /* 전체 분석 실행 */
  function run(raw) {
    const profile = structure(raw);
    const peers = findPeers(profile);
    const ranks = rankJobs(profile, peers);
    const sw = swot(profile, ranks);
    const ready = readiness(profile, ranks);
    const g = guide(profile, ranks, sw);
    return { profile, peerCount: peers.length, ranks, swot: sw, readiness: ready, ...g, prompt: buildPrompt(profile) };
  }

  return { structure, run, DIGITAL_LABEL };
})();
