// 지휘본부 실시간 백엔드(모듈4) — Cloudflare Workers + D1.
// 응답 모양은 Flask(command-center/app.py)의 /api/load · /api/live 와 같다 → 화면은 주소만 바꿔 쓴다.
// 읽기: GET /api/health · /api/load · /api/live · /api/orders
// 쓰기(CC_WRITE_TOKEN 필요): POST /api/orders(Task v1) · PUT /api/snapshot/{load|live}(Actions 가 board.json 칸을 올림)
// 대표님 결정(CC_DECIDE_TOKEN · Access 로그인 · 비밀번호 창 통과 중 하나): POST /api/decide → 노션 「✅ 대표님 결정함」에 한 줄(NOTION_TOKEN · NOTION_DECIDE_DB).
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
// v4.6 비공개 운영: 화면과 이 서버를 Cloudflare Access(대표님 이메일 1회용 코드 로그인) 뒤에 두면,
// Access 가 붙여 주는 Cf-Access-Jwt-Assertion 토큰을 팀 공개키로 확인해 로그인한 사람만 결정을 쓴다(비밀번호 없이).
// ACCESS_TEAM(예: monomint → monomint.cloudflareaccess.com) · ACCESS_AUD(Access 앱 Audience 태그)는 Cloudflare 설정에만 둔다.
function b64url(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const CERTS = new Map();
async function accessEmail(env, req, fetcher) {
  const team = String(env.ACCESS_TEAM || ""), aud = String(env.ACCESS_AUD || "");
  if (!/^[a-z0-9-]{1,63}$/.test(team) || aud.length < 16) return "";
  const jwt = req.headers.get("Cf-Access-Jwt-Assertion") || "";
  const parts = jwt.split(".");
  if (parts.length !== 3 || jwt.length > 8192) return "";
  let head, body;
  try { head = JSON.parse(new TextDecoder().decode(b64url(parts[0]))); body = JSON.parse(new TextDecoder().decode(b64url(parts[1]))); } catch (e) { return ""; }
  const iss = "https://" + team + ".cloudflareaccess.com";
  const auds = Array.isArray(body.aud) ? body.aud : [body.aud];
  const now = Math.floor(Date.now() / 1000);
  if (head.alg !== "RS256" || body.iss !== iss || auds.indexOf(aud) < 0 || !(body.exp > now) || (body.nbf && body.nbf > now + 60)) return "";
  let keys = CERTS.get(iss);
  if (!keys || keys.at < Date.now() - 3600e3) {
    const res = await (fetcher || fetch)(iss + "/cdn-cgi/access/certs");
    if (!res || !res.ok) return "";
    const doc = await res.json();
    keys = { at: Date.now(), list: (doc && doc.keys) || [] };
    CERTS.set(iss, keys);
  }
  const jwk = keys.list.filter((k) => k && k.kid === head.kid && k.kty === "RSA")[0];
  if (!jwk) return "";
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return "";
  const email = String(body.email || "").toLowerCase();
  const allow = String(env.ACCESS_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  if (allow.length && allow.indexOf(email) < 0) return "";
  return email || "access";
}
export function __resetAccessCache() { CERTS.clear(); }
// v4.8 비밀번호 창 잠금: Pages 미들웨어를 통과한 요청이면 functions/api/[[path]].js 가 env.__BOARD_GATE = true 를 넣는다.
// 브라우저는 비밀번호를 다른 사이트에서 온 요청에도 실어 보내므로, 같은 주소에서 온 JSON 요청만 받는다(사이트 간 위조 막기).
function boardGate(env, req) {
  if (!env || env.__BOARD_GATE !== true) return false;
  const origin = req.headers.get("Origin") || "";
  if (origin !== new URL(req.url).origin) return false;
  const site = req.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return false;
  return /^application\/json\b/i.test(req.headers.get("Content-Type") || "");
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
    if (path === "/api/health" && req.method === "GET") {
      const decide = !!(env && env.NOTION_TOKEN && NOTION_ID.test(String(env.NOTION_DECIDE_DB || "")));
      const access = !!(env && ((env.ACCESS_AUD && env.ACCESS_TEAM) || env.__BOARD_GATE === true));
      return json({ ok: true, db: !!(env && env.DB), decide, access }, 200, h);
    }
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
      if (!authed(env, req, "CC_DECIDE_TOKEN") && !boardGate(env, req) && !(await accessEmail(env, req, env.__fetch))) return json({ ok: false, error: "unauthorized" }, 401, h);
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
