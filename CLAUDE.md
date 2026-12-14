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
