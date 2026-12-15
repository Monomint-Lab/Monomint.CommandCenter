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
const VERSION = '4.0.0';
const profileText = read('command-center/profile.json');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const js = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

test('page head: lang, data-wide, viewport-fit=cover', () => {
  assert.ok(html.includes('<html lang="ko" data-wide>'));
  assert.ok(/<meta name="viewport" content="[^"]*viewport-fit=cover/.test(html));
});

test('light and dark themes, breakpoints 560 / 880 / 1024, 100dvh', () => {
  assert.ok(/@media \(prefers-color-scheme: dark\)\{\s*:root\{/.test(css), 'dark block');
  for (const w of [560, 880, 1024]) assert.ok(css.includes(`@media (min-width:${w}px)`), `min-width:${w}px`);
  assert.ok(/min-height:100dvh/.test(css), '100dvh');
  assert.ok(/env\(safe-area-inset-bottom\)/.test(css), 'safe area');
});

test('data-wide has a meaning: 1180px with three home columns, 980px one column without', () => {
  const wide = [...css.matchAll(/@media \(min-width:1024px\)\{([\s\S]*?)\n  \}/g)].map((m) => m[1]).join('\n');
  assert.ok(wide.includes('html[data-wide] .app{max-width:1180px}'));
  assert.ok(wide.includes('html:not([data-wide]) .app{max-width:980px}'));
  assert.ok(/html\[data-wide\] \.home-grid\{display:grid;grid-template-columns:minmax\(0,[\d.]+fr\) minmax\(0,[\d.]+fr\) minmax\(0,[\d.]+fr\)/.test(wide), 'home 3 columns');
  assert.ok(/\.home-grid\{display:grid;grid-template-columns:minmax\(0,1fr\)/.test(css), 'one column by default');
  assert.ok(readme.includes('data-wide') && /1180px/.test(readme) && /980px/.test(readme), 'README explains data-wide');
});


test('v4 home: only 핵심 요약, 내가 할 일 and 통합 채팅', () => {
  const home = html.slice(html.indexOf('id="screen-home"'), html.indexOf('id="screen-crew"'));
  assert.ok(home, 'home screen');
  assert.ok(/<div class="home-grid">[\s\S]*?id="summary"[\s\S]*?id="mine"[\s\S]*?id="chat"/.test(home), 'three blocks in order: summary, my decisions, chat');
  for (const id of ['sumList', 'mineList', 'mineCount', 'mineMore', 'mentions', 'talkIn', 'talkSend', 'talkGo', 'copyBtn', 'talkList']) assert.ok(home.includes(`id="${id}"`), id);
  for (const gone of ['officeFloor', 'hud', 'carousel', 'ticker', 'quest', 'nowCard', 'repoList', 'screen-board', 'screen-work', 'liveList']) {
    assert.ok(!html.includes(`id="${gone}"`), gone + ' is gone');
  }
  assert.ok(!/github\.com/.test(home) && !/notion\.so/.test(home), 'no GitHub or Notion links on home');
  assert.ok(!/전투|매출|게이지|더 보기 숫자/.test(home), 'no battle, revenue gauge or stats strip');
});


test('2 tabs: 홈 / 알림·설정; desktop sidebar; room at the bottom', () => {
  const tabs = [...html.matchAll(/<button class="tb" id="tb-(\w+)"[\s\S]*?<span class="tl"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1] + ':' + m[2]);
  assert.deepStrictEqual(tabs, ['home:홈', 'crew:알림·설정']);
  assert.ok(/\.tabbar\{[\s\S]*?grid-template-columns:repeat\(2,1fr\)/.test(css), '2 tabs on phones');
  const desk = (css.match(/@media \(min-width:880px\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  assert.ok(/\.tabbar\{[^}]*top:0;bottom:0;width:200px/.test(desk), 'left sidebar from 880px');
  assert.ok(/body\{[^}]*padding:0 0 [^}]*200px/.test(desk), 'content moves right of the sidebar');
  assert.ok(/\.screen\{[^}]*padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)/.test(css), 'every tab keeps room above the bottom bar');
  assert.ok(/\.mentions\{display:flex;flex-wrap:wrap/.test(css), '@agent chips wrap');
  assert.ok(js.includes('["home", "crew"]'), 'showScreen accepts only the two tabs');
});


test('easy Korean: old jargon is gone from what people read', () => {
  const body = html.replace(/<script>[\s\S]*?<\/script>/, '').replace(/<style>[\s\S]*?<\/style>/, '');
  for (const w of ['>REPOS<', '>LIVE<', '>SYNC<', 'PR 검수', '진행중</', '관측 불가', '이상 탐지']) assert.ok(!body.includes(w), 'markup still says ' + w);
  for (const w of ['핵심 요약', '내가 할 일', '통합 채팅', '대표님 승인·결정', '확인 필요', '본문 복사']) assert.ok(body.includes(w), 'markup says ' + w);
  for (const w of ['"이상 " + act.length', '"P0 " + p0', '"오픈 PR "', '"머지 대기 PR 없음"', '"CI 초록 "']) assert.ok(!js.includes(w), 'script still says ' + w);
  assert.ok(js.includes('badge.textContent = String(vis.length)'), 'tab badge = number of items in the list');
  assert.ok(js.includes('"확인 필요 " + vis.length + "건 — "'), 'banner counts the same list');
  assert.ok(/label: "연결 끊김"/.test(js) && /label: "긴급"/.test(js), 'levels in plain words');
  assert.ok(/doing: "작업중", wait: "대기중", review: "확인필요", done: "완료"/.test(js), 'status pills in plain words');
});


test('home logic: pure block — my decisions and a short summary, nothing invented', () => {
  const block = (js.match(/\/\* home:start[\s\S]*?home:end \*\//) || [''])[0];
  assert.ok(block, 'home block');
  assert.ok(!/document|window|fetch|localStorage|\$\(/.test(block.replace(/^\/\*[\s\S]*?\*\//, '')), 'no screen or network inside');
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={homeMine,homeSummary,homeCol,HOME_STATUS};', ctx);
  const f = ctx.f;
  const items = [
    { id: 'n1', col: 'wait', mine: true, title: '도메인 연결 결정', when: '2026-12-15 09:40' },
    { id: 'n2', col: 'wait', mine: true, title: '결제 수단 승인', when: '2026-12-15 10:10' },
    { id: 'p1', col: 'review', mine: false, title: '사이트 · 문구 정리', state: '확인 기다리는 중' },
    { id: 'n3', col: 'doing', mine: false, title: '403 권한', sub: '[막힘] 403', when: '2026-12-15 08:00' },
    { id: 'd1', col: 'done', mine: false, title: 'v2 머지', when: '2026-12-15 09:00' },
    { id: 'd2', col: 'done', mine: true, title: '끝난 결정', when: '2026-12-15 07:00' },
  ];
  assert.strictEqual(f.homeMine(items).map((x) => x.id).join(','), 'n2,n1', 'only open decisions for the owner, newest first; team PR reviews stay out');
  assert.strictEqual(f.homeCol(items[0]) + ',' + f.homeCol(items[2]) + ',' + f.homeCol(items[5]), 'review,review,done');
  const sum = f.homeSummary(items, [{ actionable: true, level: 'P0', title: '자동 점검 3번 실패' }, { level: 'P1', title: 'x' }], { fail: 2 });
  assert.strictEqual(sum.map((x) => x.key + ':' + x.tone).join(','), 'mine:warn,urgent:bad,blocked:bad,svc:bad,done:ok');
  assert.ok(/2건 — 결제 수단 승인$/.test(sum[0].text) && sum[0].item.id === 'n2', 'first line names the newest decision and opens it');
  assert.strictEqual(sum.length, 5, 'never more than 5 lines');
  const calm = f.homeSummary([], [], {});
  assert.strictEqual(calm.map((x) => x.key + ':' + x.tone).join(','), 'mine:ok,done:', 'nothing to do: two calm lines, no made-up numbers');
  assert.strictEqual(f.homeSummary(null, null, null).length, 2);
  assert.strictEqual(Object.keys(f.HOME_STATUS).join(','), 'doing,wait,review,done');
});


test('home UI: rows open the in-app viewer; summary rows too; 8 rows then 더 보기', () => {
  assert.ok(/function renderHome\(\)/.test(js) && /renderAlerts\(\); renderHome\(\); renderTalk\(\);/.test(js), 'renderAll draws the home');
  assert.ok(/b\.setAttribute\("data-view", x\.id\)/.test(js) && /mine\.slice\(0, 8\)/.test(js), 'up to 8 rows, each opens the viewer');
  assert.ok(/row\.setAttribute\("data-view", r\.item\.id\)/.test(js), 'a summary line with an item opens it too');
  assert.ok(/\.trow\{[^}]*min-height:52px/.test(css) && /\.sum-row\{[^}]*min-height:44px/.test(css), 'tap targets');
  assert.ok(/\.tt\{[^}]*-webkit-line-clamp:2[^}]*\}/.test(css), 'long titles are clamped');
});


test('viewer: non-modal drawer that scrolls itself, Escape closes, no outside links', () => {
  assert.ok(/<div class="viewer" id="viewer" role="dialog" aria-modal="false"/.test(html), 'drawer is not modal: the page behind keeps scrolling');
  for (const id of ['vwState', 'vwTitle', 'vwClose', 'vwMeta', 'vwBody', 'vwReply', 'vwCopy']) assert.ok(html.includes(`id="${id}"`), id);
  const vw = (html.match(/<div class="viewer" id="viewer"[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
  assert.ok(!/<a /.test(vw) && !html.includes('id="vwGh"'), 'no GitHub or Notion link in the viewer');
  assert.ok(/\.viewer\{position:fixed;[^}]*overflow-y:auto;[^}]*overscroll-behavior:contain/.test(css), 'viewer scrolls itself');
  assert.ok(/function openViewer\(id, from\)/.test(js) && /function closeViewer\(refocus\)/.test(js));
  assert.ok(/if \(ev\.key === "Escape"\) closeViewer\(true\)/.test(js), 'Escape closes and gives focus back');
  assert.ok(/putTarget\(who\)/.test(js), '지시 button puts @name into the chat box');
  assert.ok(/body: boardCut\(text, 2000\)/.test(js), 'Notion lines keep their full text for the viewer');
});


test('settings: basic / team / projects, advanced profile.json folded away', () => {
  assert.ok(/① 기본 설정[\s\S]*② 팀원 관리[\s\S]*③ 프로젝트 관리[\s\S]*<details class="card adv" id="setAdvanced">/.test(html));
  assert.ok(/id="setAdvanced"[\s\S]*id="setExport"[\s\S]*id="setImportBtn"/.test(html), 'export / import inside advanced');
  assert.ok(js.includes('"data-set": "repo-edit"') && js.includes('act === "repo-edit"'), 'project edit button');
  const prof = JSON.parse(profileText);
  const kk = prof.profile.agents.filter((a) => a.name === '꼬망')[0];
  assert.ok(kk && /비서/.test(kk.role) && /전달/.test(kk.role), '꼬망 = 비서·전달자');
  const by = (n) => prof.profile.agents.filter((a) => a.name === n)[0] || {};
  assert.ok(/배분/.test(by('쪼꼬').role) && /05분/.test(by('쪼꼬').role), '쪼꼬 = 업무 배분 (05분)');
  assert.ok(/56~59분/.test(kk.role), '꼬망 상단 정리 56~59분');
  assert.ok(/40분/.test(by('햄찌').role), '햄찌 QA·머지 40분');
  ['소피1', '소피2', '소피3', '수박이'].forEach((n) => assert.ok(/15분/.test(by(n).role), n + ' 착수 15분'));
  assert.ok(/05분/.test(by('올라마').role), '올라마 아카이브 05분');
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
  assert.ok(/d && d\.load && bootWith\(d\.load\)\) \{ STATIC = true; fetchLive\(true\); \}/.test(js), 'boots from board.json');
  assert.ok(/if \(!ok\) return bootStatic\(\);/.test(js), 'falls back when api/load fails');
  const vm = require('vm'); const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, ''), ctx);
  assert.ok(ctx.staticHost('monomint-lab.github.io') && ctx.staticHost('x.pages.dev'), 'Pages hosts read board.json first (no api/load 404)');
  assert.ok(!ctx.staticHost('localhost') && !ctx.staticHost('127.0.0.1') && !ctx.staticHost('github.io.evil.com'), 'local server keeps api/load first');
  assert.ok(/if \(staticHost\(location\.hostname\) && !API\)/.test(js), 'boot order switch');
});

test('module 5: service status summary (pure) feeds the 핵심 요약 line', () => {
  const block = (js.match(/\/\* svc:start[\s\S]*?svc:end \*\//) || [''])[0];
  assert.ok(block, 'svc block');
  const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={svcSummary,svcLine,svcState,svcIndex};', ctx);
  const f = ctx.f;
  const apps = [{ name: 'A', url: 'https://x/a' }, { name: 'B', url: 'https://x/b' }, { name: 'C', url: 'https://x/c' }, null];
  const services = [{ url: 'https://x/a', ok: true, status: 200, ms: 120, ga: true, ads: true },
    { url: 'https://x/b', ok: false, status: 404, ms: 50, ga: false, ads: false }, 'junk'];
  const sum = f.svcSummary(apps, services);
  assert.strictEqual([sum.total, sum.ok, sum.fail, sum.unknown, sum.ga, sum.ads].join(','), '3,1,1,1,1,1');
  assert.strictEqual(sum.down.join(','), 'B');
  assert.strictEqual(f.svcState(undefined) + f.svcState({ ok: true }) + f.svcState({ ok: false }), 'unknownokfail');
  assert.ok(/homeSummary\(items, alertsVisible\(\), svcSummary\(\(P && P\.liveApps\) \|\| \[\], live && live\.services\)\)/.test(js), 'only the failing count reaches the home');
  assert.ok(!/innerHTML\s*=\s*[^"]/.test(block), 'textContent only');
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
  assert.ok(/cron: "7,37 \* \* \* \*"/.test(pg) && pg.includes('workflow_dispatch'), 'schedule');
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

test('alerts UI: badge, banner, list with copy / snooze / ignore in 알림·설정', () => {
  assert.ok(/<span class="tb-badge" id="alertBadge" aria-hidden="true" hidden>0<\/span>/.test(html), 'tab badge');
  assert.ok(/<p class="warn" id="warn" role="status"><\/p>/.test(html), 'banner');
  assert.ok(/<div class="card" id="alertsCard" tabindex="-1">[\s\S]*?<div id="alertList">/.test(html), 'list card');
  assert.ok(/id="screen-crew"[\s\S]*?id="alertsCard"/.test(html), 'the list lives in 알림·설정');
  assert.ok(js.includes('"monomint.command.alerts.v1"'), 'localStorage key');
  for (const act of ['prompt', 'notion', 'snooze', 'ignore']) assert.ok(js.includes('b("' + act + '"'), act);
  assert.ok(/\.al-b\{min-height:44px/.test(css) && /\.warn \.wgo\{[^}]*min-height:44px/.test(css), '44px taps');
  assert.ok(js.includes('a.actionable'), 'badge counts actionable only');
  assert.ok(!/["']prompt: @/.test(js.replace(/\/\* orch:start[\s\S]*?\/\* orch:end \*\//, '')), 'alert prompt lines come from the server, not built in the page');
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
  for (const id of ['mentions', 'teamGrid', 'oneShot', 'notionLinks', 'webLinks']) {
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

test('talk UI: the chat block on home, own storage key, wired into renderAll', () => {
  assert.ok(/id="chat"[\s\S]*?id="talkList"/.test(html), 'talk list sits in the chat block');
  ['talkIn', 'talkGo', 'talkSug', 'talkLib', 'talkBtw', 'talkList', 'talkCnt'].forEach((id) => assert.ok(html.includes(`id="${id}"`), id));
  assert.ok(/renderHome\(\); renderTalk\(\);/.test(js), 'renderAll draws the talk view');
  assert.ok(js.includes('"monomint.command.btw.v1"'), 'btw has its own versioned key');
});


test('mobile scroll: one scroller (the viewport), nothing that freezes or yanks the page', () => {
  assert.ok(!/html\s*,\s*body\s*\{[^}]*overflow/.test(css), 'html and body never both get overflow');
  assert.ok(/\n  body\{max-width:100%;overflow-x:hidden\}/.test(css), 'sideways overflow is hidden on body only');
  assert.ok(!/(^|[\s}])(html|body)\{[^}]*overscroll-behavior/.test(css), 'no overscroll lock on html/body');
  assert.ok(!/(^|[\s}])(html|body|\.app|main|\.screen)\{[^}]*overflow-y:(hidden|auto|scroll)/.test(css), 'page wrappers never become scroll boxes');
  assert.ok(!/(^|[\s}])(html|body|\.app|main)\{[^}]*[{;\s]height:100(vh|dvh|%)/.test(css), 'no fixed 100vh height on the page wrappers');
  assert.ok(!/touch-action:\s*none/.test(css), 'no touch-action:none');
  assert.ok(!/\.style\.overflow\s*=/.test(js) && !/addEventListener\("touchmove"/.test(js), 'no script scroll locks');
  assert.ok(js.includes('window.visualViewport.addEventListener("resize", onViewportResize)'), 'viewport resize goes through the keyboard guard');
  assert.ok(/var keyboard = vv\.height < vvTallest - 120;/.test(js) && /if \(keyboard\) keepFieldVisible\(\);/.test(js), 'only a keyboard-sized shrink scrolls');
  assert.ok(/if \(r\.top >= 0 && r\.bottom <= vh\) return;/.test(js), 'a visible field is left alone');
});


test('neutral theme: no brand mint, indigo accent, light and dark', () => {
  const root = (css.match(/:root\{([\s\S]*?)\}/) || [])[1] || '';
  assert.ok(/--bg:#F7F7F8/i.test(root) && /--mint:#4F46E5/i.test(root) && /--ink:#0F172A/i.test(root), 'white / slate / indigo');
  assert.ok(!/#00E5A8|#00C896|#2EE6B5/i.test(css), 'old mint green is gone');
  assert.ok(js.includes('DEFAULT_ACCENT = "#4F46E5"'), 'default accent matches');
  assert.ok(/<meta name="theme-color" content="#F7F7F8">/.test(html));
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
  assert.ok(/if \(ok === "crew"\) opsLoad\(false\);/.test(js), 'status is read only when 알림·설정 opens (no polling)');
  const prof = JSON.parse(read('command-center/profile.json')).profile;
  assert.ok(Array.isArray(prof.ops.extraRepos) && prof.ops.extraRepos.length >= 1, 'profile lists extra repos for the switch board');
  assert.ok(!/token|ghp_|github_pat_/i.test(JSON.stringify(prof.ops)), 'no token in the profile');
});

if (failed) { console.log(`\n${failed} test(s) FAILED`); process.exit(1); }
console.log('\nAll command center tests passed');
