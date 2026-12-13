# command-center 로컬 브릿지 — 파일 큐 규격 v1

웹 AI(Claude·ChatGPT·Gemini·Perplexity 등 아무 https 서비스)와 CLI·봇 에이전트가 **같은 Task/Result 포맷**으로 일을
주고받기 위한 규격입니다. 이 저장소는 **규격과 읽기 쪽**만 갖고, 실제 실행기(맥미니의 launchd 작업, CLI 래퍼, Playwright 봇
등)는 브릿지 담당 쪽 문서(`hamzzi-sophie-bridge.md`)에서 이 규격에 맞춥니다.

- 포맷 원본: [`../schemas/task.v1.json`](../schemas/task.v1.json) · [`../schemas/result.v1.json`](../schemas/result.v1.json)
- 검증 코드: 서버 [`../orchestration.py`](../orchestration.py), 화면 `index.html`의 `/* orch:start */ … /* orch:end */` 구간
- 지휘본부(`app.py`)는 `outbox/`를 **읽기만** 합니다. 파일을 만들거나 옮기거나 지우지 않습니다.

## 1. 폴더

```
bridge/                 ← 기본 위치: DATA_DIR/bridge (BRIDGE_DIR 환경변수로 바꿀 수 있음)
  inbox/   <id>.task.json      넘길 일 — 사람이 지휘본부에서 "JSON 복사" 해서 넣거나, 실행기가 만든다
  outbox/  <id>.result.json    끝난 일 — 실행기(또는 에이전트)가 쓴다, 지휘본부가 읽는다
  done/    <id>.task.json      실행기가 처리를 끝낸 Task 를 옮겨 두는 곳(선택)
```

이 폴더의 실제 파일은 저장소에 올리지 않습니다(`.gitignore`). 이 README만 저장소에 있습니다.

## 2. 파일 규칙

| 규칙 | 내용 |
| --- | --- |
| 이름 | Task 는 `<id>.task.json`, Result 는 `<taskId>.result.json`. `id`는 `^[a-z0-9][a-z0-9._-]{2,63}$` (예: `t-20261213-0930-kq7m`) |
| 원자적 쓰기 | 같은 폴더에 `.<이름>.tmp`로 쓴 뒤 이름 바꾸기(rename). 점으로 시작하는 파일은 읽지 않습니다 |
| 크기 | 파일 하나 64KB 이하. 넘으면 건너뜁니다 |
| 인코딩 | UTF-8 JSON 한 개(배열 아님) |
| 중복 | 같은 `taskId`가 여러 번 오면 `finishedAt`이 가장 늦은 것 하나만 보드에 올라갑니다 |
| 금지 | 토큰·키·비밀번호·쿠키 같은 키 이름, 토큰처럼 생긴 값, 이메일, 전화번호. 하나라도 있으면 파일 전체를 건너뜁니다 |
| 링크 | Task `links[]`는 https 만, Result `pr`는 `https://github.com/…` 만 |
| 시각 | ISO 8601, 시간대 포함(`2026-12-13T00:30:00Z` 또는 `+09:00`) |

지휘본부는 `/api/live` 응답의 `results`(최근 50건)와 `bridge`(`state`·`read`·`skipped`)로 결과를 보여 줍니다. 깨진 파일의
내용은 돌려주지 않고 `skipped` 수만 셉니다.

## 3. 상태와 보드

| Result `status` | 보드 칸 | 카드 상태 |
| --- | --- | --- |
| `done` | 완료 | 끝남 |
| `needs_review` | 내 확인 대기 | 확인 기다리는 중 |
| `blocked` | 대기 | 막힘 — 확인 필요 |

결과가 아직 없는 Task(화면에서 넘긴 것)는 **진행중** 칸에 "넘김 — 결과 기다리는 중"으로 남고, 같은 `taskId`의 결과가
들어오면 그 카드가 결과 카드로 바뀝니다.

## 4. 에이전트 채널 (`profile.agents[].channel`)

```json
{ "kind": "web", "url": "https://<그 AI 서비스의 새 대화 주소>" }
{ "kind": "cli" }
{ "kind": "bot" }
```

- `web`: 지휘본부의 **넘기기** = Task 를 프롬프트 문장으로 복사 + `url`을 새 탭으로 열기. 자동 입력·자동 전송은 하지 않습니다
  (상대 서비스 약관·봇 차단 위험, 사람이 붙여넣기 한 번 하는 것이 승인입니다). 결과는 그 AI 답을 지휘본부의 **결과 붙여넣기**
  칸에 붙여 넣어 모읍니다 — Result JSON 이나 `[완료] 이름 · YYYY-MM-DD HH:MM · 저장소 — 요약` 한 줄.
- `cli`·`bot`: 넘기기 = Task JSON 복사(+ 저장할 파일 이름 안내). 실행기가 `inbox/`에서 가져가 일하고 `outbox/`에 Result 를 씁니다.
- 채널이 없는 에이전트는 기존처럼 멘션 지시문(`prompt:` 한 줄)만 복사합니다.
- 특정 서비스 주소는 코드에 없습니다. 고객은 자기 AI 목록과 주소를 `agents[]`에 넣기만 하면 같은 보드를 씁니다.

## 5. 실행기 쪽 최소 동작 (참고 — 이 저장소 범위 밖)

1. `inbox/*.task.json`을 `id` 순으로 읽고, 규격 검사에 떨어지면 손대지 않고 로그만 남긴다.
2. 일을 끝내면 Result 를 `outbox/.<taskId>.result.json.tmp`로 쓰고 `outbox/<taskId>.result.json`으로 이름을 바꾼다.
3. Task 를 `done/`으로 옮긴다(선택).
4. 머지·배포·결제 같은 되돌릴 수 없는 단계는 Result `blocked`로 돌려보내고 사람 결정을 기다린다.

## 6. 크롬 확장·북마클릿 (설계만)

- 하는 일 하나: 웹 AI 화면에서 **선택한 답 텍스트**를 Result JSON v1 로 감싸 클립보드에 복사(`taskId`는 답 안의
  `task t-…` 표시에서 찾고, 없으면 사람이 고른다). 보내기·저장·서버 호출 없음.
- 권한: `activeTab`·`clipboardWrite`만. 호스트 권한·백그라운드 네트워크 없음.
- 스토어 등록·개발자 계정은 열린 결정(UPGRADE_SPEC §7)입니다. 이 저장소에는 코드가 없습니다.
