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
const VERSION = '3.9.0';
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

test('data-wide has a meaning: 1180px two columns with it, 980px one column without', () => {
  const wide = (css.match(/@media \(min-width:1024px\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  assert.ok(wide.includes('html[data-wide] .app{max-width:1180px}'));
  assert.ok(wide.includes('html:not([data-wide]) .app{max-width:980px}'));
  assert.ok(/html\[data-wide\] \.home-grid\{display:grid;grid-template-columns:minmax\(0,[\d.]+fr\) minmax\(0,[\d.]+fr\)/.test(wide), 'home 2 columns');
  assert.ok(/html\[data-wide\] \.work-grid\{display:grid;grid-template-columns:minmax\(0,[\d.]+fr\) minmax\(0,[\d.]+fr\)/.test(wide), 'work 2 columns');
  assert.ok(wide.includes('html[data-wide] .work-aside{display:block'), 'PR detail panel');
  assert.ok(/\.work-aside\{display:none\}/.test(css), 'panel hidden by default');
  assert.ok(js.includes('document.documentElement.hasAttribute("data-wide")') && js.includes('matchMedia("(min-width:1024px)")'), 'JS uses the same rule');
  assert.ok(readme.includes('data-wide') && /1180px/.test(readme) && /980px/.test(readme), 'README explains data-wide');
});

test('home is split into party + folded numbers column and quest-board/one-line-order column; work has a detail panel', () => {
  assert.ok(/<div class="home-grid">\s*<div class="col-a">\s*<section class="card party" id="office"[\s\S]*?id="officeFloor"[\s\S]*?<details class="sumbox" id="sumBox">\s*<summary>[^<]+<\/summary>\s*<div class="carousel" id="carousel"/.test(html), 'party on top, then the summary carousel folded away');
  assert.ok(/<div class="col-b">\s*<section class="sec mine-sec quest" id="quest">[\s\S]*?id="qtMine"[\s\S]*?id="qtDoing"[\s\S]*?id="nowCard"[\s\S]*?id="mineList"[\s\S]*?id="questDoing"[\s\S]*?id="composer"[\s\S]*?id="homeLog"/.test(html), 'quest board (내 턴 · 진행 중), then the one-line order, then Notion');
  assert.ok(/<div class="work-grid">\s*<div class="repo-list" id="repoList" data-view="list">/.test(html));
  assert.ok(/<aside class="card work-aside" id="workAside" aria-label="프로젝트 상세" aria-live="polite">/.test(html));
});

test('4 tabs: 오늘 할 일 / 프로젝트 / 작업 흐름 / 알림·설정; desktop sidebar; room at the bottom', () => {
  const tabs = [...html.matchAll(/<button class="tb" id="tb-(\w+)"[\s\S]*?<span class="tl"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1] + ':' + m[2]);
  assert.deepStrictEqual(tabs, ['home:오늘 할 일', 'work:프로젝트', 'board:작업 흐름', 'crew:알림·설정']);
  const desk = (css.match(/@media \(min-width:880px\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  assert.ok(/\.tabbar\{[^}]*top:0;bottom:0;width:200px/.test(desk), 'left sidebar from 880px');
  assert.ok(/body\{[^}]*padding:0 0 [^}]*200px/.test(desk), 'content moves right of the sidebar');
  assert.ok(/\.screen\{[^}]*padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)/.test(css), 'every tab keeps room above the bottom bar');
  assert.ok(/\.mentions\{display:flex;flex-wrap:wrap/.test(css), '@agent chips wrap');
});

test('easy Korean: old jargon is gone from what people read', () => {
  const body = html.replace(/<script>[\s\S]*?<\/script>/, '').replace(/<style>[\s\S]*?<\/style>/, '');
  for (const w of ['>REPOS<', '>LIVE<', '>SYNC<', 'PR 검수', '진행중</', '관측 불가', '이상 탐지']) assert.ok(!body.includes(w), 'markup still says ' + w);
  for (const w of ['전체 프로젝트', '운영 중 서비스', '승인 대기', '자동 점검', '마지막 확인', '바로 반영 가능', '내 확인 대기', '열려 있는 작업', '확인 필요']) assert.ok(body.includes(w), 'markup says ' + w);
  for (const w of ['"이상 " + act.length', '"P0 " + p0', '"오픈 PR "', '"머지 대기 PR 없음"', '"CI 초록 "']) assert.ok(!js.includes(w), 'script still says ' + w);
  assert.ok(js.includes('badge.textContent = String(vis.length)'), 'tab badge = number of items in the list');
  assert.ok(js.includes('"확인 필요 " + vis.length + "건 — "'), 'banner counts the same list');
  assert.ok(/label: "연결 끊김"/.test(js) && /label: "긴급"/.test(js), 'levels in plain words');
});

test('today: party with fighting / waiting / stuck counters', () => {
  for (const k of ['work', 'rest', 'need']) assert.ok(html.includes(`data-oc="${k}"`), 'counter ' + k);
  assert.ok(/\.office-floor\{display:grid;grid-template-columns:repeat\(auto-fill,minmax\(150px,1fr\)\)/.test(css), 'party cards wrap into a grid (no sideways scroller)');
  assert.ok(js.includes('function renderOffice(items)') && js.includes('battle: "⚔️ 전투 중"') && js.includes('blocked: "🧱 막힘"'));
  assert.ok(js.includes('goMine(b.getAttribute("data-repo")') && js.includes('goMine(st.repo || "")'), 'my-review rows and the sheet button open 내 확인 대기');
});

test('flow: stacked bars per project with a yellow sticky note (hover, tap toggles)', () => {
  assert.ok(js.includes('function renderFlowChart(items)') && js.includes('function openNote(key, pinned)'));
  assert.ok(/\.sticky-note\{[^}]*position:absolute/.test(css) && /#FFF3A8/i.test(css), 'yellow note');
  for (const s of ['wait', 'doing', 'review', 'done']) assert.ok(css.includes('.s-' + s + '{'), 'segment ' + s);
  assert.ok(js.includes('"막힌 이유"') && js.includes('data-fc-board'), 'note shows why it is stuck and a shortcut');
  assert.ok(js.includes('ev.key === "Escape" && fcOpenKey'), 'Escape closes the note');
});

test('projects: groups, one-line rows, search, field filter, favourites, card toggle, sticky panel', () => {
  for (const g of ['act" open', 'doing" open', 'ok"><summary']) assert.ok(html.includes('class="pgroup" data-group="' + g), 'group ' + g);
  for (const id of ['pjSearch', 'pjFields', 'pjFav', 'pjCount']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('data-view="list"') && html.includes('data-view="card"'), 'list / card toggle');
  assert.ok(js.includes('function applyProjects()') && js.includes('function repoGroup(r, alertRepos)'));
  assert.ok(js.includes('"monomint.command.fav.v1"') && js.includes('sessionStorage.setItem("cc.pview"'));
  assert.ok(/\.work-aside\{[^}]*position:sticky|html\[data-wide\] \.work-aside\{[^}]*position:sticky/.test(css), 'detail panel is sticky');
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

test('carousel has room for a fourth (alerts) slide, hidden until it has content', () => {
  assert.strictEqual((html.match(/<article class="slide"/g) || []).length, 4);
  assert.ok(/<article class="slide" id="slideAlerts" data-slide="alerts" hidden>/.test(html));
  assert.ok(/<div class="dots" id="dots" aria-hidden="true">\s*(<span[^>]*><\/span>){4}\s*<\/div>/.test(html), '4 dots');
  assert.ok(/\.carousel\[data-n="4"\]\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}/.test(css));
  assert.ok(js.includes('function syncSlides()') && js.includes('syncSlides();'));
});

test('reduced motion stops every animation and transition; keyboard focus ring', () => {
  assert.ok(/@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\*,\*::before,\*::after\{animation:none !important;transition:none !important/.test(css));
  assert.ok(/button:focus-visible,a:focus-visible,input:focus-visible,summary:focus-visible,\[tabindex\]:focus-visible\{\s*outline:2px solid var\(--mint\)/.test(css));
});

test('focused text field is kept above the on-screen keyboard', () => {
  assert.ok(js.includes('window.visualViewport') && js.includes('scrollIntoView'));
});

test('long text is clamped, not overflowing', () => {
  for (const sel of ['.slide-n', '.commit', '.pr .t', '.log .tx', '.al-e,.al-d,.al-p']) {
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

test('module 5: service status summary (pure) and the service list wiring', () => {
  const block = (js.match(/\/\* svc:start[\s\S]*?svc:end \*\//) || [''])[0];
  assert.ok(block, 'svc block');
  const vm = require('vm'); const ctx = {}; vm.runInNewContext(block.replace(/^\/\*[\s\S]*?\*\//, '') + '\nthis.f={svcSummary,svcLine,svcState,svcIndex};', ctx);
  const f = ctx.f;
  const apps = [{ name: 'A', url: 'https://x/a' }, { name: 'B', url: 'https://x/b' }, { name: 'C', url: 'https://x/c' }, null];
  const services = [{ url: 'https://x/a', ok: true, status: 200, ms: 120, ga: true, ads: true },
    { url: 'https://x/b', ok: false, status: 404, ms: 50, ga: false, ads: false }, 'junk'];
  const sum = f.svcSummary(apps, services);
  assert.strictEqual([sum.total, sum.ok, sum.fail, sum.unknown, sum.ga, sum.ads].join(','), '3,1,1,1,1,1');
  assert.strictEqual(sum.down.join(','), 'B');
  assert.strictEqual(f.svcLine(sum, '5분 전'), '응답 1/3 · 응답 없음 1 · 확인 전 1 · GA 1 · 광고 1 · 5분 전 확인');
  assert.strictEqual(f.svcLine(f.svcSummary(apps, null), ''), '서비스 3개 · 상태 확인 전', 'Flask mode has no checks yet');
  assert.strictEqual(f.svcLine(f.svcSummary([], services), ''), '');
  assert.strictEqual(f.svcSummary(apps, [{ url: 'https://x/a', ok: true, ms: 4200 }]).slow, 1);
  assert.strictEqual(f.svcState(undefined) + f.svcState({ ok: true }) + f.svcState({ ok: false }), 'unknownokfail');
  assert.ok(html.includes('id="liveSum"') && html.includes('id="liveList"'), 'summary line sits above the list');
  assert.ok(/renderTalk\(\); renderServices\(\);/.test(js), 'redrawn when board.json/live refreshes');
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

test('alerts UI: badge, banner, 4th slide, list with copy / snooze / ignore', () => {
  assert.ok(/<span class="tb-badge" id="alertBadge" aria-hidden="true" hidden>0<\/span>/.test(html), 'tab badge');
  assert.ok(/<p class="warn" id="warn" role="status"><\/p>/.test(html), 'banner');
  assert.ok(/<div class="card" id="alertsCard" tabindex="-1">[\s\S]*?<div id="alertList">/.test(html), 'list card');
  assert.ok(js.includes('"monomint.command.alerts.v1"'), 'localStorage key');
  for (const act of ['prompt', 'notion', 'snooze', 'ignore']) assert.ok(js.includes('b("' + act + '"'), act);
  assert.ok(/\.al-b\{min-height:44px/.test(css) && /\.warn \.wgo\{[^}]*min-height:44px/.test(css), '44px taps');
  assert.ok(js.includes('slide.hidden = !vis.length'), '4th slide shows when there is something');
  assert.ok(js.includes('a.actionable'), 'badge counts actionable only');
  assert.ok(!/["']prompt: @/.test(js.replace(/\/\* orch:start[\s\S]*?\/\* orch:end \*\//, '')), 'alert prompt lines come from the server, not built in the page (the orch block builds only hand-off prompts for tasks typed here)');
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

test('pluggable agents: chips, crew, team, flow and send links are drawn from agents[]', () => {
  for (const id of ['mentions', 'officeFloor', 'teamGrid', 'flowList', 'oneShot', 'notionLinks', 'webLinks', 'liveList']) {
    assert.ok(new RegExp(`id="${id}"[^>]*>\\s*</div>`).test(html), id + ' starts empty');
  }
  for (const g of ['act', 'doing', 'ok']) assert.ok(html.includes(`<div class="plist" data-glist="${g}"></div>`), 'project group ' + g + ' starts empty');
  assert.ok(!/class="mchip"|class="crew"|class="member"|<article class="repo"/.test(html), 'no hard-coded cards');
  assert.ok(js.includes('function renderShell()') && js.includes('function agents()') && js.includes('function controller()'));
  assert.ok(/"prompt:@" \+ x\.name \+ " " \+ pair\[1\]/.test(js), 'send links built per agent');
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

test('board UI: 4th tab, 4 columns, filters, project chips, home 「지금 확인 필요」 card', () => {
  assert.ok(/id="tb-board"[^>]*data-screen="board"/.test(html), 'tab');
  assert.ok(/\.tabbar\{[\s\S]*?grid-template-columns:repeat\(4,1fr\)/.test(css), '4 tabs');
  assert.ok(html.includes('id="screen-board"') && html.includes('aria-labelledby="tb-board"'));
  for (const c of ['wait', 'doing', 'review', 'done']) assert.ok(html.includes(`class="bcol" data-col="${c}"`), 'column ' + c);
  for (const m of ['all', 'mine', 'doing', 'done']) assert.ok(html.includes(`class="bchip" type="button" data-m="${m}"`), 'filter ' + m);
  assert.ok(html.includes('id="boardProjects"'));
  assert.ok(/<button class="now zero" id="nowCard" type="button" data-goto-board="mine">/.test(html), 'my review card on home');
  assert.ok(/\.bchip\{min-height:44px/.test(css) && /\.pchip\{[^}]*min-height:44px/.test(css) && /\.bopen\{[^}]*min-height:44px/.test(css), '44px targets');
  assert.ok(/html\[data-wide\] \.board\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/.test(css), '4 columns on wide');
  assert.ok(/@media \(max-width:879px\)\{\s*#boardFilters\{position:fixed/.test(css), 'filters stick above the tab bar on phones');
  assert.ok(js.includes('sessionStorage.setItem("cc.board"'), 'board filter kept per tab');
  assert.ok(js.includes('["home", "board", "work", "crew"]'), 'showScreen accepts board');
  assert.ok(/renderAlerts\(\); renderBoard\(\);/.test(js), 'board follows alerts');
  assert.ok(js.includes('ghUrl(x.url)'), 'card links only to github https');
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

test('orchestration UI: send and paste panels, channels in settings, copy + new tab only', () => {
  for (const id of ['orchSend', 'orchPaste', 'otTo', 'otRepo', 'otTitle', 'otBody', 'otGo', 'otJson', 'orPaste', 'orGo', 'orCopy', 'orClear', 'orLine']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(js.includes('window.open(c.url, "_blank", "noopener")'), 'opens the web AI in a new tab');
  assert.strictEqual((js.match(/window\.open\(/g) || []).length, 1, 'one window.open');
  assert.ok(!/\.submit\(\)|postMessage\(|method:\s*"POST"/.test(js), 'no auto-send, no server writes');
  assert.ok(js.includes('"monomint.command.orch.v1"'), 'local store key');
  assert.ok(js.includes('id: "naChan"') && js.includes('id: "naUrl"'), 'channel fields in the agent editor');
  assert.ok(/a\.channel\.kind === "web" && !\(typeof a\.channel\.url === "string"/.test(js), 'import refuses a web channel without https');
  assert.ok(js.includes('orchBoardItems(orchStore().tasks, orchAllResults())'), 'board shows tasks and results');
  assert.ok(app.includes('import orchestration as _orch') && app.includes('"results": results') && app.includes('"bridge": bridge_info'), 'server reads the outbox');
  assert.ok(app.includes('BRIDGE_DIR'), 'bridge folder is configurable');
  const br = read('command-center/bridge/README.md');
  for (const w of ['inbox/', 'outbox/', '원자적', '64KB', 'activeTab']) assert.ok(br.includes(w), 'bridge README: ' + w);
  assert.ok(read('.gitignore').includes('command-center/bridge/*'), 'queue files stay out of git');
  assert.ok(readme.includes('넘기기') && readme.includes('결과 붙여넣기') && readme.includes('bridge/README.md'));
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

test('brief UI: one panel above 일 넘기기, joins the same task store', () => {
  assert.ok(/<details class="orch brief" id="orchBrief">[\s\S]*?<details class="orch" id="orchSend">/.test(html), 'brief panel comes first in the orch row');
  ['bfIn', 'bfGo', 'bfAsk', 'bfCard', 'bfLine', 'bfCopy', 'bfSend', 'bfJson', 'bfMsg'].forEach((id) => assert.ok(html.includes(`id="${id}"`), id));
  assert.ok(/st\.tasks\.push\(t\); saveOrch\(st\)/.test(js), 'brief send uses the existing orch store (no new storage key)');
  assert.ok(/\.bf-chip\{min-height:44px/.test(html), 'chips are 44px touch targets');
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

test('talk UI: one collapsible card under the board, own storage key, wired into renderAll', () => {
  assert.ok(/id="boardNote"[\s\S]*?<details class="card talk" id="talkBox">/.test(html), 'talk card sits under the board');
  ['talkWho', 'talkIn', 'talkGo', 'talkSug', 'talkLib', 'talkBtw', 'talkList', 'talkCnt'].forEach((id) => assert.ok(html.includes(`id="${id}"`), id));
  assert.ok(/renderBoard\(\); renderTalk\(\);/.test(js), 'renderAll draws the talk view');
  assert.ok(js.includes('"monomint.command.btw.v1"'), 'btw has its own versioned key');
  assert.ok(/function toBrief\(text\)[\s\S]*?#bfIn/.test(js), '@mention lines go to the brief maker');
});

test('v3.8 mobile scroll: one scroller (the viewport), nothing that freezes or yanks the page', () => {
  assert.ok(!/html\s*,\s*body\s*\{[^}]*overflow/.test(css), 'html and body never both get overflow — that turns body into its own scroll box');
  assert.ok(/\n  body\{max-width:100%;overflow-x:hidden\}/.test(css), 'sideways overflow is hidden on body only (propagates to the viewport)');
  assert.ok(!/(^|[\s}])(html|body)\{[^}]*overscroll-behavior/.test(css), 'no overscroll lock on html/body');
  assert.ok(!/(^|[\s}])(html|body|\.app|main|\.screen)\{[^}]*overflow-y:(hidden|auto|scroll)/.test(css), 'page wrappers never become scroll boxes');
  assert.ok(!/(^|[\s}])(html|body|\.app|main)\{[^}]*[{;\s]height:100(vh|dvh|%)/.test(css), 'no fixed 100vh height on the page wrappers (min-height only)');
  assert.ok(!/touch-action:\s*none/.test(css), 'no touch-action:none');
  assert.ok(!/\.style\.overflow\s*=/.test(js) && !/addEventListener\("touchmove"/.test(js), 'no script scroll locks');
  assert.ok(js.includes('window.visualViewport.addEventListener("resize", onViewportResize)'), 'viewport resize goes through the keyboard guard');
  assert.ok(!js.includes('window.visualViewport.addEventListener("resize", keepFieldVisible)'), 'address-bar resizes no longer pull the page back to the input');
  assert.ok(/var keyboard = vv\.height < vvTallest - 120;/.test(js) && /if \(keyboard\) keepFieldVisible\(\);/.test(js), 'only a keyboard-sized shrink scrolls');
  assert.ok(/if \(r\.top >= 0 && r\.bottom <= vh\) return;/.test(js), 'a visible field is left alone');
  assert.ok(/\.pc-sheet\{position:fixed;[^}]*overflow-y:auto;[^}]*overscroll-behavior:contain/.test(css), 'detail sheet scrolls itself');
  assert.ok(/<div class="pc-sheet" id="pcSheet" role="dialog" aria-modal="false"/.test(html), 'detail sheet is not modal: the page behind keeps scrolling');
});

test('v3.8 HUD: goal gauge, 5 stages, uptime / live / my-turn badges; ticker folded inside', () => {
  assert.ok(/<header class="bar">[\s\S]*?<\/header>\s*<section class="hud" id="hud"/.test(html), 'HUD right under the app bar on every tab');
  for (const id of ['hudGoalV', 'hudBar', 'hudFill', 'hudStages', 'hudSub', 'hbUpV', 'hbLiveV', 'hbTurn', 'hbTurnV']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(/<details class="hud-more" id="hudMore">[\s\S]*?id="ticker"[\s\S]*?<\/details>/.test(html), 'old number strip folded into 숫자 더 보기');
  assert.ok(/role="progressbar" aria-valuemin="0" aria-valuemax="100"/.test(html), 'gauge is a progressbar');
  const block = (js.match(/\/\* hud:start[\s\S]*?hud:end \*\//) || [''])[0];
  assert.ok(block, 'hud block');
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={hudGoal,hudWon,partyState,partyMp,partyUptime,partyQuest,partyClean,PARTY_LABEL};', ctx);
  const f = ctx.f;
  let g = f.hudGoal({ targetKRW: 10000000, currentKRW: 3200000 }, { ok: 10, ga: 3, ads: 1 });
  assert.strictEqual([g.pct, g.stage, g.known, g.stages.map((x) => (x.on ? 1 : 0)).join('')].join('|'), '32|4|true|11110');
  g = f.hudGoal({ targetKRW: 10000000, currentKRW: null }, { ok: 10, ga: 3, ads: 0 });
  assert.strictEqual([g.pct, g.stage, g.known, g.stages[2].now].join('|'), '0|2|false|true', 'no revenue typed: 0%, stage from service checks, never invented');
  g = f.hudGoal({ targetKRW: 10000000, currentKRW: 12500000 }, { ok: 1, ga: 1, ads: 1 });
  assert.strictEqual([g.pct, g.stage].join('|'), '100|5', 'capped at 100%');
  g = f.hudGoal(null, null);
  assert.strictEqual([g.target, g.pct, g.stage, g.label].join('|'), '|0|0|월 매출', 'no goal in the profile: gauge stays empty');
  assert.strictEqual(f.hudGoal({ targetKRW: -5, currentKRW: 'abc' }, {}).known, false, 'junk numbers are ignored');
  assert.strictEqual([f.hudWon(10000000), f.hudWon(3200000), f.hudWon(5000), f.hudWon(250000000), f.hudWon(null)].join(' '), '1,000만 320만 5,000원 2.5억 —');
  assert.ok(/renderHud\(states\);/.test(js) && /svcSummary\(\(P && P\.liveApps\) \|\| \[\], live && live\.services\)/.test(js), 'HUD redrawn with the party and the service checks');
  assert.ok(/"profile\.goal\.targetKRW"/.test(js) && /"profile\.goal\.currentKRW"/.test(js), 'goal and this month are typed in settings (this browser only)');
  assert.ok(/\["goal", "object"\]/.test(js), 'profile.goal must be an object');
  const prof = JSON.parse(profileText).profile;
  assert.strictEqual(prof.goal.targetKRW, 10000000, 'deployed goal = 10,000,000');
  assert.strictEqual(prof.goal.currentKRW, null, 'no revenue figure is committed');
  assert.ok(!/innerHTML\s*=\s*[^"]/.test(block), 'textContent only');
});

test('v3.8 party: 8 RPG cards with state, quest, token bar and a detail sheet', () => {
  const block = (js.match(/\/\* hud:start[\s\S]*?hud:end \*\//) || [''])[0];
  const ctx = {}; vm.runInNewContext(block + '\nthis.f={partyState,partyMp,partyUptime,partyQuest,partyClean,PARTY_LABEL};', ctx);
  const f = ctx.f;
  assert.strictEqual([f.partyState({ blocked: true, busy: true }), f.partyState({ busy: true }), f.partyState({ lastAgeH: 5 }), f.partyState({ lastAgeH: 30 }), f.partyState({})].join(','),
    'blocked,battle,idle,rest,rest', 'stuck beats busy; quiet for a day = 휴식');
  assert.strictEqual(Object.keys(f.PARTY_LABEL).join(','), 'battle,idle,rest,blocked');
  assert.strictEqual(f.partyMp(null), null, 'no budget data → 미연결, never a made-up bar');
  assert.strictEqual(JSON.stringify(f.partyMp({ left: 15, total: 100 })), '{"pct":15,"level":"low","label":"15%"}');
  assert.strictEqual(f.partyMp({ left: 40, total: 100 }).level, 'mid');
  assert.strictEqual(f.partyMp({ left: 5, total: 0 }), null);
  assert.strictEqual(JSON.stringify(f.partyUptime(['battle', 'idle', 'battle', 'rest'])), '{"n":2,"total":4,"pct":50}');
  assert.strictEqual(f.partyQuest([{ tag: '착수', text: 'A' }, { tag: '완료', text: 'B' }]).kind, 'doing');
  assert.strictEqual(f.partyQuest([{ tag: '보고', text: '실패' }]).kind, 'note');
  assert.strictEqual(f.partyQuest([{ tag: '막힘', text: 'x' }]).kind, 'blocked');
  assert.strictEqual(f.partyQuest([]).kind, 'none');
  assert.strictEqual(f.partyClean('[착수] 🌸 에이전트2 · 12-14 20:46 · 대표 직접지시 · 모바일 스크롤', '에이전트2'), '모바일 스크롤');
  assert.strictEqual(f.partyClean('\\[완료\\] 🐹 봇 · 2026-12-14 20:47 · 12-14 20:05 지시 · [PR #9](https://x) 머지', '봇'), 'PR #9 머지');
  for (const r of ['ostate', 'oquest', 'otrack', 'ompl', 'oneed']) assert.ok(js.includes(`"data-role", "${r}"`), 'card part ' + r);
  assert.ok(/b\.setAttribute\("aria-haspopup", "dialog"\)/.test(js), 'a card opens the sheet');
  assert.ok(/function openSheet\(id, from\)/.test(js) && /function closeSheet\(refocus\)/.test(js), 'sheet open / close');
  assert.ok(/if \(ev\.key === "Escape"\) closeSheet\(true\)/.test(js), 'Escape closes the sheet');
  assert.ok(/\.oc\{position:relative;display:grid;[^}]*min-height:92px/.test(css), 'cards are big enough to tap');
});

test('v3.8 quest board: 내 턴 / 진행 중 tabs, ≥ 44px, one-hand', () => {
  assert.ok(/<div class="qtabs" role="tablist"/.test(html), 'tablist');
  assert.ok(/id="qtMine" type="button" role="tab" aria-selected="true" aria-controls="qpMine"/.test(html), '내 턴 first');
  assert.ok(/id="qtDoing" type="button" role="tab" aria-selected="false" aria-controls="qpDoing"/.test(html), '진행 중');
  assert.ok(/\.qtab\{min-height:44px/.test(css) && /\.qcard\{[^}]*min-height:52px/.test(css), 'tap targets');
  assert.ok(/boardUiCol\(x\) === "doing"/.test(js) && /doingQ\.slice\(0, 6\)/.test(js), '진행 중 = the board\'s 작업 중 column, top 6');
  assert.ok(/function showQuestTab\(name\)/.test(js) && /ev\.key !== "ArrowLeft" && ev\.key !== "ArrowRight"/.test(js), 'arrow keys switch tabs');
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
