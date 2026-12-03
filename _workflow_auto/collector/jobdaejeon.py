"""
jobdaejeon.py — 대전일자리정보망 구인정보 웹 크롤링 (Q1 매칭 공고)

  · 대상: https://www.jobdaejeon.or.kr  「구인정보 › 워크넷(고용24) 대전 구인」 목록
          (공공기관 공개 목록 · robots.txt 없음 · 로그인 불필요)
  · 방식: 목록 페이지(1페이지 10건)를 최신 등록순으로 MAX_PAGES까지 읽어 표를 파싱
  · 예의: 동시 요청 3개 이하·0.3초 간격, 식별 가능한 User-Agent 사용, 상세 페이지는 열지 않음(목록 정보만 사용)
  · 공고 상세 링크는 고용24 원문(empDetailAuthView)으로 연결됨
"""
import os
import re
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser

LIST_URL = "https://www.jobdaejeon.or.kr/public/html/Business.do?pg=%2Fgabin%2FbusiGuide%2Fworknet.jsp&search=Y&id=0"
SOURCE = "대전일자리정보망"
UA = "djbea-education-collector/1.0 (+https://heejeong-kim.github.io/djbea/)"
MAX_PAGES = int(os.environ.get("JOBDAEJEON_PAGES", "30"))     # 30페이지 = 최신 공고 약 300건
DELAY = 0.3
WORKERS = 3


class _Table(HTMLParser):
    """class="tstyle_list" 표 중 '회사명' 머리글이 있는 목록 표의 행·셀(텍스트 줄, 링크)을 모음"""

    def __init__(self):
        super().__init__()
        self.depth = 0          # tstyle_list 표 안 깊이
        self.rows, self.row, self.cell = [], None, None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table" and "tstyle_list" in (a.get("class") or ""):
            self.depth += 1
            self.rows.append("TABLE")
        elif self.depth and tag == "tr":
            self.row = []
        elif self.depth and tag in ("td", "th") and self.row is not None:
            self.cell = {"text": "", "href": ""}
        elif self.cell is not None and tag == "a" and not self.cell["href"]:
            self.cell["href"] = a.get("href") or ""
        elif self.cell is not None and tag == "br":
            self.cell["text"] += "\n"

    def handle_endtag(self, tag):
        if tag == "table" and self.depth:
            self.depth -= 1
        elif tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.cell["text"] = re.sub(r"[ \t\xa0]+", " ", self.cell["text"]).strip()
            self.row.append(self.cell)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if self.row:
                self.rows.append(self.row)
            self.row = None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell["text"] += data


def _fetch(page):
    req = urllib.request.Request(f"{LIST_URL}&page={page}", headers={"User-Agent": UA, "Accept-Language": "ko"})
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            return res.read().decode("utf-8", "ignore")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"대전일자리정보망 HTTP {e.code}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"대전일자리정보망 연결 실패({e.reason})") from None


def parse(html):
    """목록 HTML → [{company, title, url, career, edu, region, salary, deadline, regDate}]"""
    p = _Table()
    p.feed(html)
    out, in_list = [], False
    for r in p.rows:
        if r == "TABLE":
            in_list = False
            continue
        cells = r
        if len(cells) >= 4 and "회사명" in cells[0]["text"]:
            in_list = True
            continue
        if not in_list or len(cells) < 4:
            continue
        lines1 = [x.strip() for x in cells[1]["text"].split("\n") if x.strip()]
        lines2 = [x.strip() for x in cells[2]["text"].split("\n") if x.strip()]
        lines3 = [x.strip() for x in cells[3]["text"].split("\n") if x.strip()]
        quals = (lines1[1] if len(lines1) > 1 else "").split("|")
        reg = re.search(r"(\d{2})-(\d{2})-(\d{2})\s*등록", cells[3]["text"])
        out.append({
            "company": cells[0]["text"].replace("\n", " ").strip(),
            "title": lines1[0] if lines1 else "",
            "url": cells[1]["href"],
            "career": quals[0].strip() if quals else "",
            "edu": quals[1].strip() if len(quals) > 1 else "",
            "region": lines2[0] if lines2 else "",
            "salary": " ".join(lines2[1:]),
            "deadline": lines3[0] if lines3 else "",
            "regDate": f"20{reg.group(1)}-{reg.group(2)}-{reg.group(3)}" if reg else "",
        })
    return [x for x in out if x["company"] and x["title"]]


def _page(n):
    time.sleep(DELAY * ((n - 1) % WORKERS))       # 동시에 몰리지 않게 살짝 엇갈려 요청
    return n, parse(_fetch(n))


_CACHE = {}


def crawl(max_pages=MAX_PAGES):
    """목록 페이지를 3개씩 동시에 받아 속도를 높임(사이트 부담을 줄이려 동시 요청은 3개로 제한)
    같은 실행 안에서 Q1·Q2·Q3가 다시 부르면 이미 받은 결과를 재사용(사이트에 중복 요청하지 않음)"""
    for n, rows in _CACHE.items():
        if n >= max_pages:
            return rows
    _CACHE[max_pages] = _crawl(max_pages)
    return _CACHE[max_pages]


def _crawl(max_pages):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        pages = dict(pool.map(_page, range(1, max_pages + 1)))
    rows, seen = [], set()
    for n in sorted(pages):
        new = [g for g in pages[n] if (g["company"], g["title"]) not in seen]
        if not new:
            break
        for g in new:
            seen.add((g["company"], g["title"]))
        rows += new
    return rows


def _deadline(s):
    m = re.search(r"(\d{2})-(\d{2})-(\d{2})", s or "")
    if m:
        return f"20{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return "상시" if re.search(r"상시|채용시", s or "") else None


def _edu(s):
    for pat, word in [(r"무관", "학력무관"), (r"대학원|석사|박사", "대학원졸"), (r"2\s*~\s*3년|전문", "전문대졸"), (r"4년|대졸|대학교", "4년제 대졸"), (r"고졸|고등", "고졸")]:
        if re.search(pat, s or ""):
            return word
    return s or ""


def to_q1(rows, today):
    import q1_jobs
    out = []
    for i, r in enumerate(rows):
        career = "경력무관" if r["career"] in ("관계없음", "무관") else r["career"]
        text = " · ".join(x for x in [r["region"], r["salary"], career, _edu(r["edu"]), f"마감 {r['deadline']}"] if x)
        out.append(q1_jobs.normalize({
            "id": f"D{i + 1:03d}", "company": r["company"], "title": r["title"], "region": "대전",
            "location": r["region"], "text": text, "deadline": _deadline(r["deadline"]),
            "url": r["url"] or LIST_URL, "source": SOURCE, "channel": "웹 검색",
        }, today))
    return out


def to_q2(rows, src, classify, rules, prev_links, limit=60):
    """Q2 중장년 채용: 신입 전용·인턴·청년 전용은 빼고 최근 등록순"""
    import urllib.parse
    items = []
    for r in rows:
        if re.search(r"인턴|청년\s*전용", r["title"]) or r["career"].strip() == "신입":
            continue
        link = r["url"] or LIST_URL
        title = f"[{r['company']}] {r['title']}"
        snippet = " · ".join(x for x in [r["region"], r["salary"], r["career"], r["edu"], f"마감 {r['deadline']}" if r["deadline"] else "", f"{SOURCE} {r['regDate'][5:].replace('-', '.')} 등록" if r["regDate"] else ""] if x)
        items.append({"type": "job", "sourceId": src["id"], "sourceName": src["name"], "query": "웹 크롤링(목록)", "kind": "crawl",
                      "title": title, "snippet": snippet, "link": link, "host": urllib.parse.urlparse(link).hostname or "www.jobdaejeon.or.kr",
                      "date": r["regDate"], "cat": classify(f"{title} {snippet}", rules), "isNew": link not in prev_links})
    items.sort(key=lambda x: x["date"], reverse=True)
    return items[:limit]
