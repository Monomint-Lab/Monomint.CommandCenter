# command-center — MonoMint 지휘본부 (내부 전용)

9개 저장소 · 8인 AI 팀 · 라이브 12종 · 노션 `뮤즈 작업 기록`을 한 화면에서 보는 **내부 관제 미니앱**입니다.
`apps/` 아래의 미국·글로벌 사용자용 영어 도구와 성격이 다릅니다 — **공개 제품이 아니므로** 루트 `index.html` 카드,
`sitemap.xml`, 브라우저 QA 페이지 목록, GA4/AdSense에 넣지 않습니다.

- 버전: **v4.10.0** (배정상황판 연동 — 노션 「[풀 1] 배정상황판」(운영 규칙 V3.1)을 판을 만들 때 읽어(`read_assign_board`, `live.assign`) 에이전트 현황 아래 「배정상황판」 목록(담당 · 저장소 · 상태 · 기준 시각 · 멈춤 장치)으로 보여 주고, 에이전트 카드도 이 표를 먼저 따름. 못 읽으면 「못 봄」. v4.9.2 후속 개선 3가지 — ① 담당별 최신 기록 시각: 「뮤즈 작업 기록」 상단 200줄 전체를 보고, 거기 없는 담당은 「보관함 (지난 기록)」의 이름별 최신 줄 시각 · 담당이 맡은 저장소(프로필 `github.activityRepos`, 여왕2의 `Monomint.CommandCenter` 포함)의 GitHub 최신 커밋·PR·리뷰 시각을 보조 소스로 반영해 `기록 시각 없음` 해소(`refresh_stale_live`, `_github_activity`, `read_archive`, `fetch_activity_repos`). ② 파트별 진행표(`live.plan.parts`)의 `라이브 12종`·`v4.3.0` 같은 옛 정적 숫자를 판을 만들 때마다 실제 서비스 수(`라이브 43종`)와 `index.html` `ccVersion`(v4.9.2)으로 치환(`refresh_plan_live`, 원문은 `raw`). ③ 하단 「라이브 서비스」 KPI 4칸도 서비스 바로가기(`live.directory`)와 같은 수(`43/43`)로 셈(`svcDirSummary`) — 상단 서비스 칸 · 서랍과 같은 분모). v4.9.1 실시간 관리(대표님 12-20 "실시간관리방안 짜서 실행시켜") — ① 「일 현황표」 확인 시각이 80분 넘게 그대로면(화면 `cmdFresh` 와 같은 기준) 판을 만들 때 담당 상태 · 지금 하는 일 · 막힌 일 · 결정할 일 · 오늘 한눈에를 최신 소스(「뮤즈 작업 기록」 최신 줄 + 상단 100줄 밖으로 밀려난 `[막힘]` 줄, 「수박이·올라마 상황 (자동)」, GitHub 최신 커밋·머지 시각, 「보관함 (지난 기록)」의 `[취소/정리]` 닫힌 번호와 `대표님 결정 필요`)로 다시 채움(`live.status.refreshed`, `live.archive`). ② `.github/workflows/pages.yml` 예약이 15분마다(`*/15 * * * *`)로, 화면은 열려 있을 때 5분마다 `board.json?t=…`(cache: no-store)를 다시 읽고 상단에 「갱신 HH:MM KST」와 「지금 새로고침」 단추. ③ 할 일 보드에서 `[배정→]`·`[대기→]`·`[지시→]` 줄은 글쓴이가 아니라 받는이(→)가 담당으로 섬(1220-71 수박이 작업이 쪼꼬로 보이던 것). ④ 「작업 끝 토큰 점검」은 `[완료]` 줄 꼬리만 읽어 배정·지시문 속 「토큰 사용량」 문구를 잘못 읽지 않음, `못 봄(보통)` 꼬리도 알아봄. ⑤ 모바일에서 「관리 한눈에」 제목이 세로로 꺾이던 것(제목 줄바꿈 없음). v4.9.0 색감 고도화 — 푸른 회색 바탕 · 흰 카드 · 진한 남색 머리줄 · 칸마다 제목 색 · 상태별 옅은 바탕색, 기기 설정을 따르는 다크 모드. 에이전트 현황은 한 사람 한 줄(이름 · 지금 하는 일 · 상태, 확인필요 → 작업중 → 대기중, 대기중은 작게), 소피1·2·3을 소피 한 명으로. 서비스 바로가기에서 주소가 없는 서비스는 「준비 중」 묶음으로 따로, 노션엔 라이브인데 주소 칸이 비면 확인 표시. 업무번호는 화면에서 숨기고 업무 내용만, 결정할 일 서랍은 「지시 복사」 하나, 서비스 칸은 서비스 바로가기와 같은 수. 노션 「커맨드센터 문구 규칙 v1」 + 판 만들 때 문구 정리층(문장 속 일 번호 · 이스케이프 · 창고 코드 걷기, 원문은 raw) + 「형식 확인 필요 N」. v4.7.0 비밀번호 창 잠금(HTTP Basic Auth) — Cloudflare Pages `functions/_middleware.js`가 정적 판과 `/api/*` 전체를 막고, 환경변수 `BOARD_PASSWORD`가 비어 있으면 503으로 닫힘 유지(fail-closed), 선택 `BASIC_AUTH_USER`로 아이디 고정. v4.6.1 허브 목록 파일을 모양에 덜 기대어 읽음 — 안쪽 배열·칸 이름 일부만 맞아도 찾고, 못 찾으면 판 만들기 로그에 칸 이름만 남김. v4.6.0 서비스 바로가기를 메인 단·폰 「서비스」 탭으로, 수박이 상황(노션 자동 페이지)을 판에, 판은 10분마다 · 수박이가 점검 뒤 바로 부를 수 있음, 결정할 일 승인·보류 → 작은 서버 → 노션 「✅ 대표님 결정함」(서버가 꺼져 있으면 복사), 통합 채팅·설정 「확인 필요」 목록 뺌. v4.5.0 관리 한눈에 — 맨 위(폰은 현황 탭 첫 칸, 넓은 화면은 3단 위 한 줄)에 ① 전체 상태 1줄(노션 「일 현황표」 「오늘 한눈에」, 판이 1시간 넘게 그대로면 "판 멈춤"이 먼저) ② 관리 숫자 8칸 — 결정할 일(N시간째 기다림) · 막힌 일 · 멈춤·지연 담당 · 서비스 · 오늘 끝남 · 열린 PR · 토큰 여유 · 다음 마감 D-day, 맨 위 줄 옆에 지난번 본 뒤 새 기록 수 ③ 담당 신호등(「담당별 상태」 🟢🟡🔴⚪ + 작업 기록상 배정·착수 뒤 2시간 넘게 결과 없는 번호와 시간, 멈춤부터). 누르면 서랍에서 읽기·재촉 1줄 복사만. 현황표를 못 읽으면 숫자는 "–", 신호등은 작업 기록 기준. 정적 판은 board.json 한 번으로 그린다(1219-70). v4.4.0 결정할 일 · 파트 카드 7개 · 향후 일정 — 현황 맨 위에 노션 「일 현황표」의 「대표님이 할 것」(결정할 일 칸·KPI·운영 한눈에 ④가 모두 이 표의 줄 수), 「파트별 현황·계획」의 파트 7개 카드(단계 · 대표 결정 표시 · 지금 어디까지, 누르면 서랍에서 읽기만)와 향후 일정(지난 날 숨김, 날짜순, 매일 반복은 접기). 화면은 거울이라 배정·머지·결정은 노션 원본에서. v4.3.0 운영 한눈에 — KPI 아래 5줄: ① 담당별 토큰 사용량(노션 「토큰 점검표」: 쓴 % · 판정 · 초기화 시각 · 확인 시각, 못 읽었거나 하루 넘은 값은 "못 봄") ② 홍보 숫자(노션 「홍보 기록」 마지막 줄, 수집은 꼬망 몫) ③ PR 검토·알림(열린 PR · 충돌·실패 · 검토 기다림 · 경고) ④ 대표님 결정(내 확인 대기 + 머지 결정 번호) ⑤ 서비스 점검(응답 · 확인 시각). 줄을 누르면 서랍에서 자세히. 폰은 현황 탭 맨 위. v4.2.0 번호별 일 장부 — 노션 `[배정→이름]·[착수]·[완료]·[검토]·[머지]·[막힘]·[변경]·[취소]` 줄을 번호(예: 1217-6)로 묶어 에이전트 현황 아래 「번호별 일」에 담당 · 단계 · PR · 본 커밋 · 대표님 결정 필요를 한 줄씩 보여 주고, 에이전트 카드는 지금 하는 번호를 먼저 보여 줌. 노션은 위 100줄까지 읽음. v4.1.0 모던 대시보드 + 통합 채팅 — 데스크톱 3단(에이전트 현황 22% · KPI 4칸+할 일 보드 45% · 통합 채팅 33%, 단마다 따로 스크롤), 폰은 하단 4탭(현황 · 할 일 · 채팅 · 설정), 할 일 상세는 인앱 서랍에서 승인·보류·지시 복사, 노션 `[확인]` 결정 줄을 내 확인 대기로 셈. v4.0.0 홈을 핵심 요약 · 내가 할 일 · 통합 채팅 3블록만 남긴 전면 개편, 탭 2개(홈 · 알림·설정), 뉴트럴 색, 인앱 뷰어. v3.9.0 🎛️ 운영 스위치 보드 — 저장소 공개·비공개, Pages 켜기·끄기, 유료·무료 모드. v3.8.0 모바일 스크롤 수정 + 게임 HUD · 파티 카드 · 퀘스트 보드. v3.7.0 통합 개편 모듈1~5 — 정적 호스트 board.json 우선, 지시 작성기, 대화 보기, Cloudflare Worker·D1 뼈대(연결은 계정 준비 뒤), 운영 중 서비스 상태. v3.6.1 역할표·1시간 순환표. 4개 탭 재편 — 오늘 할 일 · 프로젝트 · 작업 흐름 · 알림·설정, 데스크톱 왼쪽 사이드바, 쉬운 한국어. v3.5.3 Pages 예약 실행 7·37분으로 이동. v3.5.2 board.json 노션 실패 원인 로그. 전용 저장소 이관 + GitHub Pages 정적 판(`board.json`). v3 업그레이드 5단계 — 웹 AI + CLI 공용 오케스트레이션. 4단계 v3.4.0 종합 관리 보드, 3단계 v3.3.0 판매용 프로필, 2단계 v3.2.0 이상 탐지, 1단계 v3.1.0 반응형). 업그레이드 요구사항은 [`UPGRADE_SPEC.md`](UPGRADE_SPEC.md).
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
- 서버 없이 보는 판: `.github/workflows/pages.yml`이 `main` 푸시 · 예약(15분 간격 `*/15 * * * *` 변경은 workflows 권한 패치 적용 뒤) · 수동 실행 때
  `scripts/build_board.py`로 `board.json`(`{ load, live }`)을 만들고 `index.html`·`profile.json`·`schemas/`와 함께
  Pages에 올립니다. `board.json`은 배포 산출물에만 있고 **커밋하지 않습니다**.
- 화면은 `api/load`가 없으면 `board.json`의 `load`로 시작하고, 이후 5분마다 `board.json?t=…`(cache: no-store)의 `live`를 다시 읽습니다
  (`/* static:start */ … /* static:end */`). 상단에 마지막으로 다시 읽은 시각(KST)과 「지금 새로고침」 버튼이 있습니다. 서버(`python3 app.py`)로 띄우면 지금처럼 API를 씁니다(알림 갱신 60초).
- GitHub: Actions의 `GITHUB_TOKEN`(`GH_TOKEN`)으로 `gh` GraphQL을 부릅니다. 공개 저장소만 보이고, 비공개 저장소는
  "관측 불가" 칸으로 남습니다(비공개 저장소 내용을 공개 페이지에 싣지 않음).
- 운영 한눈에 ①②: 같은 시크릿으로 프로필 `notion.usagePageId`(「토큰 점검표」)·`notion.promoPageId`(「홍보 기록」)의 표를
  머리줄 이름으로 읽어 `live.usage`·`live.promo`(`{ ok, rows, why }`)에 넣습니다. 홍보 표의 주소 칸은 싣지 않습니다.
  노션 통합이 두 페이지에 연결되지 않았거나 표 머리줄이 바뀌면 화면에 "못 봄"과 이유 1줄만 보이고 숫자를 짐작하지 않습니다.
  서버 판(`python3 app.py`)은 이 두 표를 읽지 않아 늘 "못 봄"입니다.
- 관리 한눈에(v4.5): 같은 「일 현황표」를 한 번 읽어 「대표님이 할 것」과 함께 '오늘 한눈에' 3줄(전체 상태 · 대표님이 할 것 · 막힌 일), 「담당별 상태」 표(담당 · 상태 · 지금 하는 일 · 마지막 기록), 「지금 하는 일」 표(번호 · 일 · 담당 · 상태 · 다음 할 사람 · 바뀐 시각, 60줄까지)를 `live.status`(`{ ok, why, checked, glance, agents, work }`)에 넣고, 판 만든 시각을 `live.generated_at`에도 싣습니다. 마감 D-day는 프로필 `milestones`(`[{ date, label, src }]`, 노션 「담당별 지시문 (원본)」의 날짜 규칙)에서 지난 날을 빼고 가까운 순. 멈춘 담당은 현황표 상태와 작업 기록 번호 장부(배정 뒤 [착수] 없음 · [착수] 뒤 결과 없음이 2시간 넘음)를 같이 보고, 둘이 다르면 현황표를 그대로 두고 "확인 필요"만 붙입니다.
- 실시간 관리(v4.9.1): 「일 현황표」 확인 시각이 80분 넘게 그대로면 판을 만들 때 `refresh_stale_live` 가 최신 소스로 다시 채웁니다 — 담당 상태·마지막 기록 = 「뮤즈 작업 기록」 최신 줄(쓴이는 첫 칸에서만 찾음)·「수박이·올라마 상황 (자동)」·GitHub 최신 커밋·머지 시각, 막힌 일·지금 하는 일 = 번호 장부(`log_jobs`, 상단 100줄 + 그 밖으로 밀려난 `[막힘]` 줄까지 `notion_blocks` 페이지 넘김), 결정할 일 = 현황표 줄 중 최신 기록의 「결정 N 반영」으로 정해진 것을 빼고 「보관함 (지난 기록)」(`notion.archivePageId`)의 `대표님 결정 필요`를 더함. 지어낸 숫자 없음, 어느 소스인지 `live.status.refreshed` 에 남기고 화면은 「현황표 N시간 전 갱신(늦음 · 작업 기록·자동 점검·GitHub로 최신 반영)」으로 표시. 80분 안이면 현황표 그대로(거울).
- 배정상황판(v4.10.0): 프로필 `notion.assignPageId`(「[풀 1] 배정상황판」)를 `read_assign_board` 가 읽어 `live.assign = { ok, why, checked, rows:[{ who, note, no, repo, state, timeout, at }], guard:[{ text, at }] }` 로 싣습니다. 표는 머리줄 앞글자(담당 · 현재 배정 · 상태 · 저장소 · 타임아웃)로 찾고, `기준:` 줄은 `checked`, 「멈춤 장치」 제목 아래 목록은 `guard`. 화면은 `cmdAssign` 으로 상태 칸 첫 마디를 배지로 바꿔(막힘·확인 필요 → 확인필요, 착수·진행 → 작업중, 완료 → 대기중) 「배정상황판」 목록과 에이전트 카드에 씁니다(카드는 일 현황표보다 이 표가 먼저). 노션 통합이 그 페이지에 연결되지 않았으면 `ok=False` · 「못 봄」.
- 완료 보관소(v4.9.3): 판을 만들 때 프로필 `notion.vaultPageId`(「[풀 3] 완료 보관소」) 아래 제목이 「작업 기록 이동분」·「뮤즈 작업 기록 보관」으로 시작하는 하위 페이지(최근 6개, 각 200블록)를 읽어 `[완료]`·`[머지]`·`[취소]` 줄의 번호를 `live.archive.closed`에 더하고(화면 번호 장부도 같은 칸), 그 줄들을 「결정 N 반영」 찾기에도 넘긴다. 「보관함 (지난 기록)」 완료 요약 줄의 「이름 번호(…)」도 끝난 번호(`archive.done`), `→ 1220-78` 같은 후속 번호는 빼고 [취소] 줄은 앞쪽 번호 묶음만. 읽은 양은 `live.vault`(`ok · done 수 · lines 수`).
- 후속 개선(v4.9.2): ① 담당별 마지막 기록 시각은 「뮤즈 작업 기록」 상단 200줄(`LOG_DEEP`) 전체에서 찾고(`_acts_by_agent`), 거기 그 담당 기록이 없으면 「보관함 (지난 기록)」에서 그 이름이 나온 가장 늦은 줄의 고친 시각(`live.archive.owners`)과 담당이 맡은 저장소의 GitHub 최신 커밋·PR·리뷰 시각(`profile.github.activityRepos` → `fetch_activity_repos` · `parse_activity_repo`, `_github_activity` 가 커밋·머지·PR `created_at`/`updated_at`·`reviewed_at` 를 봄)을 보조 소스로 더합니다. 번호 장부(`deep`)는 전처럼 상단 100줄 + `[막힘]` 줄. ② `refresh_plan_live` 가 판을 만들 때마다 `live.plan.parts` 의 `라이브 N종` 을 서비스 바로가기(`live.directory`)의 주소 있는 서비스 수로, `vN.N.N` 버전을 `command-center/index.html` 의 `ccVersion` 으로 바꿉니다(원문은 `p.raw`; 값을 모르면 그대로). ③ `svcDirSummary` 가 `live.directory` 로 서비스 요약(주소 있는 서비스 = 분모, 주소 없는 줄 = 준비 중)을 만들어 하단 「라이브 서비스」 KPI 4칸과 「관리 한눈에」 서비스 칸 · 서랍이 같은 수를 씁니다; `live.directory` 를 못 읽었을 때만 프로필 `liveApps` 요약(`svcSummary`)으로 돌아갑니다.
- 아이디어 뱅크(v4.5 3차): 프로필 `notion.ideasDbId`의 노션 DB를 조회해 `live.ideas`(`{ ok, why, rows:[{ id, title, state, prio, score, basis, at }] }`, 지운 줄 제외, 이메일·전화·토큰 가림)에 넣습니다. 화면은 후보 · 보류를 「수익성 점수」 높은 순으로, 점수 기준은 프로필 `notion.ideaRubric`(원본: 노션 「아이디어 점수 기준 v1 · 12-20」, `notion.ideaRubricPageId`). 통합이 DB에 연결되지 않았으면 "못 봄 · 아이디어 뱅크를 못 읽음(통합 연결 확인 필요)".
- 서비스 찾기(v4.5 4차): `live.directory`(`{ ok, why, rows:[{ name, type, repo, url, version, guide, state, model, owner, src, live }], sources:{ catalog, notion }, checked_at }`). 원본은 루트 허브 공개 목록 파일(프로필 `directory.catalogUrl`, 판을 만들 때만 읽음) · 노션 「📦 서비스 현황」(`notion.servicesDbId`) · 프로필 `liveApps`, 주소가 같으면 한 줄. 응답 확인은 판 만들 때 주소마다 GET 1회(최대 80개). 종류는 목록에 적힌 말이 먼저, 없으면 저장소로 짐작(Web-Arcade·MintDungeon 게임, ClipBrief·ReviewReply·StudyQuest 앱).
- 수박이(v4.6): 프로필 `notion.subakPageId`(「수박이·올라마 상황 (자동)」, 맥미니가 매시 10·40분 고침) → `live.subak`(`{ ok, why, checked, agents:[{who,state,last}], round, last, broken }`).
- 결정 반영(v4.6): 프로필 `notion.decideDbId`(「✅ 대표님 결정함」) → `live.decided`(`{ ok, rows:[{ title, kind:ok|hold, at, done }] }`). 쓰기는 Worker `POST /api/decide`(`Authorization: Bearer <CC_DECIDE_TOKEN>`, 본문 `{ kind, title, from }`) → 노션 `pages` 생성 한 번. Worker 시크릿 `CC_DECIDE_TOKEN` · `NOTION_TOKEN`, 변수 `NOTION_DECIDE_DB`. 화면 meta `cc-api`에 Worker 주소가 있어야 켜짐.
- 비공개 운영(v4.6): Pages 워크플로가 시크릿 `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID`를 보면 `_site`를 Cloudflare Pages 프로젝트 `monomint-command-center`에 `wrangler pages deploy`로 올리고(저장소 루트 `functions/`가 `/api/*`), 공개 GitHub Pages는 "이동했어요" 한 장만. Cloudflare 쪽 설정(저장소 밖): Zero Trust → Access 앱(그 pages.dev 주소, 허용 이메일 1개, 1회용 코드) · Pages 환경변수 `ACCESS_TEAM`(팀 이름) · `ACCESS_AUD`(앱 Audience 태그) · 선택 `ACCESS_EMAILS` · 시크릿 `NOTION_TOKEN`(결정함에 연결된 노션 통합). 화면은 같은 주소의 `api/health`가 `decide && access`면 승인·보류를 `api/decide`로 바로 보낸다.
- 비밀번호 창 잠금(v4.7): `functions/_middleware.js`가 모든 요청(정적 판 · `/api/*`)을 HTTP Basic Auth(`WWW-Authenticate: Basic realm="MonoMint CommandCenter", charset="UTF-8"`) 뒤에 둡니다. Pages 환경변수 `BOARD_PASSWORD`(필수) · `BASIC_AUTH_USER`(선택, 없으면 아이디 무관하게 비밀번호만 확인)를 씁니다. `BOARD_PASSWORD`가 없거나 비면 통과시키지 않고 503("비밀번호가 아직 설정되지 않았습니다"); 비밀번호는 길이+XOR 상수 시간 비교, 응답에는 `Cache-Control: no-store` · `X-Robots-Tag: noindex, nofollow`를 답니다. 잠금 확인은 `node tests/worker.test.mjs`.
- 작업 끝 토큰 점검(v4.9): `merge_token_log`가 작업 기록 완료 줄 끝의 토큰 꼬리(「· 토큰 확인 이번 주 45%」 · 「· 토큰 확인 남은 N달러」 · 「· 토큰 못 봄 · 일 크기 보통」)를 담당별 최근 1줄로 모아 `live.token_log`에 싣고, 「토큰 점검표」 줄보다 새것이면 `live.usage` 줄을 덮어씁니다(판정은 초기화 시각으로 지난 시간 %를 다시 잼).
- 문구 규칙(v4.9): `scripts/build_board.py`의 `tidy_live`가 판을 만들 때마다 노션 칸을 다듬고(원문은 `raw`) 양식 검사 결과를 `live.format = { ok, checked, n, issues:[{src, row, why, text}], rules, rules_page }`에 싣습니다. 규칙 원본은 노션 「커맨드센터 문구 규칙 v1」(프로필 `notion.formatRulesPageId`).
- 결정할 일 · 파트 카드 · 향후 일정: 같은 시크릿으로 프로필 `notion.statusPageId`(「일 현황표」의 「대표님이 할 것」 표: 순서 · 할 것 · 왜 필요한지, 페이지의 「확인 시각:」 줄)와 `notion.planPageId`(「파트별 현황·계획」의 파트 표: 파트 · 지금 단계 · 다음 큰 단계 · 담당 · 대표 결정, 「날짜별 큰 일정」·「매일 반복」 제목 아래 목록)를 읽어 `live.decisions`(`{ ok, rows, why, checked }`) · `live.plan`(`{ ok, why, parts, schedule, daily, at }`)에 넣습니다. 현황표를 읽으면 「결정할 일」 KPI는 그 표의 줄 수이고, 못 읽으면 예전처럼 작업 기록의 확인 줄(「내 확인 대기」)로 셉니다. 노션 통합이 두 페이지에 연결되지 않았으면 "못 봄"과 이유 1줄만 보입니다.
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
