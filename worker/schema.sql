-- 지휘본부 D1 스키마(모듈4). 실명·이메일·전화·키는 저장하지 않는다(Task v1 비밀 차단 규칙 그대로).
-- 적용: wrangler d1 execute monomint-cc --file worker/schema.sql   ← DB 수동 적용이라 [확인] 후 실행

-- board.json 과 같은 두 칸(load · live)을 최신 1벌씩 둔다. Actions 가 PUT /api/snapshot 으로 올린다.
CREATE TABLE IF NOT EXISTS snapshot (
  key TEXT PRIMARY KEY CHECK (key IN ('load', 'live')),
  json TEXT NOT NULL,
  captured_at TEXT NOT NULL
);

-- 지시 작성기·일 넘기기가 만든 Task v1.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  v INTEGER NOT NULL DEFAULT 1,
  "from" TEXT NOT NULL,
  "to" TEXT NOT NULL,
  repo TEXT,
  title TEXT NOT NULL,
  body TEXT,
  created_at TEXT NOT NULL,
  due TEXT,
  links TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'blocked', 'needs_review'))
);
CREATE INDEX IF NOT EXISTS orders_created ON orders (created_at DESC);
