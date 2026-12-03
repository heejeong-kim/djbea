#!/usr/bin/env python3
"""
주간 자동 수집기 — GitHub Actions에서 실행 (매주 월 09:00 KST, 수동 실행 가능)
서버를 켜 둘 필요 없이, 수집 결과를 '데이터 파일'로 저장소에 저장하고 웹뷰(GitHub Pages)가 그 파일을 읽음.

  Q2 중장년 경력전환 : q2_midcareer_webview/data/sources.json 대상 → 네이버 검색 API 웹 검색
                       → data/collected/YYYY-MM-DD.json(회차 보관) + data/q2-data.js(웹뷰용)
  Q3 기업 발굴       : q3_company_webview/data/sources.json 크롤링 대상(대전일자리정보망) + Notion '기업 DB'·'일자별 채용정보'
                       → 기업명 기준 합치기 → data/companies.json + data/companies.js(웹뷰용)
  Q4 구직자 상담    : data/surveys.json(웹뷰에서 저장·내보낸 설문) → data/surveys.js
  Q1 구인·구직 매칭  : 같은 Notion 공고 + q1_matching_webview/data/sources.json 네이버 웹 검색
                       → 공고 정규화(직무·지역·급여·경력·학력·자격·마감) → data/jobs.json + data/jobs.js
                       구직자: data/seekers.json(웹뷰에서 저장·내보낸 파일) → data/seekers.js
                       매칭: data/matches.json(매칭 보드에서 내보낸 파일) → data/matches.js

  고용24 Open API   : 채용정보(WORK24_JOB_KEY) → Q1 공고·Q2 채용 / 내일배움카드 훈련과정(WORK24_HRD_KEY)·
                       구직자취업역량 강화프로그램(WORK24_PGM_KEY) → Q2 교육  (collector/work24.py)

필요한 저장소 Secrets: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET (Q1·Q2 웹 검색) / NOTION_TOKEN (Q1·Q3 Notion)
                       WORK24_JOB_KEY, WORK24_HRD_KEY, WORK24_PGM_KEY (고용24 Open API)
비밀값이 없는 쪽은 건너뛰고 기존 데이터를 그대로 둠. 로컬 테스트: 같은 폴더 .env 에 같은 이름으로 넣고 python3 collect.py
"""
import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import q1_jobs  # noqa: E402  Q1 공고 정규화·구직자 JSON
import work24   # noqa: E402  고용24 Open API
import jobdaejeon  # noqa: E402  대전일자리정보망 웹 크롤링
import q3_crawl   # noqa: E402  Q3 크롤링 수집 대상 → 기업 DB

HERE = Path(__file__).resolve().parent              # …/_workflow_auto/collector
AUTO = HERE.parent                                   # …/_workflow_auto
Q2_DIR = AUTO / "q2_midcareer_webview" / "data"
Q3_DIR = AUTO / "q3_company_webview" / "data"
Q1_DIR = AUTO / "q1_matching_webview" / "data"
Q4_DIR = AUTO / "q4_counsel_webview" / "data"
KST = timezone(timedelta(hours=9))
NAVER_API = os.environ.get("NAVER_API_BASE", "https://openapi.naver.com/v1/search")
NOTION_API = os.environ.get("NOTION_API_BASE", "https://api.notion.com/v1")
DEFAULT_PAGE_ID = "42aa50f07615809284a0db982cb27e48"
KEEP_RUNS = 8                                         # 웹뷰에 담을 최근 회차 수


def load_env():
    f = HERE / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def http_json(url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, method=method, headers=headers or {},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            return json.loads(res.read().decode())
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="ignore")
        try:
            msg = json.loads(raw).get("message") or json.loads(raw).get("errorMessage")
        except ValueError:
            msg = raw[:120]
        raise RuntimeError(f"HTTP {e.code}: {msg}") from None


def write_js(path, var, data):
    """file:// 로 열어도 읽히도록 <script>용 JS 파일로 저장"""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"/* 자동 생성 — collector/collect.py ({datetime.now(KST):%Y-%m-%d %H:%M} KST) */\n"
                    f"window.{var} = {json.dumps(data, ensure_ascii=False)};\n", encoding="utf-8")


# ───────────────────────── Q2 : 웹 검색 ─────────────────────────
TAG = re.compile(r"<[^>]+>")


def clean(t):
    return html.unescape(TAG.sub("", t or "")).strip()


def naver(kind, query):
    params = {"query": query, "display": 30, "start": 1}
    if kind == "news":
        params["sort"] = "date"
    return http_json(f"{NAVER_API}/{kind}.json?{urllib.parse.urlencode(params)}", headers={
        "X-Naver-Client-Id": os.environ["NAVER_CLIENT_ID"], "X-Naver-Client-Secret": os.environ["NAVER_CLIENT_SECRET"]}).get("items", [])


def classify(text, rules):
    for cat, words in rules.items():
        if any(w.lower() in text.lower() for w in words):
            return cat
    return "기타"


def has_naver():
    return bool(os.environ.get("NAVER_CLIENT_ID") and os.environ.get("NAVER_CLIENT_SECRET"))


API_FETCH = {   # sources.json 의 api.service → (Secret 이름, 수집 함수, 변환 함수)
    "210L01": ("WORK24_JOB_KEY", lambda a: work24.fetch_jobs(a.get("region", work24.DJ_REGION)), work24.to_q2_jobs),
    "310L01": ("WORK24_HRD_KEY", lambda a: work24.fetch_training(a.get("area", work24.DJ_TRA_AREA)), work24.to_q2_training),
    "217L01": ("WORK24_PGM_KEY", lambda a: work24.fetch_programs(a.get("orgWord", "대전")), work24.to_q2_programs),
}


def q2_api_ready(cfg):
    return any(s.get("api") and work24.has_key(API_FETCH.get(s["api"]["service"], ("-",))[0])
               for s in cfg["sources"] if s.get("enabled", True))


def collect_q2():
    cfg = json.loads((Q2_DIR / "sources.json").read_text(encoding="utf-8"))
    runs_dir = Q2_DIR / "collected"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sources = [s for s in cfg["sources"] if s.get("enabled", True)]
    web_sources = [s for s in sources if not s.get("api") and not s.get("crawl")] if has_naver() else []
    crawl_sources = [s for s in sources if s.get("crawl") == "jobdaejeon"]
    api_sources = [s for s in sources if s.get("api") and work24.has_key(API_FETCH.get(s["api"]["service"], ("-",))[0])]
    tasks = [(s, q, k) for s in web_sources for q in s["queries"] for k in s.get("searchTypes", ["webkr"])]

    def run(t):
        s, q, k = t
        try:
            return s, q, k, naver(k, q), ""
        except Exception as e:
            return s, q, k, [], str(e)

    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(run, tasks))

    prev_files = sorted(runs_dir.glob("*.json"))
    today = datetime.now(KST).strftime("%Y-%m-%d")
    prev_files = [f for f in prev_files if f.stem != today]
    prev_links = set()
    if prev_files:
        prev_links = {i["link"] for i in json.loads(prev_files[-1].read_text(encoding="utf-8"))["items"]}

    region, excl = cfg["region"]["include"], cfg["region"]["excludeWords"]
    used = web_sources + api_sources + crawl_sources
    per = {s["id"]: {"id": s["id"], "name": s["name"], "type": s["type"], "raw": 0, "kept": 0, "error": ""} for s in used}
    stats = {"raw": 0, "outOfScope": 0, "duplicate": 0, "final": 0}
    seen_l, seen_t, items = set(), set(), []

    # ① 고용24 Open API (지역 코드로 조회 → 대전 문구 재확인)
    for s in api_sources:
        secret, fetch, convert = API_FETCH[s["api"]["service"]]
        try:
            rows, raw = fetch(s["api"])
            rules = cfg["jobCategories"] if s["type"] == "job" else cfg["eduCategories"]
            got = convert(rows, s, classify, rules, prev_links)
        except Exception as e:
            per[s["id"]]["error"] = str(e)
            continue
        per[s["id"]]["raw"] = raw
        stats["raw"] += raw
        stats["outOfScope"] += raw - len(got)
        for it in got:
            kt = re.sub(r"\s+", "", it["title"])[:40] + it["date"]
            if it["link"] in seen_l or kt in seen_t:
                stats["duplicate"] += 1
                continue
            seen_l.add(it["link"])
            seen_t.add(kt)
            items.append(it)
            per[s["id"]]["kept"] += 1

    # ①-2 대전일자리정보망 웹 크롤링(키 없이 실행)
    for s in crawl_sources:
        try:
            rows = jobdaejeon.crawl()
            got = jobdaejeon.to_q2(rows, s, classify, cfg["jobCategories"], prev_links)
        except Exception as e:
            per[s["id"]]["error"] = str(e)
            continue
        per[s["id"]]["raw"] = len(rows)
        stats["raw"] += len(rows)
        stats["outOfScope"] += len(rows) - len(got)
        for it in got:
            kt = re.sub(r"\s+", "", it["title"])[:40] + it["date"]
            if it["link"] in seen_l or kt in seen_t:
                stats["duplicate"] += 1
                continue
            seen_l.add(it["link"])
            seen_t.add(kt)
            items.append(it)
            per[s["id"]]["kept"] += 1

    # ② 네이버 웹 검색
    for s, q, kind, found, err in results:
        if err:
            per[s["id"]]["error"] = err
        for it in found:
            stats["raw"] += 1
            per[s["id"]]["raw"] += 1
            link = it.get("originallink") or it.get("link") or ""
            title, desc = clean(it.get("title")), clean(it.get("description"))
            text, host = f"{title} {desc}", (urllib.parse.urlparse(link).hostname or "").lower()
            if (s.get("domains") and not any(host.endswith(d) for d in s["domains"])) \
                    or not any(w in text for w in region) or any(w in text for w in excl):
                stats["outOfScope"] += 1
                continue
            kt = re.sub(r"\s+", "", title)[:40]
            if link in seen_l or kt in seen_t:
                stats["duplicate"] += 1
                continue
            seen_l.add(link)
            seen_t.add(kt)
            date = ""
            if it.get("pubDate"):
                try:
                    date = parsedate_to_datetime(it["pubDate"]).astimezone(KST).strftime("%Y-%m-%d")
                except (TypeError, ValueError):
                    pass
            rules = cfg["jobCategories"] if s["type"] == "job" else cfg["eduCategories"]
            items.append({"type": s["type"], "sourceId": s["id"], "sourceName": s["name"], "query": q, "kind": kind,
                          "title": title, "snippet": desc, "link": link, "host": host, "date": date,
                          "cat": classify(text, rules), "isNew": link not in prev_links})
            per[s["id"]]["kept"] += 1
    if used and all(per[s["id"]]["error"] for s in used):
        raise RuntimeError(next(iter(per.values()))["error"])
    # ③ 같은 날 앞서 저장한 결과 중, 이번에 수집하지 않았거나 오류가 난 대상의 항목은 그대로 이어 붙임(직접 크롤링 결과 보존)
    same_day = runs_dir / f"{today}.json"
    if same_day.exists():
        old_doc = json.loads(same_day.read_text(encoding="utf-8"))
        redo = {sid for sid, v in per.items() if not v["error"]}
        for src in old_doc.get("sources", []):
            if src["id"] in redo:
                continue
            kept = [it for it in old_doc["items"] if it["sourceId"] == src["id"] and it["link"] not in seen_l]
            if src["id"] in per:                       # 이번에 오류 → 이전 결과 유지, 오류 문구는 남김
                per[src["id"]].update(raw=src.get("raw", 0), kept=len(kept))
            elif kept:
                per[src["id"]] = {**src, "kept": len(kept)}
            for it in kept:
                seen_l.add(it["link"])
                items.append(it)
    stats["final"] = len(items)
    method = " + ".join(x for x in ["대전일자리정보망 웹 크롤링" if crawl_sources else "", "고용24 Open API" if api_sources else "", "네이버 웹 검색" if web_sources else ""] if x)
    doc = {"id": today, "runAt": datetime.now(KST).isoformat(), "method": f"{method}(GitHub Actions)", "stats": stats,
           "sources": list(per.values()), "items": items}
    (runs_dir / f"{today}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    build_q2_bundle(cfg)
    n_api = sum(per[s["id"]]["kept"] for s in api_sources)
    print(f"[Q2] {method}: 확인 {stats['raw']}건 → 게시 {stats['final']}건 (고용24 API {n_api}건 · 대상 {len(used)}곳)")


def build_q2_bundle(cfg=None):
    """웹뷰용 묶음(q2-data.js): 수집 대상 + 최근 회차 결과"""
    cfg = cfg or json.loads((Q2_DIR / "sources.json").read_text(encoding="utf-8"))
    runs = []
    for f in sorted((Q2_DIR / "collected").glob("*.json"))[-KEEP_RUNS:]:
        try:
            runs.append(json.loads(f.read_text(encoding="utf-8")))
        except ValueError:
            continue
    write_js(Q2_DIR / "q2-data.js", "Q2_DATA", {"generatedAt": datetime.now(KST).isoformat(), "config": cfg, "runs": runs})


# ───────────────────────── Q3 : Notion 기업 DB ─────────────────────────
def notion(method, path, body=None):
    return http_json(f"{NOTION_API}{path}", method, {
        "Authorization": f"Bearer {os.environ['NOTION_TOKEN']}", "Notion-Version": "2022-06-28", "Content-Type": "application/json"}, body)


def flatten(page):
    out = {"id": page["id"].replace("-", ""), "url": page.get("url", "")}
    for name, p in page["properties"].items():
        t = p["type"]
        if t == "title":
            out[name] = "".join(x["plain_text"] for x in p["title"])
        elif t == "rich_text":
            out[name] = "".join(x["plain_text"] for x in p["rich_text"])
        elif t in ("number", "url", "checkbox", "email", "phone_number"):
            out[name] = p[t]
        elif t == "select":
            out[name] = p["select"]["name"] if p["select"] else ""
        elif t == "multi_select":
            out[name] = [o["name"] for o in p["multi_select"]]
        elif t == "date":
            out[name] = p["date"]["start"] if p["date"] else ""
        elif t == "relation":
            out[name] = [r["id"].replace("-", "") for r in p["relation"]]   # 연결된 페이지 id 목록
    return out


def query_all(db_id):
    rows, cur = [], None
    while True:
        d = notion("POST", f"/databases/{db_id}/query", {"page_size": 100, **({"start_cursor": cur} if cur else {})})
        rows += [flatten(p) for p in d["results"]]
        if not d.get("has_more"):
            break
        cur = d["next_cursor"]
    return rows


def pick(dbs, *keywords):
    """제목에 키워드가 들어간 DB 중 가장 최근 날짜(제목 앞 YYYY-MM-DD) 것을 선택"""
    hit = [x for x in dbs if any(k in x[1] for k in keywords)]
    return sorted(hit, key=lambda x: x[1], reverse=True)[0] if hit else None


_NOTION_CACHE = {}


def notion_pair():
    """Notion 페이지(20261204 구인정보 파싱)의 「기업 DB」 + 「일자별 채용정보」 두 DB를 조회(Q1·Q3 공용, 1회만 호출)"""
    if _NOTION_CACHE:
        return _NOTION_CACHE["v"]
    page_id = os.environ.get("NOTION_PAGE_ID", DEFAULT_PAGE_ID)
    dbs, cur = [], None
    while True:
        d = notion("GET", f"/blocks/{page_id}/children?page_size=100" + (f"&start_cursor={cur}" if cur else ""))
        dbs += [(b["id"], b["child_database"]["title"]) for b in d["results"] if b["type"] == "child_database"]
        if not d.get("has_more"):
            break
        cur = d["next_cursor"]
    corp = pick(dbs, "기업 DB", "기업")
    if not corp:
        raise RuntimeError(f"Notion 페이지에 '기업 DB'가 없음 (찾은 DB: {[t for _, t in dbs]})")
    post = pick([x for x in dbs if x != corp], "채용정보", "채용", "공고")
    rows = query_all(corp[0])
    postings = query_all(post[0]) if post else []
    _NOTION_CACHE["v"] = (corp, post, rows, postings)
    return _NOTION_CACHE["v"]


def notion_q3():
    """Notion 「기업 DB」+「일자별 채용정보」 원본(합치기 전)"""
    corp, post, rows, postings = notion_pair()
    return {"source": f"Notion · {corp[1]}", "databaseId": corp[0].replace("-", ""),
            "postingSource": f"Notion · {post[1]}" if post else "", "postingDatabaseId": post[0].replace("-", "") if post else "",
            "fetchedAt": datetime.now(KST).isoformat(), "rows": rows, "postings": postings}


def collect_q3():
    """Q3 기업 DB = 크롤링 수집 대상(sources.json crawl) + Notion 기업 DB(토큰 있을 때, 없으면 지난 Notion 원본 유지)"""
    prev = {}
    if (Q3_DIR / "companies.json").exists():
        prev = json.loads((Q3_DIR / "companies.json").read_text(encoding="utf-8"))
    nd = prev.get("notion") if "notion" in prev else {k: prev.get(k) for k in ("source", "databaseId", "postingSource", "postingDatabaseId", "fetchedAt", "rows", "postings")} if prev.get("rows") else {}
    if os.environ.get("NOTION_TOKEN"):
        try:
            nd = notion_q3()
        except Exception as e:
            print(f"[Q3] Notion 조회 실패(지난 Notion 데이터 유지): {e}")
    data = q3_crawl.collect(Q3_DIR, nd, KST, prev.get("rows"))
    (Q3_DIR / "companies.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")   # 원본 JSON
    write_js(Q3_DIR / "companies.js", "Q3_DATA", data)                                                         # 웹뷰용
    print(f"[Q3] 기업 {data['count']}개사(신규 {data['newCount']}) · 공고 {data['postingCount']}건 · " + " · ".join(f"{k} {v}" for k, v in data["sourceCounts"].items()))
    for s in data["collectStatus"]:
        if s["state"] in ("error", "disabled"):
            print(f"[Q3]   {s['name']}: {s['state']} — {s.get('note', '')}")
    if not any(s["state"] == "ok" for s in data["collectStatus"] if s["kind"] == "crawl"):
        raise RuntimeError("크롤링 수집 대상이 모두 실패함")


# ───────────────────────── Q1 : 구인·구직 매칭 공고 ─────────────────────────
def web_search_q1(cfg):
    tasks = [(s, q) for s in cfg["sources"] if s.get("enabled", True) for q in s["queries"]]

    def run(t):
        s, q = t
        try:
            return s, naver("webkr", q), ""
        except Exception as e:
            return s, [], str(e)

    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(run, tasks))
    items, errors = [], [e for _, _, e in results if e]
    for s, found, _ in results:
        for it in found:
            link = it.get("link", "")
            host = (urllib.parse.urlparse(link).hostname or "").lower()
            if s.get("domains") and not any(host.endswith(d) for d in s["domains"]):
                continue
            items.append({"title": clean(it.get("title")), "snippet": clean(it.get("description")), "link": link,
                          "host": host, "sourceName": s["name"]})
    return items, errors


def collect_q1():
    today = datetime.now(KST).strftime("%Y-%m-%d")
    cfg = json.loads((Q1_DIR / "sources.json").read_text(encoding="utf-8"))
    sources, notion_jobs, web_jobs = [], [], []
    if os.environ.get("NOTION_TOKEN"):
        corp, post, rows, postings = notion_pair()
        notion_jobs = q1_jobs.from_notion(rows, postings, today)
        sources.append({"channel": "Notion 일자별 채용정보", "name": post[1] if post else "-", "raw": len(postings), "kept": len(notion_jobs)})
    api_jobs = []
    if work24.has_key("WORK24_JOB_KEY"):
        try:
            rows, raw = work24.fetch_jobs(cfg.get("work24Region", work24.DJ_REGION))
            api_jobs = work24.to_q1(rows, today)
            sources.append({"channel": "고용24 Open API", "name": "고용24 채용정보(대전)", "raw": raw, "kept": len(api_jobs)})
        except Exception as e:
            sources.append({"channel": "고용24 Open API", "name": "고용24 채용정보(대전)", "raw": 0, "kept": 0, "error": str(e)})
    crawl_jobs = []                                   # 키 없이 항상 실행: 대전일자리정보망 목록 웹 크롤링
    if cfg.get("crawlJobdaejeon", True):
        try:
            rows = jobdaejeon.crawl()
            crawl_jobs = jobdaejeon.to_q1(rows, today)
            sources.append({"channel": "웹 검색", "name": "대전일자리정보망 웹 크롤링", "raw": len(rows), "kept": len(crawl_jobs)})
        except Exception as e:
            sources.append({"channel": "웹 검색", "name": "대전일자리정보망 웹 크롤링", "raw": 0, "kept": 0, "error": str(e)})
    if os.environ.get("NAVER_CLIENT_ID") and os.environ.get("NAVER_CLIENT_SECRET"):
        items, errors = web_search_q1(cfg)
        web_jobs, log = q1_jobs.from_web(items, cfg, today)
        sources.append({"channel": "웹 검색", "name": "네이버 웹 검색", **log, "error": errors[0] if errors else ""})
    if not (notion_jobs or api_jobs or crawl_jobs or web_jobs):      # 키 권한 문제 등으로 0건이면 기존 공고를 그대로 둠(실패 처리하지 않음)
        print("[Q1] 수집된 공고 0건 → 기존 jobs.json 유지 — " + "; ".join(x.get("error", "") for x in sources if x.get("error")))
        return
    merged = q1_jobs.merge(q1_jobs.merge(q1_jobs.merge(notion_jobs, api_jobs), crawl_jobs), web_jobs)
    # 이번에 다시 수집하지 않은 출처(예: 키가 없는 Notion, 서구청 등 직접 모은 공고)는 이전 jobs.json에서 마감 전 공고를 이어 붙임
    fresh_src = ({"대전일자리정보망"} if crawl_jobs else set())
    fresh_ch = ({"Notion 일자별 채용정보"} if notion_jobs else set()) | ({"고용24 Open API"} if api_jobs else set())
    prev_f = Q1_DIR / "jobs.json"
    carried = []
    if prev_f.exists():
        prev = json.loads(prev_f.read_text(encoding="utf-8")).get("jobs", [])
        carried = [j for j in prev if j.get("channel") not in fresh_ch and j.get("source") not in fresh_src]
        merged = q1_jobs.merge(merged, carried)
        n_car = len([j for j in carried if any(j is m for m in merged)])
        if n_car:
            sources.append({"channel": "이전 수집 유지", "name": "이번에 다시 수집하지 않은 출처의 기존 공고", "raw": len(carried), "kept": n_car})
    for i, j in enumerate(merged):                    # 출처가 섞여도 id가 겹치지 않게 다시 매김
        j["id"] = f"P{i + 1:03d}"
    method = " + ".join(x for x in ["대전일자리정보망 웹 크롤링" if crawl_jobs else "", "Notion" if notion_jobs else "", "고용24 Open API" if api_jobs else "", "네이버 웹 검색" if web_jobs else ""] if x)
    data = q1_jobs.bundle(merged, sources, f"{method}(GitHub Actions · 호출 시 수집)")
    (Q1_DIR / "jobs.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    write_js(Q1_DIR / "jobs.js", "Q1_JOBS", data)
    print(f"[Q1] 공고 {data['count']}건 (대전일자리정보망 {len(crawl_jobs)} · Notion {len(notion_jobs)} · 고용24 {len(api_jobs)} · 웹 {len(web_jobs)} · 이전 유지 {len(carried)} · 마감 제외 {data['closedRemoved']})")


if __name__ == "__main__":
    load_env()
    only = sys.argv[1] if len(sys.argv) > 1 else "all"      # all | q1 | q2 | q3
    failed = False
    # 웹뷰에서 저장한 JSON → 웹뷰용 JS (키 없이 항상 실행)
    print(f"[Q1] 구직자 {q1_jobs.build_seekers(Q1_DIR, write_js)}명 → seekers.js")
    if (Q1_DIR / "matches.json").exists():
        mt = json.loads((Q1_DIR / "matches.json").read_text(encoding="utf-8"))
        write_js(Q1_DIR / "matches.js", "Q1_MATCHES", mt)
        print(f"[Q1] 매칭 기록 {len(mt.get('matches', []))}건 → matches.js")
    if (Q3_DIR / "discovery.json").exists():
        dv = json.loads((Q3_DIR / "discovery.json").read_text(encoding="utf-8"))
        write_js(Q3_DIR / "discovery.js", "Q3_DISCOVERY", dv)
        print(f"[Q3] 발굴 관리 기록 {len(dv.get('items', {}))}건 → discovery.js")
    if (Q4_DIR / "surveys.json").exists():
        sv = json.loads((Q4_DIR / "surveys.json").read_text(encoding="utf-8"))
        write_js(Q4_DIR / "surveys.js", "Q4_SURVEYS", sv)
        print(f"[Q4] 구직자 설문 {len(sv.get('surveys', []))}건 → surveys.js")
    if only in ("all", "q1"):
        try:
            collect_q1()
        except Exception as e:
            failed = True
            print(f"[Q1] 실패: {e}")
    if only in ("all", "q2"):
        q2cfg = json.loads((Q2_DIR / "sources.json").read_text(encoding="utf-8"))
        if True:                                      # 대전일자리정보망 크롤링은 키 없이 항상 실행
            try:
                collect_q2()
            except Exception as e:
                failed = True
                print(f"[Q2] 실패: {e}")
        else:
            print("[Q2] 건너뜀 — 고용24 키·NAVER 키 없음")
            build_q2_bundle()
    if only in ("all", "q3"):                         # 크롤링은 키 없이 항상 실행 · Notion은 토큰 있을 때만 갱신
        try:
            collect_q3()
        except Exception as e:
            failed = True
            print(f"[Q3] 실패: {e}")
    sys.exit(1 if failed else 0)
