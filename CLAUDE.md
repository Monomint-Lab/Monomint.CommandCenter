# CLAUDE.md — Monomint.CommandCenter (지휘본부)

- 주인: 🌸 소피2 · 게이트(CI·머지): 🐹 햄찌. 규칙 원본은 노션 「📣 뮤즈 ↔ 꼬망 협업 브릿지」와 「뮤즈 작업 기록」.
- 업무 배분: 🍫 쪼꼬(컨트롤타워, 매시 50분). 시간표 원본은 노션 「담당별 지시문 (원본)」 — 꼬망 작업 기록 정리 12:40·20:40, 여왕1 매시 정각 · 여왕2 매시 30분(1시간 1건). 팀 카드 역할 줄은 `command-center/profile.json`에서 같은 내용으로 유지.
- `main` 직접 푸시 금지. 브랜치 → 아래 검증 전부 통과 → `main` 기준 PR(스택 PR 금지) + `auto-merge` 라벨.
- 비밀 금지: 토큰·키·`.env`·이메일·전화번호·`cache.json`·`board.json`을 커밋하지 않습니다. 이 저장소는 공개를 전제로 합니다.
- 버전은 `command-center/index.html`의 `ccVersion` · `command-center/README.md` · `CHANGELOG.md`를 같은 커밋에서 올립니다.
- 저장소 공개 전환 · Pages 켜기 · 시크릿 등록은 저장소 설정이라 코드로 하지 않고, 필요하면 「뮤즈 작업 기록」에 `[확인]` 1줄.

검증 (CI `.github/workflows/ci.yml`과 같은 순서 · Python 3.12 · 하나라도 실패하면 PR 금지)

```bash
node tests/command-center.test.js
node tests/worker.test.mjs
python3 tests/command_center_alerts.py
python3 tests/command_center_orchestration.py
python3 -m pip install "flask>=3,<4" && python3 tests/build_board.py
npm i --no-save --no-package-lock playwright@1.66.0 && npx playwright install --with-deps chromium
node tests/command-center.browser.js
```

- CI는 이 앞에 키 유출 검사(토큰처럼 보이는 문자열 grep)도 돌립니다. 커밋 전에 비밀이 없는지 같이 봅니다.
- 브라우저 검사(마지막 두 줄)를 크로미움을 못 받는 환경에서 못 돌렸으면 PASS가 아니라 "미확인(사유)"으로 적고 CI 결과로 확인합니다.

자세한 구조·API·정적 배포(`board.json`)는 [`command-center/README.md`](command-center/README.md).

## 현황판(board.json)이 멈췄을 때

Pages의 `board.json`은 `.github/workflows/pages.yml`(「Pages (board.json)」)이 `main` 푸시 · 10분마다(2·12·22·32·42·52분) · 수동 실행(수박이가 점검 뒤 부름) 때 새로 만듭니다. 읽기 전용이라 아래 순서로 원인을 찾고 다시 돌리면 됩니다.

1. **멈췄는지 확인**: 배포된 `board.json`의 `generated_at`(한국 시각)이 1시간보다 오래됐으면 멈춘 것입니다. 화면은 60초마다 `board.json`을 다시 읽으니 화면 새로고침만으로는 살아나지 않습니다.
2. **최근 실행 보기**: Actions 탭의 「Pages (board.json)」 실행 목록. 터미널에서는
   `gh api "repos/Monomint-Lab/Monomint.CommandCenter/actions/runs?per_page=5" --jq '.workflow_runs[]|[.name,.event,.conclusion,.created_at]|@tsv'`
3. **실행이 아예 없으면**: 저장소가 비공개인 동안 예약 실행은 일부러 건너뜁니다(`if:` 조건). GitHub 예약 실행 자체가 늦거나 빠지기도 합니다. 저장소 쓰기 권한이 있는 사람이 Actions → 「Pages (board.json)」 → **Run workflow**(main)로 수동 실행합니다. 공개 전환은 저장소 설정이라 코드로 하지 않습니다.
4. **실행이 실패했으면**: 실패한 단계 로그를 봅니다.
   - `Build board.json` 실패: 로그의 오류 줄로 원인을 고친 PR을 냅니다. 고치기 전 같은 오류가 로컬에서도 나는지 `python3 tests/build_board.py`로 확인합니다.
   - 노션 칸만 비었으면 실패가 아닙니다. 시크릿 `NOTION_TOKEN`이 없거나 만료됐거나, 노션 통합이 「뮤즈 작업 기록」에 연결되지 않은 것입니다. 시크릿 등록·교체는 저장소 설정이라 「뮤즈 작업 기록」에 `[확인]` 1줄로 남깁니다.
   - `deploy` 실패: Pages 설정(Source: GitHub Actions)이 꺼졌는지 봅니다. 이것도 저장소 설정이라 `[확인]` 1줄.
5. **고친 뒤 확인**: 다시 실행이 성공하고 `generated_at`이 방금 시각으로 바뀌었는지 봅니다. 그 전까지 급하면 로컬 서버(`python3 command-center/app.py`, http://127.0.0.1:8123/)로 같은 판을 볼 수 있습니다. 로컬에서 판만 만들어 보려면 `NOTION_TOKEN=… python3 scripts/build_board.py --out _site/board.json`(만든 `board.json`은 커밋하지 않음).

## 공통 기준 v1 (2026-12-15 · 모든 저장소 동일)

위 내용과 다르면 이 절이 우선합니다. 단계별 담당은 노션 협업 브릿지의 「7단계 담당표」가 기준입니다.

- **최소 변경**: 정말 필요한 코드인지 먼저 확인 → 있는 코드 재사용 → 표준 기능 → 그래도 없을 때만 새로 씁니다. 요청과 무관한 정리·리팩토링은 섞지 않습니다.
- **`main` 직접 푸시 금지(예외 없음)**: 브랜치 + PR. 만든 사람과 확인하는 사람을 나눕니다.
- **화면 기준**: 이 저장소의 기존 색·글꼴·간격을 씁니다. 본문 16px 이상, 글자 대비 4.5:1 이상, 누르는 요소 44px 이상, 주 버튼은 화면당 1개.
- **PR 전 확인**: 폭 390px 가로 넘침 0, 깨진 링크·이미지 0, 이미지 원본 비율 유지, 콘솔 오류 0. 재지 못한 항목은 PASS가 아니라 "미확인(사유)"로 적습니다.
- **같은 실패 2회면 멈춤**: 세 번째는 같은 방법을 쓰지 않습니다. 방법을 바꾸거나 막힌 이유 1줄을 남기고 넘깁니다.
- **비밀·개인정보**: API 키는 `~/.config/monomint/.env`에만 둡니다. 커밋·PR·노션에 키, 실명, 전화번호를 적지 않습니다. 차단 검사를 `--no-verify`로 건너뛰지 않습니다.
