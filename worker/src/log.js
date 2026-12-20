// v4.10.2 접속 즉시 갱신 2(1220-133): 노션 「뮤즈 작업 기록」 맨 위 줄을 요청 때 바로 읽는다.
// board.json(Actions 빌드)의 live.notion 은 빌드 간격만큼 늦다 → 화면이 열릴 때·다시 읽을 때 GET /api/log 가 최신 줄을 준다.
// 줄 모양은 command-center/app.py 의 _parse_notion_item 과 같다: { text, type, who, kind, when, edited_at }.
// who 는 프로필 이름을 아는 화면이 채운다(서버는 빈 문자열). 읽기만 한다(노션에 쓰지 않음).
// NOTION_TOKEN 은 Cloudflare 설정에만 두고, 응답에는 이메일·전화·토큰처럼 보이는 글자를 가린다(assign.js 와 같은 규칙).
import { redact } from "./assign.js";

export const LOG_PAGE = "433e8ab3-314b-8104-8b55-c4bcd966a8d1";
const LIMIT = 100, MAX_TEXT = 400;
const TEXT = ["paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item", "numbered_list_item", "to_do", "quote", "callout", "toggle"];
const KINDS = [["확인필요", "확인 필요"], ["긴급", "긴급"], ["완료", "완료"], ["착수", "착수"], ["진행", "진행"]];

function plain(b) {
  const k = b && b.type;
  if (!TEXT.includes(k)) return "";
  return ((b[k] || {}).rich_text || []).map((r) => (r && r.plain_text) || "").join("");
}

// app.py _parse_notion_item 과 같은 규칙(머리 90자에서 종류, 앞 160자에서 날짜·시각).
export function parseItem(text, type, editedAt) {
  const t = String(text || "").split(/\s+/).filter(Boolean).join(" ");
  const head = t.split("·")[0].slice(0, 90);
  let kind = "";
  for (const [token, label] of KINDS) if (head.includes(token)) { kind = label; break; }
  let when = "";
  const m = /(20\d\d-\d\d-\d\d)/.exec(t.slice(0, 160));
  if (m) {
    when = m[1];
    const hm = /(\d{1,2}:\d{2})/.exec(t.slice(0, 160));
    if (hm) when += " " + hm[1];
  }
  return { text: t.slice(0, MAX_TEXT), type: type || "", who: "", kind, when, edited_at: editedAt || "" };
}

function unseen(why) { return { ok: false, why, items: [] }; }

export async function readLog(env, fetcher) {
  if (!env || !env.NOTION_TOKEN) return unseen("노션 토큰이 Cloudflare 설정에 없음 — board.json 줄을 씀");
  const page = String(env.NOTION_LOG_PAGE || LOG_PAGE);
  const res = await (fetcher || fetch)("https://api.notion.com/v1/blocks/" + page + "/children?page_size=" + LIMIT, {
    headers: { "Authorization": "Bearer " + env.NOTION_TOKEN, "Notion-Version": "2022-06-28" },
  });
  if (!res || !res.ok) return unseen("노션 작업 기록을 못 읽음(통합 연결 확인 필요)");
  const d = await res.json();
  if (!Array.isArray(d && d.results)) return unseen("노션 작업 기록 응답 모양이 다름");
  const items = [];
  for (const b of d.results.slice(0, LIMIT)) {
    const item = parseItem(redact(plain(b)), b && b.type, String((b && b.last_edited_time) || ""));
    if (item.text.length < 4) continue;
    items.push(item);
  }
  if (!items.length) return unseen("노션 작업 기록에 읽을 줄이 없음 — board.json 줄을 씀");
  return { ok: true, why: "", items, read_at: new Date().toISOString() };
}
