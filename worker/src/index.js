// 지휘본부 실시간 백엔드(모듈4) — Cloudflare Workers + D1.
// 응답 모양은 Flask(command-center/app.py)의 /api/load · /api/live 와 같다 → 화면은 주소만 바꿔 쓴다.
// 읽기: GET /api/health · /api/load · /api/live · /api/orders
// 쓰기(CC_WRITE_TOKEN 필요): POST /api/orders(Task v1) · PUT /api/snapshot/{load|live}(Actions 가 board.json 칸을 올림)
// 대표님 결정(CC_DECIDE_TOKEN 필요): POST /api/decide → 노션 「✅ 대표님 결정함」에 한 줄(NOTION_TOKEN · NOTION_DECIDE_DB).
//   화면의 승인·보류 버튼이 부른다. 다른 노션 페이지는 건드리지 않는다(데이터베이스 한 곳에 줄 추가만).
// 저장값이 없거나 DB 가 없으면 503 → 화면은 board.json 으로 자동 폴백(모듈1).
import { validateTask } from "./task.js";

const JSON_TYPE = "application/json; charset=utf-8";
const MAX_BODY = 512 * 1024;

function cors(env, req) {
  const origin = req.headers.get("Origin") || "";
  const allow = String((env && env.ALLOWED_ORIGIN) || "").replace(/\/+$/, "");
  const h = { "Vary": "Origin" };
  if (allow && origin === allow) {
    h["Access-Control-Allow-Origin"] = allow;
    h["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
    h["Access-Control-Max-Age"] = "600";
  }
  return h;
}
function json(body, status, extra) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: Object.assign({ "Content-Type": JSON_TYPE, "Cache-Control": "no-store" }, extra || {}) });
}
function authed(env, req, key) {
  const want = String((env && env[key || "CC_WRITE_TOKEN"]) || "");
  const got = req.headers.get("Authorization") || "";
  if (want.length < 24) return false; // 토큰을 넣지 않은 배포는 쓰기를 모두 막는다
  const a = "Bearer " + want;
  if (got.length !== a.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
const DECIDE_KINDS = { ok: "승인", hold: "보류" };
const NOTION_ID = /^[0-9a-f]{32}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function clip(s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n); }
// 결정 한 줄 → 노션 「✅ 대표님 결정함」. fetcher 는 테스트가 가짜를 넣는다.
async function decide(env, doc, fetcher) {
  const kind = DECIDE_KINDS[doc && doc.kind];
  const title = clip(doc && doc.title, 200), from = clip(doc && doc.from, 80);
  if (!kind || !title) return { status: 422, body: { ok: false, error: "kind must be ok|hold and title is required" } };
  const db = String(env.NOTION_DECIDE_DB || "");
  if (!env.NOTION_TOKEN || !NOTION_ID.test(db)) return { status: 503, body: { ok: false, error: "notion not configured" } };
  const at = new Date().toISOString();
  const res = await (fetcher || fetch)("https://api.notion.com/v1/pages", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.NOTION_TOKEN, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
    body: JSON.stringify({ parent: { database_id: db }, properties: {
      "항목": { title: [{ text: { content: title } }] },
      "결정": { select: { name: kind } },
      "결정 시각": { date: { start: at } },
      "출처": { rich_text: from ? [{ text: { content: from } }] : [] },
    } }),
  });
  if (!res || !res.ok) return { status: 502, body: { ok: false, error: "notion write failed", status: res ? res.status : 0 } };
  return { status: 201, body: { ok: true, kind: doc.kind, at } };
}
async function readJson(req) {
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) throw new Error("too large");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error("too large");
  return JSON.parse(text);
}
async function snapshot(env, key) {
  if (!env || !env.DB) return null;
  const row = await env.DB.prepare("SELECT json, captured_at FROM snapshot WHERE key = ?").bind(key).first();
  if (!row) return null;
  try { return JSON.parse(row.json); } catch (e) { return null; }
}

export async function handle(req, env) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const h = cors(env, req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  try {
    if (path === "/api/health" && req.method === "GET") return json({ ok: true, db: !!(env && env.DB) }, 200, h);
    if ((path === "/api/load" || path === "/api/live") && req.method === "GET") {
      const doc = await snapshot(env, path.slice(5));
      return doc ? json(doc, 200, h) : json({ ok: false, error: "no snapshot yet — use board.json" }, 503, h);
    }
    if (path === "/api/orders" && req.method === "GET") {
      if (!env || !env.DB) return json({ ok: false, error: "no database" }, 503, h);
      const res = await env.DB.prepare("SELECT id, v, \"from\", \"to\", repo, title, body, created_at, due, links, status FROM orders ORDER BY created_at DESC LIMIT 50").all();
      const orders = (res && res.results || []).map((r) => {
        const t = { v: 1, id: r.id, from: r.from, to: r.to, title: r.title, createdAt: r.created_at, status: r.status };
        if (r.repo) t.repo = r.repo;
        if (r.body) t.body = r.body;
        if (r.due) t.due = r.due;
        if (r.links) { try { t.links = JSON.parse(r.links); } catch (e) {} }
        return t;
      });
      return json({ ok: true, orders }, 200, h);
    }
    if (path === "/api/orders" && req.method === "POST") {
      if (!authed(env, req)) return json({ ok: false, error: "unauthorized" }, 401, h);
      if (!env.DB) return json({ ok: false, error: "no database" }, 503, h);
      let doc;
      try { doc = await readJson(req); } catch (e) { return json({ ok: false, error: "bad json" }, 400, h); }
      const errs = validateTask(doc);
      if (errs.length) return json({ ok: false, errors: errs }, 422, h);
      await env.DB.prepare("INSERT OR IGNORE INTO orders (id, v, \"from\", \"to\", repo, title, body, created_at, due, links) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(doc.id, doc.from, doc.to, doc.repo || null, doc.title, doc.body || null, doc.createdAt, doc.due || null, doc.links ? JSON.stringify(doc.links) : null).run();
      return json({ ok: true, id: doc.id }, 201, h);
    }
    if (path === "/api/decide" && req.method === "POST") {
      if (!authed(env, req, "CC_DECIDE_TOKEN")) return json({ ok: false, error: "unauthorized" }, 401, h);
      let doc;
      try { doc = await readJson(req); } catch (e) { return json({ ok: false, error: "bad json" }, 400, h); }
      const out = await decide(env, doc, env.__fetch);
      return json(out.body, out.status, h);
    }
    const snap = /^\/api\/snapshot\/(load|live)$/.exec(path);
    if (snap && req.method === "PUT") {
      if (!authed(env, req)) return json({ ok: false, error: "unauthorized" }, 401, h);
      if (!env.DB) return json({ ok: false, error: "no database" }, 503, h);
      let doc;
      try { doc = await readJson(req); } catch (e) { return json({ ok: false, error: "bad json" }, 400, h); }
      if (!doc || doc.ok !== true) return json({ ok: false, error: "snapshot must be an ok:true object" }, 422, h);
      await env.DB.prepare("INSERT INTO snapshot (key, json, captured_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, captured_at = excluded.captured_at")
        .bind(snap[1], JSON.stringify(doc), new Date().toISOString()).run();
      return json({ ok: true, key: snap[1] }, 200, h);
    }
    return json({ ok: false, error: "not found" }, 404, h);
  } catch (e) {
    return json({ ok: false, error: "server error" }, 500, h);
  }
}

export default { fetch: handle };
