# command-center — MonoMint 지휘본부 (내부 전용)

9개 저장소 · 8인 AI 팀 · 라이브 12종 · 노션 `뮤즈 작업 기록`을 한 화면에서 보는 **내부 관제 미니앱**입니다.
`apps/` 아래의 미국·글로벌 사용자용 영어 도구와 성격이 다릅니다 — **공개 제품이 아니므로** 루트 `index.html` 카드,
`sitemap.xml`, 브라우저 QA 페이지 목록, GA4/AdSense에 넣지 않습니다.

- 버전: **v4.1.0** (모던 대시보드 + 통합 채팅 — 데스크톱 3단(에이전트 현황 22% · KPI 4칸+할 일 보드 45% · 통합 채팅 33%, 단마다 따로 스크롤), 폰은 하단 4탭(현황 · 할 일 · 채팅 · 설정), 할 일 상세는 인앱 서랍에서 승인·보류·지시 복사, 노션 `[확인]` 결정 줄을 내 확인 대기로 셈. v4.0.0 홈을 핵심 요약 · 내가 할 일 · 통합 채팅 3블록만 남긴 전면 개편, 탭 2개(홈 · 알림·설정), 뉴트럴 색, 인앱 뷰어. v3.9.0 🎛️ 운영 스위치 보드 — 저장소 공개·비공개, Pages 켜기·끄기, 유료·무료 모드. v3.8.0 모바일 스크롤 수정 + 게임 HUD · 파티 카드 · 퀘스트 보드. v3.7.0 통합 개편 모듈1~5 — 정적 호스트 board.json 우선, 지시 작성기, 대화 보기, Cloudflare Worker·D1 뼈대(연결은 계정 준비 뒤), 운영 중 서비스 상태. v3.6.1 역할표·1시간 순환표. 4개 탭 재편 — 오늘 할 일 · 프로젝트 · 작업 흐름 · 알림·설정, 데스크톱 왼쪽 사이드바, 쉬운 한국어. v3.5.3 Pages 예약 실행 7·37분으로 이동. v3.5.2 board.json 노션 실패 원인 로그. 전용 저장소 이관 + GitHub Pages 정적 판(`board.json`). v3 업그레이드 5단계 — 웹 AI + CLI 공용 오케스트레이션. 4단계 v3.4.0 종합 관리 보드, 3단계 v3.3.0 판매용 프로필, 2단계 v3.2.0 이상 탐지, 1단계 v3.1.0 반응형). 업그레이드 요구사항은 [`UPGRADE_SPEC.md`](UPGRADE_SPEC.md).
- 프로필: 조직·저장소·팀(에이전트)·노션 페이지·링크·라이브 앱·경고 기준·브랜드는 전부 [`profile.json`](profile.json)
  한 파일에 있습니다. 화면(`index.html`)·서버(`app.py`)·규칙(`alerts.py`)에는 조직 이름이 없습니다 — 다른 조직은
  `profile.json`만 바꾸면 자기 이름·저장소·팀으로 뜹니다. `PROFILE_FILE` 환경변수로 다른 파일을 가리킬 수도 있습니다.
- 설정(⚙️ 탭): 조직·브랜드(이름·마크 2글자·강조색)·언어·타임존·GitHub 조직·노션 페이지·확인 태그·경고 기준,
  저장소 추가/삭제, 에이전트 추가/편집/삭제. 편집본은 **이 브라우저에만**(`localStorage` `monomint.command.profile.v1`)
  저장되고 서버 조회는 배포된 `profile.json` 기준입니다. 실제 반영은 **JSON 내보내기 → `command-center/profile.json` 교체**.
  가져오기는 미리보기(저장소 N · 에이전트 N) 뒤에 적용, 잘못된 JSON·비밀처럼 보이는 값(토큰·키·이메일·전화)은
  저장하지 않고 한 줄 오류, "되돌리기"는 직전 프로필 1회, "배포 프로필로"는 편집본을 지웁니다.
  빠진 키는 기본값으로 채우고 "일부 설정이 기본값입니다" 한 줄, 모르는 키는 보존합니다.
  강조색은 대비 4.5:1 이상일 때만 적용합니다. 문자열은 `ko`/`en` 표로 분리(ko 완성, en은 다음 회차 번역).
- 플러그형 에이전트: `agents[]`에 한 명을 넣으면 멘션 칩·보내기 링크·팀 줄·팀 카드·순환 구조 줄·저장소 담당·
  이상 탐지 지시 대상이 코드 수정 없이 따라 붙습니다. `repos: ["*"]` 에이전트가 컨트롤 타워(백로그 지시 대상)입니다.
- `data-wide`: 피클 인앱(미니앱) 렌더러가 넓은 캔버스를 준다는 표시입니다(v4.1부터 폭만으로 나눔). 폭 900px 이상은 한 화면 3단 —
  좌 22% 에이전트 현황 · 중 45% KPI 4칸 + 할 일 보드 · 우 33% 통합 채팅, 단마다 따로 스크롤하고 페이지 전체는 스크롤하지 않습니다.
  899px 이하는 하단 탭 4개(현황 · 할 일 · 채팅 · 설정)로 한 단씩 전체 화면, KPI는 2×2입니다. 1280px 이상은 KPI 4칸 한 줄.
- 이상 탐지: `/api/live`가 `alerts.py` 규칙으로 `alerts` 배열을 계산해 함께 돌려줍니다(추가 API 호출 없음).
  P0(빨강) 실패 CI · 봇 커밋 CI 실패 · 24시간 내 반복 실패, P1(주황) 충돌 PR · 24시간 넘은 초록 PR · 48시간 넘은
  노션 `[Carpe.diem확인필요]`/`[꼬망확인필요]`, P2(회색) 12시간 넘게 뒤처진 PR · 24시간 머지 공백 · 관측 불가(열화).
  항목마다 근거(저장소 · 브랜치 · SHA 7자 · PR · CI run 링크 · 감지 시각 KST)와 `prompt: @담당 …` 지시문 1줄,
  노션 1줄 초안이 붙고, 화면에서는 **복사만** 합니다(재실행·머지·이슈 생성 없음). 같은 (저장소, 브랜치, 신호)는
  30분 쿨다운(`cache.json`의 `alerts_state`), `무시`·`24시간 미루기`는 브라우저 `localStorage`
  (`monomint.command.alerts.v1`)에만 저장합니다. 탭 배지는 P0·P1만 세고, 탭이 보일 때 60초마다 새로 읽습니다.
  캐시 값(`stale`)으로는 이상을 판정하지 않고 "관측 불가"로만 표시합니다.
- 📋 보드(4번째 탭 중 두 번째): 하는 일 전체를 `대기 · 진행중 · PR 검수 · 완료` 4칸으로 모읍니다. 카드는 이미 받는
  데이터만 씁니다 — 노션 기록 줄(확인 태그는 대기, `[착수]`·`[진행]`은 진행중, `[완료]`는 최근 24시간만 완료),
  오픈 PR(초안·충돌·CI 실패·CI 진행 중은 진행중, CI 통과는 PR 검수), 오늘 머지 수, P0 이상 탐지(대기). 새 API 호출 0.
  카드 첫 줄은 태그·이름·날짜·화살표를 걷어 낸 쉬운 한 줄이고, 브랜치·PR 번호는 둘째 줄 회색 글씨로만 보입니다.
  필터 `전체 · 내 확인 · 진행중 · 완료`(폰에서는 탭바 바로 위 엄지 자리)와 프로젝트 칩은 `sessionStorage`
  (`cc.board`)에 남아 새로고침해도 유지됩니다. 좁은 화면은 칸이 위아래로, `data-wide` 1024px 이상은 4열 칸반.
  분류는 `/* board:start */ … /* board:end */` 구간의 순수 함수라 정적 테스트가 따로 떼어 검증합니다.
- 관제홈 맨 위 「지금 {호칭} 확인 필요」 카드: 결정 태그(`notion.waitTags[0]`) 줄과 P0 경고만 세고, 누르면 보드의
  `내 확인` 목록이 열립니다. 0건이면 "지금 확인할 것 없음" 한 줄. 호칭은 `profile.notion.decisionLabel`(설정에서 편집).
- 넘기기·결과 붙여넣기(보드 맨 위): 웹 AI(Claude·ChatGPT·Gemini 등 아무 https 서비스)와 CLI·봇 에이전트에게 같은
  Task/Result JSON v1(`schemas/`)으로 일을 주고받습니다. **넘기기**는 받는 에이전트의 채널(`agents[].channel`)에 따라
  웹 AI면 프롬프트 복사 + 그 주소 새 탭 열기, CLI·봇이면 Task JSON 복사(+ `bridge/inbox/<id>.task.json` 안내), 채널이
  없으면 지시문 복사만 합니다 — 자동 입력·자동 전송·서버 쓰기 없음. 넘긴 일은 보드 진행중 칸에 남습니다.
  **결과 붙여넣기**는 Result JSON(코드 블록째 붙여도 됨) 또는 `[완료]`·`[검수]`·`[막힘] 이름 · YYYY-MM-DD HH:MM · 저장소 — 요약`
  한 줄을 받아 검증한 뒤 카드를 완료·PR 검수·대기로 옮기고 노션 1줄 초안을 복사할 수 있게 합니다. 어느 일인지는 답 안의
  `task t-…`로, 없으면 그 에이전트에게 넘긴 열린 일이 하나일 때만 잇습니다. 비밀·이메일·전화가 보이면 거절합니다.
  넘긴 일·붙여 넣은 결과는 이 브라우저(`localStorage` `monomint.command.orch.v1`, 각 50건)에만 남고,
  서버는 로컬 브릿지 `bridge/outbox/*.result.json`을 **읽기만** 해서 `/api/live`의 `results`로 돌려줍니다.
  큐 규칙·실행기 쪽 동작·크롬 확장 설계는 [`bridge/README.md`](bridge/README.md).
- v3.8 게임 HUD: 맨 위 게이지는 `profile.goal`(`label`, `targetKRW` 목표 금액, `currentKRW` 이번 달 매출 — `null`이면
  "입력 전")을 씁니다. 매출 숫자는 저장소에 넣지 않고 ⚙️ 알림·설정에서 이 브라우저에만 입력합니다. 단계 점 5개
  (출시 · 측정 · 광고 · 첫 매출 · 목표)는 라이브 서비스 점검(정상·GA·광고) 결과로 켜집니다. 파티 카드는 에이전트마다
  ⚔️ 전투 중 · 💤 대기 · ☕ 휴식 · 🧱 막힘 상태, 현재 퀘스트(노션 최신 줄), 토큰 잔여 게이지를 보여 주며, 게이지는
  `agents[].budget = { "left": 숫자, "total": 숫자 }`가 있을 때만 차고 없으면 "미연결"로 둡니다(지어낸 수치 없음).
  카드를 누르면 아래에서 상세 시트가 열리고(모달 잠금 없음, 바깥 탭·Esc로 닫힘), 퀘스트 보드는 `🔥 내 턴 · ⚔️ 진행 중`
  두 탭입니다. 모바일 스크롤은 페이지 자체가 스크롤되도록 `html`에 overflow를 두지 않고, 주소창 크기 변화 때 입력칸으로
  되돌아가지 않습니다(키보드가 올라올 때만 보정).
- v3.9 🎛️ 운영 스위치(⚙️ 알림·설정 맨 위): `github.repos` + `ops.extraRepos` 저장소의 공개/비공개·Pages 상태를 GitHub API로
  읽고, 토큰(저장소 Administration·Pages 쓰기 권한, fine-grained 권장)을 연결하면 전환합니다. 토큰은 페이지 메모리에만 있고
  새로고침하면 지워집니다. 공개 전환은 비밀처럼 보이는 파일 이름 검사 → 체크 3개 → 저장소 이름 입력을 모두 통과해야 실행됩니다.
  💳 유료/무료 모드는 `liveApps[].paid`(true면 유료)로 저장되며, 서비스 화면 반영은 유료 팩 주소 연결 뒤입니다.
- 에이전트 채널은 ⚙️ 설정의 에이전트 편집에서 고릅니다(없음 · 웹 AI + https 주소 · CLI · 봇). 특정 AI 서비스 주소는 코드에
  없고 프로필 값입니다.
- 담당: 소피2(Claude Duet)가 v3 업그레이드를 맡고, 검수·머지는 햄찌가 합니다(2026-12-13 08:58 이관).

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 단일 파일 UI (CSS·JS 인라인, 외부 이미지·폰트·프레임워크 0). `<html lang="ko" data-wide data-pane>`, 라이트 한 벌(Linear/Notion 스타일) |
| `alerts.py` | 이상 탐지 규칙 한 파일(표준 라이브러리만). 신호·등급·근거·`prompt:` 지시문·쿨다운 |
| `orchestration.py` | Task/Result v1 검증과 브릿지 `outbox/` 읽기(표준 라이브러리만, 쓰기 없음) |
| `schemas/` | `task.v1.json` · `result.v1.json` — 웹 AI·CLI 공용 포맷 원본 |
| `bridge/README.md` | 로컬 브릿지 파일 큐 규격(inbox/outbox, 원자적 쓰기, 크기·금지 규칙) |
| `profile.json` | 조직 프로필(`schemaVersion: 1`) — 저장소·에이전트·노션·링크·라이브 앱·경고 기준·브랜드. 비밀 필드 없음 |
| `app.py` | Flask 읽기 전용 API. `gh` CLI(1차) → REST(보조) → `cache.json`(마지막 값) 순서로 저장소 9개를 채우고, `notion` CLI로 작업 기록 `notion.items`줄(기본 프로필 20)을 읽음 |
| `cache.json` | 런타임 캐시(자동 생성, `.gitignore`). 저장소에 커밋하지 않음 |

검증: `node tests/command-center.test.js`(정적 검사, 의존성 0), `python3 tests/command_center_alerts.py`
(이상 탐지 규칙, Flask 불필요)와 `node tests/command-center.browser.js`
(Playwright, 320·390·640·768·1024·1280·1600px × 라이트/다크 × 화면 3개 — 가로 스크롤 0 · 탭 44px · 콘솔 에러 0 ·
넓은 화면 2열 · 모션 줄이기 · 키보드 이동). 둘 다 CI에서 돌고, 스크린샷은 CI 아티팩트로만 남깁니다(커밋하지 않음).

API 3개:

| 라우트 | 내용 |
| --- | --- |
| `GET /api/load` | `profile`(정규화된 `profile.json`) + `profile_filled`·`profile_error` + 마지막 스냅샷(호환용 `repos`·`team` 등도 프로필에서) |
| `GET /api/live` | 지금 상태 — `gh` 병렬 조회 6초 예산, 실패한 저장소는 캐시로 대체(`stale`) + `alerts`·`alerts_summary` |
| `GET /api/health` | 살아있는지 |

`GET /`는 로컬 확인용으로 `index.html`을 같은 오리진에서 서빙합니다. 미니앱 런타임에서는 플랫폼이
`index.html`을 직접 서빙하고 `/api`만 이 프로세스로 프록시합니다.

## 실행

```sh
python3 -m pip install flask
gh auth status            # GitHub 로그인 (없으면 gh auth login)
python3 app.py            # http://127.0.0.1:8123/
```

- `notion` CLI가 로그인돼 있으면 노션 블록을 읽고, 없으면 노션 영역만 비웁니다.
- `DATA_DIR` 환경변수로 `cache.json` 위치를 바꿀 수 있습니다(기본: 이 폴더).
- 쓰기·전송 명령은 없습니다. 머지·푸시·재실행·발행을 하지 않는 **읽기 전용** 앱입니다.
- `seed_data.py`(개발용 오프라인 스냅샷)는 **저장소에 넣지 않습니다**. 없으면 빈 뼈대로 시작해
  첫 `/api/live` 호출에서 `gh`로 채웁니다.

## 정적 배포 (GitHub Pages · board.json)

- 2026-12-13 `Monomint.Global/command-center/`에서 이 전용 저장소(`Monomint-Lab/Monomint.CommandCenter`)로 옮겼습니다.
  폴더 구조(`command-center/`·`tests/`)는 그대로입니다.
- 서버 없이 보는 판: `.github/workflows/pages.yml`이 `main` 푸시 · 30분마다 · 수동 실행 때
  `scripts/build_board.py`로 `board.json`(`{ load, live }`)을 만들고 `index.html`·`profile.json`·`schemas/`와 함께
  Pages에 올립니다. `board.json`은 배포 산출물에만 있고 **커밋하지 않습니다**.
- 화면은 `api/load`가 없으면 `board.json`의 `load`로 시작하고, 이후 60초마다 `board.json`의 `live`를 다시 읽습니다
  (`/* static:start */ … /* static:end */`). 서버(`python3 app.py`)로 띄우면 지금처럼 API를 씁니다.
- GitHub: Actions의 `GITHUB_TOKEN`(`GH_TOKEN`)으로 `gh` GraphQL을 부릅니다. 공개 저장소만 보이고, 비공개 저장소는
  "관측 불가" 칸으로 남습니다(비공개 저장소 내용을 공개 페이지에 싣지 않음).
- 노션: `notion` CLI 대신 노션 API를 Actions 시크릿 `NOTION_TOKEN`으로 읽습니다. 시크릿이 없거나 노션 통합이
  `뮤즈 작업 기록` 페이지에 연결되지 않았으면 노션 칸만 비고 나머지는 그대로 배포됩니다.
- 공개 페이지에 실리므로 노션 줄의 이메일 · 전화번호 · 토큰처럼 보이는 값은 `[가림]`으로 바꿔 씁니다.
  토큰 값은 로그·파일 어디에도 찍지 않습니다.
- 예약 실행은 저장소가 비공개인 동안 건너뜁니다(Actions 분 절약). Pages 켜기(Source: GitHub Actions)·공개 전환·
  `NOTION_TOKEN` 시크릿 등록은 저장소 설정이라 이 코드로 하지 않습니다.
- 확인: `python3 tests/build_board.py`(오프라인, Flask 필요) · 로컬에서 판 만들기
  `NOTION_TOKEN=… python3 scripts/build_board.py --out _site/board.json`.

## 비밀·노출 주의

- API 키·토큰·`.env`·실사용자 데이터를 커밋하지 않습니다. 접근 권한은 실행 환경의 `gh`·`notion`
  로그인(서버 판) 또는 Actions 시크릿(정적 판)을 씁니다. (이관 시 `index.html`·`app.py`에 하드코딩된 비밀 0건 확인)
- 이 저장소를 공개하면 코드와 Pages 화면(내부 저장소 이름 · 팀원 구성 · 노션 페이지 링크 · 작업 기록 상단 줄)이
  누구에게나 보입니다. 페이지에는 `noindex`와 `robots.txt` `Disallow: /`가 있지만 색인만 막고 접근은 막지 못합니다.
- 외부 공유용 캡처·링크를 만들지 않습니다.
