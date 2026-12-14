// Task v1 검사 — command-center/index.html 의 orch 구간·orchestration.py 와 같은 규칙(테스트가 같은지 확인).
export const TASK_KEYS = ["v", "id", "from", "to", "repo", "title", "body", "createdAt", "due", "links"];
export const TASK_NEED = ["v", "id", "from", "to", "title", "createdAt"];
const ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;
const SECRET = /ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|\bsk-[A-Za-z0-9]{16,}|\bntn_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|Bearer [A-Za-z0-9._-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(^|[^\d-])(\+?\d{1,3}[\s.-])?\d{2,4}([\s.-])\d{3,4}\3\d{4}(?![\d-])/;
const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|cookie)/i;

function texts(v, out) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => texts(x, out));
  else if (v && typeof v === "object") Object.keys(v).forEach((k) => { out.push(k); texts(v[k], out); });
  return out;
}
export function leaks(doc) {
  const found = [];
  if (doc && typeof doc === "object" && !Array.isArray(doc) && Object.keys(doc).some((k) => SECRET_KEY.test(k))) found.push("secret-key");
  texts(doc, []).forEach((s) => {
    if (SECRET.test(s) && !found.includes("secret")) found.push("secret");
    if (EMAIL.test(s) && !found.includes("email")) found.push("email");
    if (PHONE.test(s) && !found.includes("phone")) found.push("phone");
  });
  return found;
}
function str(doc, k, mx, errs) {
  if (doc[k] == null) return;
  if (typeof doc[k] !== "string" || !doc[k].trim() || doc[k].length > mx) errs.push(k + ": 1~" + mx + "자 문자열");
}
export function validateTask(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return ["task: 객체가 아님"];
  const errs = [];
  TASK_NEED.forEach((k) => { if (!(k in doc)) errs.push(k + ": 필요"); });
  const extra = Object.keys(doc).filter((k) => !TASK_KEYS.includes(k)).sort();
  if (extra.length) errs.push("모르는 키: " + extra.join(", "));
  if (doc.v !== 1) errs.push("v: 1 이어야 함");
  if ("id" in doc && !(typeof doc.id === "string" && ID_RE.test(doc.id))) errs.push("id: 소문자·숫자·.-_ 3~64자");
  str(doc, "from", 40, errs); str(doc, "to", 40, errs); str(doc, "repo", 40, errs); str(doc, "title", 120, errs);
  if ("body" in doc && !(typeof doc.body === "string" && doc.body.length <= 2000)) errs.push("body: 2000자 이하 문자열");
  ["createdAt", "due"].forEach((k) => { if (k in doc && !(typeof doc[k] === "string" && TIME.test(doc[k]))) errs.push(k + ": ISO 8601 시각(시간대 포함)"); });
  if ("links" in doc && !(Array.isArray(doc.links) && doc.links.length <= 5 && doc.links.every((u) => typeof u === "string" && /^https:\/\/[^\s<>"']+$/.test(u)))) errs.push("links: https 주소 5개 이하");
  const lk = leaks(doc);
  if (lk.length) errs.push("비밀·개인정보처럼 보이는 값: " + lk.join(", "));
  return errs;
}
