"""
q3_crawl.py — Q3 신규 구인기업 발굴: 크롤링 수집 대상(data/sources.json의 crawl) → 기업 DB 형식으로 묶기

  · 지금 수집하는 곳: 대전일자리정보망 구인정보(jobdaejeon.py 재사용, 키 없음)
  · 공고 목록을 회사명 기준으로 묶어 Notion 「기업 DB」와 같은 열(기업명·지역·기업유형·소재지·채용분야·
    고용형태·진행공고수·모집인원·수집처·대표 공고·가장 빠른 마감일·확인일)로 만듦
  · Notion은 쓰지 않음(실제 크롤링 대상만) — merge()는 다른 출처를 붙일 때를 위해 남겨 둠
  · api 목록(국민연금·금융위·DART·고용24)은 등록만 해 둠 — enabled=true가 되면 여기서 연결 예정
"""
import json
import re
from datetime import datetime

import jobdaejeon


def norm_name(s):
    """기업명 비교용: (주)·㈜·주식회사·공백·괄호 제거"""
    s = re.sub(r"\(주\)|㈜|주식회사|\(유\)|유한회사|\(사\)|사단법인|\(재\)|재단법인|\(합\)|합자회사", "", s or "")
    return re.sub(r"[\s·\-_()\[\]]", "", s).lower()


def _match(text, rules, default):
    for k, words in rules.items():
        if any(w.lower() in text.lower() for w in words):
            return k
    return default


def _emp_types(text):
    out = [t for t, pat in [("정규직", r"정규직"), ("계약직", r"계약|기간제|촉탁"), ("시간제", r"시간제|파트|아르바이트|알바"), ("무기계약직", r"무기계약")] if re.search(pat, text)]
    return out or ["원문 참조"]


def _deadline(s):
    d = jobdaejeon._deadline(s)
    return d if d and d != "상시" else ""


def from_jobdaejeon(rows, src, cfg, today):
    """대전일자리정보망 공고 행 → (기업 행 목록, 공고 행 목록)"""
    label = src.get("sourceLabel", "대전일자리정보망")
    postings, groups = [], {}
    for r in rows:
        text = f"{r['company']} {r['title']}"
        dl = _deadline(r["deadline"])
        postings.append({
            "공고명": r["title"], "기업": r["company"], "지역": src.get("region", "대전"),
            "고용형태": ", ".join(_emp_types(r["title"])), "마감일": dl,
            "출처": r["url"] or src["homepage"],
            "비고": f"수집처: {label}. " + " · ".join(x for x in [r["region"], r["salary"], r["career"], r["edu"], f"{r['regDate']} 등록" if r["regDate"] else "", "상시 채용" if not dl and r["deadline"] else ""] if x)
        })
        g = groups.setdefault(norm_name(r["company"]), {"name": r["company"], "rows": []})
        g["rows"].append((r, text, dl))
    companies = []
    for key, g in groups.items():
        rs = g["rows"]
        alltext = " ".join(t for _, t, _ in rs)
        dls = sorted(d for _, _, d in rs if d)
        fields = sorted({_match(t, cfg["fieldRules"], "기타") for _, t, _ in rs})
        emp = sorted({e for r, _, _ in rs for e in _emp_types(r["title"])} - ({"원문 참조"} if len(rs) > 1 else set())) or ["원문 참조"]
        loc = next((r["region"] for r, _, _ in rs if r["region"]), "")
        companies.append({
            "id": f"jd-{key}"[:60], "url": "",
            "기업명": g["name"], "지역": src.get("region", "대전"),
            "기업유형": _match(g["name"], cfg["typeRules"], "민간기업"),       # 기업유형은 회사명으로만 판단(공고 제목의 '공사현장' 등 오분류 방지)
            "소재지": re.sub(r"^대전(광역시)?\s*", "", loc) or loc,
            "채용분야": [f for f in fields if f != "기타"] or ["기타"],
            "고용형태": emp, "진행공고수": len(rs), "모집인원": None,
            "수집처": [label], "대표 공고": rs[0][0]["url"] or src["homepage"],
            "가장 빠른 마감일": dls[0] if dls else "", "확인일": today
        })
    companies.sort(key=lambda c: (-c["진행공고수"], c["가장 빠른 마감일"] or "9999"))
    return companies, postings


def merge(notion_rows, crawl_rows):
    """Notion 기업 DB를 기준으로, 같은 기업명(정규화)이면 수집처·공고 수를 합침"""
    by = {norm_name(r.get("기업명")): r for r in notion_rows}
    out = list(notion_rows)
    for c in crawl_rows:
        n = by.get(norm_name(c["기업명"]))
        if not n:
            out.append(c)
            continue
        n["수집처"] = sorted(set((n.get("수집처") or []) + c["수집처"]))
        n["진행공고수"] = (n.get("진행공고수") or 0) + c["진행공고수"]
        n["채용분야"] = sorted(set((n.get("채용분야") or []) + c["채용분야"]) - {"기타"}) or ["기타"]
        dls = [d for d in [n.get("가장 빠른 마감일"), c["가장 빠른 마감일"]] if d]
        n["가장 빠른 마감일"] = min(dls) if dls else ""
        n["확인일"] = c["확인일"]
    return out


def track(rows, prev_rows, today, fetched_at):
    """기업별 '첫 발굴일'·'신규'(이번 수집에서 처음 들어온 기업) 표시 + 이번에 공고가 안 보인 기존 기업은 목록에 유지"""
    prev = {r.get("key") or norm_name(r.get("기업명")): r for r in prev_rows or []}
    cur = set()
    for r in rows:
        k = r["key"] = norm_name(r.get("기업명"))
        cur.add(k)
        p = prev.get(k)
        r["첫 발굴일"] = (p or {}).get("첫 발굴일") or (p or {}).get("확인일") or today
        r["신규"] = p is None and bool(prev)          # 첫 수집(비교 대상 없음)이면 신규 표시 안 함
        r["신규 수집"] = fetched_at if r["신규"] else (p or {}).get("신규 수집", "")
        r["공고상태"] = "진행"
    kept = []
    for k, p in prev.items():
        if k in cur:
            continue
        q = dict(p)
        q.update({"key": k, "신규": False, "진행공고수": 0, "공고상태": "이번 수집에서 공고 없음"})
        kept.append(q)
    return rows + kept


def collect(q3_dir, notion_data=None, kst=None, prev_rows=None):
    """sources.json의 crawl(enabled) 수집 → Notion 데이터와 합쳐 companies.json/js 데이터(dict) 반환"""
    cfg = json.loads((q3_dir / "sources.json").read_text(encoding="utf-8"))
    today = datetime.now(kst).date().isoformat()
    crawl_rows, crawl_posts, status = [], [], []
    for src in cfg["crawl"]:
        if not src.get("enabled"):
            status.append({"id": src["id"], "name": src["name"], "kind": "crawl", "state": "disabled", "count": 0, "note": src.get("note", "")})
            continue
        try:
            if src["id"] == "jobdaejeon":
                rows = jobdaejeon.crawl(src.get("pages", 30))
                cs, ps = from_jobdaejeon(rows, src, cfg, today)
            else:
                raise RuntimeError("크롤러 미구현")
            crawl_rows += cs
            crawl_posts += ps
            status.append({"id": src["id"], "name": src["name"], "kind": "crawl", "state": "ok", "count": len(cs), "postings": len(ps)})
        except Exception as e:  # 한 곳이 실패해도 나머지는 진행
            status.append({"id": src["id"], "name": src["name"], "kind": "crawl", "state": "error", "count": 0, "note": str(e)[:120]})
    for a in cfg["api"]:
        status.append({"id": a["id"], "name": a["name"], "kind": "api", "state": "planned" if not a.get("enabled") else "todo", "count": 0, "note": a.get("note", "")})

    nd = notion_data or {}                       # Notion 원본(합치기 전) — 재실행해도 중복 합산되지 않게 따로 보관
    notion_rows = [dict(r) for r in nd.get("rows", [])]
    rows = merge(notion_rows, crawl_rows)
    postings = list(nd.get("postings", [])) + crawl_posts
    ok = [s for s in status if s["state"] == "ok"]
    fetched = datetime.now(kst).isoformat()
    if ok:                                          # 크롤링이 성공한 경우에만 신규·종료 판정(실패 시 기존 목록 보호)
        rows = track(rows, prev_rows, today, fetched)
    else:
        rows = [dict(r, key=r.get("key") or norm_name(r.get("기업명"))) for r in (prev_rows or rows)]
    return {
        "source": " + ".join((["Notion 기업 DB"] if nd.get("rows") else []) + [s["name"] for s in ok]) or "수집 결과 없음",
        "databaseId": nd.get("databaseId", ""), "postingSource": nd.get("postingSource", ""), "postingDatabaseId": nd.get("postingDatabaseId", ""),
        "method": " + ".join((["웹 크롤링(GitHub Actions)"] if ok else []) + (["Notion"] if nd.get("rows") else [])),
        "fetchedAt": fetched,
        "newCount": sum(1 for r in rows if r.get("신규")),
        "count": len(rows), "postingCount": len(postings),
        "sourceCounts": {**({"Notion 기업 DB": len(nd.get("rows", []))} if nd.get("rows") else {}), **{s["name"]: s["count"] for s in ok}},
        "collectStatus": status,
        "notion": nd,
        "rows": rows, "postings": postings
    }
