# 대전일자리경제진흥원 생성형 AI 실무교육 웹뷰

GitHub Pages로 공개하는 교육 페이지와 현업 Q&A 프로토타입(Q1~Q4)임. **서버를 켤 필요가 없음.**

## 자동 수집 구조
| 서비스 | 수집 대상 | 수집 방법 | 웹뷰가 읽는 파일 |
|---|---|---|---|
| Q1 구인·구직 매칭 | Notion '일자별 채용정보'·'기업 DB' + `q1_matching_webview/data/sources.json` 검색어 | Notion API + 웹 검색(네이버) → 직무·지역·급여·경력·학력·자격·마감 추출 | `q1_matching_webview/data/jobs.js` |
| Q2 중장년 경력전환 | `_workflow_auto/q2_midcareer_webview/data/sources.json` | 대상별 검색어로 웹 검색(네이버 검색 API) | `q2_midcareer_webview/data/q2-data.js` |
| Q3 기업 발굴 | Notion '20261204 구인정보 파싱' 페이지의 기업 DB·일자별 채용정보 | Notion API | `q3_company_webview/data/companies.js` |

- `.github/workflows/collect.yml` 이 **매주 월요일 09:00(KST)** 에 `_workflow_auto/collector/collect.py` 를 실행해 위 파일을 갱신하고 저장소에 커밋함
- 즉시 갱신: 저장소 › **Actions** › **주간 자동 수집** › **Run workflow**

## 최초 설정
1. 이 폴더를 GitHub 저장소로 올림
   - **워크플로 파일 위치 옮기기**: `_workflow_auto/github-workflow/collect.yml` → `.github/workflows/collect.yml` (Finder에서 `.github` 폴더가 안 보이면 GitHub 웹에서 Add file › Create new file › 파일명 `.github/workflows/collect.yml` 입력 후 내용 붙여넣기)
2. Settings › Pages › Source: **Deploy from a branch** › `main` / `(root)`
3. Settings › Secrets and variables › Actions › **New repository secret**
   - `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` — developers.naver.com 에서 검색 API 애플리케이션 등록
   - `NOTION_TOKEN` — Notion 내부 통합 토큰(해당 Notion 페이지 ··· › 연결에 통합 추가)
4. Settings › Actions › General › Workflow permissions › **Read and write permissions**
5. Actions › 주간 자동 수집 › **Run workflow** 로 첫 수집

## 수집 대상 바꾸기
`sources.json` 의 `sources` 에 기관명·홈페이지·도메인·검색어를 추가해 커밋하면 다음 수집부터 반영됨.

## 로컬 테스트(선택)
`_workflow_auto/collector/.env` 에 위 Secrets와 같은 이름으로 값을 넣고 `python3 _workflow_auto/collector/collect.py` 실행.

## Q1 구직자 정보(JSON)
- 구직자 정보는 `_workflow_auto/q1_matching_webview/data/seekers.json` 에 저장되고, 웹뷰는 `seekers.js`(같은 내용)를 불러옴
- 웹뷰에서 **JSON에 저장** → 브라우저에 보관. **data 폴더 연결**(Chrome·Edge)을 켜면 `seekers.json`·`seekers.js` 파일에 바로 저장
- 다른 PC·GitHub과 공유: **JSON 내보내기** → `q1_matching_webview/data/seekers.json` 교체 후 커밋(다음 수집 때 `seekers.js` 자동 생성)
- ⚠ 공개 저장소이므로 실명·연락처 등 개인정보는 넣지 말고 비식별 정보만 저장
