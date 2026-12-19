// 모듈4 Worker 테스트 — 계정·네트워크 없이 가짜 D1 로 라우트·인증·CORS·Task 검사를 확인한다.
import assert from "node:assert";
import fs from "node:fs";
import vm from "node:vm";
import { handle } from "../worker/src/index.js";
import { validateTask, TASK_KEYS, TASK_NEED } from "../worker/src/task.js";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log("  ok  " + name); }
  catch (e) { failed++; console.log("  FAIL " + name + "\n       " + String(e && e.message || e).split("\n").join("\n       ")); }
}

function fakeDB() {
  const snap = new Map(), orders = new Map();
  return {
    snap, orders,
    prepare(sql) {
      let args = [];
      const st = {
        bind(...a) { args = a; return st; },
        async first() {
          if (/FROM snapshot/.test(sql)) { const r = snap.get(args[0]); return r ? { json: r.json, captured_at: r.at } : null; }
          return null;
        },
        async all() {
          if (/FROM orders/.test(sql)) return { results: [...orders.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)) };
          return { results: [] };
        },
        async run() {
          if (/INTO snapshot/.test(sql)) snap.set(args[0], { json: args[1], at: args[2] });
          else if (/INTO orders/.test(sql) && !orders.has(args[0])) {
            const [id, from, to, repo, title, body, created_at, due, links] = args;
            orders.set(id, { id, v: 1, from, to, repo, title, body, created_at, due, links, status: "open" });
          }
          return { success: true };
        },
      };
      return st;
    },
  };
}
const TOKEN = "t".repeat(32);
const ORIGIN = "https://acme.github.io";
const env = () => ({ DB: fakeDB(), CC_WRITE_TOKEN: TOKEN, ALLOWED_ORIGIN: ORIGIN + "/" });
const req = (method, path, opts = {}) => new Request("https://cc.example.workers.dev" + path, {
  method, headers: Object.assign({ "Content-Type": "application/json" }, opts.headers || {}), body: opts.body == null ? undefined : JSON.stringify(opts.body) });
const auth = { Authorization: "Bearer " + TOKEN };
const T1 = { v: 1, id: "t-20261214-0930-kqmn", from: "Lead", to: "Ann", repo: "web", title: "결제 문구 정리", body: "완료기준: PR", createdAt: "2026-12-14T00:30:00Z", links: ["https://github.com/acme/web/issues/3"] };

await test("worker: Task v1 rules match the schema file and the page's orch block", async () => {
  const ts = JSON.parse(fs.readFileSync(new URL("../command-center/schemas/task.v1.json", import.meta.url), "utf8"));
  assert.deepStrictEqual([...TASK_KEYS].sort(), Object.keys(ts.properties).sort());
  assert.deepStrictEqual([...TASK_NEED].sort(), [...ts.required].sort());
  const html = fs.readFileSync(new URL("../command-center/index.html", import.meta.url), "utf8");
  const orch = (html.match(/\/\* orch:start[^\n]*\n([\s\S]*?)\/\* orch:end \*\//) || [])[1];
  const ctx = {}; vm.createContext(ctx); vm.runInContext(orch + "\nthis.v = orchValidateTask;", ctx);
  const samples = [T1, Object.assign({}, T1, { id: "X" }), Object.assign({}, T1, { title: "" }), Object.assign({}, T1, { extra: 1 }),
    Object.assign({}, T1, { body: "ghp_abcdefghijklmnop" }), Object.assign({}, T1, { body: "a@b.co" }), Object.assign({}, T1, { createdAt: "어제" }),
    Object.assign({}, T1, { links: ["http://x"] }), { v: 2 }, null];
  samples.forEach((s) => assert.strictEqual(JSON.stringify(validateTask(s)), JSON.stringify(Array.from(ctx.v(s))), JSON.stringify(s)));
});

await test("worker: health, and 503 for load/live until a snapshot exists (page falls back to board.json)", async () => {
  const e = env();
  let r = await handle(req("GET", "/api/health"), e);
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(await r.json(), { ok: true, db: true });
  r = await handle(req("GET", "/api/load"), e); assert.strictEqual(r.status, 503);
  r = await handle(req("GET", "/api/live"), {}); assert.strictEqual(r.status, 503, "no DB binding is also 503");
  assert.strictEqual(r.headers.get("Cache-Control"), "no-store");
});

await test("worker: snapshot upload needs the token, then load/live return the same JSON as Flask", async () => {
  const e = env();
  const load = { ok: true, version: 1, owner: "acme", repos: [{ key: "web" }], team: [], snapshot: { notion: [] } };
  let r = await handle(req("PUT", "/api/snapshot/load", { body: load }), e); assert.strictEqual(r.status, 401);
  r = await handle(req("PUT", "/api/snapshot/load", { body: load, headers: { Authorization: "Bearer wrong" } }), e); assert.strictEqual(r.status, 401);
  r = await handle(req("PUT", "/api/snapshot/load", { body: { ok: false }, headers: auth }), e); assert.strictEqual(r.status, 422);
  r = await handle(req("PUT", "/api/snapshot/load", { body: load, headers: auth }), e); assert.strictEqual(r.status, 200);
  r = await handle(req("GET", "/api/load"), e); assert.strictEqual(r.status, 200); assert.deepStrictEqual(await r.json(), load);
  r = await handle(req("PUT", "/api/snapshot/other", { body: load, headers: auth }), e); assert.strictEqual(r.status, 404);
});

await test("worker: orders are checked as Task v1, stored once, listed newest first", async () => {
  const e = env();
  let r = await handle(req("POST", "/api/orders", { body: T1 }), e); assert.strictEqual(r.status, 401);
  r = await handle(req("POST", "/api/orders", { body: Object.assign({}, T1, { body: "call 010-1234-5678" }), headers: auth }), e);
  assert.strictEqual(r.status, 422); assert.ok((await r.json()).errors.some((x) => /phone/.test(x)));
  r = await handle(req("POST", "/api/orders", { body: T1, headers: auth }), e); assert.strictEqual(r.status, 201);
  r = await handle(req("POST", "/api/orders", { body: T1, headers: auth }), e); assert.strictEqual(r.status, 201, "same id twice is ignored");
  const T2 = Object.assign({}, T1, { id: "t-20261214-1030-abcd", createdAt: "2026-12-14T01:30:00Z" }); delete T2.links; delete T2.body;
  await handle(req("POST", "/api/orders", { body: T2, headers: auth }), e);
  r = await handle(req("GET", "/api/orders"), e);
  const got = (await r.json()).orders;
  assert.deepStrictEqual(got.map((o) => o.id), [T2.id, T1.id]);
  assert.deepStrictEqual(got[1].links, T1.links); assert.strictEqual(got[1].status, "open");
  const bad = new Request("https://cc.example.workers.dev/api/orders", { method: "POST", headers: auth, body: "{not json" });
  r = await handle(bad, e); assert.strictEqual(r.status, 400);
});

await test("worker: writes stay closed without a long token; CORS only for the Pages origin", async () => {
  let r = await handle(req("POST", "/api/orders", { body: T1, headers: { Authorization: "Bearer " } }), { DB: fakeDB(), CC_WRITE_TOKEN: "" });
  assert.strictEqual(r.status, 401);
  r = await handle(req("POST", "/api/orders", { body: T1, headers: { Authorization: "Bearer short" } }), { DB: fakeDB(), CC_WRITE_TOKEN: "short" });
  assert.strictEqual(r.status, 401, "tokens under 24 chars never open writes");
  r = await handle(req("OPTIONS", "/api/load", { headers: { Origin: ORIGIN } }), env());
  assert.strictEqual(r.status, 204); assert.strictEqual(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  r = await handle(req("GET", "/api/health", { headers: { Origin: "https://evil.example" } }), env());
  assert.strictEqual(r.headers.get("Access-Control-Allow-Origin"), null);
  r = await handle(req("GET", "/nope"), env()); assert.strictEqual(r.status, 404);
});

await test("worker: 승인·보류 → 노션 결정함에 한 줄, 결정 비밀번호 없으면 막힘", async () => {
  const KEY = "d".repeat(30), calls = [];
  const fakeFetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200 }; };
  const denv = (extra) => Object.assign({ CC_DECIDE_TOKEN: KEY, NOTION_TOKEN: "notion-test-value", NOTION_DECIDE_DB: "43be8ab3-314b-8106-97d8-f8357d5843a9", __fetch: fakeFetch, ALLOWED_ORIGIN: ORIGIN }, extra || {});
  const body = { kind: "ok", title: "약관 머지\n결정", from: "결정할 일 1" };
  let r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer " + KEY } }), denv());
  assert.strictEqual(r.status, 201);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, "https://api.notion.com/v1/pages");
  const sent = JSON.parse(calls[0].init.body);
  assert.strictEqual(sent.parent.database_id, "43be8ab3-314b-8106-97d8-f8357d5843a9");
  assert.strictEqual(sent.properties["결정"].select.name, "승인");
  assert.strictEqual(sent.properties["항목"].title[0].text.content, "약관 머지 결정", "control characters are flattened");
  r = await handle(req("POST", "/api/decide", { body: { kind: "hold", title: "x" }, headers: { Authorization: "Bearer " + KEY } }), denv());
  assert.strictEqual(JSON.parse(calls[1].init.body).properties["결정"].select.name, "보류");
  r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer wrong" } }), denv());
  assert.strictEqual(r.status, 401);
  r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer " + "c".repeat(30) } }), denv({ CC_DECIDE_TOKEN: "" }));
  assert.strictEqual(r.status, 401, "no decide password set → closed");
  r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer " + "w".repeat(30) } }), denv({ CC_WRITE_TOKEN: "w".repeat(30) }));
  assert.strictEqual(r.status, 401, "the write token is not the decide password");
  r = await handle(req("POST", "/api/decide", { body: { kind: "merge", title: "x" }, headers: { Authorization: "Bearer " + KEY } }), denv());
  assert.strictEqual(r.status, 422);
  r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer " + KEY } }), denv({ NOTION_TOKEN: "" }));
  assert.strictEqual(r.status, 503);
  r = await handle(req("POST", "/api/decide", { body, headers: { Authorization: "Bearer " + KEY } }), denv({ __fetch: async () => ({ ok: false, status: 403 }) }));
  assert.strictEqual(r.status, 502);
  assert.strictEqual(calls.length, 2, "nothing else reached Notion");
});

await test("worker: config holds no secrets and no database id yet", async () => {
  const toml = fs.readFileSync(new URL("../worker/wrangler.toml", import.meta.url), "utf8");
  assert.ok(/database_id = ""/.test(toml), "database_id stays empty until [확인]");
  assert.ok(!/(CC_WRITE_TOKEN|CC_DECIDE_TOKEN|NOTION_TOKEN)\s*=/.test(toml), "tokens are secrets, never vars");
  assert.ok(!/ghp_|github_pat_|\bsk-|ntn_|AIza/.test(toml));
});

if (failed) { console.log(`\n${failed} test(s) FAILED`); process.exit(1); }
console.log("\nAll worker tests passed");
