/* =========================================================
   matcher.js - 구직자 ↔ 채용공고 매칭 점수 계산 엔진
   - 6개 요인(직무·경력·자격·급여·통근·근무조건)을 0~100점으로 환산
   - 우선순위 가중치를 곱해 종합 점수 산출
   - 필수조건(필수 자격·학력·교대근무) 미충족 여부를 별도 표시
   ========================================================= */
const Matcher = (() => {
  const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
  const jobInfo = (n) => JOB_TYPES.find(j => j.name === n) || { related: [] };
  const regionInfo = (n) => REGIONS.find(r => r.name === n);

  // 쉼표·공백 구분 키워드를 소문자 배열로 변환
  const toKeywords = (t) => String(t || "").split(/[,·\/\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

  /* ① 직무 적합도: 희망 순위 + 최근 직무 + 키워드 일치 */
  function scoreJob(s, p) {
    const rank = s.wish.indexOf(p.jobType);
    let base = rank === 0 ? 85 : rank === 1 ? 75 : rank === 2 ? 68 : 0;
    if (base === 0) {
      const relatedToWish = s.wish.some(w => jobInfo(w).related.includes(p.jobType));
      base = relatedToWish ? 45 : 15;
    }
    if (s.recentJob === p.jobType) base += 10;
    else if (jobInfo(s.recentJob).related.includes(p.jobType)) base += 5;

    const kw = toKeywords(s.skills);
    const hits = p.skills.filter(sk => kw.some(k => sk.toLowerCase().includes(k) || k.includes(sk.toLowerCase())));
    base += Math.min(hits.length * 5, 15);
    return { score: clamp(base), hits };
  }

  /* ② 경력 적합도 */
  function scoreCareer(s, p) {
    const [min, max] = p.career, y = Number(s.careerYears) || 0;
    if (y < min) return { score: clamp(100 - (min - y) * 22), note: `요구 경력 ${min}년 대비 ${min - y}년 부족` };
    if (y > max) return { score: 80, note: `요구 범위(${min}~${max}년) 초과 · 고경력` };
    return { score: 100, note: `요구 경력 ${min}~${max}년 충족` };
  }

  /* ③ 자격 적합도: 필수 자격 우선, 우대 자격은 가점 */
  function scoreCert(s, p) {
    const has = (c) => s.certs.includes(c);
    const reqMiss = p.certsReq.filter(c => !has(c));
    const prefHit = p.certsPref.filter(has);
    let score;
    if (p.certsReq.length) score = reqMiss.length ? 20 : 85;
    else score = 70;
    score += prefHit.length * 15;
    return { score: clamp(score), reqMiss, prefHit };
  }

  /* ④ 급여 적합도: 희망연봉이 공고 범위에 들어오는지 */
  function scoreSalary(s, p) {
    const wish = Number(s.salary) || 0, [min, max] = p.salary;
    if (!wish || min >= wish) return { score: 100, note: "희망연봉 이상" };
    if (max >= wish) return { score: 80, note: "협의 시 희망연봉 가능" };
    return { score: clamp(80 - ((wish - max) / wish) * 300), note: `희망 대비 최대 ${wish - max}만원 낮음` };
  }

  /* ⑤ 통근 적합도: 거주지와 근무지의 생활권 거리 */
  function scoreCommute(s, p) {
    const home = regionInfo(s.region), work = regionInfo(p.region);
    if (!home || !work) return { score: 50, ok: true, note: "-" };
    let score, level;
    if (home.name === work.name) { score = 100; level = "같은 구"; }
    else if (home.near.includes(work.name)) { score = 80; level = "인접 생활권"; }
    else if (home.group === "대전" && work.group === "대전") { score = 60; level = "대전 시내"; }
    else { score = 35; level = "시외 통근"; }
    // 통근 가능 범위 밖이면 크게 감점
    const ok = s.commute === "대전+인근" ||
      (s.commute === "대전 전역" && work.group === "대전") ||
      (s.commute === "구 인접" && score >= 80);
    if (!ok) score = Math.min(score, 20);
    return { score, ok, note: ok ? level : `${level} · 통근 범위 밖` };
  }

  /* ⑥ 근무조건: 고용형태 + 교대근무 */
  function scoreCond(s, p) {
    let score = 100; const notes = [];
    if (s.emp !== "무관" && s.emp !== p.emp) { score -= 45; notes.push(`${p.emp}(희망: ${s.emp})`); }
    if (p.shift === "교대" && !s.shiftOk) { score -= 45; notes.push("교대근무 불가"); }
    return { score: clamp(score), note: notes.join(" · ") || `${p.emp} · ${p.shift}근무` };
  }

  /* 공고 1건 평가 */
  function evaluate(s, p) {
    const w = WEIGHTS[s.priority] || WEIGHTS["균형"];
    const f = {
      job: scoreJob(s, p), career: scoreCareer(s, p), cert: scoreCert(s, p),
      salary: scoreSalary(s, p), commute: scoreCommute(s, p), cond: scoreCond(s, p)
    };
    let total = Object.keys(w).reduce((sum, k) => sum + f[k].score * w[k] / 100, 0);

    // 필수조건(하드 필터) 점검
    const blockers = [];
    if (f.cert.reqMiss.length) blockers.push(`필수 자격 미보유: ${f.cert.reqMiss.join(", ")}`);
    if (EDU_LEVELS.indexOf(s.education) < EDU_LEVELS.indexOf(p.edu)) blockers.push(`학력 기준 미충족(${p.edu} 이상)`);
    if (p.shift === "교대" && !s.shiftOk) blockers.push("교대근무 조건 불일치");
    if (!f.commute.ok) blockers.push("통근 가능 범위 밖");
    if (blockers.length) total *= 0.75;

    total = clamp(total);
    const grade = total >= 85 ? "S" : total >= 75 ? "A" : total >= 65 ? "B" : "C";
    return { posting: p, total, grade, factors: f, blockers, ...explain(s, p, f) };
  }

  /* 추천 근거(강점)·보완점 자연어 생성 */
  function explain(s, p, f) {
    const pros = [], cons = [];
    if (s.wish[0] === p.jobType) pros.push(`1순위 희망 직무(${p.jobType})와 일치`);
    else if (s.wish.includes(p.jobType)) pros.push(`희망 직무(${p.jobType})에 포함`);
    if (s.recentJob === p.jobType) pros.push("최근 직무 경력과 동일 분야");
    if (f.job.hits.length) pros.push(`보유 역량 키워드 일치: ${f.job.hits.join(", ")}`);
    if (f.career.score === 100) pros.push(f.career.note);
    if (f.cert.prefHit.length) pros.push(`우대 자격 보유: ${f.cert.prefHit.join(", ")}`);
    if (f.salary.score >= 80) pros.push(`급여 ${p.salary[0].toLocaleString()}~${p.salary[1].toLocaleString()}만원 · ${f.salary.note}`);
    if (f.commute.score >= 80) pros.push(`통근 유리(${f.commute.note})`);

    if (f.career.score < 100) cons.push(f.career.note);
    if (f.cert.reqMiss.length) cons.push(`필수 자격 필요: ${f.cert.reqMiss.join(", ")}`);
    if (f.salary.score < 80) cons.push(f.salary.note);
    if (f.commute.score < 60) cons.push(`통근 부담(${f.commute.note})`);
    if (f.cond.score < 100) cons.push(`근무조건: ${f.cond.note}`);
    if (!s.wish.includes(p.jobType)) cons.push("희망 직무 외 분야(유사 직무 추천)");
    return { pros, cons };
  }

  /* 전체 공고 매칭 → 점수 내림차순 */
  function run(seeker) {
    return POSTINGS.map(p => evaluate(seeker, p)).sort((a, b) => b.total - a.total);
  }

  /* 자격 1개 추가 취득 시 추천 순위가 올라가는 공고 분석(상담 포인트) */
  function certOpportunities(seeker, results) {
    const missing = CERTS.filter(c => !seeker.certs.includes(c));
    return missing.map(c => {
      const next = { ...seeker, certs: [...seeker.certs, c] };
      const gains = results
        .map(r => ({ r, after: evaluate(next, r.posting) }))
        .filter(x => x.after.total - x.r.total >= 5 && x.after.total >= 65)
        .map(x => ({ title: `${x.r.posting.company} · ${x.r.posting.title}`, before: x.r.total, after: x.after.total }));
      return { cert: c, gains };
    }).filter(o => o.gains.length).sort((a, b) => b.gains.length - a.gains.length).slice(0, 3);
  }

  return { run, certOpportunities };
})();
