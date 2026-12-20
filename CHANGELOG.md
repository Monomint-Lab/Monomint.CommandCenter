# Changelog

지휘본부(command center)는 2026-12-13 `Monomint-Lab/Monomint.Global`의 `command-center/` 폴더에서 이 전용 저장소로 옮겨 왔습니다. 3.5.0 이하 기록은 이관 전 그 저장소의 CHANGELOG에서 command-center 절만 그대로 가져왔습니다.

## [command-center 4.10.3] - 2026-12-20
여왕2 1220-134(대표님 지시 12-20 22:13 · 꼬망 지시 22:14): 커맨드센터가 V3.1부터 쪼꼬가 고치지 않는 옛 「일 현황표」(12-19 22:50에 멈춤)를 기준으로 삼아 「현황표 늦음 · 80분 넘게 그대로예요」 경고, 이어받아 끝난 1220-4 막힘, 이미 정리된 앱인토스 광고 사업자·정산 결정 대기가 계속 떴다.
### Changed
- 신선도 기준(`scripts/build_board.py` `_status_basis`): 옛 표가 늦어 최신 소스로 다시 채울 때 `live.status.checked`·`live.decisions.checked` 를 「[풀 1] 배정상황판」의 기준 시각으로 바꾸고 `basis: "배정상황판"` · `fresh_min`(낮 08~22시 80분, 밤 140분 — 쪼꼬 밤 회차 2시간마다)을 싣는다. 배정상황판을 못 읽으면 전처럼 옛 표 시각.
- 결정할 일: 옛 표가 늦었으면 그 표의 「대표님이 할 것」 줄은 싣지 않고 보관함의 「대표님 결정 필요」만 싣는다(「결정 N 반영」 맞추기와 `moved` 인자는 쓸 곳이 없어져 뺌).
- 배정상황판 기준 줄: `read_assign_board`(빌드)와 `worker/src/assign.js`(`/api/assign`) 모두 맨 위 「기준 갱신: …」 줄을 먼저 읽는다(아래 옛 「기준: …」 줄보다 새것).
- 화면: 기준 이름을 따라 「배정상황판 N분 전 갱신」·「배정상황판 기준 N건」·「원본은 노션 「[풀 1] 배정상황판」 · 「뮤즈 작업 기록」 · 보관함」으로 쓴다. Cloudflare 배포에서 `/api/assign` 으로 바꿔 낀 배정상황판 기준 시각을 바로 쓰고, 늦음 기준은 `fresh_min`. 기준 이름이 없으면 전처럼 「일 현황표」.
### Fixed
- 이어받기: 「[배정→햄찌] 1220-129 · 1220-4 … 이어받기(…, 대기 1220-96을 배정으로 올림) / …」처럼 새 배정 줄 첫 칸 묶음에 「이어받」이 있으면 그 안의 옛 번호(1220-4·1220-96)를 닫힌 일(`live.archive.closed`)에 더한다(`log_handovers`). 화면 번호 장부도 같은 closed 를 쓴다. [대기→] 줄과 ' / ' 뒤 참고 번호는 넣지 않는다.
### Notion
- 「일 현황표」 「대표님이 할 것」에서 앱인토스 광고 사업자·정산 등록 결정 줄을 뺌(사업자 발급 뒤 대표님이 직접 문의).
### Tests
- `tests/build_board.py`: 배정상황판 기준(낮 80·밤 140분) · 기준 갱신 줄 우선 · 이어받기 닫기 · 멈춘 표 결정 줄 안 싣기. `tests/command-center.test.js`: 기준 이름 문구 · `cmdFresh` 기준 분. `tests/worker.test.mjs`: 기준 갱신 줄 우선.

## [command-center 4.10.2] - 2026-12-20
소피 1220-133(1220-116 후속, 꼬망 지시 12-20 22:05): 배정상황판은 접속 즉시 바뀌지만 「뮤즈 작업 기록」 줄(보드·지연·완료·할 일)은 여전히 board.json 빌드 간격만큼 늦었다.
### Added
- `GET /api/log`(`worker/src/log.js` · `readLog`): 요청 때 노션 「뮤즈 작업 기록」 맨 위 100줄을 바로 읽어 `{ ok, log:{ ok, why, items, read_at } }` 를 준다. 줄 모양은 `command-center/app.py` 의 `_parse_notion_item` 과 같다(`text` 400자 · `type` · `kind` 확인 필요/긴급/완료/착수/진행 · `when` 날짜+시각 · `edited_at`). 이메일·전화·토큰은 `assign.js` 의 `redact` 로 가린다. 읽기만 하고 노션에 쓰지 않는다. `NOTION_TOKEN` 이 없거나 못 읽으면 503 + 이유.
- 화면: `api/assign` 을 부르는 같은 때(Cloudflare 배포·Worker 주소만) `api/log` 도 함께 불러 `live.notion` 을 바꿔 끼우고, 둘 다 끝난 뒤 한 번만 다시 그린다. `who` 는 화면에서 프로필 에이전트 이름(앞 90자, 가장 긴 이름)으로 채운다. 실패한 쪽은 board.json 값을 그대로 둔다. `live.status`·`live.format` 같은 서버 계산 칸은 board.json 값 그대로다.
### Tests
- `tests/worker.test.mjs`: 가짜 노션 응답으로 작업 기록 페이지 id · kind/when 읽기 · 공백 정리 · 전화 가림 · 짧은 줄·구분선 건너뛰기 · 토큰 없음/못 읽음 503.

## [command-center 4.10.1] - 2026-12-20
햄찌 1220-116(꼬망 지시 12-20 20:00): 커맨드센터에 접속해도 배정상황판이 늦게 바뀌던 것 — board.json 은 Actions 빌드(수동 실행 30분 간격 · push)에서만 새로 만들어져 노션을 고쳐도 최대 30분 늦었다.
### Added
- `GET /api/assign`(`worker/src/assign.js` · `readAssign`): 요청 때 노션 「[풀 1] 배정상황판」을 바로 읽어 `{ ok, assign:{ ok, why, checked, rows, guard, read_at } }` 를 준다. 모양은 `scripts/build_board.py` 의 `read_assign_board` 와 같다(머리줄 앞글자 맞추기 · 괄호 `note` · `없음`/`—` 비우기 · 이메일·전화·토큰 가림). 읽기만 하고 노션에 쓰지 않는다. `NOTION_TOKEN` 이 없거나 못 읽으면 503 + 이유.
- 화면: Cloudflare Pages 배포(`*.pages.dev`, Basic Auth 잠금 그대로)나 Worker 주소(`cc-api`)가 있을 때 판을 읽을 때마다(열 때 · 5분마다 · 새로고침 단추 · 탭으로 돌아올 때) `api/assign` 을 불러 `live.assign` 만 바꿔 끼운다. 실패하면 board.json 표를 그대로 둔다. GitHub Pages·로컬에서는 부르지 않는다(콘솔 404 없음).
### Tests
- `tests/worker.test.mjs`: 가짜 노션 응답으로 표 · 기준 줄 · 멈춤 장치 · 괄호 떼기 · 없음 비우기 · 전화 가림 · 토큰 없음/못 읽음 503.

## [command-center 4.10.0] - 2026-12-20
대표님 지시(12-20, 1220-112): "노션 배정상황판과 커멘드센터 만든거 연동하는일임"
### Added
- 배정상황판 연동(`scripts/build_board.py` · `read_assign_board`, `live.assign`): 운영 규칙 V3.1의 노션 「[풀 1] 배정상황판」(프로필 `notion.assignPageId`)을 판을 만들 때 읽어 담당별 `{ who, note, no, repo, state, timeout, at }` 줄과 `기준:` 줄(`checked`), 「멈춤 장치」 목록(`guard`)을 싣는다. 머리줄은 앞글자로 맞추고(`타임아웃 기한(야간 정지)` → `timeout`), 담당 칸의 `(호출 전용)` 같은 괄호는 `note` 로 떼어 이름만 남긴다. `없음`·`—` 번호·저장소는 빈칸. 이메일·전화·토큰은 다른 노션 칸처럼 가린다. 못 읽으면 `ok=False` 와 이유 1줄.
- 화면 「배정상황판」 목록(에이전트 현황 아래 · `#assignList`): 담당 한 줄씩 상태 배지 · 담당 · 저장소 · 상태 칸, 머리줄 옆 「N명 · MM-DD HH:MM 기준」, 마지막 줄 「멈춤 장치」. 누르면 서랍에서 원본 칸을 읽기만 하고(승인·보류 없음) 노션 원본 페이지로 가는 단추를 단다. 못 읽으면 「못 봄 · 이유」.
### Changed
- 에이전트 카드는 배정상황판 줄을 마지막에 따른다(일 현황표 「담당별 상태」·번호 장부보다 앞 — 모든 담당이 이 표 하나로 일을 고르므로). 상태 칸의 첫 마디로 정한다: 막힘·확인 필요 → 확인필요, 착수·진행 → 작업중, 완료 → 대기중(`완료 · … 대표님 확정 대기`는 담당 손을 떠난 일).
- 판 만들기 로그에 `배정상황판 N명 · 기준 …` 1줄.
### Tests
- `tests/build_board.py` `AssignBoard`: 표 · 기준 줄 · 멈춤 장치 · 괄호 떼기 · 없음 비우기 · 전화 가림 · 머리줄 다름/시크릿 없음/못 읽음 · `build()` 가 `live.assign` 을 싣는지 · 프로필 `assignPageId`.
- `tests/command-center.test.js`: `cmdAssign`(상태 첫 마디 판정 · 못 봄 · 기준 시각) · 카드가 배정상황판을 따르는지 · VERSION v4.10.0.
## [command-center 4.9.3] - 2026-12-20
여왕2 현황판 숫자 점검(대표님 호출, 1219-32): 운영 규칙 V3.1(12-20 17:40)부터 작업 기록의 끝난 줄이 「[풀 3] 완료 보관소」로 옮겨지는데, 판은 그곳을 읽지 않아 끝난 일이 다시 열려 보였다.
### Fixed
- 끝난 일이 「착수 전」으로 다시 열리던 것(`scripts/build_board.py` · `read_vault` · `merge_closed`): 작업 기록에는 `[배정→담당]` 줄이 남고 `[완료]`·`[머지]` 줄만 보관소로 옮겨져, 여왕2 루트 허브 확인(PR 51 머지 끝)이 🔴 「착수 전」, 소피 StudyQuest XP 검사(PR 31 머지 끝)가 「하는 중」으로 보였다. 보관소 하위 페이지 「작업 기록 이동분 · MM-DD」·「뮤즈 작업 기록 보관 · …」의 `[완료]`·`[머지]`·`[취소]` 번호와 「보관함 (지난 기록)」 완료 요약의 「번호(…)」를 끝난 번호로 더함(`live.archive.closed`, 화면 번호 장부도 같은 칸).
- 결정할 일 6개가 되살아나던 것: 「결정 1·2·4 반영」 줄이 보관소로 옮겨져 시그널 경매전·열다섯 쟁탈전 확정과 Tools 보험 링크가 다시 결정할 일로 셌다. 보관소 줄도 「결정 N 반영」 찾기에 넘김(`refresh_stale_live(moved=…)`).
- `[변경] … 1220-66 · 꼬망 배정 해제` 처럼 받는 담당 없이 풀린 줄은 그 번호를 닫음, `[변경] 1220-70·1220-72 · 수박이 → 햄찌` 처럼 묶인 번호는 모두 옮김(`log_event` `also`).
### Changed
- 프로필 `notion.vaultPageId`(「[풀 3] 완료 보관소」) · `vaultName`, `live.vault`(`ok · done · lines` 수).
### Tests
- `tests/build_board.py` `VaultClosers`: 보관소 하위 페이지만 읽기 · [취소] 앞쪽 번호 묶음 · 「남김」 언급은 안 닫음 · 보관함 완료 요약 번호 · 결정 반영 줄 · 해제·묶음 변경.
- VERSION v4.9.3(`tests/command-center.test.js`, 브라우저 파트 카드 문구).

## [command-center 4.9.2] - 2026-12-20
v4.9.1 화면·데이터 점검에서 남은 후속 3가지(대표님 보고 뒤 머지).
### Fixed
- 여왕2 「기록 시각 없음」 해소(`scripts/build_board.py` · `refresh_stale_live` · `_acts_by_agent` · `read_archive`): 담당별 최신 기록 시각을 찾을 때 「뮤즈 작업 기록」 상단 200줄(`LOG_DEEP`, 페이지 넘김) 전체를 본다(전에는 상단 100줄 + 밀려난 `[막힘]` 줄만 봐서 101~200줄의 `[배정→여왕2] 1219-32` 줄을 놓쳤다). 상단 200줄에 그 담당 기록이 없으면 ① 「보관함 (지난 기록)」에서 그 이름이 나온 가장 늦은 줄의 고친 시각(`live.archive.owners`) ② 담당이 맡은 저장소(프로필 `github.activityRepos`, 여왕2의 `Monomint.CommandCenter` 포함)의 GitHub 최신 커밋·PR(연 시각·고친 시각)·리뷰 시각(`fetch_activity_repos` · `parse_activity_repo`, gh GraphQL 1번)을 보조 소스로 반영한다. `_github_activity` 는 커밋·머지에 더해 PR·리뷰 시각도 본다. 보관함에서 닫힌 번호(1219-32)의 마지막 줄은 「지금 맡은 일 없음」으로 적는다. 실제 판에서 여왕2: `기록 시각 없음` → `마지막 기록 12-20 14:41`(CommandCenter PR #21 머지 시각).
- 파트별 진행표(`live.plan.parts`, `partList`) 옛 정적 문구 실시간 치환(`refresh_plan_live`): 판을 만들 때마다 「라이브 12종」 같은 옛 숫자를 서비스 바로가기(`live.directory`)의 주소 있는 서비스 수(43)로, 「읽기 전용 현황판 v4.3.0」 같은 버전을 `command-center/index.html` 의 `ccVersion`(v4.9.2)으로 바꾼다(원문은 `p.raw`). 값(개수·버전)을 모르면 그대로 둔다.
- 하단/상단 서비스 KPI 숫자 불일치(`12/12` vs `43/43`): 하단 「라이브 서비스」 KPI 4칸은 프로필 `liveApps` 12종 기준(`svcSummary`)이었고, 맨 위 「관리 한눈에」 서비스 칸과 서랍은 서비스 바로가기(`live.directory`) 기준(43/43)이라 달랐다. `svcDirSummary` 를 새로 두고 `renderHome`(KPI 4칸) · `renderCmd`(관리 숫자)가 같은 요약을 쓴다 — 서비스 바로가기를 읽었으면 KPI 도 `43/43` · 「모두 정상 · 준비 중 1」, 못 읽었을 때만 예전 `liveApps` 요약으로 돌아간다.
### Changed
- `live.status.refreshed.sources` · 전체 상태 서랍 문구: `보관함 (지난 기록)` · `GitHub 최신 커밋·PR·리뷰 시각`.
- 프로필 `github.activityRepos`: `[{ name: "Monomint.CommandCenter", owner: "여왕2", short: "지휘본부" }]` — 프로젝트 목록(`github.repos`)에는 넣지 않고 담당별 활동 시각 보조 소스로만 쓴다.
### Tests
- `tests/build_board.py`: 상단 200줄 활동 · 보관함 owners 보조 시각 · GitHub 활동 저장소(커밋·PR·리뷰) · `parse_activity_repo`/`fetch_activity_repos` · `refresh_plan_live` · `read_cc_version` · `live_service_count`.
- `tests/command-center.test.js`: `svcDirSummary`(분모·준비 중·null) · KPI 4칸이 서비스 바로가기 요약을 쓰는지 · VERSION v4.9.2.
- `tests/command-center.browser.js`: KPI 4칸 서비스 수 = 관리 숫자 서비스 칸 = 서비스 바로가기 수, 파트 카드 문구.

## [command-center 4.9.1] - 2026-12-20
대표님 지시(12-20): "넌 커멘드 센터 화면체크해서 제대로 반영안되는 부분 잡아내고 수정토록해라" · "실시간관리방안 짜서 실행시켜"
### Changed
- 실시간 관리(`scripts/build_board.py` · `refresh_stale_live`): 「일 현황표」 확인 시각이 80분 넘게 그대로면(화면 `cmdFresh` 와 같은 기준) 판을 만들 때 최신 소스로 `live.status`(담당별 상태 · 지금 하는 일 · 막힌 일 · 오늘 한눈에)와 `live.decisions`(결정할 일)를 다시 채웁니다. 담당 상태 · 마지막 기록은 「뮤즈 작업 기록」 최신 줄(쓴이는 첫 칸에서만 판별 — 본문에 이름이 나와도 그 사람 일이 아님, 「맥미니 클로드」 같은 외부 작성 줄은 담당으로 세지 않음) · 「수박이·올라마 상황 (자동)」 · GitHub 최신 커밋·머지 시각 중 가장 새것, 막힌 일 · 지금 하는 일은 번호 장부(`log_jobs`, 상단 100줄 밖으로 밀려난 `[막힘]` 줄까지 노션 페이지 넘김으로 읽음)에서, 결정할 일은 현황표 줄 중 최신 기록의 「결정 1·2·4 반영」으로 정해진 것을 빼고 「보관함 (지난 기록)」(`notion.archivePageId`)의 「대표님 결정 필요」를 더해 다시 채웁니다. 지어낸 숫자는 없고 어느 소스인지 `live.status.refreshed` 에 남기며, 화면은 「현황표 N시간 전 갱신(늦음 · 작업 기록·자동 점검·GitHub로 최신 반영)」 · 결정할 일 칸 「최신 소스로 반영」으로 표시합니다. 표가 80분 안이면 아무것도 바꾸지 않습니다(현황표가 기준).
- 보관함(`read_archive`, `live.archive`): 「취소/정리」 줄에서 끝난 번호(`closed`)를 읽어 번호 장부(`ledgerJobs(notion, names, closed)`)에서 닫습니다 — 옛 배정 줄이 멈춤으로 남지 않게.
- 자동 빌드 주기(패치 별도 — workflows 권한 필요): `.github/workflows/pages.yml` 예약을 10분에서 15분 간격(`*/15 * * * *`)으로 당기는 1줄과 그 테스트 1줄은 Pickle GitHub App 토큰에 workflows 쓰기 권한이 없어 이 PR에 담지 못했습니다(1220-4 와 같은 막힘). 함께 남긴 패치(`pages-15min-cron.patch`)를 권한 있는 주체(대표님 GitHub 웹 편집 또는 맥미니)가 적용하면 켜집니다.
- 화면 자동 새로고침(대표님 "실시간관리방안"): 정적 판은 열려 있을 때 5분마다 `board.json?t=…`(cache: no-store)을 다시 읽어 갱신하고, 상단 머리줄에 「갱신 HH:MM KST」와 「지금 새로고침」 버튼을 보여 줍니다(서버 판은 60초 유지).
- 할 일 보드 담당(`boardItems`): `[배정→]`·`[대기→]`·`[지시→]` 줄은 글쓴이가 아니라 받는이(→)가 담당으로 섭니다 — 1220-71(수박이 작업)이 '쪼꼬'로, 1220-93(소피 작업)이 '쪼꼬'로 보이던 것.
- 작업 끝 토큰 점검(`token_from_line`): 토큰 꼬리는 「[완료]」 줄 끝에만 붙는다는 규칙으로 고쳐 배정·대기·지시 줄의 「토큰 사용량 표기」·「토큰 절감 3원칙」 같은 지시문을 토큰 점검으로 잘못 읽지 않게 했습니다(없는 담당 줄 · 「(작업 끝)」 덮어쓰기 오탐 제거). 「토큰 못 봄(보통)」 · 「토큰 사용량: 못 봄 · 일 크기: 보통」 꼬리도 알아봅니다.
- 모바일 머리줄: 「관리 한눈에」 같은 칸 제목이 좁은 폭에서 세로로 꺾이던 것(`.ph h2` 줄바꿈 없음 · 줄이지 않음)과, 머리줄에 갱신 시각 · 「지금 새로고침」 단추가 들어가며 제목이 밀리던 것을 정리.
- 테스트: `tests/build_board.py` `LiveRefresh`(오래된 표 재채움 · 싱싱한 표 유지 · 보관함 닫힘/결정 대기 · 토큰 꼬리 완료 줄만), `tests/command-center.test.js`(배정 줄 담당 · `ledgerJobs` closed · 정적 5분 갱신 · 머리줄 갱신 시각 · 15분 cron), `tests/command-center.browser.js`(board.json 타임스탬프 쿼리).

## [command-center 4.9.0] - 2026-12-20
대표님 지시(12-20 02:26): 에이전트 현황이 너무 여러 줄 · 소피1·2·3 합침 · 전체 색감이 너무 하얌 · 자율 고도화
### Changed
- 색감: 바탕 #EEF1F6(푸른 회색) 위에 흰 카드, 머리줄은 진한 남색 띠(화면 가득), 칸 제목 표시는 칸마다 색(관리 인디고 · 에이전트 청록 · 결정 주황 · 할 일 파랑 · 서비스 초록). 관리 숫자 · 신호등 · 전체 상태 줄은 상태에 맞춰 옅은 빨강 · 주황 · 초록 바탕. 대기 상태색은 슬레이트. 글자 대비는 모두 4.5:1 이상.
- 다크 모드: 기기가 어두운 화면이면 변수만 바꿔 어두운 바탕 · 밝은 글자(머리줄 · 상태색 · 호버 색 포함). 테마 색 meta도 밝게/어둡게 둘.
- 에이전트 현황: 한 사람 한 줄(이름 · 지금 하는 일 · 상태 배지), 확인필요 → 작업중 → 대기중 순, 왼쪽 상태색 띠. 대기중은 낮고 옅게. 머리 숫자에 확인필요 수도.
- 팀: 소피1·2·3을 소피 한 명으로(StudyQuest · Global · MintDungeon, 착수 매시 15분). 저장소 담당 · 바로 지시 문구도 소피로.
- 디자인 다듬기(대표님 12-20 02:53 "UI·디자인 한 번 더"): 전체 상태 줄 글자 굵게 · 왼쪽 띠 6px(고장·확인), 관리 숫자 칸 이름 앞 상태 점(빨강 고장 · 주황 확인 · 초록 정상 · 회색 못 봄)과 굵은 숫자, 결정할 일 줄 왼쪽 주황 띠, 칸 제목 옆 숫자는 알약 모양, 목록 카드 한 단계 촘촘하게(누르는 높이 44px 이상), 할 일 탭 고른 칸 아래 인디고 줄. "못 봄" 숫자 색을 회색(#9CA3AF, 대비 부족)에서 보조 글자색으로.
- 대표님 피드백(12-20 03:02): 서비스 칸은 서비스 바로가기와 같은 수로 센다(주소 있는 서비스 중 열리는 수, 설명에 준비 중 수 · 서랍에 전체 목록). 관리 숫자 서랍은 제목 「칸 이름 · 숫자」, 배지는 상태 말(정상 · 확인 필요 · 이상 · 못 봄), 설명은 한 번만 — 같은 숫자가 배지 · 제목 · 설명에 세 번 나오던 것 없앰. 업무번호(1219-36 같은 일 번호)는 화면에 그리는 모든 글자에서 걷어 내고(`plainNo`, 날짜 · 시각 · id · PR 번호는 그대로), 「번호별 일」 칸 이름은 「진행 중인 일」. 지시 복사로 담당에게 보내는 글에는 번호가 남는다.
- 결정할 일 서랍(대표님 12-20 03:02 "승인·보류 칸 없애고 지시 복사만"): 승인 · 보류 버튼과 설정 「결정 반영」(결정 비밀번호) 칸을 뺐다. 서랍 아래는 「지시 복사」 하나. 머지 전이던 비밀번호 창 승인 켜기(서버 쪽 변경)도 걷어 냈다.
- 화려하게(대표님 12-20 03:04 "홈페이지처럼 보기 좋게"): 머리줄 · 전체 상태 줄 · 주 버튼에 인디고 → 보라 → 파랑 그라데이션(흰 글자 대비 5:1 이상), 바탕에 옅은 빛 번짐, 관리 숫자 칸마다 아이콘(🗳️ ⛔ ⏱️ 🌐 ✅ 🔀 🔋 📅)과 위쪽 상태 색 띠 · 큰 숫자, 카드는 둥글고 부드러운 큰 그림자, 담당마다 이름으로 정한 고유 색 동그라미. 다크 모드 그라데이션 · 그림자도 따로.
### Added
- 서비스 바로가기 「준비 중」 묶음: 허브 목록과 노션 「서비스 현황」 둘 다 주소 칸이 빈 서비스는 열 수 있는 목록 아래 접힌 묶음으로 따로. 노션 상태가 라이브인데 주소가 비면 "노션엔 라이브인데 주소 칸이 비어 있어요"와 확인 수. 상태 거르기에 「준비 중」.
- 작업 끝 토큰 점검(대표님 12-20 11:56 "작업 종료 시 완료 줄과 함께 토큰 사용량", 02:56 "긁어올 수 있도록"): 판을 만들 때 작업 기록 완료 줄 끝의 「· 토큰 확인 이번 주 45%」 · 「· 토큰 확인 남은 61.5달러」 · 「· 토큰 못 봄 · 일 크기 보통」을 담당별 가장 최근 1줄로 모아(`live.token_log`), 「토큰 점검표」 줄보다 새것이면 덮어쓴다(표에 없는 담당은 새 줄, 표를 못 읽어도 작업 끝 기록만으로 보임). 판정은 초기화 요일·시각으로 지난 시간 %를 다시 재서 정하고(10 넘게 크면 아끼기 · 작으면 더 쓰기), 확인 칸에 "(작업 끝)"과 일 크기. 양식은 노션 「커맨드센터 문구 규칙 v1」.
- 화면 검사: 에이전트 한 줄 · 순서 · 대기중 높이, 다크 모드 바탕 · 글자 · 콘솔 오류, 다크 화면 사진(`cc-1280-dark.png`).
- 문구 규칙(대표님 12-20 02:34 "문구 규칙 정해서 그 양식으로 올라오게"): 노션 「커맨드센터 문구 규칙 v1」(운영 규칙 아래, 프로필 `notion.formatRulesPageId`)에 데이터별 칸 · 양식 · 말투와 전후 예시. 「담당별 지시문 (원본)」 모두 지킬 것 · 「일 현황표」 적는 법에 한 줄씩 연결.
- 문구 정리층(`scripts/build_board.py` `tidy_text` · `tidy_live`): 판을 만들 때(10분마다) 일 현황표 칸의 문장 속 일 번호 · 노션 이스케이프(`\~`) · 창고 코드를 걷어 낸 문장으로 바꾸고 원문은 `raw`에 둔다. 전체 상태 줄은 번호를 그대로 둔다.
- 형식 검사: 신호등 · 상태 여섯 낱말 · 번호 형식 · 시각 형식 · 40자 · 작업 기록 꼬리표 · 라이브인데 URL 빈 서비스를 `live.format`(검사 줄 수 · 이슈 최대 40개)에 싣고, 화면은 「관리 한눈에」 머리에 「형식 확인 필요 N」 버튼(누르면 어디 · 어느 줄 · 왜 · 규칙 페이지). 줄은 숨기지 않는다. 판 만들기 로그에 검사 수 1줄.

## [command-center 4.7.0] - 2026-12-20
대표님 지시(12-20 02:05): 로그인 대신 비밀번호 창 방식으로 지휘본부 잠그기
### Added
- 비밀번호 창 잠금(HTTP Basic Auth): Cloudflare Pages `functions/_middleware.js`가 정적 판·`/api/*` 전체를 막는다. 환경변수 `BOARD_PASSWORD`가 비어 있거나 없으면 절대 통과시키지 않고 503 "비밀번호가 아직 설정되지 않았습니다"(닫힘 우선). `Basic` 헤더를 UTF-8로 풀어 비밀번호를 길이+XOR 상수 시간 비교로 확인하고, 틀리거나 없으면 401 + `WWW-Authenticate: Basic realm="MonoMint CommandCenter", charset="UTF-8"`(브라우저 비밀번호 창). 선택 `BASIC_AUTH_USER`를 두면 그 아이디만 받는다(없으면 아이디와 무관하게 비밀번호만 맞으면 통과). 모든 응답에 `Cache-Control: no-store` · `X-Content-Type-Options: nosniff` · `X-Robots-Tag: noindex, nofollow`. 비밀 값은 Cloudflare Pages 환경변수에만 둔다.
- 테스트(`tests/worker.test.mjs`): 미설정·빈 비밀번호 503(fail-closed), 헤더 없음·오답·깨진 헤더 401+`WWW-Authenticate`, 정답이면 `next()` 한 번 통과와 `no-store`, `BASIC_AUTH_USER` 유무별 아이디 확인.

## [command-center 4.6.1] - 2026-12-20
### Fixed
- 서비스 찾기가 루트 허브 목록 파일을 못 읽어 17개(노션·프로필)만 보이던 것(머지 뒤 첫 판 로그 "허브 못 봄"): 목록 파일 안쪽(4단계까지)의 서비스 배열을 찾고, 칸 이름이 일부만 맞아도(예: `appName` · `pageUrl` · `playHref`) 읽는다. 그래도 못 찾으면 판 만들기 로그에 값 없이 칸 이름만 1줄 남겨 원인을 바로 본다.

## [command-center 4.6.0] - 2026-12-20
대표님 지시(12-20 01:30, 여왕2): 수박이 거의 실시간 연동 · 승인 누르면 반영 · 서비스 접속 페이지를 메인에 · 채팅과 「확인 필요」 빼기 · 토큰 최소
### Added
- 「서비스 바로가기」를 메인 판에: 넓은 화면은 오른쪽 단(예전 채팅 자리), 폰은 하단 탭 「서비스」. 안 열리는 서비스가 맨 위, 그다음 게임 · 도구 · 앱 순. 검색 · 종류 · 상태 거르기, 「열기」·「가이드」는 https 새 창만.
- 수박이 연동: 맥미니 스크립트(AI 토큰 0)가 고치는 노션 「수박이·올라마 상황 (자동)」을 판에 싣는다(`live.subak`: 확인 시각 · 담당 상태 · 이번 바퀴 · 마지막 점검 · 고장 난 서비스). 서비스 바로가기 위에 "수박이 HH:MM 확인", 고장이 있으면 빨간 줄. 판은 10분마다 새로 만들고(공개 저장소라 비용 없음), 수박이가 점검 뒤 「gh workflow run」으로 부르면 1~2분 안에 바뀐다. 연동 방법은 노션 「수박이 ↔ 커맨드센터 연동」.
- 결정 반영: 「결정할 일」 서랍에 승인·보류 버튼. 작은 서버(`worker/`, `POST /api/decide`)가 켜져 있고 설정 「결정 반영」에 결정 비밀번호(이 기기에만 저장, 24자 이상)가 있으면 누르는 즉시 노션 「✅ 대표님 결정함」에 한 줄(항목 · 승인/보류 · 결정 시각 · 출처). 서버가 꺼져 있으면 지금처럼 지시를 복사. 판은 결정함을 읽어(`live.decided`) 결정한 줄에 "승인함 · 시각"을 붙인다. 서버는 결정함 한 곳에 줄 추가만 하고, 결정 비밀번호는 쓰기 토큰과 따로다.
- 판 만들기 로그에 서비스 찾기 개수(허브 · 노션) · 수박이 확인 시각 · 결정함 줄 수.
- 비공개 운영(대표님 12-20 01:44 "페이지를 비공개로, 나만 쓰게"): 시크릿 `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID`가 있으면 판을 Cloudflare Pages(`monomint-command-center`)에 올리고 공개 GitHub Pages에는 숫자 없는 "이동했어요" 안내만 올린다. Cloudflare Access(대표님 이메일 1회용 코드)로 막으면, 같은 주소의 `functions/api/[[path]].js`가 `worker/src/index.js`로 넘기고, 승인·보류는 Access 로그인 토큰(`Cf-Access-Jwt-Assertion`, 팀 공개키로 RS256 확인 · Audience · 만료 · 선택 이메일 목록)만으로 결정함에 들어간다(비밀번호 없음). 시크릿이 없으면 지금처럼 동작.
- 화면 다듬기(대표님 01:46 "레퍼런스 찾아서 더 예쁘고 모던하게"): 관리 숫자 칸에 상태 색 띠(빨강·주황·초록), 서비스 줄 앞 상태 점(열림 초록 · 안 열림 빨강), 칸 제목 앞 인디고 표시, 누를 수 있는 칸은 마우스를 올리면 살짝 뜸('줄인 움직임' 설정이면 꺼짐). 색은 기존 팔레트만.
### Removed
- 통합 채팅 칸과 폰 「채팅」 탭(붙여 넣기용이라 실제로 일을 바꾸지 않았음), 설정의 「확인 필요」 목록과 탭 배지(맨 위 경고 줄은 그대로). 머리줄 🔎 창은 메인 단으로 옮겨 없앰.
### Changed
- Pages 예약 실행 매시 7·37분 → 10분마다(2·12·22·32·42·52분).

## [command-center 4.5.0] - 2026-12-20
커맨드센터 관리 대시보드 고도화(대표님 직접 지시 12-19 23:56, 여왕2): 노션 「일 현황표」 · 작업 기록 · 「커맨드센터 활용·개선 방안 · 12-18」 3단계(담당별 지금 일 · PR 대기 연결)대로, 대표님이 매번 따로 묻던 "누가 멈췄나 · 무엇이 막혔나 · 내가 정할 것 · 마감"을 맨 위 한 화면에.
### Added
- (2차 · 대표님 검토 12-20 00:18 "사람이 볼 내용만, 관리자가 궁금한 것") 관리 숫자를 8칸으로: 결정할 일 · 막힌 일 · 멈춤·지연 담당 · 서비스 · 오늘 끝남 · 열린 PR · 토큰 여유 · 다음 마감. 결정할 일에는 「지금 하는 일」 표의 바뀐 시각으로 "N시간째 기다림", 맨 위 한 줄 옆에 "지난번 본 뒤 새 기록 N줄"(이 브라우저에만 마지막으로 본 시각을 둠, 누르면 무엇이 바뀌었는지 목록). 오늘 끝남 칸은 오늘 쓴 완료·머지 기록을 사람 말로.
- 「관리 한눈에」(폰은 현황 탭 첫 칸, 넓은 화면은 3단 위 한 줄): ① 전체 상태 1줄 — 현황표 「오늘 한눈에」의 🟢🟡🔴와 이유, 옆에 현황표 확인 시각과 판 만든 시각(현황표 80분 넘음 = 컨트롤 타워 회차 늦음, 판 1시간 넘음 = "판 멈춤"이 먼저). ② 관리 숫자(2차에서 8칸) — 결정할 일(1순위) · 막힌 일(+ 대표님 차례인 일) · 멈춘 담당 · 열린 PR(충돌·실패 · 검토 기다림) · 서비스 응답 · 다음 마감 D-day. ③ 담당 신호등 8명 — 현황표 「담당별 상태」를 멈춤 → 확인 필요 → 잘 돌아감 → 쉬는 중 순으로, 작업 기록상 배정 뒤 착수 없음 · 착수 뒤 결과 없음이 2시간 넘은 번호와 시간을 굵게.
- 칸과 신호등을 누르면 서랍에서 자세히(읽기 전용). 신호등 서랍의 「지시 복사」는 그 담당에게 보낼 재촉 1줄만 복사(보내기·배정·머지 없음).
- `scripts/build_board.py`: `read_status_page()` — 「일 현황표」를 한 번 읽어 `live.decisions`와 `live.status`(오늘 한눈에 · 담당별 상태 · 지금 하는 일 60줄)를 함께 만든다. `live.generated_at`. 프로필 `milestones`(12-20 · 1-1 · 1-8 · 1-16).
- 번호 장부(`ledgerJobs`)가 지금 단계가 시작된 시각(`since`)을 기억한다(멈춤 계산용).
- 테스트: cmd 순수 함수(멈춤 2시간 규칙 · 현황표 우선과 어긋남 표시 · 못 봄이면 "–" · D-day · 신선도 · 전체 상태), 빌더(현황표 한 번 읽기 · 60줄 · 가림 · 일부만 읽힘), 브라우저 320 · 390 · 1024 · 1280px(6칸 값 · 신호등 순서 · 넘침 0 · 44px · 읽기 전용 서랍 · 콘솔 오류 0 · 폰 첫 화면에 전체 상태와 6칸, 390 · 1280 화면 사진).
### Fixed
- 1219-70 "상태를 아직 받지 못했어요": 정적 판이 board.json의 load만 쓰고 같은 파일을 한 번 더 받아 live를 채워, 그 사이(또는 두 번째 요청 실패 시) 대기 문구가 남았다. 이제 한 번 받은 board.json의 live를 바로 쓴다. HTML에 박힌 대기 문구도 "불러오는 중"으로 바꿔, 자바스크립트 없이 읽는 미리보기·수집기가 실패로 오해하지 않게 했다. 받기에 실패하면 "못 받았어요 — ⟳로 다시"로 구분.
### Changed
- (2차) 화면 글에서 기계용 표기를 걷어 냄: 서랍의 작업 기록 줄은 `[배정→여왕2]`·링크 문법·역슬래시·"/ 금지·완료 조건" 꼬리·커밋 해시 없이 "12-19 18:14 쪼꼬 여왕2에게 배정 1219-28 — 허브 확인"처럼. 번호별 일 줄에서 커밋 해시를 빼고(서랍에만 "본 커밋"), 설명 없는 번호는 "할 일 줄을 못 읽었어요(위 100줄 밖)" 대신 그 번호의 마지막 기록. 규칙 문구도 태그 없이("2시간 넘게 그대로면 다른 담당에게 1번 넘겨요"). "판" → "데이터", "응답 없음" → "안 열림".
- (4차 · 12-20 00:45 "우리 서비스를 모두 찾아볼 수 있는 보드") 「서비스 찾기」(머리줄 🔎, 폰·PC 모두 전체 화면 창): 루트 허브의 공개 목록 파일(`directory.catalogUrl`) + 노션 「📦 서비스 현황」(`notion.servicesDbId`: 상태·수익모델·담당) + 프로필 `liveApps`를 주소로 합쳐 `live.directory`에 넣고, 주소마다 응답(서비스 점검과 같은 방식, 최대 80개)을 확인. 줄마다 이름 · 종류(게임·도구·앱·블로그·허브) · 저장소 · 버전 · 담당 · 열림/안 열림/확인 안 함/주소 없음, 「열기」·「가이드」는 https 주소만 새 창(noopener). 이름·저장소·담당 검색과 종류·상태 거르기. 허브 목록 파일은 모양(배열 또는 apps·items 칸, name·title·url·href 등)을 가리지 않고 읽고, 못 읽으면 노션·프로필 줄만 보이며 "허브 목록 못 봄"이라고 적음.
- (3차 · 12-20 00:25~00:27) 아이디어 뱅크를 현황 칸(결정할 일 아래)에: 노션 「💡 아이디어 뱅크」 DB를 `live.ideas`로 읽어(`board.json` 파이프라인, 30분마다) 기다리는 아이디어(후보 · 보류)를 새 점수 높은 순(점수 없음은 맨 아래 → 우선순위 → 후보 먼저)으로 5개, 더 보기로 전부. 줄을 누르면 서랍에서 점수 근거(칸별 점수, 짐작이면 "가정")와 그 아이디어의 노션 페이지 링크. 「점수 기준」 버튼은 새 100점 기준(돈이 되나 30 · 찾는 사람 20 · 만드는 품 20 · 지금 것과 맞음 15 · 위험 낮음 15)을 서랍으로 보여 주고 노션 기준 페이지로 이어 줌. 기준 원본은 노션 「운영 규칙」 아래 「아이디어 점수 기준 v1 · 12-20」, 화면 사본은 프로필 `notion.ideaRubric`. 노션 DB에 「점수 근거」 칸을 더했고, 서랍의 링크는 `https://www.notion.so/` + 32자 id만 엽니다.
- (2차) 같은 숫자를 두 번 보이지 않게: 운영 한눈에의 토큰 · PR · 결정 · 서비스 줄은 위 칸으로 올라가고 아래에는 「홍보 숫자」만. 왼쪽 에이전트 카드도 현황표를 읽었으면 그 상태·지금 하는 일을 따름(위 신호등과 같은 말).
- 데스크톱: 관리 한눈에는 화면 높이 32%까지, 가운데 위 칸(결정할 일 ~ 운영 한눈에)은 24%까지 쓰고 각자 안에서 스크롤해, 할 일 보드가 계속 보인다.
### Notes
- 1219-32 숫자 대조: v4.4 첫 화면은 결정할 일 5건 = 현황표 5건으로 맞았지만, 에이전트 카드가 작업 기록만 보고 여왕2 1219-28 · 올라마 1219-13을 "착수 전 · 대기중"으로 보여 현황표의 🔴 멈춤과 달랐다 → 이번 신호등이 현황표 상태를 그대로 쓴다.
- 1219-69 390px 첫 화면: 새 맨 위 칸 포함 넘침 0 · 누르는 요소 44px를 브라우저 검사(CI)로 확인한다.

## [command-center 4.4.0] - 2026-12-18
커맨드센터 개선(노션 1218-14): 「파트별 현황·계획과 커맨드센터 대시보드 설계 · 12-18」대로 결정할 일 수를 일 현황표와 맞추고, 파트 카드 7개와 향후 일정을 현황 맨 위에.
### Added
- 「결정할 일」(현황 맨 위): 노션 「일 현황표」의 「대표님이 할 것」 표를 순위 · 할 것 · 왜 필요한지로 한 줄씩, 옆에 표의 「확인 시각」. 누르면 서랍에서 읽기만(승인·보류 버튼 없음, 결정은 노션에서).
- 「파트별 현황」 카드 7개: 「파트별 현황·계획」 파트 표의 파트 이름 · 단계(대기 · 준비 · 진행 · 막힘 · 운영, 못 고르면 "단계 미정") · 대표 결정 표시 · 지금 어디까지. 하루 넘게 안 고친 카드는 "확인 필요". 누르면 서랍에서 다음 큰 단계 · 담당 · 대표 결정.
- 「향후 일정」: 「날짜별 큰 일정」 목록을 날짜순으로(지난 날은 숨기고 수만, 해 넘김 처리, 날짜 없는 줄은 뒤에), 「매일 반복」은 접어 둠.
- `scripts/build_board.py`: `read_decisions()` → `live.decisions`, `read_plan()` → `live.plan`. 표 읽기는 `tables_in()` · `pick_table()`로 묶어 `read_sheet()`와 같이 씀. 프로필 `notion.statusPageId` · `notion.planPageId`.
- 테스트: plan 순수 함수(현황표 줄 수 · 단계 · 대표 결정 수 · 일정 정렬·숨김), 빌더(현황표·계획 읽기 · 못 읽는 이유 · 가림), 브라우저 320 · 390 · 1280px(결정할 일 3 = KPI = 운영 한눈에, 카드 7 · 대표 결정 5, 가로 넘침 0, 누르는 요소 44px, 읽기 전용 서랍, 콘솔 오류 0, 390 화면 사진).
### Changed
- KPI 첫 칸: 현황표를 읽으면 「결정할 일」 = 현황표 줄 수(누르면 결정할 일 목록으로), 못 읽으면 예전 「내 확인 대기」 그대로. 운영 한눈에 ④도 같은 수.
- 데스크톱 가운데 위 칸(결정할 일 ~ 운영 한눈에)은 화면 높이 58%까지만 쓰고 그 안에서 스크롤해, 할 일 보드가 계속 보인다.
### Notes
- 노션 통합이 「일 현황표」 · 「파트별 현황·계획」에 연결돼 있어야 보인다. 연결은 노션 설정이라 이 코드로 하지 않는다.
- Wakit 레퍼런스는 화면 구조만 참고했고 코드·자산은 들여오지 않았다.

## [command-center 4.3.0] - 2026-12-17
지휘본부 완성·개편(노션 1217-37): 대표님이 보는 다섯 가지를 현황 한 화면에.
### Added
- 「운영 한눈에」(KPI 4칸 아래, 폰은 현황 탭 맨 위): ① 담당별 토큰 사용량 ② 홍보 숫자 ③ PR 검토 · 알림 ④ 대표님 결정 ⑤ 서비스 점검을 한 줄씩. 줄마다 상태 배지(정상 · 아끼기/검토 대기 · 이상 · 못 봄)와 요약, 누르면 서랍에서 자세히.
- ① 토큰 사용량: 노션 「토큰 점검표」의 담당별 쓴 % · 지난 시간 % · 판정 · 초기화 시각 · 확인 시각. "미확인"이거나 확인한 지 하루가 넘은 숫자는 "못 봄"(마지막 값은 서랍에만). 표를 못 읽으면 "못 봄"과 이유 1줄.
- ② 홍보 숫자: 노션 「홍보 기록」 표의 마지막 줄(날짜 · 채널 · 주제 · 반응 숫자). 주소 칸은 싣지 않는다. 수집은 꼬망 몫이고 여기서는 적힌 숫자만 보여 준다.
- `scripts/build_board.py`: `read_sheet()` — 노션 표를 머리줄 이름으로 읽어 `live.usage` · `live.promo`(`{ ok, rows, why }`). 셀도 이메일·전화·토큰 모양을 가린다. 프로필 `notion.usagePageId` · `notion.promoPageId`.
- 테스트: glance 순수 함수(못 봄 · 하루 넘음 · 초기화 시각 · PR/결정/서비스 줄), `read_sheet`(머리줄로 읽기 · 주소 칸 빼기 · 못 읽는 이유 · board.json에 들어감), 브라우저 390 · 1280px 5줄 표시 · 서랍 · 콘솔 오류 0 · 표가 없을 때 "못 봄".
### Notes
- 노션 통합이 「토큰 점검표」 · 「홍보 기록」에 연결돼 있어야 숫자가 보인다. 연결은 노션 설정이라 이 코드로 하지 않는다.
- 모바일 UI Wakit 레퍼런스는 라이선스 미확인이라 적용하지 않았다(기존 하단 4탭 셸 유지).

## [command-center 4.2.0] - 2026-12-17
지휘본부 1차 개편(노션 1217-6 · 1216-38): 지금 운영(쪼꼬 배정 → 담당 착수 → 완료 → 다른 담당 검토 → 머지)을 한눈에.
### Added
- 「번호별 일」(에이전트 현황 아래): 노션 작업 기록의 `[배정→이름]`·`[대기→이름]`·`[착수]`·`[완료]`·`[검토]`·`[머지]`·`[막힘]`·`[변경]`·`[취소]` 줄을 번호(예: `1217-6`)로 묶어 한 줄씩 보여 준다. 담당 · 단계(배정 · 작업 중 · 검토 기다림 · PASS/FAIL/화면 미확인 · 막힘) · PR · 본 커밋 · 시각. 머지·취소된 번호는 숨긴다.
- 정렬: 막힘·FAIL → 대표님 결정(`대표님 "머지해" 필요`) → 검토 → 작업 중 → 배정 → 대기. 위에 열린 수 · 막힘 · 대표님 결정 · 검토 수.
- 누르면 서랍에서 그 번호의 노션 줄 전체를 시간순으로 읽는다.
### Changed
- 에이전트 카드: 장부에 그 사람이 지금 하는 번호(작업 중·막힘)가 있으면 「1217-6 · 할 일」을 먼저 보여 준다. 없으면 예전처럼 최근 노션 줄.
- 노션 줄이 시간순이 아니어도(완료 줄을 중단·재개 줄 아래에 씀) 줄 안의 `MM-DD HH:MM`으로 순서를 정한다. `[변경]`으로 담당이 바뀌면 옛 담당의 `[막힘]`은 새 담당 단계에 섞지 않는다.
- 노션은 위 100줄까지 읽는다(`notion.items` 20 → 100, 서버·board.json 상한 50 → 100). 완료 줄이 배정 줄보다 아래에 있어서다.
- 팀 프로필: 여왕1 · 여왕2 추가, 꼬망(하루 2번 정리) · 쪼꼬(컨트롤타워 · 매시 50분) · 햄찌 · 수박이 · 올라마 역할 줄을 12-16 운영 기준으로 고침.

## [command-center 4.1.0] - 2026-12-15
v4.0 이후 비어 보이던 대시보드를 모던 대시보드 + 통합 채팅으로 채웠다(대표 지시 12-15 10:50).
### Changed
- 데스크톱(900px 이상) 3단: 좌 22% 에이전트 현황 · 중 45% KPI 4칸 + 할 일 보드 · 우 33% 통합 채팅. 단마다 따로 스크롤하고 페이지 전체는 스크롤하지 않는다.
- 폰(899px 이하) 하단 탭 4개(현황 · 할 일 · 채팅 · 설정), 탭을 바꾸면 그 단만 전체 화면. KPI는 2×2.
- KPI 4칸: 내 확인 대기 · 진행 중 작업(프로젝트 수) · 오늘 완료(완료 보고 + 오늘 머지) · 라이브 서비스(정상/전체, 이상이 있을 때만 빨간 배지). 앞의 셋은 누르면 할 일 보드의 같은 탭으로.
- 에이전트 현황: 프로필의 에이전트마다 이름 · 상태 배지(작업중/대기중/확인필요) · 지금 맡은 일 한 줄. 누르면 할 일 보드를 그 사람 일만으로 거르고, 다시 누르면 해제(인디고 테두리로 표시).
- 할 일 보드: 내 확인 대기 / 진행 중 / 완료 3단계 탭, 20줄 뒤 더 보기, 빈 상태는 사람 말로.
- 인앱 서랍: 항목을 누르면 상세·초안을 읽고, 아래 고정 버튼으로 승인(인디고) · 보류 · 지시 복사. 승인·보류는 「@담당 승인합니다 — 할 일」을 채팅 입력칸에 넣고 복사한다.
- 통합 채팅 피드: 노션 줄이 없으면 board.json 의 PR·머지·경고를 최근 순으로 보여 준다. 첫 화면은 스켈레톤이고 1초 안에 내용이나 빈 상태로 바뀐다(「불러오는 중」에서 멈추지 않음).
- 설정(운영 스위치 · 경고 · 프로필)은 상단 ⚙ 설정 창으로. 스위치는 켜짐 인디고 · 꺼짐 회색.
- 디자인: 배경 #FAFAFA · 카드 #FFFFFF · 경계 #E6E6E6 · 글자 #1A1D21/#6B7280 · 포인트 인디고 #4F46E5 하나, 상태색 초록/주황/빨강만. 카드 radius 12px · 여백 16px · 간격 12px · 그림자 한 단계, 배지는 알약형 11px, KPI 숫자 28px bold. 다크 모드와 그라데이션은 뺐다.
### Fixed
- 내 확인 대기가 0으로 뜨던 문제: 노션 `[확인]` 줄(대표 결정 줄)과 `[대표…]·[결정…]·[승인…]` 태그를 대표 확인 대기로 센다. 한 줄 안의 ①②③은 따로 결정할 일로 나눈다.
- 노션 줄의 쓴이를 태그 바로 뒤 이름으로 정하고(`[배정→이름]`의 받는이는 따로), `MM-DD` 날짜와 앞 이모지를 할 일 문장에서 뺀다.
### Notes
- 배포본(Pages)은 저장소 시크릿 `NOTION_TOKEN`이 없으면 노션 줄을 비워 둔다. 그때 확인 대기·에이전트 상태는 GitHub 데이터만으로 그린다.

## [command-center 4.0.0] - 2026-12-15
전면 UI/UX 개편(대표 직접지시 12-15, 축소 스펙). 홈에는 대표님이 보고 결정할 것만 남겼다.
### Changed
- 홈 = ① 핵심 요약(최대 5줄) ② 내가 할 일(결정 태그 줄·조치가 필요한 경고만, PR 검토처럼 팀이 처리하는 확인은 뺌) ③ 통합 채팅(멘션 칩 · 「@이름 할 일」 한 칸 입력 · /btw · /library · 대화 목록). 넓은 화면(`data-wide` 1024px 이상)은 3열, 폰은 위아래 1열.
- 탭 4개 → 2개(홈 · 알림·설정). 운영 스위치·경고 목록·설정은 알림·설정에 그대로.
- 색: 모노민트 민트색을 빼고 흰색·연회색·슬레이트 + 인디고 강조의 뉴트럴 팔레트(라이트·다크).
- 노션·외부 링크 대신 인앱 뷰어: 할 일·요약 줄을 누르면 본문을 이 화면 서랍에서 읽고 「@담당에게 지시」·「본문 복사」. 서랍은 화면 스크롤을 잠그지 않는다.
### Removed
- 프로젝트·작업 흐름 탭, 파티 카드(전투 중), 월 매출 게이지·수익화 단계, 숫자 더 보기·캐러셀, 퀘스트 보드, 넘기기·지시 작성기 패널, 홈의 GitHub·노션 링크, 서비스 목록. 순수 함수(board·orch·brief·talk·svc·ops)와 저장 키는 그대로 둬서 기존 데이터가 이어진다.

## [command-center 3.9.0] - 2026-12-15

### Added
- 🎛️ 운영 스위치 보드(⚙️ 알림·설정 맨 위): 저장소별 공개/비공개 상태와 Pages 켜짐/꺼짐을 보여 주고, GitHub 토큰을 연결하면 클릭으로 전환합니다.
  - 공개 전환은 2단 안전장치: 저장소 파일 목록에서 비밀처럼 보이는 파일 이름(.env·키·인증서·자격 증명·cache.json 등)을 먼저 검사해 하나라도 있으면 막고, 체크 3개 + 저장소 이름 직접 입력 뒤에만 실행합니다.
  - 비공개 전환·Pages 끄기도 경고와 이름 입력 확인 창을 거칩니다. Pages 켜기는 Actions 배포 저장소면 workflow, 아니면 기본 브랜치 루트로 켭니다.
  - 토큰은 페이지 메모리에만 두고(저장소·localStorage·서버 저장 없음, 새로고침하면 지워짐) api.github.com에만 보냅니다.
- 💳 유료/무료 모드 스위치: 라이브 서비스마다 `liveApps[].paid`를 켜고 끕니다(이 브라우저 프로필에 저장). 각 서비스 화면 반영은 유료 팩 주소가 연결된 뒤.
- `profile.ops.extraRepos`: 프로젝트 목록에는 없지만 스위치로 관리할 저장소(지휘본부 자신 등).

## [command-center 3.8.0] - 2026-12-14
모바일 스크롤 버그 수정 + 게임형 화면(대표 직접지시 12-14 20:42).
### Fixed
- 모바일에서 세로 스크롤이 막히거나 되돌아가던 문제. 원인 3가지를 고쳤다.
  1. 주소창이 숨거나 나타날 때마다 오는 `visualViewport` resize 에서, 포커스가 남아 있던 입력칸으로 화면을 되돌렸다(스크롤해도 제자리로 튕김). 이제 키보드처럼 높이가 120px 넘게 줄 때만, 그리고 입력칸이 안 보일 때만 맞춘다.
  2. `html,body{overflow-x:hidden}` 이 body 를 따로 스크롤 상자로 만들어 iOS·안드로이드에서 관성 스크롤·스크롤 위치가 어긋났다 → body 에만 둔다.
  3. body 의 `overscroll-behavior-y:none` 제거(당겨서 새로고침·끝에서 튕김 복구).
### Added
- 상단 게임 HUD(모든 탭): 월 매출 목표 게이지(`profile.goal` — 목표 1,000만 원, 이번 달 매출은 ⚙️ 설정에서 이 브라우저에만 입력, 비우면 「입력 전」), 수익화 5단계(출시 · 측정 · 광고 · 첫 매출 · 목표 — 서비스 점검의 응답·GA·광고 결과로 켜짐), 팀 가동률 · 라이브 서비스 · 내 턴 배지. 예전 숫자 줄은 「숫자 더 보기」로 접었다.
- 파티(오늘 할 일): 팀원마다 RPG 카드 — 상태(⚔️ 전투 중 · 💤 대기 · ☕ 휴식 · 🧱 막힘), 지금 퀘스트(노션 맨 위 줄), 토큰 잔여 바(`agents[].budget { left, total }` 가 있을 때만, 없으면 「미연결」). 누르면 상세 시트(퀘스트 · 역할 · 토큰 · 확인 대기 보기 · 한 줄 지시). 시트는 화면 스크롤을 잠그지 않는다.
- 퀘스트 보드: 「🔥 내 턴」(내 확인 대기) / 「⚔️ 진행 중」(작업 중 열 상위 6) 두 탭, 버튼 44px 이상.
### Changed
- 진행 요약 캐러셀은 「📈 진행 요약 숫자」로 접었다. 미니 오피스 → 파티 카드(가로 스크롤 줄 대신 2열 격자).

## [command-center 3.7.0] - 2026-12-14
통합 개편 1차 묶음(모듈1~5). 3.6.1(역할표)과 3.6.2(정적 호스트)를 함께 담는다.
### Added
- 모듈2 지시 작성기 (작업 흐름 탭 맨 위): 한 줄로 쓰면 담당 · 저장소 · 단계 · 완료기준 · 기한을 읽어 내고, 빠진 것만 최대 3개 묻는다. 노션 `[지시]` 한 줄과 Task v1 JSON을 함께 만들고, 보내기는 기존 작업 목록에 넣고 프롬프트를 복사한다.
- 모듈3 대화 보기 (보드 아래 접는 카드): 노션 기록을 사람별 말풍선으로 보여 준다. `/library` 모아보기, `/btw` 옆길 메모(브라우저에만 저장), `@이름` 자동완성, `@이름 할 일`은 지시 작성기로 넘긴다.
- 모듈4 `worker/`: Cloudflare Worker + D1 뼈대. `/api/load`·`/api/live`는 Actions 가 올린 스냅샷을 그대로 돌려주고, `/api/orders`는 Task v1 검사를 거쳐 저장한다. 쓰기는 `CC_WRITE_TOKEN`(24자 이상) 없이는 닫혀 있다. 가짜 D1 테스트 `tests/worker.test.mjs`를 CI 에 추가. 계정 · 토큰 · D1 적용 · 배포는 확인 뒤에 한다(`database_id`는 비워 둠).
- 페이지 `<meta name="cc-api">`: https Worker 주소가 들어가면 api/* 를 그 주소로 보낸다. 비어 있으면 지금처럼 동작하고, Worker 가 503(스냅샷 없음)이면 board.json 으로 넘어간다.
- 모듈5 운영 중 서비스 상태: board.json 을 만들 때 프로필의 서비스 주소마다 GET 1회로 응답 · 걸린 시간 · GA · 광고 태그를 확인해 `live.services`에 넣는다(최대 40개, 키 없음). 프로젝트 탭의 서비스 목록에 상태 점과 GA·광고 표시, 위에 요약 한 줄(응답 n/N · 응답 없음 · 확인 전 · GA · 광고 · 언제 확인).

## [command-center 3.6.2] - 2026-12-14
### Fixed
- On GitHub Pages and Cloudflare Pages hosts (`*.github.io`, `*.pages.dev`) the page now reads `board.json` first and only tries `api/load` when `board.json` is missing, so the live page no longer leaves an `api/load` 404 in the console (12-14 라이브 점검 P1). Local and server runs (`python3 app.py`) still ask `api/load` first. First step of the 통합 개편 (Cloudflare Workers/D1 comes later, after account setup).
## [command-center 3.6.1] - 2026-12-14
### Changed
- Team roles in `profile.json` follow the 12-14 08:47 team sheet: 🍫 쪼꼬 is the work distributor (매시 05분 배분, chip 「업무 배분」), and each member's role line carries their slot in the one-hour cycle — 꼬망 상단 25줄 정리 56~59분 · 쪼꼬 배분 05분 · 올라마 아카이브 이동 05분 · 소피1·2·3·수박이 착수·제작 15분 · 햄찌 QA·머지·수박이 큐 중계 40분. 꼬망 stays 비서·전달자 (no planning, development, merge or distribution). Data only; no code change.

## [command-center 3.6.0] - 2026-12-14
### Changed
- Four tabs, renamed and regrouped: ☀️ 오늘 할 일 (mini office, progress summary, my review queue, one-line @agent order), 📦 프로젝트 (projects + live services together), 📊 작업 흐름 (flow chart + board), 🔔 알림·설정 (alerts + settings). From 880px the tab bar is a fixed left sidebar (200px) so it never covers content; every tab keeps bottom room above the bar and the safe area.
- Plain Korean everywhere people read: 전체 프로젝트, 운영 중 서비스, 승인 대기, 자동 점검 (통과 · 진행 · 실패), 마지막 확인, 바로 반영 가능, 내 확인 대기, 열려 있는 작업, 확인 필요 (긴급 · 확인 필요 · 연결 끊김). The tab badge now equals the number of items in the 확인 필요 list, and the banner and 4th slide count the same list.
- Board: items that need the owner's decision are shown in the 「내 확인 대기」 column (`boardUiCol`, `boardView`, `boardTally` in the pure board block; `boardFilter` unchanged). PR states read 확인 기다리는 중 / 자동 점검 실패·진행·통과.
- Settings simplified to ① 기본 설정 ② 팀원 관리 ③ 프로젝트 관리 (with an edit button per project, add/edit forms folded away). profile.json editing, export and import moved into a folded 고급 설정 section. Default roles follow the latest team sheet (꼬망 = 비서·전달자).
### Added
- Mini office widget on 오늘 할 일 (~150px): one character per team member, working / resting / needs-check, counters; tapping a character opens their items in 내 확인 대기 or picks them for the one-line order.
- 작업 흐름 chart: stacked horizontal bars per project (대기 / 작업 중 / 내 확인 대기 / 완료) with a yellow sticky note on hover (tap toggles on phones) showing counts, why it is stuck, my review items and shortcuts.
- Projects for 30–50 repositories: automatic groups (조치 필요 and 작업 중 open, 정상 운영 folded), one-line rows (status light, name, field, waiting, owner, last change) with a card view toggle, search, field filter, favourites (`localStorage` `monomint.command.fav.v1`) and a sticky detail panel on wide screens.

## [command-center 3.5.3] - 2026-12-14
### Fixed
- `.github/workflows/pages.yml`: the 30-minute schedule moves from `*/30` (minutes 0 and 30) to minutes 7 and 37. After the 12-13 merge the `schedule` trigger produced zero runs in 7 hours (push and manual runs worked), and on-the-hour slots are the ones GitHub drops first under load. Still every 30 minutes.

## [command-center 3.5.2] - 2026-12-13
### Fixed
- `scripts/build_board.py`: when the Notion read fails, the Actions log now says why in one line (HTTP status only — 401 invalid token, 404 integration not connected to the page; no token or body printed). The first live deploy showed `노션 none 0줄` with no reason.

## [command-center 3.5.1] - 2026-12-13
### Added
- Moved to its own repository `Monomint-Lab/Monomint.CommandCenter` (folder layout kept: `command-center/`, `tests/`), so the board can be deployed with GitHub Pages without exposing the Global repository.
- Static mode for GitHub Pages: when the server API is missing (`api/load` fails), the page boots from `board.json` (`{ load, live }`) and keeps refreshing from it on the same 60-second timer. The server mode (`python3 app.py`) is unchanged.
- `scripts/build_board.py`: builds `board.json` by running the same `/api/load` and `/api/live` code once, with GitHub through `gh` (GraphQL, partial data kept when a private repository can't be read) and the Notion log through the Notion API with the `NOTION_TOKEN` Actions secret (no `notion` CLI). Emails, phone numbers and token-like strings are masked before anything is written, and the token is never printed. Read-only.
- `.github/workflows/pages.yml`: builds `board.json` and deploys the page on push to `main`, every 30 minutes and on manual runs; `board.json` is a build artifact only (not committed). Scheduled runs are skipped while the repository is private.
- `<meta name="robots" content="noindex, nofollow">` and a site `robots.txt` that disallows everything.
- Tests: `tests/build_board.py` (offline: masking, Notion request shape, board with/without token, Notion down, partial GraphQL), static checks for the static mode and the Pages workflow, and a browser check that boots from `board.json` with no server.

## [command-center 3.5.0] - 2026-12-13
### Added
- Shared web-AI + CLI task format v1: `command-center/schemas/task.v1.json` and `result.v1.json` (no extra keys; no secrets, emails or phones), checked the same way by `command-center/orchestration.py` (server) and the `/* orch:start */ … /* orch:end */` block in the page.
- Agent channels: `profile.agents[].channel = { kind: "web" | "cli" | "bot", url? }`, edited on the settings screen; a web channel needs an https address and no AI service is named in code.
- Board panels "＋ 일 넘기기" and "결과 붙여넣기". Hand-off copies the task as a prompt and opens the agent's web AI in a new tab (web), or copies the Task JSON with the `bridge/inbox/<id>.task.json` name (cli/bot), or copies the plain instruction (no channel); nothing is typed or sent for the user. The task waits in 진행중 until a result arrives.
- Paste-back accepts a Result JSON (fenced or with prose around it) or a `[완료]`/`[검수]`/`[막힘] 이름 · YYYY-MM-DD HH:MM · repo — summary` line, links it to the task by `task t-…` (or the agent's only open task), moves the card to 완료 / PR 검수 / 대기 and offers a one-line Notion draft to copy. Tasks and pasted results live only in this browser (`localStorage` `monomint.command.orch.v1`, 50 each).
- Local bridge spec `command-center/bridge/README.md`: `inbox/` / `outbox/` / `done/` file queue, atomic rename, 64 KB limit, latest result per task, executor duties, and the browser-extension design (copy only). `/api/live` adds `results` (latest 50 valid results from `bridge/outbox/`, read-only) and `bridge` (`state`, `read`, `skipped`); `BRIDGE_DIR` sets the folder. Queue files are git-ignored.
- Tests: `tests/command_center_orchestration.py` (11 tests: task/result rules, leaks, outbox reading, schema files match the code; added to CI); static checks run the page's orch block in `vm`; browser checks hand a task to a web AI, paste the answer back, refuse an email, and keep both after a reload at 390 and 1280 px.

## [command-center 3.4.0] - 2026-12-13
### Added
- 📋 Board screen (new tab between home and work): everything in flight in four columns — 대기 · 진행중 · PR 검수 · 완료 — built only from data the page already has (Notion log lines, open PRs with draft/conflict/CI state, merges today, P0 alerts); no new API calls. Wait-tag lines and P0 alerts wait, `[착수]`/`[진행]` lines and draft, conflicting, failing or running PRs are in progress, green PRs wait for review, `[완료]` lines from the last 24 h and today's merges are done; duplicate Notion lines are shown once.
- Easy Korean card titles: tags, names, dates, arrows and links are stripped and the conventional-commit prefix dropped; branch and PR number move to a grey second line. Cards link out only to `https://github.com/…`.
- Filters 전체 · 내 확인 · 진행중 · 완료 (pinned above the tab bar on phones, 44 px) and project chips drawn from the profile's repos; both are kept in `sessionStorage` (`cc.board`). Columns stack on narrow screens and become a 4-column board at 1024 px with `data-wide`.
- Home card 「지금 {decisionLabel} 확인 필요」 on top of the summary: counts only decision-tag lines (`notion.waitTags[0]`) and P0 alerts; one tap opens the board on 내 확인. With nothing to check it shrinks to "지금 확인할 것 없음".
- Profile: `notion.decisionLabel` (MonoMint default "대표님", editable on the settings screen); the default profile reads 20 Notion lines for the board.
- Tests: the board block is extracted and run in `vm` on sample data (column totals, mine count, easy titles, filters, dedupe, 24 h cut-off); board markup checks; browser checks for the board screen at 320/390/1280 px, the now-card tap and filter persistence.
### Changed
- The tab bar has four tabs (관제홈 · 보드 · 작업실 · 팀·설정); "작업실·PR" is now "작업실". Info line shows `v3.4.0`.

## [command-center 3.3.0] - 2026-12-13
### Added
- `command-center/profile.json` (`schemaVersion: 1`) — the org, its repos, agents, Notion log page and tags, links, live apps, alert thresholds and brand now live in one file. The default file is MonoMint's; another org swaps this file and the board shows its own name, repos and team with no code change. `PROFILE_FILE` can point elsewhere.
- Settings on the ⚙️ screen: org, brand (name, 2-letter mark, accent), language, time zone, GitHub owner, Notion page and tags, alert thresholds; add/remove repos; add/edit/remove agents. Edits are kept in this browser only (`localStorage` `monomint.command.profile.v1`); export downloads `profile.json` (refused if anything looks like a token, key, email or phone), import shows a preview (repos N · agents N) before it applies, an invalid file is refused with one line and the current profile stays, undo restores the previous profile once, and "배포 프로필로" drops the local copy.
- Pluggable agents: one more entry in `agents[]` adds its mention chip and send links, home crew row, team card (live status summed over its repos, Notion mentions), repo owner chips, alert prompt target and a row in the new "순환 구조" list (agent → queue → repos → report → control tower).
- Missing keys are filled from defaults with the line "일부 설정이 기본값입니다"; unknown keys are kept. The accent is applied only at 4.5:1 contrast; times follow the profile's time zone. UI strings sit in a `ko`/`en` table (Korean complete).
- Tests: profile schema, no secrets in the profile or export path, no org names outside the default profile (grep), settings markup, agents drawn from `agents[]`; two whitelabel rule tests; browser checks for add → reload → export → bad import → re-import → Acme profile → undo → reset at 390 and 1280 px.
### Changed
- `index.html`, `app.py` and `alerts.py` hold no MonoMint, repo or teammate names: the page draws its chips, crew, repo cards, team, links and live apps from the profile; the server builds repo lists, owners and alert settings (control tower, decision tag, log name, bot logins) from it.
- `/api/load` returns the normalized `profile`, `profile_filled` and `profile_error` (old fields kept for compatibility). The page falls back to `/api/load` when no `initialData` is injected.
- `UPGRADE_SPEC.md` §8 adds the 09:02–09:12 requirements: the work board and easy UX (PR D), the control-tower loop, Play Store packaging (design only), pluggable agents, and the shared web-AI + CLI orchestration format (PR E).
- Info line shows `v3.3.0`.

## [command-center 3.2.0] - 2026-12-13
### Added
- `command-center/alerts.py` — one rules module (standard library only) that turns the `/api/live` data into an `alerts` list with no extra API calls. P0: failed CI (`FAILURE`/`ERROR`/`TIMED_OUT`), failed CI on an automation commit (`chore(inbox)`, auto-merge, `woong0327-debug`, `[bot]`), two or more failed commits on the same repo/branch within 24 h. P1: conflicting PR, PR open over 24 h with green CI, Notion `[Carpe.diem확인필요]`/`[꼬망확인필요]` lines older than 48 h. P2: PR behind main for 12 h+, no merge for 24 h+, and "관측 불가" (gh or Notion failure, cache over 30 min, cached repos) shown as degraded, never as an anomaly.
- Every alert carries evidence (repo, branch, 7-char SHA, PR, CI run link, detection time in KST), a one-line `prompt: @agent [repo] …` recovery instruction addressed to the repo's owner, and a `[Carpe.diem확인필요] YYYY-MM-DD HH:MM · repo · reason` Notion draft line. Nothing is run, merged, re-run or filed.
- 30-minute cooldown per (repo, branch, signal), kept in `cache.json` as `alerts_state`; a re-detection inside the window only raises the item's count.
- Board: red/amber/grey banner with a "보기" button, a number badge on the ⚙️ tab (P0/P1 only), the fourth carousel slide, and an "이상 탐지" list on the ⚙️ screen with 지시문 복사 · 노션 1줄 복사 · 24시간 미루기 · 무시 (44 px taps). Ignore and snooze live only in `localStorage` (`monomint.command.alerts.v1`); an ignored item comes back when it is re-detected with new evidence; a button restores hidden items.
- `tests/command_center_alerts.py` — 19 rule tests (signals, grades, prompt format, repeat window, cooldown, PR rules, Notion tags, degraded handling, output shape, bad input); added to CI.
### Changed
- `app.py` asks GraphQL for the commit SHA and author, the CI run link, PR `mergeable`/`mergeStateStatus` and the PR head commit's CI, and falls back to the v3.0 query when the extended one fails; the REST fallback also returns the SHA, author and run link. `/api/live` adds `alerts` and `alerts_summary`.
- The board refreshes every 60 s while visible (was 120 s); the info line shows `v3.2.0`.

## [command-center 3.1.0] - 2026-12-13
### Added
- Wide layout with a real meaning for `data-wide` (the Pickle in-app renderer giving a wide canvas): at 1024 px and up, `data-wide` pages get a 1180 px board with two columns — home splits into summary/carousel/composer | team/Notion log, and the work screen shows the repo list beside a sticky PR detail panel (pick a repo by click or Enter; filters move the pick to a shown repo). Without `data-wide` the board stays one column, 980 px at most. 880 px and below are unchanged.
- Room for a fourth carousel slide (alerts) and a fourth dot, both hidden until the anomaly checks fill them; the carousel counts only shown slides.
- `tests/command-center.test.js` — static checks (head tags, themes, breakpoints, `100dvh`, `data-wide` rules, layout markup, reduced motion, focus ring, clamped text, no external assets or trackers, textContent only, read-only routes, optional seed import, no secrets, not on the public site, versions, CI steps).
- `tests/command-center.browser.js` — Playwright checks at 320 · 390 · 640 (1280 at 200% zoom) · 768 · 1024 · 1280 · 1600 px, light and dark, all three screens, on sample data: no horizontal scroll, tap targets ≥ 44 px, no console errors, wide vs plain layout, PR detail selection, reduced motion, keyboard reach and focus ring, focused input kept in view. Screenshots are uploaded as a CI artifact, never committed.
### Changed
- `100dvh` minimum height and no pull-to-refresh bounce; every pulse, spinner and transition stops under reduced motion; a 2 px mint focus ring on buttons, links, inputs, summaries and focusable cards.
- The focused text field is scrolled into view when the on-screen keyboard opens (`visualViewport` resize).
- Info line shows `v3.1.0`.

## [command-center 3.0.0] - 2026-12-13
### Added
- `command-center/` — internal ops dashboard (MonoMint 지휘본부), carried over from the Pickle mini-app: `index.html` (single-file UI, `<html data-wide>`, light/dark, bottom tab bar) and `app.py` (read-only Flask API: `/api/load`, `/api/live`, `/api/health`, plus `GET /` for local preview). It reads the `Monomint-Lab` repositories through the `gh` CLI with a 6-second budget and falls back to `cache.json`, and reads the last 10 Notion `뮤즈 작업 기록` blocks through the `notion` CLI. No tokens, keys or user data; no merge, push or rerun.
- `command-center/README.md` — what it is (internal, never listed on the public site), how to run it (`pip install flask`, `python3 app.py` → `http://127.0.0.1:8123/`), and the public-switch exposure warning.
- `command-center/UPGRADE_SPEC.md` — v3 upgrade brief for 소피2: (1) pixel-safe layout on mobile / PC / Pickle in-app at 320·390·1280 px in light and dark, with a concrete meaning for `data-wide`; (2) autonomous anomaly detection (broken bot commit, failed CI, conflicting or stalled PR, overdue backlog) with warning badges and a one-click `prompt:` recovery line plus copy buttons, still read-only; (3) a multi-tenant profile (`profile.json`, settings add/edit, JSON import/export, whitelabel branding) that turns the board into a sellable template without a server. The spec also asks for a `tests/command-center.test.js` static check in the first upgrade PR.
### Changed
- `seed_data.py` is no longer shipped; `app.py` treats it as an optional dev snapshot and starts from an empty skeleton (first `/api/live` fills it) when missing.
- `GET /` serves `index.html` from the same origin so the board can be previewed locally; the mini-app runtime still serves the page itself and proxies only `/api`.
- `.gitignore` ignores `command-center/cache.json`, `.tmp` files and `__pycache__/`; `robots.txt` disallows `/command-center/`.
### Notes
- Public tools are untouched — versions stay 0.8.0, and `command-center/` is not linked from the home page, the sitemap or GA4/AdSense.
