// Cloudflare Pages Functions 미들웨어: 지휘본부 전체(정적 판 + /api/*)를 비밀번호 창(HTTP Basic Auth) 뒤에 잠근다.
// - BOARD_PASSWORD 가 비어 있거나 없으면 절대 통과시키지 않는다(503, 닫힘 우선 · fail-closed).
// - BASIC_AUTH_USER 를 설정하면 그 아이디만, 없으면 아이디와 무관하게 비밀번호만 맞으면 통과.
// - Authorization: Basic 헤더는 UTF-8 로 디코딩하고 비밀번호는 길이+XOR 상수 시간 비교로 확인한다.
// 비밀 값(BOARD_PASSWORD · BASIC_AUTH_USER)은 Cloudflare Pages 환경변수에만 두고 저장소에 적지 않는다.
// v4.8: 통과한 요청에 context.data.boardAuthed = true 를 남긴다 → functions/api/[[path]].js 가 승인·보류를 받는다.

const REALM = 'Basic realm="MonoMint CommandCenter", charset="UTF-8"';
const PROTECT = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};
const utf8 = new TextEncoder();

function textResponse(status, body, extra) {
  return new Response(body, {
    status,
    headers: Object.assign({ "Content-Type": "text/plain; charset=utf-8" }, PROTECT, extra || {}),
  });
}

function unauthorized() {
  return textResponse(401, "비밀번호가 필요합니다", { "WWW-Authenticate": REALM });
}

// 길이와 바이트를 함께 XOR 로 비교한다(먼저 빠져나오지 않음).
function safeEqual(a, b) {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

// "Basic <base64>" → { user, pass } 또는 null. 형식이 어긋나면 null.
function decodeBasic(header) {
  if (typeof header !== "string") return null;
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header.trim());
  if (!m) return null;
  let bin;
  try { bin = atob(m[1]); } catch (e) { return null; }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  let decoded;
  try { decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { return null; }
  const sep = decoded.indexOf(":");
  if (sep < 0) return null;
  return { user: decoded.slice(0, sep), pass: decoded.slice(sep + 1) };
}

export async function onRequest(context) {
  const env = (context && context.env) || {};
  const password = typeof env.BOARD_PASSWORD === "string" ? env.BOARD_PASSWORD : "";
  if (!password.trim()) return textResponse(503, "비밀번호가 아직 설정되지 않았습니다");

  const cred = decodeBasic(context.request.headers.get("Authorization"));
  if (!cred) return unauthorized();

  const expectedUser = typeof env.BASIC_AUTH_USER === "string" ? env.BASIC_AUTH_USER : "";
  const passOk = safeEqual(utf8.encode(cred.pass), utf8.encode(password));
  const userOk = expectedUser ? safeEqual(utf8.encode(cred.user), utf8.encode(expectedUser)) : true;
  if (!passOk || !userOk) return unauthorized();

  if (context.data && typeof context.data === "object") context.data.boardAuthed = true;
  const res = await context.next();
  const headers = new Headers(res.headers);
  for (const k of Object.keys(PROTECT)) headers.set(k, PROTECT[k]);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
