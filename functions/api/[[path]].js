// Cloudflare Pages Functions: 비공개 커맨드센터(Cloudflare Access 뒤)의 /api/* 를 worker/src/index.js 로 넘긴다.
// 같은 주소라 로그인한 대표님 브라우저의 Access 쿠키가 그대로 실린다 → 결정 반영에 비밀번호가 필요 없다.
// 「✅ 대표님 결정함」 데이터베이스 id 는 비밀이 아니라 기본값으로 둔다. NOTION_TOKEN · ACCESS_* 는 Cloudflare 설정에만.
import { handle } from "../../worker/src/index.js";

const DEFAULTS = { NOTION_DECIDE_DB: "43be8ab3-314b-8106-97d8-f8357d5843a9" };

export function onRequest(ctx) {
  return handle(ctx.request, Object.assign({}, DEFAULTS, ctx.env || {}));
}
