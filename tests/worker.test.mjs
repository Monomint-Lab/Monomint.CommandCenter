// 모듈4 Worker 테스트 — 계정·네트워크 없이 가짜 D1 로 라우트·인증·CORS·Task 검사를 확인한다.
import assert from "node:assert";
import fs from "node:fs";
import vm from "node:vm";
import { handle, __resetAccessCache } from "../worker/src/index.js";
import { validateTask, TASK_KEYS, TASK_NEED } from "../worker/src/task.js";
import { onRequest as middleware } from "../functions/_middleware.js";
import { onRequest as pagesApi } from "../functions/api/[[path]].js";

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
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(await r.json(), { ok: true, db: true, decide: false, access: false });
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

await test("worker: 비공개(Cloudflare Access) — 로그인 토큰을 팀 공개키로 확인해야만 결정을 쓴다", async () => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = Object.assign(await crypto.subtle.exportKey("jwk", publicKey), { kid: "k1" });
  const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const AUD = "a".repeat(64), ISS = "https://monomint.cloudflareaccess.com";
  async function token(claims, key, head) {
    const h = b64(Buffer.from(JSON.stringify(Object.assign({ alg: "RS256", kid: "k1" }, head || {}))));
    const p = b64(Buffer.from(JSON.stringify(Object.assign({ iss: ISS, aud: [AUD], email: "boss@example.test", exp: Math.floor(Date.now() / 1000) + 600 }, claims || {}))));
    const s = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key || privateKey, new TextEncoder().encode(h + "." + p));
    return h + "." + p + "." + b64(s);
  }
  const notion = [];
  const fakeFetch = async (url, init) => {
    if (url === ISS + "/cdn-cgi/access/certs") return { ok: true, status: 200, json: async () => ({ keys: [jwk] }) };
    notion.push(url); return { ok: true, status: 200 };
  };
  const aenv = (extra) => Object.assign({ ACCESS_TEAM: "monomint", ACCESS_AUD: AUD, NOTION_TOKEN: "notion-test-value", NOTION_DECIDE_DB: "43be8ab3-314b-8106-97d8-f8357d5843a9", __fetch: fakeFetch }, extra || {});
  const call = async (tok, e) => (await handle(req("POST", "/api/decide", { body: { kind: "ok", title: "약관 머지" }, headers: tok ? { "Cf-Access-Jwt-Assertion": tok } : {} }), e || aenv())).status;
  __resetAccessCache();
  assert.strictEqual(await call(await token()), 201, "a signed Access login may decide, no password");
  assert.strictEqual(notion.length, 1);
  assert.strictEqual(await call(""), 401, "no login → closed");
  assert.strictEqual(await call(await token({}, other.privateKey)), 401, "signed by someone else → closed");
  assert.strictEqual(await call(await token({ aud: ["b".repeat(64)] })), 401, "another Access app → closed");
  assert.strictEqual(await call(await token({ iss: "https://evil.cloudflareaccess.com" })), 401, "another team → closed");
  assert.strictEqual(await call(await token({ exp: Math.floor(Date.now() / 1000) - 5 })), 401, "expired → closed");
  assert.strictEqual(await call(await token({}, null, { alg: "none" })), 401, "alg none → closed");
  assert.strictEqual(await call(await token(), aenv({ ACCESS_EMAILS: "someone@else.test" })), 401, "email not on the list → closed");
  assert.strictEqual(await call(await token(), aenv({ ACCESS_EMAILS: "Boss@example.test, x@y.z" })), 201, "email on the list → open");
  assert.strictEqual(await call(await token(), aenv({ ACCESS_AUD: "" })), 401, "Access not configured → token ignored");
  const r = await handle(req("GET", "/api/health"), aenv());
  assert.deepStrictEqual(await r.json(), { ok: true, db: false, decide: true, access: true });
  const fn = fs.readFileSync(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");
  assert.ok(/import \{ handle \} from "\.\.\/\.\.\/worker\/src\/index\.js"/.test(fn) && /NOTION_DECIDE_DB: "43be8ab3-314b-8106-97d8-f8357d5843a9"/.test(fn) && !/ntn_|secret_/.test(fn),
    "Pages Function hands /api/* to the same worker, with only the (non-secret) database id built in");
});

await test("worker: config holds no secrets and no database id yet", async () => {
  const toml = fs.readFileSync(new URL("../worker/wrangler.toml", import.meta.url), "utf8");
  assert.ok(/database_id = ""/.test(toml), "database_id stays empty until [확인]");
  assert.ok(!/(CC_WRITE_TOKEN|CC_DECIDE_TOKEN|NOTION_TOKEN)\s*=/.test(toml), "tokens are secrets, never vars");
  assert.ok(!/ghp_|github_pat_|\bsk-|ntn_|AIza/.test(toml));
});

// Cloudflare Pages Functions 미들웨어(functions/_middleware.js) — 비밀번호 창(Basic Auth) 잠금.
const b64basic = (user, pass) => "Basic " + Buffer.from(user + ":" + pass, "utf8").toString("base64");
const mwReq = (header) => new Request("https://monomint-command-center.pages.dev/", header ? { headers: { Authorization: header } } : {});
const mwEnv = (extra) => Object.assign({ BOARD_PASSWORD: "커맨드-센터-비번-1220" }, extra || {});
const mwCall = async (env, header) => {
  let calls = 0;
  const r = await middleware({ request: mwReq(header), env, next: async () => { calls++; return new Response("<h1>지휘본부</h1>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" } }); } });
  return { r, calls };
};

await test("pages middleware: BOARD_PASSWORD 없거나 비면 503 fail-closed, 절대 통과하지 않는다", async () => {
  const PW = mwEnv().BOARD_PASSWORD;
  for (const env of [{}, { BOARD_PASSWORD: "" }, { BOARD_PASSWORD: "   " }, { BOARD_PASSWORD: undefined }]) {
    const { r, calls } = await mwCall(env, b64basic("admin", PW));
    assert.strictEqual(r.status, 503);
    assert.ok((await r.text()).includes("비밀번호가 아직 설정되지 않았습니다"));
    assert.strictEqual(r.headers.get("Cache-Control"), "no-store");
    assert.strictEqual(calls, 0, "next must not run when the password is not set");
  }
});

await test("pages middleware: 헤더 없음 · 오답 · 깨진 헤더는 401 + WWW-Authenticate(비밀번호 창)", async () => {
  const PW = mwEnv().BOARD_PASSWORD;
  const badUTF8 = "Basic " + Buffer.from([0xff, 0xfe, 0x3a, 0x61]).toString("base64");
  const bad = [null, "", "Basic", "Basic    ", "Bearer " + Buffer.from("admin:" + PW).toString("base64"),
    "Basic !!!not-base64!!!", "Basic " + Buffer.from("nocolon").toString("base64"), badUTF8,
    b64basic("admin", "wrong"), b64basic("admin", PW + "x"), b64basic("admin", PW.slice(0, -1)), b64basic("admin", "")];
  for (const h of bad) {
    const { r, calls } = await mwCall(mwEnv(), h);
    assert.strictEqual(r.status, 401, String(h));
    assert.strictEqual(r.headers.get("WWW-Authenticate"), 'Basic realm="MonoMint CommandCenter", charset="UTF-8"');
    assert.strictEqual(r.headers.get("Cache-Control"), "no-store");
    assert.strictEqual(r.headers.get("X-Content-Type-Options"), "nosniff");
    assert.strictEqual(calls, 0, "next must not run on a wrong password: " + String(h));
  }
});

await test("pages middleware: 비밀번호가 맞으면 next() 를 한 번만 통과시키고 응답에 no-store 를 건다", async () => {
  const PW = mwEnv().BOARD_PASSWORD;
  const { r, calls } = await mwCall(mwEnv(), b64basic("admin", PW));
  assert.strictEqual(calls, 1);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(await r.text(), "<h1>지휘본부</h1>");
  assert.strictEqual(r.headers.get("Content-Type"), "text/html; charset=utf-8", "next() response headers are kept");
  assert.strictEqual(r.headers.get("Cache-Control"), "no-store", "private board is never cached");
  assert.strictEqual(r.headers.get("X-Robots-Tag"), "noindex, nofollow");
});

await test("pages middleware: BASIC_AUTH_USER 가 있으면 그 아이디만, 없으면 비밀번호만 맞으면 통과", async () => {
  const PW = mwEnv().BOARD_PASSWORD;
  const go = async (env, header) => { const { r, calls } = await mwCall(env, header); return { status: r.status, calls }; };
  assert.deepStrictEqual(await go(mwEnv(), b64basic("admin", PW)), { status: 200, calls: 1 });
  assert.deepStrictEqual(await go(mwEnv(), b64basic("boss", PW)), { status: 200, calls: 1 }, "username is free when BASIC_AUTH_USER is not set");
  assert.deepStrictEqual(await go(mwEnv(), b64basic("", PW)), { status: 200, calls: 1 });
  assert.deepStrictEqual(await go(mwEnv(), b64basic("admin", "다른비번")), { status: 401, calls: 0 });
  const strict = mwEnv({ BASIC_AUTH_USER: "carpe" });
  assert.deepStrictEqual(await go(strict, b64basic("carpe", PW)), { status: 200, calls: 1 });
  assert.deepStrictEqual(await go(strict, b64basic("admin", PW)), { status: 401, calls: 0 }, "BASIC_AUTH_USER set: another username is refused even with the right password");
  assert.deepStrictEqual(await go(strict, b64basic("carpe", "다른비번")), { status: 401, calls: 0 });
  assert.deepStrictEqual(await go(strict, b64basic("", PW)), { status: 401, calls: 0 });
});

await test("pages middleware: source reads BOARD_PASSWORD/BASIC_AUTH_USER, compares in constant time, holds no secret", async () => {
  const src = fs.readFileSync(new URL("../functions/_middleware.js", import.meta.url), "utf8");
  assert.ok(/export async function onRequest\(context\)/.test(src), "Pages middleware entry");
  assert.ok(src.includes("env.BOARD_PASSWORD") && src.includes("env.BASIC_AUTH_USER"), "env names");
  assert.ok(/diff \|=/.test(src) && /diff = a\.length \^ b\.length/.test(src), "length + XOR constant-time compare");
  assert.ok(src.includes('Basic realm="MonoMint CommandCenter", charset="UTF-8"'), "realm header");
  assert.ok(/503/.test(src) && !/ghp_|github_pat_|ntn_|secret_/.test(src), "no secrets in the file");
});

// v4.8 비밀번호 창을 통과한 요청이면 승인·보류를 받는다(같은 주소 JSON 요청만, 사이트 간 위조 막기).
await test("pages middleware → api: 비밀번호를 통과한 요청만 boardAuthed 를 남기고, 틀리면 남기지 않는다", async () => {
  const PW = mwEnv().BOARD_PASSWORD;
  for (const [h, want] of [[b64basic("admin", PW), true], [b64basic("admin", "wrong"), undefined], [null, undefined]]) {
    const data = {};
    await middleware({ request: mwReq(h), env: mwEnv(), data, next: async () => new Response("ok") });
    assert.strictEqual(data.boardAuthed, want, String(h));
  }
  const data = {};
  await middleware({ request: mwReq(b64basic("a", PW)), env: {}, data, next: async () => new Response("ok") });
  assert.strictEqual(data.boardAuthed, undefined, "no password set → closed, nothing marked");
});

await test("pages api: 비밀번호 통과 + 같은 주소 JSON 요청이면 결정함에 한 줄, 나머지는 401", async () => {
  const HOST = "https://monomint-command-center.pages.dev";
  const writes = [];
  const fakeNotion = async (url, init) => { writes.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200 }; };
  const call = async (data, headers, env) => {
    const request = new Request(HOST + "/api/decide", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers),
      body: JSON.stringify({ kind: "ok", title: "PR 20 머지", from: "결정할 일" }) });
    return pagesApi({ request, data, env: Object.assign({ NOTION_TOKEN: "n".repeat(20), __fetch: fakeNotion }, env || {}) });
  };
  const same = { Origin: HOST, "Sec-Fetch-Site": "same-origin" };
  let r = await call({ boardAuthed: true }, same);
  assert.strictEqual(r.status, 201, "passed the password + same origin → written");
  assert.strictEqual(writes.length, 1);
  assert.strictEqual(writes[0].body.parent.database_id, "43be8ab3-314b-8106-97d8-f8357d5843a9", "default 결정함 id");
  assert.strictEqual(writes[0].body.properties["결정"].select.name, "승인");
  assert.strictEqual((await call({}, same)).status, 401, "did not pass the password → closed");
  assert.strictEqual((await call(undefined, same)).status, 401, "no data → closed");
  assert.strictEqual((await call({}, same, { __BOARD_GATE: true })).status, 401, "an env var cannot open the gate");
  assert.strictEqual((await call({ boardAuthed: true }, { Origin: "https://evil.example" })).status, 401, "another site → closed (CSRF)");
  assert.strictEqual((await call({ boardAuthed: true }, {})).status, 401, "no Origin → closed");
  assert.strictEqual((await call({ boardAuthed: true }, { Origin: HOST, "Sec-Fetch-Site": "cross-site" })).status, 401, "cross-site fetch → closed");
  assert.strictEqual((await call({ boardAuthed: true }, Object.assign({}, same, { "Content-Type": "text/plain" }))).status, 401, "form-style body → closed");
  assert.strictEqual(writes.length, 1, "nothing else reached Notion");
  const h = async (data, env) => (await pagesApi({ request: new Request(HOST + "/api/health"), data, env: env || {} })).json();
  assert.deepStrictEqual(await h({ boardAuthed: true }, { NOTION_TOKEN: "n".repeat(20) }), { ok: true, db: false, decide: true, access: true }, "page turns approve on");
  assert.deepStrictEqual(await h({}, { NOTION_TOKEN: "n".repeat(20) }), { ok: true, db: false, decide: true, access: false });
  assert.deepStrictEqual(await h({ boardAuthed: true }, {}), { ok: true, db: false, decide: false, access: true }, "no NOTION_TOKEN → decide off, page keeps copying");
});

if (failed) { console.log(`\n${failed} test(s) FAILED`); process.exit(1); }
console.log("\nAll worker tests passed");
