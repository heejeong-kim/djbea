"""
work24.py — 고용24 Open API 수집 (Q1 매칭 공고 · Q2 중장년 채용·교육)

  ① 채용정보 목록            210L01  WORK24_JOB_KEY  → Q1 jobs.json · Q2 채용
  ② 국민내일배움카드 훈련과정  310L01  WORK24_HRD_KEY  → Q2 교육(직업훈련)
  ③ 구직자취업역량 강화프로그램 217L01  WORK24_PGM_KEY  → Q2 교육(고용센터 프로그램)

  · 인증키는 GitHub 저장소 Secrets(환경변수)에서만 읽음. 코드·데이터 파일·로그에 키 값을 남기지 않음
  · 지역 코드: 채용정보 region=30000(대전), 훈련과정 srchTraArea1=30(대전)
    → 코드가 다르게 동작해도 결과를 '대전' 문구로 한 번 더 걸러 대전 밖 정보가 섞이지 않게 함
  · 고용센터 프로그램은 지역 코드 대신 고용센터명에 '대전'이 들어간 것만 남김
"""
import hashlib
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
BASE = os.environ.get("WORK24_API_BASE", "https://www.work24.go.kr/cm/openApi/call")
JOB_URL = f"{BASE}/wk/callOpenApiSvcInfo210L01.do"
HRD_URL = f"{BASE}/hr/callOpenApiSvcInfo310L01.do"
PGM_URL = f"{BASE}/wk/callOpenApiSvcInfo217L01.do"
DJ_REGION = "30000"          # 채용정보 근무지역 코드(대전)
DJ_TRA_AREA = "30"           # 훈련과정 훈련지역 대분류 코드(대전)
MAX_PAGES = 3                # 한 번 수집에 API당 최대 3페이지(페이지당 100건)

# 고용형태 코드 → 공고 문구(q1_jobs.parse_emp 가 읽는 표현)
EMP_TP = {"10": "정규직(기간의 정함이 없는 근로계약)", "11": "정규직(시간선택제)", "20": "계약직(기간의 정함이 있는 근로계약)",
          "21": "계약직(시간선택제)", "4": "파견", "3": "계약직(대체인력)"}
# 최소학력 → q1_jobs.parse_edu 가 읽는 표현
EDU_MAP = [(r"무관", "학력무관"), (r"대학원|석사|박사", "대학원졸"), (r"2\s*~\s*3년|2,3년|전문", "전문대졸"),
           (r"4년|대졸|대학교", "4년제 대졸"), (r"고졸|고등", "고졸")]


def has_key(name):
    return bool(os.environ.get(name, "").strip())


def _get(url, params, secret):
    """GET 후 XML 루트 반환. 오류 메시지에는 인증키가 포함되지 않도록 URL을 남기지 않음"""
    q = urllib.parse.urlencode({"authKey": os.environ[secret].strip(), **params})
    req = urllib.request.Request(f"{url}?{q}", headers={"User-Agent": "djbea-webview-collector/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"고용24 HTTP {e.code}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"고용24 연결 실패({e.reason})") from None
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        txt = raw.decode("utf-8", "ignore").strip()
        raise RuntimeError(f"고용24 응답 형식 오류: {re.sub(r'<[^>]+>', ' ', txt)[:80]}") from None
    err = root.findtext(".//error") or root.findtext(".//message") or ""
    if err and not root.findall(".//wanted") and not root.findall(".//scn_list") and not root.findall(".//empPgmSchdInvite"):
        raise RuntimeError(f"고용24 오류: {err.strip()[:80]}")
    return root


def _rows(root, tag):
    return [{c.tag: (c.text or "").strip() for c in el} for el in root.iter(tag)]


def _paged(url, params, secret, tag, page_key, size_key, size=100, pages=MAX_PAGES):
    rows = []
    for page in range(1, pages + 1):
        root = _get(url, {**params, page_key: page, size_key: size}, secret)
        got = _rows(root, tag)
        rows += got
        total = root.findtext(".//total") or root.findtext(".//scn_cnt") or "0"
        try:
            total = int(re.sub(r"\D", "", total) or 0)
        except ValueError:
            total = 0
        if len(got) < size or len(rows) >= total:
            break
    return rows


def _ymd(s):
    """'20261202' · '2026-12-02' · '26-12-02' → '2026-12-02'"""
    s = (s or "").strip()
    m = re.search(r"(20\d{2})[-.]?(\d{2})[-.]?(\d{2})", s) or re.search(r"(?<!\d)(\d{2})-(\d{2})-(\d{2})(?!\d)", s)
    if not m:
        return ""
    y = int(m.group(1))
    return f"{y + 2000 if y < 100 else y:04d}-{m.group(2)}-{m.group(3)}"


def _edu_text(s):
    for pat, word in EDU_MAP:
        if re.search(pat, s or ""):
            return word
    return ""


# ───────── ① 채용정보 ─────────
def fetch_jobs(region=DJ_REGION):
    """대전 채용공고 원문 목록(마감 지난 공고 제외)"""
    today = datetime.now(KST).strftime("%Y-%m-%d")
    rows = _paged(JOB_URL, {"callTp": "L", "returnType": "XML", "region": region, "sortOrderBy": "DESC"},
                  "WORK24_JOB_KEY", "wanted", "startPage", "display")
    raw = len(rows)
    out, seen = [], set()
    for r in rows:
        if "대전" not in (r.get("region", "") + r.get("basicAddr", "")):
            continue                                            # 지역 코드가 달라도 대전 밖 공고는 제외
        key = r.get("wantedAuthNo") or (r.get("company", "") + r.get("title", ""))
        if key in seen:
            continue
        seen.add(key)
        close = r.get("closeDt", "")
        dl = _ymd(close)
        if dl and dl < today:
            continue
        r["_deadline"] = dl or ("상시" if re.search(r"상시|채용시", close) else "")
        r["_reg"] = _ymd(r.get("regDt", ""))
        out.append(r)
    return out, raw


def job_text(r):
    """공고 항목을 q1_jobs.normalize 가 읽는 한 줄 문장으로"""
    sal = f"{r.get('salTpNm', '')} {r.get('sal', '')}".strip()
    parts = [r.get("region", ""), sal, r.get("career", ""), _edu_text(r.get("minEdubg", "")),
             EMP_TP.get(r.get("empTpCd", ""), ""), r.get("holidayTpNm", ""), f"마감 {r.get('closeDt', '')}".strip()]
    return " · ".join(p for p in parts if p and p != "마감")


def to_q1(rows, today):
    import q1_jobs
    out = []
    for i, r in enumerate(rows):
        out.append(q1_jobs.normalize({
            "id": f"G{i + 1:02d}", "company": r.get("company"), "title": r.get("title", ""), "region": "대전",
            "location": " ".join(x for x in [r.get("basicAddr"), r.get("detailAddr")] if x) or r.get("region", ""),
            "text": job_text(r), "empText": EMP_TP.get(r.get("empTpCd", ""), ""), "deadline": r["_deadline"] or None,
            "url": r.get("wantedInfoUrl") or r.get("wantedMobileInfoUrl") or "https://www.work24.go.kr",
            "source": "고용24", "channel": "고용24 Open API",
        }, today))
    return out


def to_q2_jobs(rows, src, classify, rules, prev_links, limit=40):
    """중장년 대상: 신입 전용·인턴 공고는 빼고 최근 등록순으로"""
    items = []
    for r in rows:
        t = f"{r.get('title', '')} {r.get('career', '')}"
        if re.search(r"인턴|청년\s*전용", t) or (r.get("career", "").strip() == "신입"):
            continue
        link = r.get("wantedInfoUrl") or r.get("wantedMobileInfoUrl") or ""
        title = f"[{r.get('company', '')}] {r.get('title', '')}"
        snippet = job_text(r)
        items.append({"type": "job", "sourceId": src["id"], "sourceName": src["name"], "query": "Open API 210L01", "kind": "openapi",
                      "title": title, "snippet": snippet, "link": link, "host": urllib.parse.urlparse(link).hostname or "www.work24.go.kr",
                      "date": r.get("_reg", ""), "cat": classify(f"{title} {snippet}", rules), "isNew": link not in prev_links})
    items.sort(key=lambda x: x["date"], reverse=True)
    return items[:limit]


# ───────── ② 국민내일배움카드 훈련과정 ─────────
def fetch_training(area=DJ_TRA_AREA, days=30):
    today = datetime.now(KST)
    rows = _paged(HRD_URL, {"returnType": "XML", "outType": "1", "sort": "ASC", "sortCol": "2", "srchTraArea1": area,
                            "srchTraStDt": today.strftime("%Y%m%d"), "srchTraEndDt": (today + timedelta(days=days)).strftime("%Y%m%d")},
                  "WORK24_HRD_KEY", "scn_list", "pageNum", "pageSize", pages=10)   # 지역 코드가 적용되지 않는 경우가 있어 넉넉히 받아 '대전'으로 거름
    raw = len(rows)
    return [r for r in rows if "대전" in r.get("address", "")], raw


def _train_cat(title, classify, rules):
    """과정명으로 먼저 분류하고, 맞는 분류가 없으면 '자격취득'(직업훈련)으로 둠. 주소·기관명은 분류에 쓰지 않음"""
    c = classify(title, rules)
    return c if c != "기타" else "자격취득"


def to_q2_training(rows, src, classify, rules, prev_links, limit=40):
    items, seen = [], set()
    for r in rows:
        key = f"{r.get('trprId', '')}-{r.get('trprDegr', '')}" if r.get("trprId") else r.get("title", "")
        if key in seen:
            continue
        seen.add(key)
        link = r.get("titleLink") or f"https://www.work24.go.kr/#hrd-{key}"
        start, end = _ymd(r.get("traStartDate")), _ymd(r.get("traEndDate"))
        cost = r.get("realMan") or r.get("courseMan")
        parts = [r.get("subTitle", ""), r.get("address", ""), f"{start}~{end}" if start else "",
                 f"정원 {r['yardMan']}명" if r.get("yardMan") else "", r.get("trainTarget", ""),
                 f"훈련비 {int(cost):,}원" if (cost or "").isdigit() else ""]
        title = r.get("title", "")
        snippet = " · ".join(p for p in parts if p)
        items.append({"type": "edu", "sourceId": src["id"], "sourceName": src["name"], "query": "Open API 310L01", "kind": "openapi",
                      "title": title, "snippet": snippet, "link": link, "host": urllib.parse.urlparse(link).hostname or "www.work24.go.kr",
                      "date": start, "cat": _train_cat(title, classify, rules), "isNew": link not in prev_links})
    return items[:limit]


# ───────── ③ 구직자취업역량 강화프로그램 ─────────
def fetch_programs(org_word="대전"):
    rows = _paged(PGM_URL, {"returnType": "XML", "pgmStdt": datetime.now(KST).strftime("%Y%m%d")},
                  "WORK24_PGM_KEY", "empPgmSchdInvite", "startPage", "display")
    raw = len(rows)
    return [r for r in rows if org_word in (r.get("orgNm", "") + r.get("openPlcCont", ""))], raw


def to_q2_programs(rows, src, classify, rules, prev_links, limit=30):
    items = []
    for r in rows:
        title = " — ".join(x for x in [r.get("pgmNm"), r.get("pgmSubNm")] if x)
        start, end = _ymd(r.get("pgmStdt")), _ymd(r.get("pgmEndt"))
        ampm = {"1": "오전", "2": "오후"}.get(r.get("openTimeClcd", ""), "")
        parts = [r.get("orgNm", ""), f"대상 {r['pgmTarget']}" if r.get("pgmTarget") else "",
                 f"{start}~{end}" if start else "", f"{ampm} {r.get('openTime', '')}".strip(),
                 r.get("operationTime", ""), r.get("openPlcCont", "")]
        snippet = " · ".join(p for p in parts if p)
        # 응답에 개별 링크가 없어 고용24 메인 + 고유 식별자로 링크를 만듦(신규 표시·중복 제거용)
        uid = hashlib.md5(f"{r.get('orgNm')}|{title}|{start}|{r.get('openTime')}".encode()).hexdigest()[:10]
        link = f"https://www.work24.go.kr/#pgm-{uid}"
        items.append({"type": "edu", "sourceId": src["id"], "sourceName": src["name"], "query": "Open API 217L01", "kind": "openapi",
                      "title": title, "snippet": snippet, "link": link, "host": "www.work24.go.kr",
                      "date": start, "cat": classify(f"{title} {snippet} 취업역량", rules), "isNew": link not in prev_links})
    items.sort(key=lambda x: x["date"])
    return items[:limit]
