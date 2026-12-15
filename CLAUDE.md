# CLAUDE.md — Monomint.CommandCenter (지휘본부)

- 주인: 🌸 소피2 · 게이트(CI·머지): 🐹 햄찌. 규칙 원본은 노션 「📣 뮤즈 ↔ 꼬망 협업 브릿지」와 「뮤즈 작업 기록」.
- 업무 배분: 🍫 쪼꼬. 1시간 순환 — 56~59분 꼬망(상단 25줄 정리) → 05분 쪼꼬(배분)·올라마(아카이브) → 15분 소피·수박이(착수·제작) → 40분 햄찌(QA·머지·수박이 큐 중계). 팀 카드 역할 줄은 `command-center/profile.json`에서 같은 내용으로 유지.
- `main` 직접 푸시 금지. 브랜치 → 아래 검증 전부 통과 → `main` 기준 PR(스택 PR 금지) + `auto-merge` 라벨.
- 비밀 금지: 토큰·키·`.env`·이메일·전화번호·`cache.json`·`board.json`을 커밋하지 않습니다. 이 저장소는 공개를 전제로 합니다.
- 버전은 `command-center/index.html`의 `ccVersion` · `command-center/README.md` · `CHANGELOG.md`를 같은 커밋에서 올립니다.
- 저장소 공개 전환 · Pages 켜기 · 시크릿 등록은 저장소 설정이라 코드로 하지 않고, 필요하면 「뮤즈 작업 기록」에 `[확인]` 1줄.

검증 (CI와 같은 순서, 하나라도 실패하면 PR 금지)

```bash
node tests/command-center.test.js
python3 tests/command_center_alerts.py
python3 tests/command_center_orchestration.py
python3 -m pip install "flask>=3,<4" && python3 tests/build_board.py
npm i --no-save --no-package-lock playwright@1.66.0 && npx playwright install chromium
node tests/command-center.browser.js
```

자세한 구조·API·정적 배포(`board.json`)는 [`command-center/README.md`](command-center/README.md).

## 공통 기준 v1 (2026-12-15 · 모든 저장소 동일)

위 내용과 다르면 이 절이 우선합니다. 단계별 담당은 노션 협업 브릿지의 「7단계 담당표」가 기준입니다.

- **최소 변경**: 정말 필요한 코드인지 먼저 확인 → 있는 코드 재사용 → 표준 기능 → 그래도 없을 때만 새로 씁니다. 요청과 무관한 정리·리팩토링은 섞지 않습니다.
- **`main` 직접 푸시 금지(예외 없음)**: 브랜치 + PR. 만든 사람과 확인하는 사람을 나눕니다.
- **화면 기준**: 이 저장소의 기존 색·글꼴·간격을 씁니다. 본문 16px 이상, 글자 대비 4.5:1 이상, 누르는 요소 44px 이상, 주 버튼은 화면당 1개.
- **PR 전 확인**: 폭 390px 가로 넘침 0, 깨진 링크·이미지 0, 이미지 원본 비율 유지, 콘솔 오류 0. 재지 못한 항목은 PASS가 아니라 "미확인(사유)"로 적습니다.
- **같은 실패 2회면 멈춤**: 세 번째는 같은 방법을 쓰지 않습니다. 방법을 바꾸거나 막힌 이유 1줄을 남기고 넘깁니다.
- **비밀·개인정보**: API 키는 `~/.config/monomint/.env`에만 둡니다. 커밋·PR·노션에 키, 실명, 전화번호를 적지 않습니다. 차단 검사를 `--no-verify`로 건너뛰지 않습니다.
