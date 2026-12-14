# 지휘본부 실시간 백엔드 (모듈4 · 아직 배포 전)

Cloudflare Workers + D1 로 `/api/load` · `/api/live` · `/api/orders` 를 실시간으로 줍니다.
응답 모양은 Flask 서버(`command-center/app.py`)와 같아서 화면은 주소만 바꿔 씁니다.

- 계정·API 토큰·D1 생성·스키마 적용은 **[확인] 대기** — 이 폴더는 키 없이 만든 코드와 테스트뿐입니다.
- 화면 연결: `command-center/index.html` 의 `<meta name="cc-api" content="">` 에 Worker 주소(https, 끝 `/`)를 넣으면
  그 주소의 `api/load` · `api/live` 를 먼저 읽고, 실패하면 지금처럼 `board.json` 으로 돌아갑니다.
- 쓰기(`POST /api/orders`, `PUT /api/snapshot/{load|live}`)는 `CC_WRITE_TOKEN`(24자 이상, `wrangler secret put`)이 있어야 열립니다.
  토큰이 없으면 쓰기는 모두 401 입니다. 화면에는 쓰기 토큰을 두지 않습니다.
- 테스트(계정 없이): `node tests/worker.test.js` — 가짜 D1 로 라우트·인증·CORS·Task 검사를 확인합니다.

배포 순서(결정 뒤): 시크릿 등록 → `wrangler d1 create monomint-cc` → `wrangler d1 execute monomint-cc --file worker/schema.sql`
→ `wrangler deploy` → 화면 meta 에 주소 → `/api/health` 200 · 콘솔 에러 0 확인.
