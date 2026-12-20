// v4.10.1 접속 즉시 갱신(1220-116): 노션 「[풀 1] 배정상황판」을 요청 때 바로 읽는다.
// board.json(Actions 빌드)은 30분 간격이라 화면이 늦었다 → 화면이 열릴 때·다시 읽을 때 GET /api/assign 이 최신 표를 준다.
// 모양은 scripts/build_board.py 의 read_assign_board 와 같다: { ok, why, checked, rows:[{who, note, no, repo, state, timeout, at}], guard:[{text, at}] }.
// 읽기만 한다(노션에 쓰지 않음). NOTION_TOKEN 은 Cloudflare 설정에만 두고, 응답에는 이메일·전화·토큰처럼 보이는 글자를 가린다.

export const ASSIGN_PAGE = "43ce8ab3-314b-81f2-880f-ddddc2b1d93d";
const COLS = [["who", "담당", true], ["no", "현재 배정", true], ["state", "상태", true], ["repo", "저장소", false], ["timeout", "타임아웃", false]];
const NONE = ["", "없음", "-", "—", "–"];
const NOTE = /\s*[(（]([^)）]*)[)）]\s*/;
const BASIS = /^\s*기준(?:\s*갱신)?\s*[:：]\s*(.+)$/;  // v4.10.3: 맨 위 「기준 갱신: 12-20 22:01 …」 줄이 먼저
const ROWS = 20, CELL = 240, LIST = 30;
const REDACT = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?<!\d)(?:\+?82[- ]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)/g,
  /(?<!\d)\+?\d{1,3}[- .]\(?\d{2,4}\)?[- .]\d{3,4}[- .]\d{3,4}(?!\d)/g,
  /\b(?:ghp|gho|ghs|ghu|github_pat|ntn|secret|sk|xox[abp])_?[A-Za-z0-9_-]{12,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}/g,
];
const TEXT = ["paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item", "numbered_list_item", "to_do", "quote", "callout", "toggle"];
const HEADS = ["heading_1", "heading_2", "heading_3"];
const LISTS = ["bulleted_list_item", "numbered_list_item", "to_do"];

export function redact(s) {
  let out = String(s == null ? "" : s);
  for (const rx of REDACT) out = out.replace(rx, "[가림]");
  return out;
}
function rich(arr) { return (arr || []).map((r) => (r && r.plain_text) || "").join(""); }
function plain(b) {
  const k = b && b.type;
  return TEXT.includes(k) ? rich((b[k] || {}).rich_text) : "";
}
function unseen(why) { return { ok: false, why, checked: "", rows: [], guard: [] }; }

async function children(id, env, fetcher, n) {
  const res = await (fetcher || fetch)("https://api.notion.com/v1/blocks/" + id + "/children?page_size=" + n, {
    headers: { "Authorization": "Bearer " + env.NOTION_TOKEN, "Notion-Version": "2022-06-28" },
  });
  if (!res || !res.ok) return null;
  const d = await res.json();
  return Array.isArray(d && d.results) ? d.results : null;
}

function headAt(head) {
  const at = {};
  for (const [key, word, need] of COLS) {
    const i = head.findIndex((h) => String(h).trim().startsWith(word));
    if (i >= 0) at[key] = i;
    else if (need) return null;
  }
  return at;
}

export async function readAssign(env, fetcher) {
  if (!env || !env.NOTION_TOKEN) return unseen("노션 토큰이 Cloudflare 설정에 없음 — board.json 표를 씀");
  const page = String(env.NOTION_ASSIGN_PAGE || ASSIGN_PAGE);
  const blocks = await children(page, env, fetcher, 100);
  if (!blocks) return unseen("노션 배정상황판을 못 읽음(통합 연결 확인 필요)");
  let rows = null;
  for (const b of blocks) {
    if (!b || b.type !== "table" || !b.has_children) continue;
    const kids = await children(b.id, env, fetcher, ROWS + 1);
    const trs = (kids || []).filter((x) => x && x.type === "table_row");
    if (!trs.length) continue;
    const cells = (tr) => ((tr.table_row || {}).cells || []).map((c) => redact(rich(c)).trim().slice(0, CELL));
    const at = headAt(cells(trs[0]));
    if (!at) continue;
    rows = [];
    for (const tr of trs.slice(1, ROWS + 1)) {
      const c = cells(tr), rec = {};
      for (const k of Object.keys(at)) rec[k] = (c[at[k]] || "").trim();
      if (!rec.who) continue;
      const m = NOTE.exec(rec.who);
      rec.note = m ? m[1].trim() : "";
      rec.who = rec.who.replace(new RegExp(NOTE.source, "g"), " ").trim();
      for (const k of ["no", "repo"]) if (NONE.includes(rec[k] || "")) rec[k] = "";
      rec.repo = rec.repo || ""; rec.timeout = rec.timeout || "";
      rec.at = String(tr.last_edited_time || "");
      rows.push(rec);
    }
    break;
  }
  if (!rows) return unseen("배정상황판 표 머리줄이 달라 못 읽음(담당 · 현재 배정 번호 · 상태)");
  let checked = "", guard = null, inside = false;
  for (const b of blocks) {
    const text = redact(plain(b));
    if (!checked) { const m = BASIS.exec(text); if (m) checked = m[1].trim().slice(0, CELL * 2); }
    if (HEADS.includes(b && b.type)) {
      if (inside) inside = false;
      else if (guard === null && text.includes("멈춤")) { inside = true; guard = []; }
      continue;
    }
    if (inside && LISTS.includes(b.type)) {
      const t = text.trim().slice(0, CELL * 2);
      if (t && guard.length < LIST) guard.push({ text: t, at: String(b.last_edited_time || "") });
    }
  }
  return { ok: true, why: "", checked, rows, guard: guard || [], read_at: new Date().toISOString() };
}
