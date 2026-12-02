"""
q1_jobs.py — Q1 구인·구직 매칭용 채용공고 정규화 + 구직자 JSON 관리

  · 공고 출처 ① Notion「대전·충남 일자별 채용정보」+「기업 DB」(사람인·잡코리아·고용24 등에서 파싱한 공고)
           ② 네이버 웹 검색(q1_matching_webview/data/sources.json 의 검색어·허용 도메인)
  · 공고 문장(제목·비고·검색 요약)에서 직무·지역·급여·경력·학력·자격·나이 제한·마감일을 규칙으로 추출
  · 공고에 없는 값은 추정하지 않고 None 으로 남김 → 웹뷰에서 '원문 확인 필요'로 표시
  · 구직자 정보는 data/seekers.json(원본) → data/seekers.js(웹뷰용)로 변환
"""
import json
import re
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

# ───────── 코드표 ─────────
# Notion '채용분야' → Q1 직무군
FIELD_TO_JOB = {
    "생산·품질": "생산·품질관리", "설비·안전": "시설·안전관리", "사무·회계": "사무·경영지원", "영업·CS": "영업·고객관리",
    "연구·개발": "연구개발", "IT·데이터": "IT·개발", "돌봄": "돌봄·사회복지", "시설·환경": "환경·미화",
    "공공·행정": "공공·행정", "디자인": "디자인·콘텐츠",
}
# 공고 제목 키워드 → 직무군 (위에서부터 먼저 맞는 것)
TITLE_RULES = [
    (r"요양|돌봄|주간보호|복지센터|간호|보육|생활재활", "돌봄·사회복지"),
    (r"회계|재무|경리|세무|결산", "회계·재무"),
    (r"미화|청소|환경미화", "환경·미화"),
    (r"설비|유지보수|정비|PM|시설관리|AS수리|A/S|전기", "시설·안전관리"),
    (r"생산|품질|제조|조립|공정|OP|2차전지|반도체|포장처리|생산실", "생산·품질관리"),
    (r"지게차|물류|배송|택배|상하차|입출고|배달|운전|배차", "물류·유통"),
    (r"영업|CS|고객|상담|판매|매장", "영업·고객관리"),
    (r"토목|건축|상하수도|설계", "건설·설계"),
    (r"디자인|디자이너|콘텐츠", "디자인·콘텐츠"),
    (r"연구|R&D|QC|RF|HW|하드웨어", "연구개발"),
    (r"개발|데이터|전산|IT|SW|소프트웨어", "IT·개발"),
    (r"사무|총무|행정|경영지원|인사", "사무·경영지원"),
]
DJ_GU = ["유성구", "대덕구", "동구", "서구", "중구"]
CN_CITY = ["천안", "아산", "서산", "보령", "당진", "공주", "논산", "계룡", "금산", "홍성", "예산", "부여", "서천", "청양", "태안"]
CERT_ALIASES = [
    (r"요양보호사", "요양보호사"), (r"1종\s*보통|대형\s*승합|1종\s*대형", "1종 보통운전면허"),
    (r"지게차", "지게차운전기능사"), (r"전산회계\s*1급", "전산회계 1급"), (r"전산세무", "전산세무 2급"),
    (r"컴퓨터활용능력\s*1급|컴활\s*1급", "컴퓨터활용능력 1급"), (r"컴퓨터활용능력\s*2급|컴활\s*2급", "컴퓨터활용능력 2급"),
    (r"산업안전기사", "산업안전기사"), (r"전기기능사", "전기기능사"), (r"정보처리기사", "정보처리기사"),
    (r"사회복지사", "사회복지사 2급"), (r"품질경영", "품질경영산업기사"),
]
SKILL_WORDS = ["생산", "품질", "설비", "유지보수", "정비", "예방보전", "공정", "조립", "포장", "2차전지", "반도체", "디스플레이", "화학",
               "식품", "지게차", "물류", "배송", "배차", "운전", "회계", "재무", "총무", "경리", "세무", "결산", "구매", "영업", "B2B",
               "기술영업", "바이오", "CS", "상담", "문서", "행정", "전산", "데이터", "RF", "HW", "웹디자인", "디자인", "토목", "설계",
               "요양", "돌봄", "재가", "미화", "청소", "시설", "연구", "AS", "홈네트워크", "인턴"]


def _num(s):
    return int(str(s).replace(",", ""))


# ───────── 필드 추출 ─────────
def guess_job(title, fields=()):
    for pat, job in TITLE_RULES:
        if re.search(pat, title):
            return job
    for f in fields:
        if FIELD_TO_JOB.get(f):
            return FIELD_TO_JOB[f]
    return None                                     # 직무 미상 → 원문 확인


def guess_region(region, *texts):
    t = " ".join(x for x in texts if x)
    if region == "대전" or (not region and "대전" in t):
        gu = [g for g in DJ_GU if re.search(rf"(?<![가-힣]){g}", t)]
        return f"대전 {gu[0]}" if gu else "대전(구 미상)"
    if region == "세종" or "세종" in t:
        return "세종"
    if region == "충남" or "충남" in t or any(c in t for c in CN_CITY):
        cities = [c for c in CN_CITY if c in t]
        if len(cities) == 1:
            return f"충남 {cities[0]}"
        return "충남(복수 근무지)" if cities else "충남(지역 미상)"
    return None


def parse_career(t):
    if re.search(r"경력\s*무관|경력무관|관계없음|경력·학력\s*무관|학력·경력\s*제한\s*없음|초보\s*가능|초보자", t):
        return [0, 40]
    m = re.search(r"(\d+)\s*~\s*(\d+)\s*년", t)
    if m:
        return [0 if "신입" in t else int(m.group(1)), int(m.group(2))]
    m = re.search(r"경력\s*(\d+)\s*년\s*(?:이상|↑)", t) or re.search(r"(\d+)\s*년\s*이상", t)
    if m:
        return [int(m.group(1)), 40]
    if re.search(r"신입\s*[·/,및]\s*경력|신입\s*경력|신입/경력", t):
        return [0, 40]
    if "신입" in t:
        return [0, 3]
    if re.search(r"경력(직|자)", t):
        return [1, 40]
    return None


def parse_edu(t):
    if re.search(r"학력\s*무관|학력무관|학력\s*제한\s*없음|경력·학력\s*무관", t):
        return "무관"
    if "대학원" in t or "석사" in t:
        return "대학원졸"
    if re.search(r"전문대졸|초대졸|대졸\(2,3년\)|대학\(2,3년\)", t):     # '전문대졸 이상'을 대졸로 오인하지 않도록 먼저 확인
        return "전문대졸"
    if re.search(r"4년제|(?<![문초])대졸|대학교?\(4년\)|학사", t):
        return "대졸"
    if "고졸" in t:
        return "고졸"
    return None


def parse_salary(t):
    """연봉(만원) [최소, 최대] + 원문 표기"""
    m = re.search(r"연봉\s*([\d,]+)\s*(?:만원)?\s*~\s*([\d,]+)\s*만원", t)
    if m:
        return [_num(m.group(1)), _num(m.group(2))], m.group(0)
    m = re.search(r"연봉\s*([\d,]+)\s*만원", t)
    if m:
        v = _num(m.group(1)); return [v, v], m.group(0)
    m = re.search(r"월급?\s*([\d,]+)\s*만원\s*(?:~\s*([\d,]+)\s*만원)?", t)
    if m:
        a = _num(m.group(1)); b = _num(m.group(2)) if m.group(2) else a
        return [a * 12, b * 12], m.group(0).strip()
    m = re.search(r"시급\s*([\d,]+)\s*원", t)
    if m:                                           # 주 40시간(월 209시간) 기준 환산
        v = round(_num(m.group(1)) * 209 * 12 / 10000); return [v, v], m.group(0) + " (월 209시간 환산)"
    m = re.search(r"일급\s*\(?\s*([\d,]+)\s*원", t)
    if m:                                           # 월 22일 기준 환산
        v = round(_num(m.group(1)) * 22 * 12 / 10000); return [v, v], m.group(0).replace("(", "") + " (월 22일 환산)"
    if re.search(r"면접\s*후\s*결정|협의|회사\s*내규", t):
        return None, "면접 후 결정·협의"
    return None, ""


def parse_emp(t, fallback=()):
    if re.search(r"(?<!비)정규직|기간의\s*정함이\s*없는", t):
        return "정규직"
    if "무기계약" in t:
        return "무기계약직"
    if "인턴" in t:
        return "인턴"
    if re.search(r"계약직|기간제|비정규|계약사원|파견", t):
        return "계약직"
    for f in fallback:
        if f in ("정규직", "무기계약직", "계약직", "기간제", "인턴"):
            return "계약직" if f == "기간제" else f
    return None


def parse_shift(t):
    if re.search(r"교대|3조|2조|야간", t):
        return "교대"
    if re.search(r"주\s*5일|주간|09:00|9시|오전", t):
        return "주간"
    return None


def parse_certs(t):
    req, pref = [], []
    for clause in re.split(r"[.;\n]", t):
        must = bool(re.search(r"필수|소지자|만\s*지원", clause))
        for pat, name in CERT_ALIASES:
            if re.search(pat, clause):
                (req if must else pref).append(name)
    req = list(dict.fromkeys(req))
    return req, [c for c in dict.fromkeys(pref) if c not in req]


def parse_age(t):
    m = re.search(r"만\s*(\d+)\s*~\s*(\d+)\s*세", t)
    if m:
        return [int(m.group(1)), int(m.group(2))]
    m = re.search(r"(\d+)\s*세\s*미만", t)
    if m:
        return [0, int(m.group(1)) - 1]
    return None


def parse_restricted(t):
    if re.search(r"(보훈|장애인|취업지원대상자).{0,12}(제한|만\s*지원)", t):
        return "제한경쟁: 취업지원대상자·장애인만 지원 가능"
    return ""


def parse_headcount(t):
    m = re.search(r"(\d+)\s*명", t)
    return int(m.group(1)) if m and int(m.group(1)) > 0 else None


def parse_deadline(t, today):
    """마감일 YYYY-MM-DD (상시·채용시까지는 날짜가 있으면 그 날짜, 없으면 '상시')"""
    m = re.search(r"(20\d{2})[-.](\d{1,2})[-.](\d{1,2})", t) or re.search(r"(?<!\d)(\d{2})-(\d{2})-(\d{2})(?!\d)", t)
    if m:
        y = int(m.group(1)); y = y + 2000 if y < 100 else y
        return f"{y:04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    if re.search(r"상시|채용시까지", t):
        return "상시"
    return None


def skills_of(t):
    return [w for w in SKILL_WORDS if w.lower() in t.lower()][:6]


def normalize(raw, today):
    """수집 원문(dict) → 매칭용 공고. raw: company,title,region,location,text,fields,empHint,deadline,url,source,channel,size"""
    t = " ".join(x for x in [raw.get("title"), raw.get("text"), raw.get("empText")] if x)
    salary, salary_text = parse_salary(t)
    req, pref = parse_certs(t)
    if "요양보호사" in raw["title"] and "요양보호사" not in req:      # 요양보호사 직무는 법정 자격 → 필수로 분류
        req, pref = req + ["요양보호사"], [c for c in pref if c != "요양보호사"]
    deadline = raw.get("deadline") or parse_deadline(t, today)
    p = {
        "id": raw["id"], "company": raw.get("company") or "기업명 원문 확인", "title": raw["title"],
        "jobType": guess_job(raw["title"], raw.get("fields", [])),
        "region": guess_region(raw.get("region"), raw.get("location"), raw["title"], raw.get("text")),
        "location": raw.get("location") or "",
        "salary": salary, "salaryText": salary_text,
        "career": parse_career(t), "edu": parse_edu(t),
        "emp": parse_emp(raw.get("empText") or t, raw.get("empHint", [])),
        "shift": parse_shift(t), "certsReq": req, "certsPref": pref, "skills": skills_of(t),
        "age": parse_age(t), "restricted": parse_restricted(t), "headcount": raw.get("headcount") or parse_headcount(raw.get("text") or ""),
        "deadline": deadline, "url": raw.get("url", ""), "source": raw.get("source", ""), "channel": raw["channel"],
        "size": raw.get("size", ""), "note": raw.get("text", ""),
    }
    known = [p["jobType"], p["salary"], p["career"], p["edu"], p["emp"], p["deadline"]]
    p["completeness"] = round(sum(1 for k in known if k) / len(known) * 100)
    return p


# ───────── 출처 ① Notion ─────────
def from_notion(rows, postings, today):
    corp = {r.get("기업명"): r for r in rows}
    out = []
    for i, p in enumerate(postings):
        c = corp.get(p.get("기업"), {})
        src = re.search(r"수집처:\s*([^.\s]+)", p.get("비고") or "")
        out.append(normalize({
            "id": f"N{i + 1:02d}", "company": p.get("기업"), "title": p.get("공고명", ""),
            "region": p.get("지역") or c.get("지역"), "location": c.get("소재지", ""),
            "text": p.get("비고", ""), "empText": p.get("고용형태", ""), "empHint": c.get("고용형태", []),
            "fields": c.get("채용분야", []), "deadline": p.get("마감일") or c.get("가장 빠른 마감일"),
            "url": p.get("출처") or c.get("대표 공고", ""), "source": src.group(1) if src else ", ".join(c.get("수집처", [])),
            "channel": "Notion 일자별 채용정보", "size": c.get("기업유형", ""),
            "headcount": c.get("모집인원") if (c.get("진행공고수") or 1) == 1 else None,
        }, today))
    return out


# ───────── 출처 ② 웹 검색 ─────────
COMPANY_PATS = [r"기관명:\s*([^\s|]+(?:\s[^\s|]+)?)", r"^\[([^\]]+)\]", r"((?:\(주\)|㈜|주식회사)\s*[가-힣A-Za-z0-9]+|[가-힣A-Za-z0-9]+\s*(?:\(주\)|㈜))"]


def from_web(items, cfg, today):
    """items: [{title, snippet, link, host, query}] → 대전·모집중 공고만"""
    inc, excl = cfg["region"]["include"], cfg["region"]["excludeWords"]
    out, log = [], {"raw": len(items), "outOfScope": 0, "closed": 0, "duplicate": 0, "kept": 0}
    seen = set()
    for it in items:
        text = f"{it['title']} {it.get('snippet', '')}"
        if not any(w in text for w in inc) or any(w in text for w in excl):
            log["outOfScope"] += 1; continue
        if re.search(r"마감되었습니다|마감된\s*채용|채용\s*마감", text):
            log["closed"] += 1; continue
        dl = parse_deadline(text, today)
        if dl and dl != "상시" and dl < today:
            log["closed"] += 1; continue
        key = (it.get("company") or "") + re.sub(r"\s+", "", it["title"])[:40]     # 목록 페이지는 링크가 같으므로 기업+제목 기준
        if key in seen:
            log["duplicate"] += 1; continue
        seen.add(key)
        company = it.get("company")
        if not company:
            for pat in COMPANY_PATS:
                m = re.search(pat, text)
                if m:
                    company = m.group(1).strip(); break
        out.append(normalize({
            "id": f"W{len(out) + 1:02d}", "company": company, "title": it["title"], "region": None,
            "text": it.get("snippet", ""), "deadline": dl, "url": it["link"],
            "source": it.get("sourceName") or it.get("host", ""), "channel": "웹 검색",
        }, today))
        log["kept"] += 1
    return out, log


# ───────── 묶음 · 구직자 ─────────
def merge(notion_jobs, web_jobs):
    """Notion 공고 우선, 같은 기업+제목의 웹 공고는 제외"""
    keys = {(j["company"], re.sub(r"\s+", "", j["title"])[:20]) for j in notion_jobs}
    return notion_jobs + [j for j in web_jobs if (j["company"], re.sub(r"\s+", "", j["title"])[:20]) not in keys]


def bundle(jobs, sources, method):
    today = datetime.now(KST).strftime("%Y-%m-%d")
    live = [j for j in jobs if not j["deadline"] or j["deadline"] == "상시" or j["deadline"] >= today]
    return {"generatedAt": datetime.now(KST).isoformat(), "method": method, "count": len(live),
            "closedRemoved": len(jobs) - len(live), "sources": sources, "jobs": live}


def build_seekers(q1_dir, write_js):
    """data/seekers.json(원본) → data/seekers.js(웹뷰용). 웹뷰에서 저장·내보낸 파일을 그대로 커밋하면 됨"""
    f = q1_dir / "seekers.json"
    if not f.exists():
        return 0
    data = json.loads(f.read_text(encoding="utf-8"))
    write_js(q1_dir / "seekers.js", "Q1_SEEKERS", data)
    return len(data.get("seekers", []))
