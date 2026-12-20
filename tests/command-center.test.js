// Static checks for command-center/ (internal ops board) — run: node tests/command-center.test.js (exit 0 = PASS).
// Node only, no dependencies. Real-browser checks live in tests/command-center.browser.js (CI only).
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('command-center/index.html');
const app = read('command-center/app.py');
const readme = read('command-center/README.md');
const changelog = read('CHANGELOG.md');
const ci = read('.github/workflows/ci.yml');
const rules = read('command-center/alerts.py');
const VERSION = '4.10.3';
const profileText = read('command-center/profile.json');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const js = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

test('page head: lang, data-wide, data-pane, viewport-fit=cover', () => {
  assert.ok(html.includes('<html lang="ko" data-wide data-pane="agents">'));
  assert.ok(/<meta name="viewport" content="[^"]*viewport-fit=cover/.test(html));
});

test('light theme + dark block (v4.9), breakpoints 899 / 900 / 1280, 100dvh', () => {
  assert.ok(/color-scheme: light dark;/.test(css) && /@media \(prefers-color-scheme: dark\)\{\s*:root\{[^}]*--bg:#0B0F1A/.test(css), 'v4.9: the dark block only swaps variables');
  assert.ok(css.includes('@media (max-width:899px)') && css.includes('@media (min-width:900px)') && css.includes('@media (min-width:1280px)'), 'breakpoints');
  assert.ok(/min-height:100dvh/.test(css), '100dvh');
  assert.ok(/env\(safe-area-inset-bottom\)/.test(css), 'safe area');
  assert.ok(/--grad:linear-gradient\(/.test(css) && (css.match(/gradient\(/g) || []).length <= 12, 'v4.9: gradients only through --grad and the soft background glow');
});

test('desktop: three panes 22 / 45 / 33, each scrolls on its own, the page does not', () => {
  const desk = (css.match(/@media \(min-width:900px\)\{\n([\s\S]*?)\n  \}/) || [])[1] || '';
  assert.ok(/\.dash\{[^}]*grid-template-columns:minmax\(0,22fr\) minmax\(0,45fr\) minmax\(0,33fr\)/.test(desk), '22 / 45 / 33');
  assert.ok(/grid-template-areas:"cmd cmd cmd" "ag kpi svc" "ag board svc"/.test(desk), '관리 한눈에 across the top; agents left, KPI + board middle, 서비스 바로가기 right');
  assert.ok(/body\{overflow:hidden/.test(desk) && /\.app\{[^}]*height:100dvh/.test(desk), 'no page scroll on desktop');
  assert.ok(/\.p-agents,\.p-board,\.p-svc\{min-height:0;overflow-y:auto;overscroll-behavior:contain/.test(desk), 'each pane scrolls itself');
  assert.ok(/\.tabbar\{display:none\}/.test(desk), 'no bottom tabs on desktop');
  assert.ok(/\.viewer\{left:auto;right:0;top:0;bottom:0;width:min\(440px,40vw\)/.test(desk), 'drawer slides in from the right');
  assert.ok(readme.includes('data-wide') && /22/.test(readme) && /45/.test(readme) && /33/.test(readme), 'README explains the three panes');
});


test('v4.1 dashboard: agents, 4 KPI cards, task board and 서비스 바로가기 in one screen (v4.6: chat removed)', () => {
  const home = html.slice(html.indexOf('id="screen-home"'), html.indexOf('id="screen-crew"'));
  assert.ok(home, 'home screen');
  assert.ok(/id="agentsPane"[\s\S]*?id="kpiPane"[\s\S]*?id="boardPane"[\s\S]*?id="svcPane"/.test(home), 'four panes in order');
  for (const gone of ['chat', 'talkIn', 'talkSend', 'talkGo', 'copyBtn', 'talkList', 'mentions', 'alertsCard', 'alertList', 'alertBadge', 'screen-svc', 'svcBtn']) assert.ok(!html.includes(`id="${gone}"`), gone + ' is gone (v4.6)');
  for (const id of ['agentList', 'agClear', 'kpiMine', 'kpiDoing', 'kpiDone', 'kpiSvc', 'kpiSvcBad', 'bt-mine', 'bt-doing', 'bt-done', 'boardList', 'boardMore',
    'svcQ', 'svcType', 'svcState', 'svcList']) assert.ok(home.includes(`id="${id}"`), id);
  for (const k of ['kpiMine', 'kpiDoing', 'kpiDone']) assert.ok(new RegExp(`<button class="kpi" id="${k}" type="button" data-col="\\w+"`).test(home), k + ' is a button that opens its tab');
  assert.ok(/<div class="kpi" id="kpiSvc"/.test(home), 'service KPI is a plain card');
  assert.ok(/role="tablist"[\s\S]*?id="bt-mine"[^>]*role="tab"[\s\S]*?id="bt-doing"[\s\S]*?id="bt-done"/.test(home), 'board tabs: 내 확인 대기 / 진행 중 / 완료');
  assert.ok((home.match(/class="sk"/g) || []).length >= 6, 'skeletons, not 불러오는 중');
  assert.ok(!html.includes('불러오는 중…'), 'never stuck on 불러오는 중');
  for (const gone of ['officeFloor', 'hud', 'carousel', 'ticker', 'quest', 'nowCard', 'repoList', 'screen-board', 'screen-work', 'liveList', 'sumList', 'mineList']) {
    assert.ok(!html.includes(`id="${gone}"`), gone + ' is gone');
  }
  assert.ok(!/github\.com/.test(home) && !/notion\.so/.test(home), 'no GitHub or Notion links on home');
  assert.ok(!/전투|매출|게이지|HP|MP/.test(home), 'no battle, HP/MP or revenue gauge');
});


test('phones: 4 bottom tabs 현황 / 할 일 / 서비스 / 설정, one pane at a time, KPI 2×2', () => {
  const tabs = [...html.matchAll(/<button class="tb" id="tb-(\w+)"[^>]*data-pane="(\w+)"[\s\S]*?<span class="tl"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1] + ':' + m[2] + ':' + m[3]);
  assert.deepStrictEqual(tabs, ['agents:agents:현황', 'board:board:할 일', 'svc:svc:서비스', 'crew:settings:설정']);
  assert.ok(/\.tabbar\{[\s\S]*?grid-template-columns:repeat\(4,1fr\)/.test(css), '4 tabs on phones');
  const ph = (css.match(/@media \(max-width:899px\)\{\n([\s\S]*?)\n  \}/) || [])[1] || '';
  assert.ok(/html\[data-pane="board"\] \.p-agents,html\[data-pane="board"\] \.p-kpi,html\[data-pane="board"\] \.p-svc\{display:none\}/.test(ph), 'board tab shows only the board');
  assert.ok(/html\[data-pane="svc"\] \.p-agents,html\[data-pane="svc"\] \.p-kpi,html\[data-pane="svc"\] \.p-board\{display:none\}/.test(ph), '서비스 tab shows only the services');
  assert.ok(/\.kpis\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css), 'KPI 2×2 on phones');
  assert.ok(/\.screen\{[^}]*padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)/.test(css), 'room above the bottom bar');
  assert.ok(js.includes('var PANES = ["agents", "board", "svc", "settings"];'), 'showPane accepts only the four tabs');
  assert.ok(/sessionStorage\.setItem\("cc\.pane", name\)/.test(js), 'tab kept for the session');
});


test('easy Korean: old jargon is gone from what people read', () => {
  const body = html.replace(/<script>[\s\S]*?<\/script>/, '').replace(/<style>[\s\S]*?<\/style>/, '');
  for (const w of ['>REPOS<', '>LIVE<', '>SYNC<', 'PR 검수', '진행중</', '관측 불가', '이상 탐지']) assert.ok(!body.includes(w), 'markup still says ' + w);
  for (const w of ['에이전트 현황', '내 확인 대기', '진행 중 작업', '오늘 완료', '라이브 서비스', '할 일 보드', '서비스 바로가기', '지시 복사', '설정']) assert.ok(body.includes(w), 'markup says ' + w);
  for (const w of ['"이상 " + act.length', '"P0 " + p0', '"오픈 PR "', '"머지 대기 PR 없음"', '"CI 초록 "']) assert.ok(!js.includes(w), 'script still says ' + w);
  assert.ok(js.includes('badge.textContent = String(vis.length)'), 'tab badge = number of items in the list');
  assert.ok(js.includes('"확인 필요 " + vis.length + "건 — "'), 'banner counts the same list');
  assert.ok(/label: "연결 끊김"/.test(js) && /label: "긴급"/.test(js), 'levels in plain words');
  assert.ok(/doing: "작업중", wait: "대기중", review: "확인필요", done: "완료"/.test(js), 'status pills in plain words');
  assert.ok(/mine: "확인 대기 중인 항목이 없어요"/.test(js), 'empty states in plain words');
});


test('dashboard logic: pure block — KPI, board stages, agent status, feed, drawer text; nothing invented', () => {
  const block = (js.match(/\/\* home:start[\s\S]*?home:end \*\//) || [''])[0];
  assert.ok(block, 'home block');
  assert.ok(!/document|window|fetch|localStorage|\$\(/.test(block.replace(/^\/\*[\s\S]*?\*\//, '')), 'no screen or network inside');
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={homeMine,homeCol,HOME_STATUS,DASH_EMPTY,dashStage,dashBoard,dashCounts,dashKpi,dashAgents,dashFeed,dashOrder};', ctx);
  const f = ctx.f;
  const owner = (k) => ({ site: '소피2', game: '소피3' })[k] || '';
  const items = [
    { id: 'n1', src: 'notion', ord: 3, col: 'wait', mine: true, who: '쪼꼬', what: '도메인 연결 결정', title: '쪼꼬 · 도메인 연결 결정', when: '2026-12-15 09:40' },
    { id: 'n2', src: 'notion', ord: 0, col: 'wait', mine: true, who: '쪼꼬', what: '결제 수단 승인', title: '쪼꼬 · 결제 수단 승인', when: '2026-12-15 10:10', body: '[확인] 쪼꼬 · ① 결제 수단 승인' },
    { id: 'n3', src: 'notion', ord: 1, col: 'doing', who: '소피2', repo: 'site', what: '문구 정리', title: '소피2 · 문구 정리', when: '2026-12-15 09:00', body: '[착수] 소피2 · 문구 정리' },
    { id: 'n4', src: 'notion', ord: 2, col: 'wait', who: '쪼꼬', target: '햄찌', what: '랜딩 문구', title: '쪼꼬 · 랜딩 문구', when: '2026-12-15 08:00', body: '[배정→햄찌] 쪼꼬 · 랜딩 문구' },
    { id: 'n5', src: 'notion', ord: 4, col: 'done', who: '소피3', repo: 'game', what: 'v2 머지', title: '소피3 · v2 머지', when: '2026-12-15 07:00' },
    { id: 'n6', src: 'notion', ord: 5, col: 'done', who: '소피3', what: '어제 일', title: '소피3 · 어제 일', when: '2026-12-14 21:00' },
    { id: 'p1', src: 'pr', col: 'review', mine: false, repo: 'game', rname: 'Game', title: 'Game · 레벨 추가', state: '확인 기다리는 중', when: '2026-12-15T01:00:00Z' },
    { id: 'm1', src: 'merge', col: 'done', repo: 'site', rname: 'Site', title: 'Site · 오늘 머지 2건', when: '' },
  ];
  assert.strictEqual(f.homeMine(items).map((x) => x.id).join(','), 'n2,n1', 'only open decisions for the owner, newest first');
  assert.strictEqual(items.map(f.dashStage).join(','), 'mine,mine,doing,doing,done,done,doing,done', 'three stages; team PR reviews are 진행 중');
  assert.strictEqual(f.dashBoard(items, 'mine', '', owner).map((x) => x.id).join(','), 'n2,n1');
  assert.strictEqual(f.dashBoard(items, 'doing', '소피2', owner).map((x) => x.id).join(','), 'n3', 'agent filter: own lines and own projects');
  assert.strictEqual(f.dashBoard(items, 'doing', '햄찌', owner).map((x) => x.id).join(','), 'n4', 'a line sent to the agent (→이름) counts too');
  assert.strictEqual(JSON.stringify(f.dashCounts(items, '', owner)), '{"mine":2,"doing":3,"done":3}');
  const day = (x) => String(x.when || '').slice(0, 10);
  const k = f.dashKpi(items, [{ key: 'site', merged_today: 2 }, { key: 'game', merged_today: 0 }], { ok: 11, total: 12, fail: 1, unknown: 0 }, '2026-12-15', day);
  assert.strictEqual([k.mine, k.doing, k.doingItems, k.reports, k.merged, k.done, k.svcOk, k.svcTotal, k.svcFail].join(','), '2,3,3,1,2,3,11,12,1',
    'KPI: decisions, projects in progress, today reports + merges, services');
  const calm = f.dashKpi([], [], null, '2026-12-15', day);
  assert.strictEqual([calm.mine, calm.doing, calm.done, calm.svcTotal].join(','), '0,0,0,0', 'no data: zeros, nothing made up');
  const ag = f.dashAgents(['쪼꼬', '소피2', '소피3', '햄찌', '올라마'], items, owner);
  assert.strictEqual(ag.map((a) => a.name + ':' + a.state).join(','), '쪼꼬:review,소피2:doing,소피3:wait,햄찌:doing,올라마:wait');
  assert.strictEqual(ag[0].job, '결제 수단 승인', 'job line = newest line');
  assert.strictEqual(ag[4].job, '지금 맡은 일이 없어요');
  const ag3 = f.dashAgents(['소피3'], items.filter((x) => x.src === 'notion'), owner)[0];
  assert.ok(ag3.state === 'wait' && /^최근 완료 · v2 머지$/.test(ag3.job), 'only done lines: 대기중 with the last finished job');
  const feed = f.dashFeed(items);
  assert.strictEqual(feed.map((b) => b.kind + ':' + b.who).join(','), 'review:Game,done:Site', 'feed fallback from PRs and merges, no Notion lines');
  assert.strictEqual(f.dashOrder('ok', items[1], '쪼꼬'), '@쪼꼬 승인합니다 — 결제 수단 승인');
  assert.strictEqual(f.dashOrder('hold', items[1], ''), '보류해 주세요 — 결제 수단 승인');
  assert.strictEqual(f.dashOrder('copy', items[1], '쪼꼬'), '@쪼꼬 결제 수단 승인\n\n[확인] 쪼꼬 · ① 결제 수단 승인');
  assert.strictEqual(Object.keys(f.HOME_STATUS).join(','), 'doing,wait,review,done');
  assert.strictEqual(f.DASH_EMPTY.mine, '확인 대기 중인 항목이 없어요');
});


test('dashboard UI: KPI and agent clicks filter the board, rows open the drawer, 20 rows then 더 보기', () => {
  assert.ok(/function renderHome\(\)/.test(js) && /renderAlerts\(\); renderHome\(\); renderTalk\(\);/.test(js), 'renderAll draws the dashboard');
  assert.ok(/b\.setAttribute\("data-view", x\.id\)/.test(js) && /rows\.slice\(0, 20\)/.test(js), 'up to 20 rows, each opens the drawer');
  assert.ok(/agentSel = agentSel === n \? "" : n;/.test(js), 'clicking the same agent again clears the filter');
  assert.ok(/b\.setAttribute\("aria-pressed", agentSel === a\.name \? "true" : "false"\)/.test(js), 'selected agent is marked');
  assert.ok(/\.agent\[aria-pressed="true"\]\{[^}]*border-color:var\(--mint\)/.test(css), 'selected card has an indigo border');
  assert.ok(/\$\$\("button\.kpi"\)[\s\S]{0,160}pickStage\(b\.getAttribute\("data-col"\), "kpi"\)/.test(js), 'KPI cards open their board tab');
  assert.ok(/setTimeout\(dashSkelTimeout, 1000\)/.test(js), 'skeletons are replaced within 1 second');
  assert.ok(/\.trow\{[^}]*min-height:64px/.test(css) && /\.kpi\{[^}]*min-height:104px/.test(css), 'tap targets');
  assert.ok(/\.trow \.tt\{[^}]*-webkit-line-clamp:2[^}]*\}/.test(css), 'long titles are clamped');
  assert.ok(/\.agent \.aj\{[^}]*text-overflow:ellipsis/.test(css), 'agent job is one line with an ellipsis');
});


test('drawer: in-app detail with 지시 복사 fixed at the bottom (v4.9: 승인·보류 버튼 뺌), Escape closes, no outside links', () => {
  assert.ok(/<div class="viewer" id="viewer" role="dialog" aria-modal="false"/.test(html), 'drawer is not modal');
  for (const id of ['vwState', 'vwTitle', 'vwClose', 'vwMeta', 'vwBody', 'vwCopy']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!html.includes('id="vwOk"') && !html.includes('id="vwHold"') && !html.includes('id="decSec"'), '12-20 대표님: 눌러도 안 되는 승인·보류와 결정 비밀번호 칸은 뺌');
  assert.ok(!html.includes('id="vwReply"'), 'old 지시 button is gone');
  const vw = (html.match(/<div class="viewer" id="viewer"[\s\S]*?<div class="vw-btns">[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
  assert.ok(vw, 'buttons row inside the drawer');
  assert.ok(/class="vw-scroll"[\s\S]*id="vwBody"[\s\S]*<\/div>\s*<div class="vw-btns">/.test(vw), 'body scrolls, buttons sit below it');
  assert.ok(/<button class="btn-primary" id="vwCopy"/.test(vw), '지시 복사 is the one button');
  assert.ok((vw.match(/<a /g) || []).length === 1 && /<a class="btn-ghost vw-link" id="vwLink" hidden target="_blank" rel="noopener noreferrer">/.test(vw) && !html.includes('id="vwGh"'),
    'one hidden Notion link in the drawer, no GitHub link');
  assert.ok(/href = \/\^https:\\\/\\\/www\\\.notion\\\.so\\\/\[0-9a-f\]\{32\}\$\/\.test\(String\(x\.link \|\| ""\)\) \? x\.link : ""/.test(js) && /lk\.removeAttribute\("href"\); lk\.hidden = true;/.test(js),
    'the link shows only for a notion.so page made from an id; other rows have no href');
  assert.ok(/\.viewer\{position:fixed;[^}]*display:flex;flex-direction:column/.test(css) && /\.vw-scroll\{[^}]*overflow-y:auto;[^}]*overscroll-behavior:contain/.test(css), 'drawer body scrolls itself');
  assert.ok(/function openViewer\(id, from\)/.test(js) && /function closeViewer\(refocus\)/.test(js));
  assert.ok(/if \(vw && !vw\.hidden\) \{ closeViewer\(true\); return; \}/.test(js), 'Escape closes and gives focus back');
  assert.ok(/if \(x\.decide && decReady\(\)\) \{ decPost\(kind, x\); return; \}/.test(js) && !/input\.value = text/.test(js), '승인·보류 go to the decision box when the server is on, otherwise the order is copied');
  assert.ok(/body: boardCut\(text, 2000\)/.test(js), 'Notion lines keep their full text for the drawer');
});


test('v4.2 ledger: Notion lines grouped by 번호 — 담당 · 단계 · PR · 커밋 · 대표님 결정, time order not line order', () => {
  const block = (js.match(/\/\* home:start[\s\S]*?home:end \*\//) || [''])[0];
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={ledgerJobs,ledgerOpen,ledgerState,ledgerSub,ledgerTally,ledgerFor,ledgerNo};', ctx);
  const f = ctx.f;
  const names = ['쪼꼬', '여왕1', '여왕2', '수박이', '클로드'];
  // 노션 줄 순서 그대로(맨 위가 0). 완료 줄은 실제처럼 배정 줄보다 아래에 둔다.
  const lines = [
    '[착수] 여왕1 · 1217-6 · 12-17 08:03 · CommandCenter 개편 시작',
    '[메모] 쪼꼬 · 12-17 07:50 · 여왕1 1217-2·1217-5 완료',
    '[변경] 쪼꼬 · 12-17 07:21 · 1217-6 · 여왕2 → 여왕1 · 이유: 쓰기 권한 없음',
    '[배정→여왕2] 쪼꼬 · 12-17 07:14 · 1217-6 · 시스템 우선 2순위: CommandCenter 개편 / 완료 조건: PR 1개',
    '[배정→여왕1] 쪼꼬 · 12-17 07:12 · 1217-5 · 시스템 우선 1순위: 매시간 점검 기능 / 완료 조건: 테스트',
    '[머지] 클로드 · 12-17 06:50 · 1217-1 · Web-Arcade [PR 33](https://example.invalid/33) · fb190e6 → main 2e17e0e',
    '[배정→여왕2] 쪼꼬 · 12-17 06:41 · 1217-1 · Web-Arcade PR 33 검토',
    '[배정→수박이] 쪼꼬 · 12-17 06:41 · 1217-3 · 홍보 숫자 모으기 / 금지: 답글',
    '[배정→여왕1] 쪼꼬 · 12-16 11:32 · 1216-15 · Services · 해지 문구 수정 / 금지: 머지',
    '[완료] 여왕1 · 1217-5 · 12-17 07:42 · Web-Arcade PR 34 커밋 4ef137a · 머지 안 함',
    '[막힘] 여왕2 · 1217-6 · 12-17 07:20 · 쓰기 권한 없음',
    '[착수] 여왕1 · 1217-5 · 12-17 07:16 · 점검 기능 시작',
    '[검토] 여왕2 · 12-17 06:55 · 1217-1 · Web-Arcade PR 33 · 화면 미확인(PASS 아님) · fb190e6',
    '[완료] 여왕1 · 1216-36 · 12-16 18:25 · Services PR 32 커밋 6aa4a98 · 계산식 변경이라 검토 PASS 뒤 대표님 "머지해" 필요',
    '[검토] 여왕1 · 12-16 17:10 · 1216-41 · Services PR 29 · FAIL · 0ae337e · 뒤보기 정규식',
  ].map((text) => ({ text }));
  const jobs = f.ledgerJobs(lines, names);
  const by = (no) => jobs.filter((j) => j.no === no)[0];
  assert.strictEqual(f.ledgerNo('2026-12-16 · 12-17 07:12 · 1217-5'), '1217-5', 'dates are not 번호');
  assert.ok(!by('1217-2'), 'a [메모] line that only mentions numbers makes no job');
  assert.strictEqual([by('1217-6').to, by('1217-6').stage].join(), '여왕1,started', '변경 moves it to 여왕1; the old 막힘 belongs to 여왕2');
  assert.strictEqual(by('1217-6').what, '시스템 우선 2순위: CommandCenter 개편', 'what = text after 번호, cut at " / "');
  assert.strictEqual([by('1217-5').stage, by('1217-5').pr, by('1217-5').sha].join(), 'done,Web-Arcade PR 34,4ef137a', '완료 below 착수 still wins by time');
  assert.strictEqual(by('1217-1').stage, 'merged', 'a 검토 written after the merge does not reopen it');
  assert.strictEqual(by('1216-15').what, 'Services · 해지 문구 수정', 'repo-only cell joins the next one');
  assert.strictEqual(f.ledgerState(by('1216-36')).label, '대표님 결정', 'human gate from 「대표님 "머지해" 필요」');
  assert.strictEqual(JSON.stringify(f.ledgerState(by('1216-41'))), '{"s":"bad","label":"FAIL · 고치기"}');
  assert.strictEqual(f.ledgerState(by('1217-5')).label, '검토 기다림');
  assert.strictEqual(f.ledgerOpen(jobs).map((j) => j.no).join(','), '1216-41,1216-36,1217-5,1217-6,1217-3,1216-15',
    'open jobs: FAIL/막힘 → 대표님 결정 → 검토 → 작업 중 → 배정; merged hidden');
  // v4.9.1: 보관함 「취소/정리」에 적힌 번호는 끝난 일로 닫는다 — 옛 배정 줄이 멈춤으로 남지 않게.
  const closedJobs = f.ledgerJobs(lines, names, ['1217-6', '1216-41']);
  assert.strictEqual(f.ledgerOpen(closedJobs).map((j) => j.no).join(','), '1216-36,1217-5,1217-3,1216-15', 'closed numbers leave the open list');
  assert.strictEqual(closedJobs.filter((j) => j.no === '1217-6')[0].stage, 'cancel');
  assert.strictEqual(JSON.stringify(f.ledgerTally(jobs)), '{"open":6,"blocked":1,"review":1,"gate":1}');
  assert.strictEqual(f.ledgerFor(jobs, '여왕1').no, '1217-6', 'agent card shows the 번호 being worked on');
  assert.strictEqual(f.ledgerFor(jobs, '수박이').stage, 'assigned', 'nothing started → the assigned 번호 (shown as 착수 전)');
  assert.strictEqual(f.ledgerFor(jobs, '쪼꼬'), null, 'no 번호 for this agent → fall back to the old card line');
  assert.strictEqual(f.ledgerSub(by('1217-5')), '담당 여왕1 · Web-Arcade PR 34 · 12-17 07:42');
  assert.strictEqual(by('1217-5').sha, '4ef137a', 'commit kept for the drawer, not the row');
  assert.ok(!/\(\?<[=!]/.test(block), 'no lookbehind regex (old iOS Safari)');
  const home = html.slice(html.indexOf('id="agentsPane"'), html.indexOf('id="kpiPane"'));
  assert.ok(/id="agentList"[\s\S]*id="lgTitle"[^>]*>진행 중인 일<[\s\S]*id="ledgerList"[\s\S]*id="ledgerMore"/.test(home), '번호별 일 under 에이전트 현황');
  assert.ok(/renderLedger\(jobs\)/.test(js) && /ledgerFor\(jobs, a\.name\)/.test(js), 'wired into renderHome');
});


test('settings: basic / team / projects, advanced profile.json folded away', () => {
  assert.ok(/① 기본 설정[\s\S]*② 팀원 관리[\s\S]*③ 프로젝트 관리[\s\S]*<details class="card adv" id="setAdvanced">/.test(html));
  assert.ok(/id="setAdvanced"[\s\S]*id="setExport"[\s\S]*id="setImportBtn"/.test(html), 'export / import inside advanced');
  assert.ok(js.includes('"data-set": "repo-edit"') && js.includes('act === "repo-edit"'), 'project edit button');
  const prof = JSON.parse(profileText);
  const kk = prof.profile.agents.filter((a) => a.name === '꼬망')[0];
  assert.ok(kk && /비서/.test(kk.role) && /전달/.test(kk.role), '꼬망 = 비서·전달자');
  const by = (n) => prof.profile.agents.filter((a) => a.name === n)[0] || {};
  // 12-16 운영(노션 「담당별 지시문 (원본)」): 쪼꼬 컨트롤타워 50분 · 꼬망 하루 2번 정리 · 여왕1·2 1시간 1건.
  assert.ok(/컨트롤타워/.test(by('쪼꼬').role) && /배분/.test(by('쪼꼬').role) && /50분/.test(by('쪼꼬').role), '쪼꼬 = 컨트롤타워 · 배분 (50분)');
  assert.ok(/12:40/.test(kk.role) && /20:40/.test(kk.role), '꼬망 작업 기록 정리 하루 2번');
  assert.ok(/QA/.test(by('햄찌').role) && /머지/.test(by('햄찌').role), '햄찌 = 게이트');
  // 12-20 대표님: 소피1·2·3 을 소피 한 명으로 합침 — 세 저장소를 맡고 착수 매시 15분.
  assert.ok(/15분/.test(by('소피').role) && ['studyquest', 'global', 'mintdungeon'].every((k) => by('소피').repos.includes(k)), '소피 한 명 · 세 저장소 · 착수 15분');
  assert.ok(!prof.profile.agents.some((a) => /^소피\d$/.test(a.name)) && !/"owner": "소피\d"/.test(profileText), '소피1·2·3 이름이 남지 않음');
  assert.ok(/정각/.test(by('여왕1').role) && /30분/.test(by('여왕2').role), '여왕1 정각 · 여왕2 30분, 1시간 1건');
  assert.ok(prof.profile.notion.items >= 60, '노션 줄을 넉넉히 읽어야 번호 장부의 완료 줄(중단·재개 줄 아래)까지 닿는다');
});


test('v4.9 업무번호 숨기기: 화면 글자에서 일 번호를 걷고 날짜·시각·id·PR 번호는 둔다', () => {
  const m = js.match(/var WORK_NO = [^\n]*\n  function plainNo[\s\S]*?\n  \}\n/);
  assert.ok(m, 'plainNo');
  const f = new Function(m[0] + 'return plainNo;')();
  assert.strictEqual(f('🟡 확인 필요 · 여왕2 1219-28·올라마 1219-13 착수 기록 없음'), '🟡 확인 필요 · 여왕2·올라마 착수 기록 없음');
  assert.strictEqual(f('쪼꼬 · 1220-49 · 해외 포털 제출 자료 대조(1220-38 뒤 순서): Orbit'), '쪼꼬 · 해외 포털 제출 자료 대조: Orbit');
  assert.strictEqual(f('1219-36~40 숫자·정리 5건'), '숫자·정리 5건');
  for (const keep of ['2026-12-20 11:00 확인', '438e8ab3-314b-8106-97d8-f8357d5843a9', 'PR #20 · 12-20 11:40', '(대기)']) assert.strictEqual(f(keep), keep);
  assert.ok(/function txt\(el, v\) \{ if \(el\) el\.textContent = plainNo\(v\); \}/.test(js) && /n\.textContent = plainNo\(text\)/.test(js), 'every text the page draws goes through plainNo');
  assert.ok(/copyText\(text,/.test(js), 'copied orders keep their numbers for the agents');
});

test('reduced motion stops every animation and transition; keyboard focus ring', () => {
  assert.ok(/@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\*,\*::before,\*::after\{animation:none !important;transition:none !important/.test(css));
  assert.ok(/button:focus-visible,a:focus-visible,input:focus-visible,summary:focus-visible,\[tabindex\]:focus-visible\{\s*outline:2px solid var\(--mint\)/.test(css));
});

test('focused text field is kept above the on-screen keyboard', () => {
  assert.ok(js.includes('window.visualViewport') && js.includes('scrollIntoView'));
});

test('long text is clamped, not overflowing', () => {
  for (const sel of ['.tt', '.al-e,.al-d,.al-p']) {
    const i = css.indexOf(sel + '{');
    assert.ok(i >= 0, sel);
    const rule = css.slice(i, css.indexOf('}', i));
    assert.ok(/-webkit-line-clamp:[23]/.test(rule) && /overflow-wrap:anywhere/.test(rule), sel + ' clamp');
  }
});


test('script parses; no external fonts, scripts, styles or images; no trackers', () => {
  new vm.Script(js);
  assert.ok(!/<script[^>]+src=/i.test(html), 'external script');
  assert.ok(!/<link[^>]+rel="stylesheet"/i.test(html), 'external stylesheet');
  assert.ok(!/@import|url\(\s*["']?https?:/i.test(css), 'remote css');
  assert.ok(!/<img\b|\.(png|jpe?g|gif|webp)\b/i.test(html), 'image');
  assert.ok(!/googletagmanager|gtag\(|adsbygoogle|google-adsense/i.test(html), 'GA4 / AdSense must stay off this page');
});

test('dynamic text is set with textContent, never innerHTML', () => {
  const bad = (js.match(/innerHTML\s*=(?!\s*"";)/g) || []);
  assert.strictEqual(bad.length, 0, bad.join(' '));
});

test('app.py keeps the three read-only routes and the optional seed import', () => {
  for (const r of ['/api/load', '/api/live', '/api/health']) assert.ok(app.includes(`@app.get("${r}")`), r);
  assert.ok(/try:\s*\n\s*from seed_data import SEED as _SEED\s*\n\s*except Exception:/.test(app), 'seed_data import inside try/except');
  assert.ok(!/@app\.(post|put|patch|delete|route)\(/.test(app), 'no write routes');
  assert.ok(!/"merge"|"push"|"rerun"|"--method",\s*"(POST|PUT|PATCH|DELETE)"|"-X",\s*"(POST|PUT|PATCH|DELETE)"/.test(app), 'no write commands');
});

test('no secrets in the command center files', () => {
  const secret = /ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|\bsk-[A-Za-z0-9]{16,}|\bntn_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|Bearer [A-Za-z0-9._-]{20,}|xox[bp]-[A-Za-z0-9-]{10,}/;
  for (const f of fs.readdirSync(path.join(root, 'command-center'))) {
    const p = path.join(root, 'command-center', f);
    if (fs.statSync(p).isFile()) assert.ok(!secret.test(fs.readFileSync(p, 'utf8')), f);
  }
});

test('own repository, kept out of search, nothing generated is committed', () => {
  assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'), 'noindex');
  const gi = read('.gitignore');
  assert.ok(/^command-center\/cache\.json$/m.test(gi), 'cache ignored');
  assert.ok(/^board\.json$/m.test(gi) && /^_site\/$/m.test(gi), 'board.json / _site ignored');
  assert.ok(!fs.existsSync(path.join(root, 'board.json')) && !fs.existsSync(path.join(root, 'command-center', 'board.json')), 'no committed board.json');
});

test('static mode: no server -> board.json { load, live }', () => {
  const block = (js.match(/\/\* static:start[\s\S]*?static:end \*\//) || [''])[0];
  assert.ok(block.includes('"board.json"') && block.includes('"api/live"'), 'live url switch');
  assert.ok(js.includes('fetch(liveUrl(), opts)') && js.includes('data = unwrapLive(data);'), 'refresh reads board.json');
  assert.ok(/var bootBoard = function \(d\) \{[\s\S]{0,120}STATIC = true;[\s\S]{0,40}if \(d\.live && d\.live\.ok\) \{ live = d\.live;/.test(js), 'boots from board.json and uses its live part at once (no second fetch)');
  assert.ok(/if \(!bootBoard\(d\)\) txt/.test(js) && /if \(bootBoard\(d\)\) return;/.test(js), 'both static paths use the same boot');
  assert.ok(/if \(!ok\) return bootStatic\(\);/.test(js), 'falls back when api/load fails');
  const vm = require('vm'); const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, ''), ctx);
  assert.ok(ctx.staticHost('monomint-lab.github.io') && ctx.staticHost('x.pages.dev'), 'Pages hosts read board.json first (no api/load 404)');
  assert.ok(!ctx.staticHost('localhost') && !ctx.staticHost('127.0.0.1') && !ctx.staticHost('github.io.evil.com'), 'local server keeps api/load first');
  assert.ok(/if \(staticHost\(location\.hostname\) && !API\)/.test(js), 'boot order switch');
});

test('v4.9.1 실시간 관리: 정적 판은 5분마다 board.json 을 새 쿼리로 다시 읽고, 상단에 갱신 시각(KST)과 지금 새로고침 단추를 보여 준다', () => {
  assert.ok(/var STATIC_REFRESH_MS = 5 \* 60 \* 1000/.test(js) && /if \(STATIC\) return STATIC_REFRESH_MS;/.test(js), 'static board refresh every 5 minutes');
  assert.ok(/return STATIC \? "board\.json" \+ "\?t=" \+ Date\.now\(\) : API \+ "api\/live";/.test(js), 'cache-busting timestamp query on board.json');
  assert.ok(/var ctrl = null, opts = \{ headers: \{ "Accept": "application\/json" \}, cache: "no-store" \}/.test(js), 'no-store fetch');
  assert.ok(html.includes('id="barSync"') && /function markSynced\(\)/.test(js) && /"갱신 " \+ hm\(new Date\(\)\.toISOString\(\)\) \+ " KST"/.test(js), 'last refreshed time (KST) in the header');
  assert.ok(/id="refreshBtn"[^>]*aria-label="지금 새로고침"/.test(html) && html.includes('class="bar-refresh-t">지금 새로고침<'), 'manual refresh button');
  assert.ok(/if \(d\.live && d\.live\.ok\) \{ live = d\.live; lastFetch = lastTry = Date\.now\(\); liveFailed = false; markSynced\(\); \}/.test(js), 'boot marks the sync time');
  assert.ok(js.includes('alerts_summary && live.alerts_summary.refresh_sec'), 'server mode keeps refresh_sec');
});

test('module 5: service status summary (pure) feeds the 라이브 서비스 KPI', () => {
  const block = (js.match(/\/\* svc:start[\s\S]*?svc:end \*\//) || [''])[0];
  assert.ok(block, 'svc block');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={svcSummary,svcDirSummary,svcLine,svcState,svcIndex};', ctx);
  const f = ctx.f;
  const apps = [{ name: 'A', url: 'https://x/a' }, { name: 'B', url: 'https://x/b' }, { name: 'C', url: 'https://x/c' }, null];
  const services = [{ url: 'https://x/a', ok: true, status: 200, ms: 120, ga: true, ads: true },
    { url: 'https://x/b', ok: false, status: 404, ms: 50, ga: false, ads: false }, 'junk'];
  const sum = f.svcSummary(apps, services);
  assert.strictEqual([sum.total, sum.ok, sum.fail, sum.unknown, sum.ga, sum.ads].join(','), '3,1,1,1,1,1');
  assert.strictEqual(sum.down.join(','), 'B');
  assert.strictEqual(f.svcState(undefined) + f.svcState({ ok: true }) + f.svcState({ ok: false }), 'unknownokfail');
  // v4.9.2: 하단 서비스 KPI 도 서비스 바로가기(live.directory)와 같은 수로 센다 — 상단 서비스 칸 · 서랍과 같은 분모(12/12 vs 43/43 불일치 해소)
  const dsum = f.svcDirSummary({ ok: true, rows: [
    { name: 'A', url: 'https://x/a', live: { ok: true, status: 200, ms: 120 } },
    { name: 'B', url: 'https://x/b', live: { ok: false, status: 404, ms: 50 } },
    { name: 'C', url: 'https://x/c', live: null },
    { name: 'D', url: '', live: null }, null] });
  assert.strictEqual([dsum.total, dsum.ok, dsum.fail, dsum.unknown, dsum.prep, dsum.all].join(','), '3,1,1,1,1,4', 'address rows are the denominator; no-url rows are 준비 중');
  assert.strictEqual(dsum.down.join(','), 'B');
  assert.strictEqual(f.svcDirSummary({ ok: true, rows: [...Array(43)].map((_, i) => ({ name: 'S' + i, url: 'https://s' + i + '.example/', live: { ok: true, ms: 100 } })) }).total, 43, '43/43 like the service tile');
  assert.strictEqual(f.svcDirSummary({ ok: true, rows: [{ name: 'js', url: 'javascript:alert(1)' }] }).prep, 1, 'only https addresses count');
  assert.strictEqual(f.svcDirSummary(null), null);
  assert.strictEqual(f.svcDirSummary({ ok: false, rows: [{ name: 'A', url: 'https://x/a' }] }), null);
  assert.strictEqual(f.svcDirSummary({ ok: true, rows: [] }), null);
  assert.ok(/var svc = svcSummary\(\(P && P\.liveApps\) \|\| \[\], live && live\.services\);\s*var svcDir = svcDirSummary\(live && live\.directory\);\s*if \(svcDir\) svc = svcDir;\s*var k = dashKpi\(items, mergedRepos\(\), svc,/.test(js), 'the directory count feeds the 라이브 서비스 KPI when the directory was read');
  assert.ok(/svc = svcDirSummary\(live && live\.directory\) \|\| svc;/.test(js), 'the 관리 한눈에 service tile and the KPI share the same summary');
  assert.ok(/k\.svcOk \+ "\/" \+ k\.svcTotal/.test(js) && /bad\.hidden = !k\.svcFail/.test(js), 'ok/total, red badge only when something is down');
  assert.ok(/모두 정상" \+ \(svc\.prep \? " · 준비 중 " \+ svc\.prep/.test(js), 'KPI subtitle mentions 준비 중 like the tile');
  assert.ok(!/innerHTML\s*=\s*[^"]/.test(block), 'textContent only');
});


test('v4.3 운영 한눈에: token use, promo numbers, PR review, decisions, service checks (pure, never guesses)', () => {
  const block = (js.match(/\/\* glance:start[\s\S]*?glance:end \*\//) || [''])[0];
  assert.ok(block, 'glance block');
  assert.ok(!/innerHTML|fetch\(|document\./.test(block), 'pure: no DOM, no network');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={glanceStamp,glanceUsage,glancePromo,glancePr,glanceGate,glanceSvc};', ctx);
  const f = ctx.f;
  const now = Date.UTC(2026, 11, 17, 13, 30);  // 12-17 22:30 KST
  assert.strictEqual(f.glanceStamp('12-17 21:30', now, 540), Date.UTC(2026, 11, 17, 12, 30));
  assert.strictEqual(f.glanceStamp('12-16 오전 (대표님 화면)', now, 540), Date.UTC(2026, 11, 16, 14, 59), 'date only = that day 23:59');
  assert.strictEqual(f.glanceStamp('없음', now, 540), 0);
  // ① 표를 못 읽으면 '못 봄'과 이유만
  const none = f.glanceUsage(undefined, now, 540);
  assert.strictEqual(none.state + '|' + none.chip, 'unseen|못 봄');
  assert.ok(/못 봄/.test(none.line) && !/\d+%/.test(none.line), 'no number when nothing was read');
  assert.ok(/통합/.test(f.glanceUsage({ ok: false, rows: [], why: '노션 표를 못 읽음(통합 연결 확인 필요)' }, now, 540).line), 'reason shown');
  const u = f.glanceUsage({ ok: true, rows: [
    { who: '여왕1', used: '8%', elapsed: '37%', verdict: '더 쓰기', reset: '일요일 19:00', checked: '12-17 21:00' },
    { who: '햄찌', used: '75%', elapsed: '48%', verdict: '아끼기', reset: '일요일 01:00', checked: '12-17 20:00' },
    { who: '쪼꼬', used: '미확인', elapsed: '미확인', verdict: '미확인', reset: '금요일 07:57', checked: '12-17 20:50 (직접 못 봄)' },
    { who: '꼬망', used: '오늘 54%', elapsed: '30%', verdict: '아끼기', reset: '매일 04:00', checked: '12-16 09:34' },
  ] }, now, 540);
  assert.strictEqual(u.line, '아끼기 1 · 더 쓰기 1 · 못 봄 2');
  assert.strictEqual(u.state + '|' + u.chip, 'warn|아끼기 1');
  assert.ok(/꼬망 · 못 봄\(하루 넘음, 마지막 오늘 54%\)/.test(u.body), 'day-old number is 못 봄 but keeps the last value');
  assert.ok(/쪼꼬 · 못 봄 · 초기화 금요일 07:57/.test(u.body) && /여왕1 · 8% \/ 지난 시간 37% · 더 쓰기 · 초기화 일요일 19:00/.test(u.body), 'reset time on every row');
  // ② 홍보: 마지막 줄, 못 봄은 못 봄
  assert.strictEqual(f.glancePromo(null).chip, '못 봄');
  const pr = f.glancePromo({ ok: true, rows: [{ date: '2026-12-16', channel: '스레드', topic: 'A', numbers: '좋아요 0' }, { date: '2026-12-17', channel: '스레드', topic: 'B', numbers: '좋아요·댓글 못 봄' }] });
  assert.strictEqual(pr.line, '12-17 스레드 B · 좋아요·댓글 못 봄');
  assert.strictEqual(pr.chip, '못 봄');
  // ③ PR·알림
  const p = f.glancePr([{ short: 'Hub', prs: [{ number: 37, ci: 'failure', title: 't' }, { number: 38, ci: 'success' }] }, { short: 'X', prs: [] }], [{ level: 'P1' }], 2);
  assert.strictEqual(p.line, '열린 PR 2 · 충돌·실패 1 · 검토 기다림 2 · 경고 확인 1');
  assert.strictEqual(p.chip, '이상');
  assert.strictEqual(f.glancePr([], [], 0).chip, '정상');
  // ④ 결정 ⑤ 서비스
  assert.strictEqual(f.glanceGate(['a'], ['1217-6 · b'], '대표님').line, '결정이 필요한 일 2건 · 머지 결정 1');
  assert.strictEqual(f.glanceGate([], [], '대표님').chip, '없음');
  assert.strictEqual(f.glanceSvc({ total: 3, ok: 2, fail: 1, unknown: 0, slow: 0 }, [], '12-17 22:07').line, '응답 2/3 · 응답 없음 1 · 12-17 22:07 확인');
  assert.strictEqual(f.glanceSvc({ total: 3, ok: 0, fail: 0, unknown: 3 }, [], '').chip, '확인 전');
  // 화면: KPI 아래 5줄, 누르면 서랍
  assert.ok(html.includes('<div class="tlist glance" id="glanceList" aria-labelledby="glTitle"></div>'), 'markup under the KPIs');
  assert.ok(/renderGlance\(items, jobs, svc\);\s*renderCmd\(jobs, svc, dec, names, k\);\s*renderFmt\(\);\s*renderBoard\(items\);/.test(js), 'drawn with the dashboard (v4.9: + 형식 확인 필요)');
  assert.ok(/glanceUsage\(live && live\.usage, now, off\)/.test(js) && /glancePromo\(live && live\.promo\)/.test(js), 'reads only live.usage / live.promo');
  assert.ok(/"usagePageId": "[0-9a-f-]{36}"/.test(profileText) && /"promoPageId": "[0-9a-f-]{36}"/.test(profileText), 'profile names the two notion tables');
});

test('module 4: optional Worker API from <meta name="cc-api">, https only, board.json fallback', () => {
  assert.ok(html.includes('<meta name="cc-api" content="">'), 'meta present and empty (no account yet)');
  const block = (js.match(/\/\* static:start[\s\S]*?static:end \*\//) || [''])[0];
  const vm = require('vm'); const ctx = { document: { querySelector: () => null } };
  vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, ''), ctx);
  assert.strictEqual(ctx.apiBase(''), ''); assert.strictEqual(ctx.apiBase(null), '');
  assert.strictEqual(ctx.apiBase('https://cc.acme.workers.dev'), 'https://cc.acme.workers.dev/');
  assert.strictEqual(ctx.apiBase(' https://api.example.com/cc/ '), 'https://api.example.com/cc/');
  ['http://cc.acme.workers.dev', 'javascript:alert(1)', '//evil.com', 'https://a.com/../x', 'https://a.com/?q=1', 'https://user@a.com/'].forEach((v) =>
    assert.strictEqual(ctx.apiBase(v), '', v));
  assert.strictEqual(ctx.liveUrl(), 'api/live', 'no meta -> same-origin api/live as before');
  assert.ok(js.includes('fetch(API + "api/load", jsonOpts)'), 'boot asks the Worker when set');
  assert.ok(/if \(!ok\) return bootStatic\(\);/.test(js), 'Worker 503 (no snapshot yet) still falls back to board.json');
  const ci = read('.github/workflows/ci.yml');
  assert.ok(ci.includes('node tests/worker.test.mjs'), 'worker tests run in CI');
  assert.ok(!/database_id = "[^"]+"/.test(read('worker/wrangler.toml')), 'no D1 id committed before [확인]');
});

test('Pages workflow: board.json built from secrets, never committed, read-only', () => {
  const pg = read('.github/workflows/pages.yml');
  assert.ok(pg.includes('NOTION_TOKEN: ${{ secrets.NOTION_TOKEN }}') && pg.includes('GH_TOKEN: ${{ github.token }}'), 'tokens from secrets');
  assert.ok(pg.includes('python3 scripts/build_board.py --out _site/board.json'), 'build step');
  assert.ok(pg.includes('actions/upload-pages-artifact') && pg.includes('actions/deploy-pages'), 'deploy');
  assert.ok(/cron: "2,12,22,32,42,52 \* \* \* \*"/.test(pg) && pg.includes('workflow_dispatch'), 'schedule: every 10 minutes, and 수박이 can run it by hand');
  assert.ok(/PRIVATE: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN != '' && secrets\.CLOUDFLARE_ACCOUNT_ID != '' \}\}/.test(pg) && /if: env\.PRIVATE == 'true'[\s\S]*?wrangler@3 pages deploy _site/.test(pg), 'v4.6: private board goes to Cloudflare Pages only when the secrets exist');
  assert.ok(/Public page keeps only a moved note[\s\S]*?rm -rf _site && mkdir _site/.test(pg), 'v4.6: then the public page holds no numbers');
  assert.ok(/DEC_SAME = !!\(j && j\.ok && j\.decide && j\.access\)/.test(js) && /fetch\(\(DEC_SAME \? "" : API\) \+ "api\/decide"/.test(js), 'v4.6: behind Access the page decides through the same address, no password');
  assert.ok(pg.includes("github.event.repository.private == false"), 'scheduled runs skipped while private');
  assert.ok(/contents: read/.test(pg) && !/contents: write/.test(pg), 'no repo writes');
  assert.ok(!/echo[^\n]*NOTION_TOKEN|git (add|commit|push)/.test(pg), 'token not echoed, nothing committed');
  const b = read('scripts/build_board.py');
  assert.ok(!/print\([^)]*token/i.test(b), 'token not printed');
  assert.ok(b.includes('def redact(') && b.includes('scrub_live('), 'masks emails / phones / tokens');
});

test('alerts: one rules module, computed on the server inside /api/live', () => {
  assert.ok(/try:\s*\n\s*import alerts as _alerts\s*\n\s*except Exception:/.test(app), 'alerts import inside try/except');
  assert.ok(/"alerts": alert_list,/.test(app) && /"alerts_summary": alert_summary,/.test(app), '/api/live carries alerts');
  assert.ok(/"alerts_state": alert_state,/.test(app), 'cooldown state kept in cache.json');
  for (const f of ['mergeable', 'mergeStateStatus', 'detailsUrl', 'oid', 'author{name user{login}}']) assert.ok(app.includes(f), 'graphql ' + f);
  assert.ok(/_graphql_query\(False\)/.test(app), 'falls back to the v3.0 query');
  assert.ok(!/^\s*(import|from)\s+(subprocess|requests|urllib|http|socket)\b/m.test(rules), 'rules make no calls');
  for (const sig of ['ci_fail', 'bot_ci_fail', 'repeat_fail', 'pr_conflict', 'pr_behind', 'pr_stale', 'backlog_wait', 'merge_gap', 'degraded']) {
    assert.ok(rules.includes('"' + sig + '"'), sig);
  }
  assert.ok(/"cooldownMin": 30,/.test(rules) && /"refreshSec": 60,/.test(rules), '30 min cooldown, 60 s refresh');
  assert.ok((rules.match(/"prompt: @%s /g) || []).length >= 5, 'prompt: lines start with prompt: @agent');
  assert.ok(ci.includes('run: python3 tests/command_center_alerts.py'), 'CI runs the rules tests');
});

test('alerts: banner stays, the 확인 필요 list and tab badge are gone from 설정 (v4.6)', () => {
  assert.ok(/<p class="warn" id="warn" role="status"><\/p>/.test(html), 'banner');
  assert.ok(!html.includes('id="alertsCard"') && !html.includes('id="alertBadge"'), 'no 확인 필요 card, no tab badge');
  assert.ok(/\.warn \.wgo\{[^}]*min-height:44px/.test(css), '44px taps');
  assert.ok(/fetchLive\(false\);\s*\}, 5000\)/.test(js) && js.includes('refresh_sec'), '60 s refresh while visible');
});


test('profile.json: schema 1 with org, repos, agents, notion, links and alerts', () => {
  const doc = JSON.parse(profileText);
  assert.strictEqual(doc.schemaVersion, 1);
  const p = doc.profile;
  assert.ok(p.id && p.displayName && p.brand && p.brand.mark && p.brand.mark.length <= 2, 'brand');
  assert.ok(typeof p.github.owner === 'string' && Array.isArray(p.github.repos) && p.github.repos.length >= 1, 'repos');
  const keys = new Set();
  for (const r of p.github.repos) {
    assert.ok(/^[A-Za-z0-9_-]{1,40}$/.test(r.key) && /^[A-Za-z0-9._-]{1,100}$/.test(r.name), 'repo ' + r.key);
    assert.ok(!keys.has(r.key), 'duplicate ' + r.key); keys.add(r.key);
  }
  const ids = new Set();
  for (const a of p.agents) {
    assert.ok(a.id && a.name && Array.isArray(a.repos), 'agent ' + a.id);
    assert.ok(!ids.has(a.id), 'duplicate agent ' + a.id); ids.add(a.id);
    for (const k of a.repos) assert.ok(k === '*' || keys.has(k), a.id + ' covers unknown repo ' + k);
  }
  assert.ok(p.agents.some((a) => a.repos.includes('*')), 'one controller agent covers every repo');
  assert.ok(Array.isArray(p.notion.waitTags) && p.alerts && Array.isArray(p.links.notion) && Array.isArray(p.liveApps));
});

test('profile.json and the export path hold no tokens, keys, emails or phones', () => {
  const doc = JSON.parse(profileText);
  const walkKeys = (o, out = []) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { out.push(k); walkKeys(o[k], out); } return out; };
  assert.ok(!walkKeys(doc).some((k) => /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|cookie)/i.test(k)), 'secret-looking key');
  assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(profileText), 'email');
  assert.ok(!/(?:\+\d{1,3}[\s.-]?)?\(?\b\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{4}\b/.test(profileText), 'phone');
  assert.ok(js.includes('var SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|cookie)/i;'), 'page checks keys');
  assert.ok(/var sec = findSecrets\(DOC\);\s*if \(sec\.length\) \{ setMsg\(t\("exportBlocked"/.test(js), 'export refuses secrets');
  assert.ok(/var sec = findSecrets\(doc\);\s*if \(sec\.length\) return t\("e_secret"/.test(js), 'import refuses secrets');
  assert.ok(/_SECRET_KEY = re\.compile\(/.test(app) && app.includes('_strip_secrets('), 'server strips secret-looking keys');
});

test('whitelabel: no org names in index.html, app.py or alerts.py outside the default profile', () => {
  const org = /MonoMint|Monomint|monomint-lab|꼬망|소피|햄찌|쪼꼬|수박이|올라마|Carpe\.diem|433e8ab3/;
  const strip = (t) => t.replace(/"monomint\.command\.[a-z.]+v1"/g, '""');
  const hit = (t) => (strip(t).match(new RegExp('.{0,30}(' + org.source + ').{0,30}')) || [''])[0];
  assert.ok(!org.test(strip(html)), 'index.html: ' + hit(html));
  assert.ok(!org.test(strip(app)), 'app.py: ' + hit(app));
  const rulesNoDefaults = rules.replace(/^DEFAULTS = \{[\s\S]*?^\}/m, '');
  assert.ok(!org.test(rulesNoDefaults.replace(/^\s*#.*$/gm, '')), 'alerts.py outside DEFAULTS: ' + hit(rulesNoDefaults));
  assert.ok(/PROFILE_FILE = os\.environ\.get\("PROFILE_FILE"\)/.test(app), 'profile file is configurable');
});

test('settings: profile editor, localStorage v1, import preview, undo, reset, filled-defaults line', () => {
  assert.ok(js.includes('var PROFILE_KEY = "monomint.command.profile.v1";'));
  for (const id of ['setForm', 'setSave', 'setUndo', 'setReset', 'setExport', 'setImportBtn', 'setImport', 'setPreview', 'setPvApply', 'setPvCancel', 'setFilled', 'setMsg', 'setNote'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(/<input id="setImport" type="file" accept="application\/json,\.json" hidden \/>/.test(html), 'file input stays hidden behind a 44px button');
  assert.ok(js.includes('filled: "일부 설정이 기본값입니다'), 'filled-defaults line');
  assert.ok(/export → replace|command-center\/profile\.json 교체/.test(js + readme), 'export → profile.json note');
  assert.ok(/contrast\(acc, cssHex\("--card"\)\) >= 4\.5/.test(js), 'accent only with 4.5:1 contrast');
  assert.ok(/var STR = \{\s*ko: \{/.test(js) && /\n    en: \{/.test(js), 'ko / en string table');
  assert.ok(/\.set-f input,\.set-f select\{[^}]*min-height:44px/.test(css), '44px fields');
});

test('pluggable agents: chat chips, team and send link are drawn from agents[]', () => {
  for (const id of ['teamGrid', 'oneShot', 'notionLinks', 'webLinks']) {
    assert.ok(new RegExp(`id="${id}"[^>]*>\\s*</div>`).test(html), id + ' starts empty');
  }
  assert.ok(!/class="mchip"|class="member"/.test(html), 'no hard-coded cards');
  assert.ok(js.includes('function renderShell()') && js.includes('function agents()') && js.includes('function controller()'));
  assert.ok(/function chatTargets\(\)[\s\S]*?a\.mention && a\.preset/.test(js), 'chips = agents with a preset, plus 전체');
  assert.ok(/"prompt:@" \+ x\.name \+ " " \+ \(r\.text \? t\("handoff"\) : x\.preset\)/.test(js), 'one send link: preset when empty, hand-off when a line is typed');
});


// ── PR D: 종합 보드 ─────────────────────────────────
const boardSrc = (js.match(/\/\* board:start[^\n]*\n([\s\S]*?)\/\* board:end \*\//) || [])[1] || '';
function boardLib() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(boardSrc + '\nthis.boardItems = boardItems; this.boardFilter = boardFilter; this.BOARD_COLS = BOARD_COLS; this.boardEasy = boardEasy; this.boardUiCol = boardUiCol; this.boardView = boardView; this.boardTally = boardTally;', ctx);
  return ctx;
}
const BCFG = {
  repos: [{ key: 'global', name: 'Acme.Web', abbr: 'Web' }, { key: 'api', name: 'Acme.Api', abbr: 'Api' }],
  agents: [{ id: 'ann', name: 'Ann', repos: ['api'] }, { id: 'lead', name: 'Lead', repos: ['*'] }],
  waitTags: ['CEO-review', 'Lead-review'], decisionTag: 'CEO-review',
  ageHours: (w) => (w === 'old' ? 48 : 1)
};
const BREPOS = [{ key: 'global', merged_today: 2, prs: [
  { number: 1, title: 'feat(ui): 새 화면', ci: 'success', url: 'https://github.com/acme/web/pull/1', created_at: '2026-01-01T00:00:00Z' },
  { number: 2, title: 'fix: 버그', draft: true },
  { number: 3, title: 'chore: 정리', mergeable: 'CONFLICTING' },
  { number: 4, title: 'feat: 실패', ci: 'failure' },
  { number: 5, title: 'feat: 도는 중', ci: 'pending' }] }];
const BNOTION = [
  { text: '[완료] Ann · 2026-01-01 10:00 · Acme.Api — 결제 화면 정리 → PR #9 → 다음: 테스트', who: 'Ann', when: 'new' },
  { text: '[완료] Ann · 아주 예전 일', when: 'old' },
  { text: '[CEO-review] Lead · 2026-01-01 10:00 — 가격 정책 결정 (2시간)', when: 'new' },
  { text: '[Lead-review] Ann — 문구 검토', when: 'new' },
  { text: '[Lead-review] Ann — 문구 검토', when: 'new' },
  { text: '[착수] Ann — 알림 설계', who: 'Ann', when: 'new' }];
const BALERTS = [{ id: 'a1', level: 'P0', title: 'CI 3회 연속 실패', repo: 'global', actionable: true }];

test('board: pure classifier puts every source into 대기 / 진행중 / PR검수 / 완료', () => {
  assert.ok(boardSrc.length > 500, 'board:start … board:end block');
  assert.ok(!/document|window|localStorage|fetch\(/.test(boardSrc), 'board block is pure (no DOM, no network)');
  const b = boardLib();
  assert.deepStrictEqual(Array.from(b.BOARD_COLS), ['wait', 'doing', 'review', 'done']);
  const items = b.boardItems(BREPOS, BNOTION, BALERTS, BCFG);
  const by = (c) => items.filter((x) => x.col === c);
  assert.strictEqual(by('review').length, 1, 'only the green PR waits for review');
  assert.strictEqual(by('doing').length, 5, 'draft, conflict, failure, pending + 착수');
  assert.strictEqual(by('done').length, 2, 'fresh [완료] + merged today; old [완료] dropped');
  assert.strictEqual(by('wait').length, 3, 'P0 alert + CEO line + one deduped Lead line');
  assert.strictEqual(items.length, by('wait').length + by('doing').length + by('review').length + by('done').length);
  const mine = items.filter((x) => x.mine);
  assert.strictEqual(mine.length, 2, 'decision tag line + P0 alert are mine');
  assert.ok(mine.some((x) => /가격 정책 결정/.test(x.title)));
  assert.ok(!items.some((x) => /^\[|\d{4}-\d\d-\d\d|PR #9|→/.test(x.title)), 'titles are easy: no tags, dates or arrows');
  assert.ok(by('review')[0].title.indexOf('feat(') < 0, 'conventional prefix removed');
  assert.ok(by('done').some((x) => /오늘 머지 2건/.test(x.title)));
  const states = by('doing').map((x) => x.state).join('|');
  for (const s of ['초안', '충돌', '실패', '진행']) assert.ok(states.includes(s), 'doing state ' + s);
  assert.strictEqual(b.boardFilter(items, 'mine', '').length, 2);
  assert.strictEqual(b.boardFilter(items, 'doing', '').length, 6, 'doing filter = 진행중 + PR검수');
  assert.strictEqual(b.boardFilter(items, 'done', '').length, 2);
  assert.strictEqual(b.boardFilter(items, 'all', 'api').every((x) => x.repo === 'api'), true);
  assert.ok(b.boardFilter(items, 'all', 'api').length >= 2, 'Ann lines land on her repo');
  assert.strictEqual(b.boardItems([], [], [], BCFG).length, 0, 'empty input, empty board');
  // 화면 기준: 내 결정(mine)은 「내 확인 대기」 칸으로 간다.
  assert.strictEqual(b.boardView(items, 'mine', '').length, 3, 'green PR + decision line + P0 alert wait for me');
  assert.ok(b.boardView(items, 'mine', '').every((x) => b.boardUiCol(x) === 'review'));
  assert.strictEqual(b.boardView(items, 'doing', '').length, items.length - 2, 'open work = everything not done');
  const tl = b.boardTally(items);
  assert.deepStrictEqual([tl.wait, tl.doing, tl.review, tl.done, tl.total], [1, 5, 3, 2, items.length]);
  assert.ok(items.some((x) => x.state === '자동 점검 통과 — 확인 기다리는 중'), 'plain words for the green PR');
});

test('v4.9.1 board 담당: 배정·대기·지시 줄은 글쓴이가 아니라 받는이(→)가 담당으로 선다', () => {
  const b = boardLib();
  const notion = [
    { text: '[배정→Ann] Lead · 12-20 14:00 · 1220-93 · StudyQuest 검사 추가', when: 'new' },
    { text: '[지시→Ann] 1220-71 작업 기록 정리 지금 착수하라', when: 'new' },
    { text: '[대기→Lead] Ann · 12-20 14:00 · 1220-94 · 다음 구역 점검', when: 'new' },
  ];
  const items = b.boardItems([], notion, [], BCFG);
  const a = items.filter((x) => /StudyQuest 검사/.test(x.title))[0];
  assert.ok(a && /^Ann · /.test(a.title) && a.who === 'Ann', '배정은 받는이 Ann: ' + (a && a.title));
  assert.ok(a.title.indexOf('Lead') < 0, '글쓴이 Lead 가 제목에 없음');
  const j = items.filter((x) => /작업 기록 정리/.test(x.title))[0];
  assert.ok(j && /^Ann · /.test(j.title), '지시→Ann 도 Ann: ' + (j && j.title));
  const w = items.filter((x) => /다음 구역 점검/.test(x.title))[0];
  assert.ok(w && /^Lead · /.test(w.title), '대기→Lead 는 Lead: ' + (w && w.title));
});

test('chat: one box for @name, /btw and /library; draft saved for hand-off', () => {
  assert.ok(/function chatParse\(v\)/.test(js) && /function putTarget\(name\)/.test(js) && /function syncSend\(markCopied\)/.test(js));
  assert.ok(js.includes('localStorage.setItem("mention.draft"'), 'hand-off draft key unchanged');
  assert.ok(/if \(go\) go\.hidden = !!x;/.test(js), '보내기 turns into @이름에게 보내기 when a name is in front');
  assert.ok(/if \(send && !send\.hidden\) send\.click\(\); else go\.click\(\);/.test(js), 'Enter sends');
  assert.ok(/\.mchip\{[\s\S]*?min-height:44px/.test(css), '44px chips');
  assert.ok(profileText.includes('"decisionLabel"'), 'profile has the decision label');
});


// ── PR E: 웹 AI + CLI 공용 오케스트레이션 ───────────────
const orchSrc = (js.match(/\/\* orch:start[^\n]*\n([\s\S]*?)\/\* orch:end \*\//) || [])[1] || '';
function orchLib() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(orchSrc + '\nthis.L = { orchValidateTask, orchValidateResult, orchTask, orchPrompt, orchParse, orchNotionLine, orchBoardItems, orchNewId, ORCH_TASK_KEYS, ORCH_TASK_NEED, ORCH_RESULT_KEYS, ORCH_RESULT_NEED, ORCH_STATUSES };', ctx);
  return ctx.L;
}
const T1 = { v: 1, id: 't-20261213-0930-kq7m', from: 'Lead', to: 'Ann', repo: 'web', title: '결제 화면 문구 정리', body: '버튼 문구를 쉬운 말로', createdAt: '2026-12-13T00:30:00Z', links: ['https://github.com/acme/web/issues/3'] };
const R1 = { v: 1, taskId: 't-20261213-0930-kq7m', by: 'Ann', status: 'needs_review', summary: '문구를 바꾸고 PR을 올렸어요', pr: 'https://github.com/acme/web/pull/9', ci: 'success', finishedAt: '2026-12-13T01:00:00Z' };

test('orchestration: Task/Result v1 checks match the schema files and orchestration.py', () => {
  assert.ok(orchSrc.length > 1000, 'orch:start … orch:end block');
  assert.ok(!/document|window|localStorage|fetch\(/.test(orchSrc), 'orch block is pure');
  const L = orchLib();
  const ts = JSON.parse(read('command-center/schemas/task.v1.json')), rs = JSON.parse(read('command-center/schemas/result.v1.json'));
  assert.deepStrictEqual(Object.keys(ts.properties).sort(), Array.from(L.ORCH_TASK_KEYS).sort());
  assert.deepStrictEqual(ts.required.slice().sort(), Array.from(L.ORCH_TASK_NEED).sort());
  assert.deepStrictEqual(Object.keys(rs.properties).sort(), Array.from(L.ORCH_RESULT_KEYS).sort());
  assert.deepStrictEqual(rs.required.slice().sort(), Array.from(L.ORCH_RESULT_NEED).sort());
  assert.deepStrictEqual(Array.from(L.ORCH_STATUSES), rs.properties.status.enum);
  const py = read('command-center/orchestration.py');
  assert.ok(py.includes(ts.properties.id.pattern), 'same id pattern in python');
  assert.deepStrictEqual(Array.from(L.orchValidateTask(T1)), []);
  assert.deepStrictEqual(Array.from(L.orchValidateResult(R1)), []);
  for (const [k, v] of [['id', 'T 1'], ['title', ''], ['createdAt', '2026-12-13 09:30'], ['links', ['http://x.y']], ['extra', 1], ['v', 2]]) {
    assert.ok(L.orchValidateTask(Object.assign({}, T1, { [k]: v })).length, 'task ' + k);
  }
  for (const [k, v] of [['status', 'ok'], ['pr', 'https://evil.example/pull/1'], ['ci', 'green'], ['notionLine', 'a\nb'], ['finishedAt', '어제']]) {
    assert.ok(L.orchValidateResult(Object.assign({}, R1, { [k]: v })).length, 'result ' + k);
  }
  for (const body of ['ghp_ABCDEFGHIJKLMNOP', 'a.b@example.com', '010-1234-5678']) assert.ok(L.orchValidateTask(Object.assign({}, T1, { body })).length, 'leak ' + body);
  assert.deepStrictEqual(Array.from(L.orchValidateTask(Object.assign({}, T1, { body: 't-20261213-0930-0412 2026-12-13T00:30:00Z PR #16' }))), [], 'dates and ids are not phones');
});

test('orchestration: new task, prompt, paste parsing, Notion line and board cards', () => {
  const L = orchLib();
  let i = 0;
  const rnd = () => [0.1, 0.5, 0.9, 0.3][i++ % 4];
  const t = L.orchTask({ from: 'Lead', to: 'Ann', repo: 'web', title: '  알림 설계  ', body: '', links: ['https://a.b/c', 'http://no'] }, new Date('2026-12-13T00:30:00Z'), rnd);
  assert.ok(/^t-20261213-0030-[a-z]{4}$/.test(t.id), t.id);
  assert.strictEqual(t.title, '알림 설계');
  assert.ok(!('body' in t) && t.links.length === 1);
  assert.deepStrictEqual(Array.from(L.orchValidateTask(t)), []);
  const p = L.orchPrompt(t, 'Acme.Web');
  assert.ok(p.startsWith('prompt: @Ann [Acme.Web] 알림 설계') && p.includes('task ' + t.id) && p.includes('Result JSON v1') && p.includes('[완료] Ann'), p);
  const tasks = [t, Object.assign({}, T1)];
  // [완료] line without a task number → the only open task for that agent
  let r = L.orchParse('끝!\n[완료] Ann · 2026-12-13 10:05 · Acme.Web — 알림 설계를 마쳤어요 → https://github.com/acme/web/pull/12', { tasks: [t], offMin: 540 });
  assert.ok(r.ok, JSON.stringify(r.errs));
  assert.strictEqual(r.result.taskId, t.id);
  assert.strictEqual(r.result.status, 'done');
  assert.strictEqual(r.result.summary, '알림 설계를 마쳤어요');
  assert.strictEqual(r.result.pr, 'https://github.com/acme/web/pull/12');
  assert.strictEqual(r.result.finishedAt, '2026-12-13T01:05:00Z', 'profile time zone → UTC');
  // two open tasks for Ann → must name the task
  r = L.orchParse('[완료] Ann · 요약', { tasks });
  assert.ok(!r.ok && /여러 개/.test(r.errs[0]));
  r = L.orchParse('[막힘] Ann · 2026-12-13 10:05 · web — 권한이 필요해요 · task ' + T1.id, { tasks, offMin: 540 });
  assert.ok(r.ok && r.result.status === 'blocked' && r.result.taskId === T1.id && r.result.summary === '권한이 필요해요', JSON.stringify(r));
  // JSON inside a fenced answer
  r = L.orchParse('결과입니다\n```json\n' + JSON.stringify(R1) + '\n```', { tasks });
  assert.ok(r.ok && r.task && r.task.id === T1.id);
  for (const bad of ['', '메모', '{"taskId":"t-x"', '[완료] Bob · 요약', '[완료] Ann · x — a.b@example.com · task ' + T1.id]) {
    assert.ok(!L.orchParse(bad, { tasks }).ok, 'refuse: ' + bad);
  }
  assert.strictEqual(L.orchNotionLine(R1, T1, '2026-12-13 10:00'), '[검수] Ann · 2026-12-13 10:00 · web — 문구를 바꾸고 PR을 올렸어요 → https://github.com/acme/web/pull/9');
  const items = L.orchBoardItems([t, T1], [R1, Object.assign({}, R1, { status: 'blocked', finishedAt: '2026-12-13T00:50:00Z' })]);
  assert.strictEqual(items.length, 2, 'one card per task, latest result wins');
  const byId = (id) => items.find((x) => x.id === id);
  assert.strictEqual(byId('res:' + T1.id).col, 'review');
  assert.strictEqual(byId('task:' + t.id).col, 'doing');
  assert.strictEqual(L.orchBoardItems([], [Object.assign({}, R1, { status: 'done' })])[0].col, 'done');
  assert.strictEqual(L.orchBoardItems([], [Object.assign({}, R1, { status: 'blocked' })])[0].col, 'wait');
});

test('orchestration: the task store and bridge stay, with no panel on the screen', () => {
  assert.ok(js.includes('"monomint.command.orch.v1"'), 'local store key');
  assert.ok(js.includes('orchBoardItems(orchStore().tasks, orchAllResults())'), 'tasks and results still feed the home');
  assert.ok(!/\.submit\(\)|postMessage\(/.test(js), 'no auto-send');
  assert.ok(js.includes('id: "naChan"') && js.includes('id: "naUrl"'), 'channel fields in the agent editor');
  assert.ok(app.includes('import orchestration as _orch') && app.includes('"results": results') && app.includes('"bridge": bridge_info'), 'server reads the outbox');
  assert.ok(read('.gitignore').includes('command-center/bridge/*'), 'queue files stay out of git');
});


// ── 모듈2: 지시 작성기 (brief 구간 · 순수 함수 · 토큰 0원) ───────────────
const briefSrc = (js.match(/\/\* brief:start[^\n]*\n([\s\S]*?)\/\* brief:end \*\//) || [])[1] || '';
function briefLib() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(orchSrc + '\n' + briefSrc + '\nthis.B = { briefCtx, briefParse, briefAsk, briefApply, briefLine, briefTask, briefQuality, briefRepoName, orchValidateTask };', ctx);
  return ctx.B;
}
const BLOAD = { profile: { schemaVersion: 1, profile: {
  agents: [{ name: 'Ann', emoji: '🌸' }, { name: 'Ann2', emoji: '🌸' }, { name: 'Bob' }],
  github: { repos: [{ key: 'web', name: 'Acme.Web', short: 'Web' }, { key: 'api', name: 'Acme.Api' }] } } } };

test('brief: pure block after orch, no screen or network', () => {
  assert.ok(briefSrc.length > 1000, 'brief:start … brief:end block');
  assert.ok(!/document|window|localStorage|fetch\(/.test(briefSrc), 'brief block is pure');
  assert.ok(js.indexOf('/* brief:start') > js.indexOf('/* orch:end */'), 'brief sits after orch (uses orchTask)');
});

test('brief: load object from server or board.json gives the same candidates', () => {
  const B = briefLib();
  const a = B.briefCtx(BLOAD);
  assert.strictEqual(a.agents.map((x) => x.name).join(), 'Ann,Ann2,Bob');
  assert.strictEqual(a.repos.map((x) => x.key).join(), 'web,api');
  const legacy = B.briefCtx({ team: [{ name: 'Ann' }], repos: [{ key: 'web' }] });
  assert.strictEqual(legacy.agents.map((x) => x.name).join(), 'Ann');
  assert.strictEqual(JSON.stringify(B.briefCtx(null)), JSON.stringify({ agents: [], repos: [] }));
});

test('brief: one line is split into owner, repo, stage, done and due', () => {
  const B = briefLib(); const c = B.briefCtx(BLOAD);
  let d = B.briefParse('@Ann2 web 결제 문구 정리 [3단계] 완료기준: PR + CI 통과', c);
  assert.strictEqual(d.to, 'Ann2', 'longest name wins');
  assert.strictEqual(d.repo, 'web'); assert.strictEqual(d.stage, 3);
  assert.strictEqual(d.done, 'PR + CI 통과'); assert.strictEqual(d.title, '결제 문구 정리');
  assert.deepStrictEqual(Array.from(d.missing), []);
  d = B.briefParse('Acme.Api 로그인 오류 수정 담당 Bob [기획] 12-20까지', c);
  assert.strictEqual(d.to, 'Bob'); assert.strictEqual(d.repo, 'api'); assert.strictEqual(d.stage, 2);
  assert.strictEqual(d.due, '12-20'); assert.strictEqual(d.title, '로그인 오류 수정');
  d = B.briefParse('→Ann 2단계 기획 스펙', c);
  assert.strictEqual(d.to, 'Ann'); assert.strictEqual(d.stage, 2); assert.strictEqual(d.title, '기획 스펙');
  d = B.briefParse('webhook 문서 정리', c);
  assert.strictEqual(d.repo, '', 'repo key inside a word does not match');
  assert.strictEqual(d.to, '', 'a name without @ / 담당 / → is not taken');
});

test('brief: missing fields are asked in order, at most 3, with chips', () => {
  const B = briefLib(); const c = B.briefCtx(BLOAD);
  let d = B.briefParse('', c);
  assert.deepStrictEqual(Array.from(d.missing), ['title', 'to', 'stage', 'done']);
  let qs = B.briefAsk(d, c);
  assert.strictEqual(qs.map((q) => q.key).join(), 'title,to,stage');
  d = B.briefParse('web 버튼 정리', c);
  qs = B.briefAsk(d, c);
  assert.strictEqual(qs.map((q) => q.key).join(), 'to,stage,done');
  assert.strictEqual(qs[0].options.length, 3); assert.strictEqual(qs[1].options.length, 7);
  assert.ok(qs[2].options.length >= 3, 'done presets');
  d = B.briefApply(d, 'to', 'Bob'); d = B.briefApply(d, 'stage', '4'); d = B.briefApply(d, 'done', 'QA PASS 표 1개');
  assert.deepStrictEqual(Array.from(d.missing), []);
  assert.strictEqual(B.briefApply(d, 'stage', '9').stage, 0, 'stage out of 1-7 is cleared');
});

test('brief: Notion [지시] line and Task v1 that passes the orch check', () => {
  const B = briefLib(); const c = B.briefCtx(BLOAD);
  const d = B.briefParse('@Ann web 결제 문구 정리 [3단계] 완료기준: PR + CI 통과 12-20까지', c);
  const now = new Date('2026-12-14T08:30:00Z');
  assert.strictEqual(B.briefLine(d, c, now, 540), '- [지시] 12-14 17:30 · 대표 직접지시 · [3단계] · Acme.Web 결제 문구 정리 — 담당 Ann · 완료기준: PR + CI 통과 · 12-20까지');
  const t = B.briefTask(d, 'Lead', now, () => 0);
  assert.deepStrictEqual(Array.from(B.orchValidateTask(t)), []);
  assert.strictEqual(t.to, 'Ann'); assert.strictEqual(t.from, 'Lead'); assert.strictEqual(t.repo, 'web');
  assert.strictEqual(t.title, '[3단계] 결제 문구 정리');
  assert.strictEqual(t.body, '완료기준: PR + CI 통과\n기한: 12-20');
  const bare = B.briefTask(B.briefApply(B.briefParse('정리', c), 'to', 'Bob'), '', now, () => 0);
  assert.strictEqual(bare.from, 'Bob', 'no controller: from falls back to owner');
  assert.ok(!('repo' in bare) && !('body' in bare));
});

test('brief: quality warnings for empty brackets, no done and secrets', () => {
  const B = briefLib(); const c = B.briefCtx(BLOAD);
  assert.deepStrictEqual(Array.from(B.briefQuality(B.briefParse('@Ann web 정리 [3단계] 완료기준: PR', c))), []);
  const w = B.briefQuality(B.briefParse('@Ann [ ] 정리', c));
  assert.ok(w.some((x) => /빈 괄호/.test(x)) && w.some((x) => /완료기준/.test(x)));
  assert.ok(B.briefQuality(B.briefParse('@Ann ghp_abcdefghijklmnop 넣기 완료기준: x', c)).some((x) => /비밀/.test(x)));
  assert.ok(B.briefQuality(B.briefParse('@Ann a@b.co 에게 보내기 완료기준: x', c)).some((x) => /email/.test(x)));
});


// ── 모듈3: 대화 보기 (talk 구간 · 순수 함수) ───────────────
const talkSrc = (js.match(/\/\* talk:start[^\n]*\n([\s\S]*?)\/\* talk:end \*\//) || [])[1] || '';
function talkLib() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(orchSrc + '\n' + talkSrc + '\nthis.K = { talkParse, talkThread, talkCommand, libraryItems, btwAdd };', ctx);
  return ctx.K;
}
const TAG = [{ name: 'Ann' }, { name: 'Ann2' }, { name: 'Bob' }, { name: 'Lead' }];

test('talk: pure block, every Notion head tag becomes a bubble kind', () => {
  assert.ok(talkSrc.length > 1000, 'talk:start … talk:end block');
  assert.ok(!/document|window|localStorage|fetch\(/.test(talkSrc), 'talk block is pure');
  const K = talkLib();
  const cases = [
    ['[착수] 🌸 Ann2 · 12-14 17:35 · 모듈 작업', 'start', 'Ann2'],
    ['[완료] 🌸 Ann · 12-14 17:32 · PR #5 머지 대기 · 개선점: 줄임', 'done', 'Ann'],
    ['[막힘] Bob · 12-14 15:15 · push 403', 'blocked', 'Bob'],
    ['[배정→Ann2] Lead · 12-14 17:05 · 할 일: 스펙', 'assign', 'Lead'],
    ['[재배정→Bob] Lead · 12-14 15:05 · 다시', 'assign', 'Lead'],
    ['[지시] 12-14 10:37 · 대표 직접지시 · [3·4단계] · 연출 개선', 'order', ''],
    ['[확인] Lead · 12-14 14:05 · 결정 필요', 'ask', 'Lead'],
    ['[Lead확인필요] 키 발급', 'ask', ''],
    ['[보고] Bob · 2026-12-14 14:27 · 바꿀 수 없음', 'report', 'Bob'],
    ['[대기] Ann · 12-14 16:15 · 배정 없음', 'wait', 'Ann'],
    ['\\[검수\\] Ann · 12-14 9:05 · 확인', 'review', 'Ann'],
    ['그냥 메모 한 줄', 'other', ''],
  ];
  cases.forEach(([line, kind, who]) => {
    const b = K.talkParse({ text: line }, TAG);
    assert.strictEqual(b.kind, kind, line);
    assert.strictEqual(b.who, who, line);
  });
  const a = K.talkParse('[배정→Ann2] Lead · 12-14 17:05 · 할 일', TAG);
  assert.strictEqual(a.to, 'Ann2'); assert.strictEqual(a.at, '12-14 17:05');
  assert.strictEqual(K.talkParse('[검수] Ann · 12-14 9:05 · x', TAG).at, '12-14 09:05');
  assert.strictEqual(K.talkParse('[완료] Ann · 12-14 · PR #5 · #5 · #12', TAG).refs.join(), '#5,#12');
  assert.strictEqual(K.talkParse('[완료] Ann · [PR #3](https://github.com/x/y/pull/3) 끝', TAG).text, 'Ann · PR #3 끝', 'markdown links become plain text');
});

test('talk: filter by person, commands, library and btw', () => {
  const K = talkLib();
  const items = [{ text: '[배정→Ann] Lead · 12-14 17:05 · 스펙' }, { text: '[완료] Ann · 12-14 17:30 · PR #7' }, { text: '[완료] Bob · 12-14 17:31 · 점검표' }, { text: '[대기] Bob · 12-14 16:00 · 없음' }];
  assert.strictEqual(K.talkThread(items, TAG, '').length, 4);
  assert.strictEqual(K.talkThread(items, TAG, 'Ann').length, 2, 'own lines and lines assigned to them');
  assert.strictEqual(K.talkCommand('/library PR', TAG).cmd, 'library');
  assert.strictEqual(K.talkCommand('/btw 나중에 볼 것', TAG).text, '나중에 볼 것');
  assert.strictEqual(K.talkCommand('@An', TAG).list.join(), 'Ann2,Ann');
  assert.strictEqual(K.talkCommand('@Ann 결제 문구 정리', TAG).cmd, 'brief');
  assert.strictEqual(K.talkCommand('  ', TAG).cmd, 'none');
  const lib = K.libraryItems(items, TAG, '');
  assert.strictEqual(lib.length, 2, 'done lines and lines with PR numbers');
  assert.strictEqual(K.libraryItems(items, TAG, '점검').length, 1);
  let r = K.btwAdd([], '  옆길 메모  ', new Date('2026-12-14T08:00:00Z'));
  assert.ok(r.ok); assert.strictEqual(r.list[0].text, '옆길 메모'); assert.strictEqual(r.list[0].at, '2026-12-14T08:00:00Z');
  assert.ok(!K.btwAdd([], '', new Date()).ok);
  assert.ok(!K.btwAdd([], 'ghp_abcdefghijklmnop', new Date()).ok, 'secrets are refused');
  const many = Array.from({ length: 60 }, (_, i) => ({ text: 'm' + i, at: '' }));
  assert.strictEqual(K.btwAdd(many, 'new', new Date()).list.length, 50, 'keeps the last 50');
});

test('talk UI: the chat block is gone from home; its draft code stays harmless (v4.6)', () => {
  assert.ok(!/id="chat"/.test(html) && !html.includes('id="talkList"'), 'no chat block');
  assert.ok(/renderHome\(\); renderTalk\(\);/.test(js), 'renderAll still calls renderTalk, which finds no box and returns');
});


test('mobile scroll: one scroller (the viewport) on phones; the 3-pane shell only from 900px', () => {
  const desk = (css.match(/@media \(min-width:900px\)\{\n([\s\S]*?)\n  \}/) || [])[1] || '';
  const phone = css.replace(desk, '');
  assert.ok(!/html\s*,\s*body\s*\{[^}]*overflow/.test(phone), 'html and body never both get overflow');
  assert.ok(/\n  body\{max-width:100%;overflow-x:hidden\}/.test(css), 'sideways overflow is hidden on body only');
  assert.ok(!/(^|[\s}])(html|body)\{[^}]*overscroll-behavior/.test(css), 'no overscroll lock on html/body');
  assert.ok(!/(^|[\s}])(html|body|\.app|main|\.screen)\{[^}]*overflow-y:(hidden|auto|scroll)/.test(phone), 'page wrappers never become scroll boxes on phones');
  assert.ok(!/(^|[\s}])(html|body|\.app|main)\{[^}]*[{;\s]height:100(vh|dvh|%)/.test(phone), 'no fixed 100vh height on phones');
  assert.ok(/html,body\{height:100%\}/.test(desk), 'desktop shell is fixed to the window');
  assert.ok(!/touch-action:\s*none/.test(css), 'no touch-action:none');
  assert.ok(!/\.style\.overflow\s*=/.test(js) && !/addEventListener\("touchmove"/.test(js), 'no script scroll locks');
  assert.ok(js.includes('window.visualViewport.addEventListener("resize", onViewportResize)'), 'viewport resize goes through the keyboard guard');
  assert.ok(/var keyboard = vv\.height < vvTallest - 120;/.test(js) && /if \(keyboard\) keepFieldVisible\(\);/.test(js), 'only a keyboard-sized shrink scrolls');
  assert.ok(/if \(r\.top >= 0 && r\.bottom <= vh\) return;/.test(js), 'a visible field is left alone');
});


test('Linear-style theme: spec palette, one indigo accent, three status colors, flat cards', () => {
  const root = (css.match(/:root\{([\s\S]*?)\}/) || [])[1] || '';
  // v4.9 색감: 푸른 회색 바탕 · 흰 카드 · 진한 남색 머리줄 · 칸마다 제목 색 · 상태 바탕색(대표님 12-20 "너무 다 하얘")
  for (const v of ['--bg:#EEF1F6', '--card:#FFFFFF', '--line:#DCE1EA', '--ink:#141824', '--dim:#525C70', '--mint:#4F46E5', '--ok:#16A34A', '--warnc:#D97706', '--bad:#DC2626', '--hdr:#1E1B4B', '--bad-bg:#FEF2F2', '--warn-bg:#FFFBEB']) {
    assert.ok(root.toUpperCase().includes(v.toUpperCase()), v);
  }
  assert.ok(/--shadow:0 1px 2px rgba\(0,0,0,0\.04\)/.test(root), 'one soft shadow');
  assert.ok(!/#00E5A8|#00C896|#2EE6B5/i.test(css), 'old mint green is gone');
  assert.ok(js.includes('DEFAULT_ACCENT = "#4F46E5"'), 'default accent matches');
  assert.ok(/<meta name="theme-color" content="#1E1B4B">/.test(html) && /<meta name="theme-color" content="#111633" media="\(prefers-color-scheme: dark\)">/.test(html));
  assert.ok(!/#F7F7F8|#F1F1F3|#FFFBFB/i.test(css), 'v4.9: hover and track colors come from variables, so the dark block covers them');
  assert.ok(/font-family:Pretendard/.test(css), 'Pretendard first');
  assert.ok(/\.card\{[^}]*border-radius:12px[^}]*padding:16px\}/.test(css), 'cards 12px, 16px inside');
  assert.ok(/\.st\{[^}]*border-radius:999px[^}]*font-size:11px/.test(css), 'badges: pill, 11px');
  assert.ok(/\.kpi \.kv\{font-size:28px;font-weight:700/.test(css), 'KPI numbers 28px bold');
  assert.ok(!/body::before\{[^}]*grid/.test(css), 'no grid backdrop');
});




test('version: page, README and CHANGELOG agree', () => {
  assert.ok(html.includes(`<span id="ccVersion">v${VERSION}</span>`), 'page');
  assert.ok(readme.includes(`**v${VERSION}**`), 'README');
  assert.ok(changelog.includes(`## [command-center ${VERSION}]`), 'CHANGELOG');
});

test('CI runs the static, builder and browser checks', () => {
  assert.ok(ci.includes('run: node tests/command-center.test.js'));
  assert.ok(ci.includes('python3 tests/build_board.py'));
  assert.ok(ci.includes('run: node tests/command-center.browser.js'));
});

test('v3.9 ops switch board: visibility / Pages / paid switches behind confirmations, token never stored', () => {
  for (const id of ['opsSec', 'opsToken', 'opsConnect', 'opsForget', 'opsRepos', 'opsRefresh', 'opsPaid', 'opsModal', 'opsMGo', 'opsMType', 'opsMClose', 'opsMCancel']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(/<input id="opsToken" type="password" autocomplete="off"/.test(html), 'token box is a password field with no autofill');
  assert.ok(/id="screen-crew"[\s\S]*?id="opsSec"[\s\S]*?<div id="settings">/.test(html), 'switch board sits at the top of 알림·설정');
  assert.ok(/class="ops-panel" role="dialog" aria-modal="true" aria-labelledby="opsMTitle"/.test(html), 'confirm is a labelled modal dialog');
  assert.ok(/\.ops-panel\{[^}]*overflow-y:auto[^}]*-webkit-overflow-scrolling:touch/.test(html), 'modal scrolls itself on phones');
  assert.ok(/\.ops-chk\{[^}]*min-height:44px/.test(html) && /\.ops-act\{[^}]*min-height:44px/.test(html) && /\.ops-sw\{[^}]*min-height:52px/.test(html), 'tap targets');
  const block = (js.match(/\/\* ops:start[\s\S]*?ops:end \*\//) || [''])[0];
  assert.ok(block, 'ops block');
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={opsSensitive,opsTokenShape,opsPlan,opsPagesBody,opsError,opsPaidCount};', ctx);
  const f = ctx.f;
  const hits = f.opsSensitive(['.env', 'app/.env.production', '.env.example', 'keys/server.pem', 'id_ed25519', 'config/credentials.json', 'service-account-prod.json',
    '.npmrc', 'command-center/cache.json', 'data/app.sqlite', 'index.html', 'node_modules/x/.env', 'README.md', 'src/token.js']).map((h) => h.path).join(',');
  assert.strictEqual(hits, ['.env', 'app/.env.production', 'keys/server.pem', 'id_ed25519', 'config/credentials.json', 'service-account-prod.json', '.npmrc', 'command-center/cache.json', 'data/app.sqlite'].join(','));
  assert.strictEqual(f.opsTokenShape('  ghp_' + 'a'.repeat(36) + ' '), 'ghp_' + 'a'.repeat(36));
  assert.strictEqual(f.opsTokenShape('github_pat_' + 'B1_'.repeat(20)), 'github_pat_' + 'B1_'.repeat(20));
  assert.strictEqual(f.opsTokenShape('hello'), '');
  assert.strictEqual(f.opsTokenShape('ghp_short'), '');
  let p = f.opsPlan('public', 'acme', 'site', {});
  assert.strictEqual([p.method, p.path, JSON.stringify(p.body), p.typeName].join(' '), 'PATCH /repos/acme/site {"private":false} true');
  p = f.opsPlan('private', 'acme', 'site', {});
  assert.ok(p.typeName && p.body.private === true && /404/.test(p.warn.join(' ')), 'private warns that Pages may go down');
  p = f.opsPlan('pagesOff', 'acme', 'site', {});
  assert.strictEqual([p.method, p.path, p.body, p.typeName].join(' '), 'DELETE /repos/acme/site/pages  true');
  assert.strictEqual(JSON.stringify(f.opsPlan('pagesOn', 'acme', 'site', { branch: 'trunk' }).body), '{"build_type":"legacy","source":{"branch":"trunk","path":"/"}}');
  assert.strictEqual(JSON.stringify(f.opsPagesBody({ pagesWorkflow: true })), '{"build_type":"workflow"}');
  assert.strictEqual(f.opsPlan('pagesOn', 'a', 'b', {}).typeName, false);
  assert.strictEqual(f.opsPlan('delete', 'a', 'b', {}), null, 'unknown actions do nothing');
  assert.strictEqual(f.opsPlan('public', 'a b', 'c/d', {}).path, '/repos/a%20b/c%2Fd', 'names are escaped');
  assert.ok(/권한/.test(f.opsError(403)) && /만료/.test(f.opsError(401)) && /네트워크/.test(f.opsError(0)));
  assert.strictEqual(JSON.stringify(f.opsPaidCount([{ paid: true }, {}, { paid: 'yes' }, null])), '{"paid":1,"free":2,"total":3}');
  // 토큰: 메모리에만, api.github.com에만
  assert.ok(/var OPS_TOKEN = ""/.test(js), 'token lives in a page variable');
  assert.ok(!/(localStorage|sessionStorage)\.setItem\([^)]*OPS_TOKEN/.test(js) && !/setItem\("[^"]*token/i.test(js), 'token never written to storage');
  assert.ok(/fetch\("https:\/\/api\.github\.com" \+ path/.test(js) && /credentials: "omit", referrerPolicy: "no-referrer"/.test(js), 'only api.github.com, no cookies or referrer');
  assert.ok(/tok\.value = "";/.test(js), 'the box is cleared right after connecting');
  // 공개 전환 안전장치
  assert.ok(/gate = \{ scan: action !== "public"/.test(js) && /hits\.length\)[\s\S]{0,400}먼저 지운 뒤/.test(js), 'public is blocked until the file scan passes');
  assert.ok(/typed\.value\.trim\(\) === name/.test(js), 'typing the repo name is required');
  assert.ok(/b\.disabled = !canEdit \|\| OPS_BUSY/.test(js), 'switches stay off without an admin token');
  assert.ok(/\["ops", "object"\]/.test(js), 'profile.ops is validated');
  assert.ok(/function openSettings\(from\) \{[\s\S]{0,400}opsLoad\(false\);/.test(js), 'status is read only when 설정 opens (no polling)');
  const prof = JSON.parse(read('command-center/profile.json')).profile;
  assert.ok(Array.isArray(prof.ops.extraRepos) && prof.ops.extraRepos.length >= 1, 'profile lists extra repos for the switch board');
  assert.ok(!/token|ghp_|github_pat_/i.test(JSON.stringify(prof.ops)), 'no token in the profile');
});

test('v4.4 결정할 일 · 파트 카드 · 향후 일정: Notion status table and plan page, mirrored read-only', () => {
  const block = (js.match(/\/\* plan:start[\s\S]*?plan:end \*\//) || [''])[0];
  assert.ok(block, 'plan block');
  assert.ok(!/innerHTML|fetch\(|document\./.test(block), 'pure: no DOM, no network');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={planDecide,planStage,planParts,planSchedule};', ctx);
  const f = ctx.f;
  // ① 결정할 일 = 일 현황표 「대표님이 할 것」 줄 수 그대로(화면 수 = 현황표 수)
  const table = { ok: true, checked: '12-18 17:50', rows: [
    { order: '1', what: 'Services PR 35 약관 머지 결정', why: '약관 빈칸' },
    { order: '2', what: 'ReviewReply PR 10 머지 결정', why: '법령 반영' },
    { order: '3', what: '앱인토스 광고 사업자·정산 등록 결정', why: '' },
    { order: '', what: '  ', why: '빈 줄은 세지 않음' }] };
  const d = f.planDecide(table);
  assert.strictEqual(d.n + '|' + d.rows.map((r) => r.rank).join(',') + '|' + d.checked, '3|1,2,3|12-18 17:50');
  assert.strictEqual(d.n, table.rows.filter((r) => r.what.trim()).length, 'count equals the table rows');
  const un = f.planDecide({ ok: false, rows: [], why: '노션 현황표를 못 읽음(통합 연결 확인 필요)' });
  assert.ok(!un.ok && un.n === 0 && /통합/.test(un.why), 'unseen keeps the reason, no number');
  assert.ok(!f.planDecide(undefined).ok && /못 읽었어요/.test(f.planDecide(undefined).why));
  // ② 단계는 표의 글에서만 고르고, 못 고르면 '단계 미정'
  const st = (now) => f.planStage({ now }).label;
  assert.strictEqual([
    st('1호 승인·출시 미룸, 2~13호 패키지 준비'), st('계획서 완료, 가입·제출 전'), st('스레드 매일 1개 진행 중'),
    st('라이브 12종, 열린 PR 정리 중'), st('읽기 전용 현황판 v4.3.0'), st('정산 계좌·PayPal 준비 중'), st('결제 막힘')].join(','),
    '대기,준비,진행,진행,단계 미정,준비,막힘');
  assert.strictEqual(f.planStage({ stage: '진행', now: '준비 중' }).label, '진행', 'a 단계 column wins');
  const now = Date.UTC(2026, 11, 18, 9, 0);  // 12-18 18:00 KST
  const parts = f.planParts({ ok: true, parts: [
    { part: '1. 앱인토스', now: '출시 미룸', decide: '출시 시점', at: '2026-12-18T03:00:00.000Z' },
    { part: '3. 홍보', now: '진행 중', decide: '없음(위임 범위 안)', at: '2026-12-16T03:00:00.000Z' },
    { part: '4. 블로그', now: '진행 중', decide: '없음' },
    { part: '', now: 'x' }] }, now);
  assert.strictEqual(parts.parts.length + '|' + parts.needs, '3|1', '없음 is not a decision; empty names dropped');
  assert.ok(!parts.parts[0].stale && parts.parts[1].stale, 'older than a day = 확인 필요');
  assert.ok(!f.planParts({ ok: false, why: '파트 표 머리줄이 달라 못 읽음' }, now).ok);
  // ③ 향후 일정: 지난 날 숨김, 날짜순, 해 넘김, 날짜 없는 줄은 뒤에
  const s = f.planSchedule([
    { text: '12-20: 인스타 시작 판단' }, { text: '12-19: 스레드 3일째' }, { text: '12-17: 지난 일' },
    { text: '12-25 08:50: 한도 초기화' }, { text: '사업자등록 완료 시: 1호 출시' }, { text: '01-16: 마지막 발행' }, { text: '2027-01-08: 인수인계' }], now, 540);
  assert.strictEqual(s.items.map((x) => x.when).join(' / '), '12-19 (토) / 12-20 (일) / 12-25 (금) 08:50 / 2027-01-08 (금) / 2027-01-16 (토) / 사업자등록 완료 시');
  assert.strictEqual(s.past + '|' + s.today + '|' + s.items[0].near + '|' + s.items[1].near + '|' + s.items[5].undated, '1|12-18|true|false|true');
  assert.strictEqual(s.items[5].text, '1호 출시');
  // 화면: 결정할 일 → 파트 카드 → 향후 일정 → KPI, 서랍은 읽기 전용(승인·보류 숨김), 노션 링크 없음
  assert.ok(/id="decideList"[\s\S]*?id="partList"[\s\S]*?id="schedList"[\s\S]*?class="kpis"/.test(html), 'order inside the KPI pane');
  assert.ok(/var dec = planDecide\(live && live\.decisions\)/.test(js) && /if \(dec\.ok\) setKpi\("kpiMine", String\(dec\.n\)/.test(js), 'KPI 결정할 일 = 현황표 수');
  assert.ok(/\$\$\("#vwOk, #vwHold"\)\.forEach\(function \(b\) \{ b\.hidden = ro; \}\)/.test(js) && /ro: true/.test(js), 'mirror rows open a read-only drawer');
  assert.ok(/\.part\{[^}]*min-height:76px/.test(css) && /\.sched-d summary\{[^}]*min-height:44px/.test(css), 'tap targets ≥ 44px');
  assert.ok(/"statusPageId": "[0-9a-f-]{36}"/.test(profileText) && /"planPageId": "[0-9a-f-]{36}"/.test(profileText), 'profile names the status table and plan page');
  const ctx2 = {}; vm.runInNewContext((js.match(/\/\* glance:start[\s\S]*?glance:end \*\//) || [''])[0].replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.g=glanceGate;', ctx2);
  const g = ctx2.g(['a', 'b'], ['1217-6 · x'], '대표님', d);
  assert.strictEqual(g.chip + '|' + g.line, '3건|일 현황표 기준 3건 · 가장 급한 것: Services PR 35 약관 머지 결정', 'glance gate follows the table when read');
  // v4.10.3: 옛 일 현황표가 멈추면 판은 배정상황판 기준 — 문구도 그 이름을 따른다(멈춘 표 이름 안 띄움)
  const v31 = f.planDecide(Object.assign({}, table, { basis: '배정상황판' }));
  assert.strictEqual(v31.basis, '배정상황판');
  const gv = ctx2.g([], [], '대표님', v31);
  assert.ok(/^배정상황판 기준 3건/.test(gv.line) && !/일 현황표/.test(gv.body) && /\[풀 1\] 배정상황판/.test(gv.body), 'V3.1 basis in the glance gate');
  assert.strictEqual(ctx2.g(['a'], ['1217-6 · b'], '대표님', un).line, '결정이 필요한 일 2건 · 머지 결정 1', 'falls back when the table is unseen');
});

test('v4.5 서비스 찾기: 허브 목록 + 노션 서비스 현황 + 점검 응답을 검색·종류·상태로 거름 (pure)', () => {
  const block = (js.match(/\/\* dir:start[\s\S]*?dir:end \*\//) || [''])[0];
  assert.ok(block, 'dir block');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={dirLink,dirState,dirStateText,dirView,dirMeta};', ctx);
  const f = ctx.f;
  assert.strictEqual(f.dirLink('https://monomint-lab.github.io/Monomint.Tools/'), 'https://monomint-lab.github.io/Monomint.Tools/');
  assert.strictEqual(f.dirLink('javascript:alert(1)'), '');
  assert.strictEqual(f.dirLink('http://x.y/'), '', 'https only');
  assert.strictEqual(f.dirLink('https://a.b/"><img>'), '');
  const rows = [
    { name: 'Orbit Merge', type: '게임', repo: 'Monomint.Web-Arcade', url: 'https://monomint-lab.github.io/Monomint.Web-Arcade/apps/01-orbit-merge/', version: '1.10.2', owner: '소피3', live: { ok: true, status: 200, ms: 140 } },
    { name: '시험지 메이커', type: '도구', repo: 'Monomint.Services', url: 'https://monomint-lab.github.io/Monomint.Services/apps/06-exam-maker/', live: { ok: false, status: 404, ms: 90 } },
    { name: '계약서 독소조항 체커', type: '도구', repo: '', url: '', state: '라이브', owner: '소피1', live: null },
    { name: '닷지 러시', type: '게임', repo: 'Monomint.Web-Arcade', url: 'https://monomint-lab.github.io/Monomint.Web-Arcade/apps/08-dodge-rush/', live: null },
  ];
  assert.strictEqual(JSON.stringify(rows.map(f.dirState)), JSON.stringify(['ok', 'bad', 'nourl', 'none']));
  assert.strictEqual(JSON.stringify(rows.map(f.dirStateText)), JSON.stringify(['열림 · 0.1초', '안 열림(404)', '주소 없음', '확인 안 함']));
  const all = f.dirView({ ok: true, rows }, '', 'all', 'all');
  assert.strictEqual(all.total, 4);
  assert.strictEqual(JSON.stringify(all.rows.map((r) => r.name)), JSON.stringify(['시험지 메이커', '닷지 러시', 'Orbit Merge']), 'broken first, then games, then tools');
  // v4.9: 주소가 없는 서비스는 「준비 중」 묶음으로 따로, 노션엔 라이브인데 주소가 비면 확인 문구
  assert.strictEqual(JSON.stringify(all.prep.map((r) => r.name + '|' + r.prepNote)), JSON.stringify(['계약서 독소조항 체커|노션엔 라이브인데 주소 칸이 비어 있어요']));
  assert.strictEqual(JSON.stringify(all.types.map((x) => x.t + x.n)), JSON.stringify(['게임2', '도구2']));
  assert.strictEqual(JSON.stringify([all.counts.ok, all.counts.bad, all.counts.none, all.counts.prep]), JSON.stringify([1, 1, 1, 1]));
  assert.strictEqual(JSON.stringify(f.dirView({ ok: true, rows }, '', '도구', 'all').rows.map((r) => r.name)), JSON.stringify(['시험지 메이커']));
  assert.strictEqual(f.dirView({ ok: true, rows }, '', '도구', 'all').prep.length, 1, 'type filter keeps the 준비 중 group');
  const pv = f.dirView({ ok: true, rows }, '', 'all', 'prep');
  assert.ok(pv.rows.length === 0 && pv.prep.length === 1, '준비 중 filter shows only that group');
  assert.strictEqual(f.dirView({ ok: true, rows }, '', 'all', 'ok').prep.length, 0, 'other state filters hide the group');
  assert.strictEqual(f.dirView({ ok: true, rows: [{ name: '생활누수진단기', url: '', state: '진행 중' }] }, '', 'all', 'all').prep[0].prepNote, '', 'not live yet → no warning');
  assert.strictEqual(JSON.stringify(f.dirView({ ok: true, rows }, '', 'all', 'bad').rows.map((r) => r.name)), JSON.stringify(['시험지 메이커']));
  assert.strictEqual(JSON.stringify(f.dirView({ ok: true, rows }, 'web-arcade 소피3', 'all', 'all').rows.map((r) => r.name)), JSON.stringify(['Orbit Merge']), 'every word must match');
  assert.strictEqual(f.dirView({ ok: true, rows }, '없는말', 'all', 'all').rows.length, 0);
  const un = f.dirView({ ok: false, why: '서비스 목록을 하나도 못 읽음', rows: [] }, '', 'all', 'all');
  assert.ok(!un.ok && un.why === '서비스 목록을 하나도 못 읽음');
  assert.ok(!f.dirView(null).ok);
  assert.strictEqual(f.dirMeta(rows[0]), '게임 · Monomint.Web-Arcade · v1.10.2 · 담당 소피3');
  assert.ok(/id="svcPane"[\s\S]*?id="svcQ"[\s\S]*?id="svcList"/.test(html) && /<button class="tb" id="tb-svc"[^>]*data-pane="svc"/.test(html), 'v4.6: 서비스 바로가기 is a main pane with its own phone tab');
  assert.ok(/id="svcQ"[^>]*type="search"/.test(html) && /\.svc-a a\{[^}]*min-height:44px/.test(css), 'search box and 44px links');
  assert.ok(/l\.rel = "noopener noreferrer"/.test(js) && /dirLink\(r\.url\)/.test(js), 'outside links only through dirLink');
});

test('v4.5 관리 한눈에: 전체 상태 · 관리 숫자 8칸 · 담당 신호등 (pure, mirrors the status table, never guesses)', () => {
  const block = (js.match(/\/\* cmd:start[\s\S]*?cmd:end \*\//) || [''])[0];
  assert.ok(block, 'cmd block');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={cmdTone,cmdAt,cmdAge,cmdSpan,cmdStalls,cmdSame,cmdAgents,cmdWork,cmdDeadlines,cmdFresh,cmdOverall,cmdTiles,cmdHuman,cmdLine,cmdDoneToday,cmdWaits,cmdSince,ideasView,ideaLink};', ctx);
  const f = ctx.f;
  const now = Date.UTC(2026, 11, 19, 14, 0);  // 12-19 23:00 KST
  assert.strictEqual(f.cmdAt('12-19 22:50', now, 540), Date.UTC(2026, 11, 19, 13, 50));
  assert.strictEqual(f.cmdAt('12-19', now, 540), 0, 'date only has no age');
  assert.strictEqual(f.cmdAge(10 * 60000), '10분 전');
  assert.strictEqual(f.cmdSpan(4 * 3600000 + 46 * 60000), '4시간 46분');
  assert.strictEqual(['🔴', '🟡 확인 필요', '🟢', '⚪', '?'].map((x) => f.cmdTone(x).s).join(','), 'bad,review,done,wait,wait');
  assert.ok(f.cmdSame('소피', '소피2') && f.cmdSame('여왕2', '여왕2') && !f.cmdSame('여왕', '여왕2x') && !f.cmdSame('', 'a'));
  // 멈춤: 배정 뒤 착수 없음 · 착수 뒤 결과 없음이 2시간 넘은 것만(대기는 넣지 않음)
  const jobs = [
    { no: '1219-28', to: '여왕2', stage: 'assigned', since: '12-19 18:14', what: '허브 확인' },
    { no: '1219-13', to: '올라마', stage: 'assigned', since: '12-19 09:55' },
    { no: '1219-53', to: '햄찌', stage: 'started', since: '12-19 22:05' },
    { no: '1219-70', to: '여왕2', stage: 'wait', since: '12-19 08:00' },
    { no: '1219-12', to: '소피2', stage: 'started', since: '12-19 20:00' }];
  const stalls = f.cmdStalls(jobs, now, 540);
  assert.deepStrictEqual(Object.keys(stalls).sort(), ['소피2', '여왕2', '올라마']);
  assert.strictEqual(stalls['여왕2'][0].kind + ' ' + f.cmdSpan(stalls['여왕2'][0].ms), '착수 없음 4시간 46분');
  assert.strictEqual(stalls['소피2'][0].kind, '결과 없음');
  // 담당 신호등: 현황표가 기준, 멈춤 → 확인 필요 → 잘 돌아감 → 쉬는 중. 현황표 🟢인데 기록상 멈춤이면 상태는 두고 확인 필요 표시만
  const status = { ok: true, checked: '12-19 22:50', glance: { overall: '🟡 확인 필요 · 여왕2 1219-28 착수 기록 없음' },
    agents: [{ who: '쪼꼬', state: '🟢', now: '배정 관리', last: '12-19 22:50' }, { who: '여왕2', state: '🔴', now: '1219-28 착수 없음', last: '12-19 18:14' },
      { who: '소피', state: '⚪', now: '부를 때만', last: '12-19 18:21' }, { who: '올라마', state: '🔴', now: '1219-13', last: '12-19 14:15' }, { who: '꼬망', state: '🟡', now: '정리', last: '' }],
    work: [{ no: '1219-34', what: 'Tools 외부 링크', who: '햄찌', state: '막힘', next: '대표님 확인', at: '12-19 22:30' },
      { no: '1218-34', what: '경매전 계획서', who: '여왕1', state: '기다림', next: '대표님 확인' },
      { no: '1219-36', what: '홍보 숫자', who: '꼬망', state: '하는 중', next: '꼬망' }, { no: '1219-33', what: '취소된 검토', who: '여왕1', state: '끝', next: '여왕1' }] };
  const ag = f.cmdAgents(status, [], stalls, now, 540);
  assert.strictEqual(ag.map((a) => a.name).join(','), '올라마,여왕2,꼬망,쪼꼬,소피', 'red first, the longest stall first');
  assert.strictEqual(ag[1].age, '4시간 46분 전');
  const sofi = ag.filter((a) => a.name === '소피')[0];
  assert.ok(sofi.mismatch && sofi.s === 'wait' && sofi.stall.kind === '결과 없음', 'table wins, mismatch flagged (소피 ↔ 소피2)');
  // 현황표를 못 읽으면 작업 기록으로만(4시간 넘으면 멈춤)
  const logOnly = f.cmdAgents({ ok: false }, ['여왕2', '꼬망', '올라마'], stalls, now, 540);
  assert.strictEqual(logOnly.map((a) => a.name + ':' + a.s).join(','), '올라마:bad,여왕2:bad,꼬망:wait');
  // 지금 하는 일: 상태별 수 · 막힌 일 · 대표님 차례(끝은 빼고)
  const w = f.cmdWork(status, '대표님');
  assert.strictEqual([w.open, w.blocked.length, w.mine.length, w.n.doing, w.n.wait, w.n.done].join(','), '3,1,2,1,1,1');
  assert.ok(!f.cmdWork({ ok: false, why: '노션 시크릿이 없어 못 읽음' }).ok);
  // 마감 D-day: 지난 날 숨김, 가까운 순
  const dl = f.cmdDeadlines([{ date: '2027-01-08', label: '종료' }, { date: '2026-12-20', label: '인계' }, { date: '2026-12-01', label: '지남' }, { date: 'x', label: 'y' }], now, 540);
  assert.strictEqual(dl.map((d) => d.dday + ' ' + d.date).join(' / '), 'D-1 12-20 / D-20 01-08');
  // 신선도: 판 1시간 넘으면 멈춤, 현황표 80분 넘으면 늦음
  const fr = f.cmdFresh('12-19 21:30', new Date(now - 2 * 3600000).toISOString(), now, 540);
  assert.ok(fr.board.stale && fr.table.stale && fr.board.age === '2시간 전');
  const ok = f.cmdFresh('12-19 22:50', new Date(now - 10 * 60000).toISOString(), now, 540);
  assert.ok(!ok.board.stale && !ok.table.stale);
  // v4.10.3: 배정상황판 「기준 갱신」 줄(긴 글)도 시각만 떼어 쓰고, 밤 회차(2시간마다)는 140분 기준
  const v31 = f.cmdFresh('12-19 21:30 쪼꼬 우선 배정. 햄찌 1220-132', new Date(now - 10 * 60000).toISOString(), now, 540, 140);
  assert.ok(!v31.table.stale && v31.table.at === '12-19 21:30' && v31.table.lim === 140, 'night limit 140 min, stamp only');
  assert.strictEqual(f.cmdFresh('12-19 21:30', '', now, 540).table.lim, 80, 'default 80 min');
  // 전체 상태: 현황표 줄이 기준, 판이 멈췄으면 그것이 먼저
  const dec = { ok: true, n: 2, rows: [{ rank: 1, what: '경매전 확정', why: '' }, { rank: 2, what: '링크 열어 보기', why: '' }] };
  assert.strictEqual(f.cmdOverall(status, ok, ag, w, dec).s + '|' + f.cmdOverall(status, ok, ag, w, dec).text, 'review|여왕2 1219-28 착수 기록 없음');
  assert.strictEqual(f.cmdOverall(status, fr, ag, w, dec).label, '판 멈춤');
  const counted = f.cmdOverall({ ok: false }, ok, logOnly, { ok: false, blocked: [] }, dec);
  assert.ok(counted.s === 'bad' && /멈춘 담당 2/.test(counted.text) && /결정할 일 2/.test(counted.text), 'counts only when the table is unseen');
  // 관리 숫자 6칸
  const done = f.cmdDoneToday(['[완료] 꼬망 · 1219-58 · 12-19 23:55 · 재빌드 순서 확정 / 금지: 제출', '[완료] 햄찌 · 12-18 10:00 · 1218-2 · 어제 일',
    '[배정→여왕2] 쪼꼬 · 12-19 18:14 · 1219-28 · 허브 확인', '[완료] 햄찌 · 12-19 22:10 · 1219-52 · [Web-Arcade PR 60](https://x/60) squash 머지(main 9c6cc2c)'], now, 540);
  assert.strictEqual(done.map(f.cmdLine).join(' | '), '12-19 23:55 꼬망 완료 1219-58 — 재빌드 순서 확정 | 12-19 22:10 햄찌 완료 1219-52 — Web-Arcade PR 60 머지', 'today only, no tags, links or hashes');
  const usage = { state: 'warn', line: '아끼기 1 · 더 쓰기 2', body: 'b', n: { save: 1, more: 2, fit: 0, unseen: 1 } };
  const waits = f.cmdWaits({ rows: [{ what: '경매전 확정', why: '1218-34 완료' }, { what: '링크 열어 보기', why: '' }] }, status, now, 540);
  assert.deepStrictEqual(waits, ['', ''], 'no 바뀐 시각 → no waited time');
  const st2 = Object.assign({}, status, { work: status.work.concat([{ no: '1218-34', what: 'x', state: '기다림', next: '대표님 확인', at: '12-19 06:20' }]) });
  assert.strictEqual(f.cmdWaits({ rows: [{ what: '경매전 확정', why: '1218-34 완료' }] }, st2, now, 540)[0], '16시간째 기다림');
  const tiles = f.cmdTiles({ dec, waits: ['16시간째 기다림'], work: w, agents: ag, who: '대표님', ctrl: 'C', svc: { total: 12, ok: 11, fail: 1, unknown: 0 },
    pr: { open: 2, bad: 1, review: 1, lines: ['· a #1 · 충돌'] }, deadlines: dl, done, usage });
  assert.strictEqual(tiles.map((t) => t.key + '=' + t.value).join(' '), 'decide=2 blocked=1 stall=4 svc=11/12 done=2 pr=2 token=2 due=D-1');
  assert.strictEqual(tiles.map((t) => t.tone).join(','), 'warn,bad,bad,bad,ok,bad,warn,warn');
  assert.ok(/16시간째 기다림/.test(tiles[0].sub), 'waited time on the decision tile');
  assert.ok(/배정 담당 C/.test(tiles[2].body) && /1219-28 착수 없음 4시간 46분/.test(tiles[2].body) && !/\[변경\]/.test(tiles[2].body), 'stall drawer explains the rule in plain words');
  const unseen = f.cmdTiles({ dec: { ok: false, why: 'x' }, work: { ok: false, why: 'y' }, agents: [], svc: {}, deadlines: [] });
  assert.strictEqual(unseen.map((t) => t.value).join(','), '–,–,0,–,0,0,–,–', 'unseen stays a dash, never a guessed number');
  // 지난번 본 뒤: 처음 연 것이면 null, 아니면 그 뒤 시각의 줄만
  assert.strictEqual(f.cmdSince(['[완료] 꼬망 · 1219-58 · 12-19 23:55 · x'], 0, now, 540), null);
  assert.strictEqual(f.cmdSince(['[완료] 꼬망 · 1219-58 · 12-19 22:55 · x', '[완료] 꼬망 · 1219-57 · 12-19 20:00 · y'], Date.UTC(2026, 11, 19, 12, 0), now, 540).length, 1);
  // 사람이 읽는 줄: 꺾쇠 태그 · 링크 · 역슬래시 · '/ 금지' 꼬리 없음
  const hm = f.cmdLine(f.cmdHuman('\\[배정→여왕2\\] 쪼꼬 · 12-19 18:14 · 1219-28 · 허브 확인 / 금지: 새 기능'));
  assert.strictEqual(hm, '12-19 18:14 쪼꼬 여왕2에게 배정 1219-28 — 허브 확인');
  // 화면: 맨 위(폰은 현황 탭 첫 칸 · 넓은 화면은 3단 위 한 줄), 읽기 전용 서랍, 44px 이상
  assert.ok(/id="cmdPane"[\s\S]*?id="cmdState"[\s\S]*?id="cmdTiles"[\s\S]*?id="sigList"[\s\S]*?id="agentsPane"/.test(html), 'markup before the three panes');
  assert.ok(/\.p-cmd\{order:-2\}/.test(css) && /html\[data-pane="board"\] \.p-cmd,html\[data-pane="svc"\] \.p-cmd\{display:none\}/.test(css), 'phones: first on 현황, hidden on other tabs');
  assert.ok(/\.ctile\{[^}]*min-height:92px/.test(css) && /\.sig\{[^}]*min-height:60px/.test(css) && /\.cmd-state\{[^}]*min-height:56px/.test(css), 'tap targets');
  assert.ok(/\.cmd-state \.cs-t\{font-size:16px/.test(css) && /\.sig \.sn\{font-size:16px/.test(css), '16px headline text');
  assert.ok(/var v = \{ id: id, src: "cmd", ro: true/.test(js), 'drawers are read-only (copy only)');
  assert.ok(/cmdStalls\(jobs, now, off\)/.test(js) && /live && live\.status/.test(js) && /live && live\.generated_at/.test(js), 'reads live.status, live.generated_at and the ledger');
  assert.ok(/if \(j\.stage !== prev \|\| j\.to !== prevTo\) j\.since = e\.when;/.test(js), 'ledger remembers when the stage began');
  assert.ok(/"milestones": \[/.test(profileText), 'profile carries the dated milestones');
  assert.ok(!/상태를 아직 받지 못했어요/.test(html), 'no failure-sounding placeholder in the static HTML (1219-70)');
  // 아이디어 뱅크: 점수 높은 순(없으면 뒤), 출처 떼기, 가정 표시, 링크는 id 로만
  const iv = f.ideasView({ ok: true, rows: [
    { id: '437e8ab3-314b-818f-8920-e6a57ccaa795', title: '학습만화 제작기', state: '후보', prio: 'P1', score: 54, basis: '돈 20 · 가정: 페이지 비어 있음' },
    { id: 'x', title: '\\[브리핑 12-17\\] WebGPU 체커', state: '후보', score: 64, basis: '돈 20 · 품 16' },
    { id: 'y', title: '[대표님] 루브릭 채점', state: '보류', prio: 'P1', score: 49, basis: '' },
    { id: 'z', title: '니치 15선', state: '후보', prio: 'P1', score: null, basis: '채점 안 함' },
    { id: 'w', title: '마음 노동 영수증 팩', state: '기획 중', prio: 'P0', score: 67 }] });
  assert.strictEqual(iv.wait.map((r) => r.title + ':' + r.score).join(' / '), 'WebGPU 체커:64 / 학습만화 제작기:54 / 루브릭 채점:49 / 니치 15선:null');
  assert.strictEqual(iv.wait[0].src + '|' + iv.wait[2].src + '|' + iv.doing.length, '브리핑에서|대표님 제안|1');
  assert.ok(iv.wait[1].guess && !iv.wait[0].guess, '가정 flag from the basis text');
  assert.strictEqual(f.ideaLink('437e8ab3-314b-818f-8920-e6a57ccaa795'), 'https://www.notion.so/437e8ab3314b818f8920e6a57ccaa795');
  assert.strictEqual(f.ideaLink('https://evil.example/x'), '', 'no link from anything but an id');
  assert.ok(!f.ideasView({ ok: false, why: '아이디어 뱅크를 못 읽음(통합 연결 확인 필요)' }).ok);
  assert.ok(/id="idRule"[^>]*data-view="idea:rule"/.test(html) && /id="ideaList"/.test(html), 'panel with a 점수 기준 button');
  assert.ok(/"ideaRubric": \[/.test(profileText) && /"ideasDbId": "[0-9a-f-]{36}"/.test(profileText), 'profile names the idea bank and carries the rubric');
});

if (failed) { console.log(`\n${failed} test(s) FAILED`); process.exit(1); }
console.log('\nAll command center tests passed');

test('v4.10 배정상황판(1220-112): live.assign → 담당별 배지 · 기준 시각 · 멈춤 장치, 에이전트 카드가 이 표를 먼저 따름', () => {
  const block = (js.match(/\/\* cmd:start[\s\S]*?cmd:end \*\//) || [''])[0];
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={cmdAssign,cmdSame};', ctx);
  const f = ctx.f;
  const off = f.cmdAssign({ ok: false, why: '시크릿 없음' });
  assert.strictEqual(off.ok, false);
  assert.strictEqual(off.why, '시크릿 없음');
  assert.strictEqual(f.cmdAssign(null).rows.length, 0);
  const a = f.cmdAssign({ ok: true, checked: '12-20 19:10 쪼꼬 배정. 여왕1 완료 1220-101', guard: [{ text: 'B등급 PR 대기 3개 이상이면 배정 중단' }, { text: '' }],
    rows: [{ who: '햄찌', no: '1220-92', repo: 'Services', state: '완료 · 12-20 19:00 가이드 확인' },
      { who: '여왕1', no: '1220-105', state: '완료 · 계획서 작성, 대표님 확정 대기(B)' },
      { who: '소피', note: '호출 전용', no: '1220-112', state: '착수 · 12-20 19:36 연동' },
      { who: '여왕2', no: '1219-34', state: '막힘 · 권한 없음' },
      { who: '올라마', no: '1220-73', state: '확인 필요' },
      { who: '수박이', no: '', state: '' }, { who: '' }] });
  assert.ok(a.ok);
  assert.strictEqual(a.at, '12-20 19:10');
  assert.deepStrictEqual(a.guard, ['B등급 PR 대기 3개 이상이면 배정 중단']);
  assert.strictEqual(a.rows.length, 6, 'empty who dropped');
  assert.strictEqual(a.rows.map((r) => r.tone.s).join(','), 'wait,wait,doing,review,review,wait', 'first word of the state decides; 완료 … 대기 is off the agent');
  assert.strictEqual(a.rows[5].job, '배정 없음');
  assert.strictEqual(a.rows[2].note, '호출 전용');
  // 화면: 배정상황판 목록 + 카드 연결
  assert.ok(html.includes('id="assignList"') && html.includes('id="asTitle">배정상황판<'), 'assign list on the agents pane');
  assert.ok(/var asg = cmdAssign\(live && live\.assign\)/.test(js) && /renderAssign\(asg\)/.test(js), 'agent cards follow the assign board');
  assert.ok(/ro: true, ls: r\.tone/.test(js), 'drawer is read-only (no approve/hold)');
  assert.ok(/"assignPageId": "43ce8ab3-314b-81f2-880f-ddddc2b1d93d"/.test(profileText), 'profile names the 배정상황판 page');
});
