// Cloudflare Pages Functions: 비공개 커맨드센터의 /api/* 를 worker/src/index.js 로 넘긴다.
// v4.8: 비밀번호 창(_middleware.js)을 통과한 요청이면 __BOARD_GATE 를 켜서 승인·보류를 받는다(같은 주소에서 온 요청만).
// 이 값은 환경변수로 덮어쓸 수 없게 맨 뒤에서 정한다. (Cloudflare Access 로 잠근 경우의 로그인 토큰 확인도 그대로.)
// 「✅ 대표님 결정함」 데이터베이스 id 는 비밀이 아니라 기본값으로 둔다. NOTION_TOKEN · ACCESS_* 는 Cloudflare 설정에만.
import { handle } from "../../worker/src/index.js";

const DEFAULTS = { NOTION_DECIDE_DB: "43be8ab3-314b-8106-97d8-f8357d5843a9" };

export function onRequest(ctx) {
  const gate = !!(ctx.data && ctx.data.boardAuthed === true);
  return handle(ctx.request, Object.assign({}, DEFAULTS, ctx.env || {}, { __BOARD_GATE: gate }));
}
