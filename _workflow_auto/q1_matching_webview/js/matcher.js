/* =========================================================
   matcher.js - 구직자 ↔ 채용공고 매칭 점수 계산 엔진
   - 6개 요인(직무·경력·자격·급여·통근·근무조건)을 0~100점으로 환산 → 우선순위 가중치 적용
   - 필수조건(필수 자격·학력·교대·통근·나이 제한·제한경쟁) 미충족은 별도 표시(점수 ×0.75)
   - 실제 공고는 항목이 비어 있는 경우가 많음 → 비어 있으면 감점 대신 중립 점수 + '원문 확인 필요'
   ========================================================= */
const Matcher = (() => {
  const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
  const jobInfo = (n) => JOB_TYPES.find(j => j.name === n) || { related: [] };
  const regionInfo = (n) => REGIONS.find(r => r.name === n);
  const toKeywords = (t) => String(t || "").split(/[,·\/\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  // 급여 표시: 연봉(만원). 시급·일급·월급 공고는 원문 표기와 연 환산액을 함께 표시
  const won = (p) => {
    if (!p.salary) return "급여 미기재";
    const v = p.salary[0] === p.salary[1] ? `${p.salary[0].toLocaleString()}만원` : `${p.salary[0].toLocaleString()}~${p.salary[1].toLocaleString()}만원`;
    return /시급|일급|월/.test(p.salaryText || "") ? `${p.salaryText.split(" (")[0]} ≈ 연 ${v}` : `연 ${v}`;
  };

  /* ① 직무 적합도: 희망 순위 + 최근 직무 + 키워드 일치 */
  function scoreJob(s, p) {
    const kw = toKeywords(s.skills);
    const hits = p.skills.filter(sk => kw.some(k => sk.toLowerCase().includes(k) || k.includes(sk.toLowerCase())));
    if (!p.jobType) return { score: clamp(35 + Math.min(hits.length * 8, 24)), hits, unknown: true };
    const rank = s.wish.indexOf(p.jobType);
    let base = rank === 0 ? 85 : rank === 1 ? 75 : rank === 2 ? 68 : 0;
    if (base === 0) base = s.wish.some(w => jobInfo(w).related.includes(p.jobType)) ? 45 : 15;
    if (s.recentJob === p.jobType) base += 10;
    else if (jobInfo(s.recentJob).related.includes(p.jobType)) base += 5;
    base += Math.min(hits.length * 5, 15);
    return { score: clamp(base), hits };
  }

  /* ② 경력 적합도 */
  function scoreCareer(s, p) {
    if (!p.career) return { score: 70, note: "경력 요건 원문 확인 필요", unknown: true };
    const [min, max] = p.career, y = Number(s.careerYears) || 0;
    if (y < min) return { score: clamp(100 - (min - y) * 22), note: `요구 경력 ${min}년 대비 ${min - y}년 부족` };
    if (max <= 3 && y > max) return { score: 70, note: "신입 공고 · 경력 과다 가능성" };
    if (y > max) return { score: 80, note: `요구 범위(${min}~${max}년) 초과 · 고경력` };
    return { score: 100, note: min === 0 && max >= 40 ? "경력 무관·신입 가능" : `요구 경력 ${min}~${max}년 충족` };
  }

  /* ③ 자격 적합도: 필수 자격 우선, 우대 자격은 가점 */
  function scoreCert(s, p) {
    const has = (c) => s.certs.includes(c);
    const reqMiss = p.certsReq.filter(c => !has(c));
    const prefHit = p.certsPref.filter(has);
    let score = p.certsReq.length ? (reqMiss.length ? 20 : 90) : 70;
    score += prefHit.length * 15;
    return { score: clamp(score), reqMiss, prefHit };
  }

  /* ④ 급여 적합도 */
  function scoreSalary(s, p) {
    if (!p.salary) return { score: 60, note: p.salaryText || "급여 미기재 · 원문 확인", unknown: true };
    const wish = Number(s.salary) || 0, [min, max] = p.salary;
    if (!wish || min >= wish) return { score: 100, note: "희망연봉 이상" };
    if (max >= wish) return { score: 80, note: "협의 시 희망연봉 가능" };
    return { score: clamp(80 - ((wish - max) / wish) * 300), note: `희망 대비 최대 ${(wish - max).toLocaleString()}만원 낮음` };
  }

  /* ⑤ 통근 적합도: 거주지와 근무지의 생활권 거리 */
  function scoreCommute(s, p) {
    const home = regionInfo(s.region), work = regionInfo(p.region);
    if (!home || !work) return { score: 50, ok: true, note: "근무지 원문 확인", unknown: true };
    let score, level;
    if (home.name === work.name) { score = 100; level = "같은 지역"; }
    else if (home.near.includes(work.name) || work.near.includes(home.name)) { score = 80; level = "인접 생활권"; }
    else if (home.group === "대전" && work.group === "대전") { score = work.name.includes("미상") ? 65 : 60; level = work.name.includes("미상") ? "대전 시내(구 원문 확인)" : "대전 시내"; }
    else if (work.group === "인근" || home.group === "인근") { score = 40; level = "시외 통근"; }
    else { score = 20; level = "원거리 통근(1시간 이상)"; }
    const ok = s.commute === "충청권 전체" ||
      (s.commute === "대전+인근" && work.group !== "원거리") ||
      (s.commute === "대전 전역" && (work.group === "대전" || score >= 80)) ||
      (s.commute === "구 인접" && score >= 80);
    if (!ok) score = Math.min(score, 20);
    return { score, ok, note: ok ? level : `${level} · 통근 범위 밖` };
  }

  /* ⑥ 근무조건: 고용형태 + 교대근무 */
  function scoreCond(s, p) {
    let score = 100; const notes = [];
    if (!p.emp) { score -= 15; notes.push("고용형태 원문 확인"); }
    else if (s.emp === "정규직" && p.emp === "무기계약직") { score -= 10; notes.push("무기계약직(희망: 정규직)"); }
    else if (s.emp === "정규직" && ["계약직", "인턴"].includes(p.emp)) { score -= 45; notes.push(`${p.emp}(희망: 정규직)`); }
    else if (s.emp === "계약직" && p.emp === "인턴") { score -= 20; notes.push("인턴(희망: 계약직)"); }
    else if (s.emp === "시간제") { score -= 30; notes.push(`${p.emp} 전일제 가능성(희망: 시간제)`); }
    if (p.shift === "교대" && !s.shiftOk) { score -= 45; notes.push("교대근무 불가"); }
    else if (!p.shift) { score -= 5; notes.push("근무시간 원문 확인"); }
    return { score: clamp(score), note: notes.join(" · ") || `${p.emp} · ${p.shift}근무` };
  }

  /* 공고 1건 평가 */
  function evaluate(s, p) {
    const w = s.weights || WEIGHTS[s.priority] || WEIGHTS["균형"];     // 매칭 설정 › 직접 조정 가중치 우선
    const f = { job: scoreJob(s, p), career: scoreCareer(s, p), cert: scoreCert(s, p), salary: scoreSalary(s, p), commute: scoreCommute(s, p), cond: scoreCond(s, p) };
    let total = Object.keys(w).reduce((sum, k) => sum + f[k].score * w[k] / 100, 0);

    const blockers = [];
    if (f.cert.reqMiss.length) blockers.push(`필수 자격 미보유: ${f.cert.reqMiss.join(", ")}`);
    if (p.edu && p.edu !== "무관" && EDU_LEVELS.indexOf(s.education) < EDU_LEVELS.indexOf(p.edu)) blockers.push(`학력 기준 미충족(${p.edu} 이상)`);
    if (p.shift === "교대" && !s.shiftOk) blockers.push("교대근무 조건 불일치");
    if (!f.commute.ok) blockers.push("통근 가능 범위 밖");
    const ar = AGE_RANGE[s.ageGroup];
    if (p.age && ar && (ar[0] > p.age[1] || ar[1] < p.age[0])) blockers.push(`나이 제한(만 ${p.age[0]}~${p.age[1]}세)`);
    if (p.restricted && !s.special) blockers.push(p.restricted);
    if (blockers.length) total *= 0.75;

    total = clamp(total);
    const grade = total >= 85 ? "S" : total >= 75 ? "A" : total >= 65 ? "B" : "C";
    return { posting: p, total, grade, factors: f, blockers, ...explain(s, p, f) };
  }

  /* 추천 근거(강점)·확인 필요 사항 */
  function explain(s, p, f) {
    const pros = [], cons = [];
    if (p.jobType && s.wish[0] === p.jobType) pros.push(`1순위 희망 직무(${p.jobType})와 일치`);
    else if (p.jobType && s.wish.includes(p.jobType)) pros.push(`희망 직무(${p.jobType})에 포함`);
    if (p.jobType && s.recentJob === p.jobType) pros.push("최근 직무 경력과 동일 분야");
    if (f.job.hits.length) pros.push(`보유 역량 키워드 일치: ${f.job.hits.join(", ")}`);
    if (f.career.score === 100) pros.push(f.career.note);
    if (p.certsReq.length && !f.cert.reqMiss.length) pros.push(`필수 자격 보유: ${p.certsReq.join(", ")}`);
    if (f.cert.prefHit.length) pros.push(`우대 자격 보유: ${f.cert.prefHit.join(", ")}`);
    if (p.salary && f.salary.score >= 80) pros.push(`급여 ${won(p)} · ${f.salary.note}`);
    if (f.commute.score >= 80) pros.push(`통근 유리(${f.commute.note})`);
    if (p.restricted && s.special) pros.push("제한경쟁 지원 대상(취업지원대상자·장애인)에 해당");

    if (f.job.unknown) cons.push("직무 분류 불가 — 공고 원문에서 직무 확인");
    if (f.career.score < 100) cons.push(f.career.note);
    if (f.cert.reqMiss.length) cons.push(`필수 자격 필요: ${f.cert.reqMiss.join(", ")}`);
    if (f.salary.score < 80) cons.push(f.salary.note);
    if (f.commute.score < 60) cons.push(`통근 부담(${f.commute.note})`);
    if (f.cond.score < 100) cons.push(`근무조건: ${f.cond.note}`);
    if (p.jobType && !s.wish.includes(p.jobType)) cons.push("희망 직무 외 분야(유사 직무 추천)");
    return { pros, cons };
  }

  /* 전체 공고 매칭 → 점수 내림차순(동점이면 마감 빠른 순) */
  function run(seeker, postings) {
    return postings.map(p => evaluate(seeker, p)).sort((a, b) => b.total - a.total || String(a.posting.deadline).localeCompare(String(b.posting.deadline)));
  }

  /* 자격 1개 추가 취득 시 추천 순위가 올라가는 공고(상담 포인트) */
  function certOpportunities(seeker, results) {
    return CERTS.filter(c => !seeker.certs.includes(c)).map(c => {
      const next = { ...seeker, certs: [...seeker.certs, c] };
      const gains = results.map(r => ({ r, after: evaluate(next, r.posting) }))
        .filter(x => x.after.total - x.r.total >= 5 && x.after.total >= 65)
        .map(x => ({ title: `${x.r.posting.company} · ${x.r.posting.title}`, before: x.r.total, after: x.after.total }));
      return { cert: c, gains };
    }).filter(o => o.gains.length).sort((a, b) => b.gains.length - a.gains.length).slice(0, 3);
  }

  return { run, certOpportunities, won };
})();
