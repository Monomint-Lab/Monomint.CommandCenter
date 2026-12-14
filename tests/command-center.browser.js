// Command center browser QA — run: node tests/command-center.browser.js (exit 0 = PASS).
// Needs `playwright` + Chromium (same as tests/browser.test.js). Internal page only: it is not part of
// the public browser QA list. Checks UPGRADE_SPEC §2.3 on fixed sample data (no gh / notion calls):
//   widths 320 · 390 · 640 (1280 at 200% zoom) · 768 · 1024 · 1280 · 1600, light and dark, all three screens
//   - 0 console errors, 0 horizontal scroll, tap targets ≥ 44px
//   - data-wide ≥ 1024px: .app ≤ 1180px, home and work in two columns; without data-wide: ≤ 980px, one column
//   - reduced motion stops pulses and transitions; keyboard reaches tabs, chips, input and the copy button
//   - alerts (v3.2): banner, ⚙️ badge, 4th slide, list with copy / snooze / ignore, hidden items restorable
//   - profile (v3.3): settings add a repo and an agent that survive a reload, export has no secrets, a bad import is refused,
//     undo restores once, and a different org's profile (Acme) re-skins the whole page with no code change
// Screenshots go to $CC_SHOTS (default: a temp folder) and are never committed.
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const URL_PATH = '/command-center/';
const WIDTHS = [320, 390, 640, 768, 1024, 1280, 1600];
const SCREENS = ['home', 'board', 'work', 'crew'];
const TAP = 44;
const SHOTS = process.env.CC_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'cc-shots-'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

// Sample data: long names, long commit lines, one failing CI, several PRs. Nothing real is fetched.
const KEYS = [
  ['hub', 'monomint-lab.github.io'], ['arcade', 'Monomint.Web-Arcade'], ['services', 'Monomint.Services'],
  ['tools', 'Monomint.Tools'], ['reviewreply', 'Monomint.ReviewReply'], ['clipbrief', 'Monomint.ClipBrief'],
  ['studyquest', 'Monomint.StudyQuest'], ['global', 'Monomint.Global'], ['mintdungeon', 'Monomint.MintDungeon'],
];
const NOW = new Date().toISOString();
const PROFILE = JSON.parse(fs.readFileSync(path.join(ROOT, 'command-center', 'profile.json'), 'utf8'));
const LONG = 'feat(global): 아주 긴 커밋 메시지가 화면 폭을 넘지 않고 두 줄에서 말줄임 되는지 확인하는 문장 — ' + 'x'.repeat(120);
function fixture() {
  const repos = KEYS.map(([key, name], i) => ({
    key, name, short: name.replace(/^Monomint\./, ''), owner: '테스트', kind: '도구', accent: 'tool', blurb: '샘플',
    commit: i === 3 ? LONG : 'chore: 샘플 커밋 ' + i, committed_at: NOW, branch: 'main',
    ci: i === 2 ? 'failure' : i === 5 ? 'pending' : 'success', private: i >= 6,
    pr_count: i % 3 === 0 ? 2 : 0, merged_today: i === 7 ? 3 : 0, merged_more: false, last_merged_at: NOW,
    prs: i % 3 === 0 ? [
      { number: 10 + i, title: '아주 긴 PR 제목 ' + 'y'.repeat(140), author: 'sample-bot', branch: 'claude/' + 'z'.repeat(60), draft: false, created_at: NOW },
      { number: 20 + i, title: '짧은 PR', author: 'sample', branch: 'claude/short', draft: true, created_at: NOW },
    ] : [],
    source: 'gh', stale: false,
  }));
  const notion = [
    { kind: '완료', who: '샘플', when: '2026-12-13 08:00', text: '노션 샘플 줄 '.repeat(20) },
    { kind: '꼬망확인필요', who: '샘플', when: '2026-12-13 07:00', text: '확인 대기 샘플' },
  ];
  const RUN = 'https://github.com/Monomint-Lab/Monomint.Services/actions/runs/12345678';
  const alerts = [
    { id: 'ci_fail|services|main', signal: 'ci_fail', label: 'CI 실패', level: 'P0', actionable: true, title: 'Monomint.Services main CI 실패',
      detail: 'fix: ' + 'w'.repeat(150), repo: 'services', repo_name: 'Monomint.Services', branch: 'main', sha: '1a2b3c4', pr: null, pr_url: '',
      run_url: RUN, run_id: '12345678', agent: '햄찌', evidence: 'Monomint.Services · main · 1a2b3c4 · run 12345678 · 2026-12-13 09:02 KST',
      detected_at: NOW, detected_kst: '2026-12-13 09:02 KST', count: 1, new: true,
      prompt: 'prompt: @햄찌 [Monomint.Services] main CI 실패 (commit 1a2b3c4, run 12345678, 2026-12-13 09:02 KST) — 원인 분석 → 수정 PR → 테스트 통과 후 결과 보고 · ' + RUN,
      notion: '[Carpe.diem확인필요] 2026-12-13 09:02 · Monomint.Services · main CI 실패 (1a2b3c4)' },
    { id: 'pr_conflict|global|claude/x#7', signal: 'pr_conflict', label: '충돌 PR', level: 'P1', actionable: true,
      title: 'Monomint.Global PR #7 충돌', detail: '아주 긴 PR 제목 ' + 'y'.repeat(140), repo: 'global', repo_name: 'Monomint.Global',
      branch: 'claude/' + 'z'.repeat(60), sha: '9f8e7d6', pr: 7, pr_url: 'https://github.com/Monomint-Lab/Monomint.Global/pull/7', run_url: '', run_id: '',
      agent: '소피2', evidence: 'Monomint.Global · claude/' + 'z'.repeat(60) + ' · 9f8e7d6 · PR #7 · 2026-12-13 09:02 KST',
      detected_at: NOW, detected_kst: '2026-12-13 09:02 KST', count: 3, new: false,
      prompt: 'prompt: @소피2 [Monomint.Global] PR #7 충돌 (claude/x, head 9f8e7d6, 2026-12-13 09:02 KST) — 최신 main 위로 리베이스 → 충돌 정리 → 테스트 통과 후 푸시·결과 보고 · https://github.com/Monomint-Lab/Monomint.Global/pull/7',
      notion: '[Carpe.diem확인필요] 2026-12-13 09:02 · Monomint.Global · PR #7 충돌' },
    { id: 'degraded|observe|notion', signal: 'degraded', label: '관측 불가', level: 'P2', actionable: false, title: '관측 불가 · 노션 조회 실패 — 캐시로 표시',
      detail: '', repo: 'observe', repo_name: '관측', branch: 'notion', sha: '', pr: null, pr_url: '', run_url: '', run_id: '', agent: '',
      evidence: '노션 조회 실패 — 캐시로 표시', detected_at: NOW, detected_kst: '2026-12-13 09:02 KST', count: 1, new: false, prompt: '', notion: '' },
  ];
  const summary = { actionable: 2, p0: 1, p1: 1, p2: 0, degraded: 1, refresh_sec: 60 };
  return {
    // v3.3: the page draws itself from the deployed profile.json (repos, agents, links), like the server's initialData.
    boot: { profile: PROFILE, profile_filled: [], snapshot: { repos: [], notion: [], captured_at: '', source: 'none' } },
    live: { ok: true, captured_at: NOW, source: 'gh', notion_source: 'live', warnings: [], repos, notion, totals: null, alerts, alerts_summary: summary },
    calm: { ok: true, captured_at: NOW, source: 'gh', notion_source: 'live', warnings: [], repos, notion, totals: null, alerts: [], alerts_summary: { actionable: 0, p0: 0, p1: 0, p2: 0, degraded: 0, refresh_sec: 60 } },
  };
}

function serve() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, path.normalize(p));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    // ?nowide serves the page without data-wide (a plain browser window instead of the Pickle in-app canvas).
    if (u.searchParams.has('nowide') && file.endsWith('.html')) return res.end(fs.readFileSync(file, 'utf8').replace('<html lang="ko" data-wide>', '<html lang="ko">'));
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// Runs in the page: horizontal overflow and tap-target size.
function audit(tap) {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const out = { scrollWidth: de.scrollWidth, vw, overflow: [], small: [] };
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const clipped = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { if (getComputedStyle(a).overflowX !== 'visible') return true; } return false; };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '') + ' "' + (el.textContent || el.value || '').trim().slice(0, 24) + '"';
  document.querySelectorAll('body *').forEach((el) => {
    if (!visible(el) || getComputedStyle(el).position === 'fixed') return;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) out.overflow.push(name(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`);
  });
  const sel = 'button, [role="button"], [role="tab"], input, summary, .mchip, .fchip, .ask, .ql a, a.row, .btn-primary, .btn-ghost, .icon-btn';
  document.querySelectorAll(sel).forEach((el) => {
    if (!visible(el)) return;
    const r = el.getBoundingClientRect();
    if (r.height < tap - 0.5 || r.width < tap - 0.5) out.small.push(name(el) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  });
  return out;
}

(async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port + URL_PATH;
  const browser = await chromium.launch();
  const data = fixture();
  let fail = 0;
  const check = (name, ok, info = '') => { console.log((ok ? '  ok  ' : '  FAIL ') + name + (ok ? '' : '\n       ' + info)); if (!ok) fail++; };

  async function open(opts) {
    const context = await browser.newContext({
      viewport: { width: opts.width, height: opts.height || 800 }, hasTouch: opts.width < 600, isMobile: opts.width < 600,
      colorScheme: opts.scheme || 'light', reducedMotion: opts.reduced ? 'reduce' : 'no-preference',
    });
    await context.addInitScript((boot) => { window.initialData = boot; }, opts.boot || data.boot);
    await context.route(/\/api\/live$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.calm ? data.calm : data.live) }));
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    // 운영 스위치(알림·설정)가 읽는 GitHub 상태: 기본은 조용한 가짜 응답(실제 네트워크 없음)
    await context.route(/^https:\/\/api\.github\.com\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ private: false, has_pages: false, default_branch: 'main', permissions: { admin: false } }) }));
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + (opts.wide === false ? '?nowide' : ''), { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#tTime') && document.querySelector('#tTime').textContent !== '—');
    return { context, page, errors };
  }
  async function show(page, screen) {
    await page.click('#tb-' + screen);
    await page.waitForSelector('#screen-' + screen + ':not([hidden])');
  }

  // 1) every width × scheme × screen: errors, overflow, tap targets, screenshots
  for (const width of WIDTHS) {
    for (const scheme of ['light', 'dark']) {
      const { context, page, errors } = await open({ width, scheme });
      for (const screen of SCREENS) {
        await show(page, screen);
        // 프로젝트: 접힌 그룹·한 줄 카드·승인 대기 목록까지 모두 펼쳐서 검사한다.
        if (screen === 'work') await page.evaluate(() => { document.querySelectorAll('#repoList details').forEach((d) => { d.open = true; }); document.querySelectorAll('#repoList .repo').forEach((c) => c.classList.add('open')); });
        const a = await page.evaluate(audit, TAP);
        const tag = `${width}px ${scheme} ${screen}`;
        check(`${tag} no horizontal scroll`, a.scrollWidth <= a.vw && a.overflow.length === 0, `scrollWidth ${a.scrollWidth} > ${a.vw}; ${a.overflow.slice(0, 5).join(' | ')}`);
        check(`${tag} tap targets ≥ ${TAP}px`, a.small.length === 0, a.small.slice(0, 6).join(' | '));
        if ([320, 390, 1280].includes(width)) await page.screenshot({ path: path.join(SHOTS, `cc-${width}-${scheme}-${screen}.png`), fullPage: true });
      }
      check(`${width}px ${scheme} 0 console errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }

  // 2) layout: data-wide vs plain at 1280, and unchanged below 880
  {
    const { context, page } = await open({ width: 1280 });
    const L = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { app: r('.app').width, a: r('.col-a').left, b: r('.col-b').left, bTop: r('.col-b').top, aTop: r('.col-a').top };
    });
    check('1280 data-wide: .app ≤ 1180px beside the 200px sidebar', L.app <= 1180 && L.app >= 1000, String(L.app));
    const SB = await page.evaluate(() => { const t = document.querySelector('.tabbar').getBoundingClientRect(), a = document.querySelector('.app').getBoundingClientRect();
      return { left: t.left, top: t.top, w: t.width, h: t.height, vh: window.innerHeight, appLeft: a.left, tabs: [...document.querySelectorAll('.tb .tl')].map((x) => x.textContent) }; });
    check('1280: tab bar is a fixed left sidebar that never covers the content', SB.left === 0 && SB.top === 0 && SB.w === 200 && SB.h >= SB.vh - 1 && SB.appLeft >= 200 &&
      SB.tabs.join() === '오늘 할 일,프로젝트,작업 흐름,알림·설정', JSON.stringify(SB));
    check('1280 data-wide: home in two columns', L.b > L.a + 300 && Math.abs(L.bTop - L.aTop) < 2, JSON.stringify(L));
    await show(page, 'work');
    const W = await page.evaluate(() => {
      const aside = document.querySelector('#workAside');
      const list = document.querySelector('#repoList').getBoundingClientRect();
      return { asideShown: getComputedStyle(aside).display !== 'none', asideLeft: aside.getBoundingClientRect().left, listRight: list.right,
        title: (aside.querySelector('h3') || {}).textContent, prs: aside.querySelectorAll('.pr').length, current: document.querySelectorAll('#repoList .repo[aria-current="true"]').length };
    });
    check('1280 data-wide: work shows the PR detail beside the list', W.asideShown && W.asideLeft >= W.listRight, JSON.stringify(W));
    check('1280 data-wide: first repo with PRs is selected', W.title === 'monomint-lab.github.io' && W.prs === 2 && W.current === 1, JSON.stringify(W));
    const G = await page.evaluate(() => ['act', 'doing', 'ok'].map((g) => g + ':' + [...document.querySelectorAll(`#repoList .plist[data-glist="${g}"] .repo`)].map((c) => c.dataset.key).join(',')));
    check('1280: projects are grouped by state (조치 필요 · 작업 중 · 정상 운영)', /^act:.*services/.test(G[0]) && /global/.test(G[0]) && /^doing:hub/.test(G[1]), JSON.stringify(G));
    await page.click('#repoList .repo[data-key="services"] .pline');
    check('1280 data-wide: picking a project updates the detail', (await page.textContent('#workAside h3')) === 'Monomint.Services' && /자동 점검 실패/.test(await page.textContent('#workAside')));
    await page.focus('#repoList .repo[data-key="global"] .pline');
    await page.keyboard.press('Enter');
    check('1280 data-wide: Enter on a focused row selects it', (await page.textContent('#workAside h3')) === 'Monomint.Global');
    await page.fill('#pjSearch', 'Global');
    check('1280 data-wide: search keeps the detail on a shown project', (await page.textContent('#workAside h3')) === 'Monomint.Global');
    await page.fill('#pjSearch', 'Tools');
    const afterFilter = await page.textContent('#workAside h3');
    check('1280 data-wide: search moves the detail off a hidden project', afterFilter !== 'Monomint.Global' && /Monomint\.Tools/.test(afterFilter), afterFilter);
    await page.fill('#pjSearch', '');
    await page.click('#repoList .repo[data-key="tools"] .pstar');
    const F = await page.evaluate(() => ({ star: document.querySelector('.repo[data-key="tools"] .pstar').getAttribute('aria-pressed'), store: localStorage.getItem('monomint.command.fav.v1') }));
    check('1280: a star keeps a favourite in localStorage', F.star === 'true' && /tools/.test(F.store), JSON.stringify(F));
    await page.click('.vtoggle .fchip[data-view="card"]');
    check('1280: card view toggle', (await page.getAttribute('#repoList', 'data-view')) === 'card');
    await page.click('.vtoggle .fchip[data-view="list"]');
    await context.close();
  }
  {
    const { context, page } = await open({ width: 1280, wide: false });
    const L = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { wideAttr: document.documentElement.hasAttribute('data-wide'), app: r('.app').width, a: r('.col-a').left, b: r('.col-b').left };
    });
    check('1280 without data-wide: .app ≤ 980px, one column', !L.wideAttr && L.app <= 980 && L.app > 900 && Math.abs(L.a - L.b) < 2, JSON.stringify(L));
    await show(page, 'work');
    await page.click('#repoList .repo[data-key="hub"] .pline');
    check('1280 without data-wide: no detail panel, a row opens in place with its waiting list',
      await page.evaluate(() => getComputedStyle(document.querySelector('#workAside')).display === 'none' && document.querySelector('.repo[data-key="hub"] .pline').getAttribute('aria-expanded') === 'true' &&
        getComputedStyle(document.querySelector('.repo[data-key="hub"] .pbody')).display !== 'none' && getComputedStyle(document.querySelector('.repo[data-key="hub"] details.prs')).display !== 'none'));
    check('1280 without data-wide: project cards are not buttons', await page.evaluate(() => !document.querySelector('#repoList .repo[role]')));
    await context.close();
  }
  {
    const { context, page } = await open({ width: 390, calm: true });
    const L = await page.evaluate(() => ({ app: document.querySelector('.app').getBoundingClientRect().width, n: document.querySelector('#carousel').getAttribute('data-n'),
      dots: [...document.querySelectorAll('#dots span')].filter((d) => !d.hidden).length, alertsHidden: document.querySelector('#slideAlerts').hidden,
      badge: document.querySelector('#alertBadge').hidden, warn: document.querySelector('#warn').className }));
    check('390 no alerts: 3 slides, 3 dots, no badge, no banner', L.app <= 390 && L.n === '3' && L.dots === 3 && L.alertsHidden && L.badge && !/\bon\b/.test(L.warn), JSON.stringify(L));
    await context.close();
  }
  for (const width of [320, 390]) {
    const { context, page, errors } = await open({ width });
    const M = await page.evaluate(() => ({ n: document.querySelector('#carousel').getAttribute('data-n'), dots: [...document.querySelectorAll('#dots span')].filter((d) => !d.hidden).length,
      big: document.querySelector('#c4big').textContent, badge: document.querySelector('#alertBadge').hidden ? '' : document.querySelector('#alertBadge').textContent,
      label: document.querySelector('#tb-crew').getAttribute('aria-label'), warn: document.querySelector('#warn').className, go: !!document.querySelector('#warn .wgo'),
      sw: document.documentElement.scrollWidth <= document.documentElement.clientWidth }));
    check(`${width}: alerts make slide 4 and a 4th dot`, M.n === '4' && M.dots === 4 && M.big === '3', JSON.stringify(M));
    check(`${width}: 🔔 badge = number of items in the list, red banner with a button`, M.badge === '3' && /확인 필요 3건/.test(M.label) && /\bon\b/.test(M.warn) && /\bp0\b/.test(M.warn) && M.go, JSON.stringify(M));
    check(`${width}: alerts add no horizontal scroll`, M.sw);
    await page.click('#warn .wgo');
    await page.waitForSelector('#screen-crew:not([hidden])');
    const items = await page.$$eval('#alertList .al', (els) => els.map((e) => ({ id: e.getAttribute('data-id'), cls: e.className,
      prompt: (e.querySelector('.al-p') || {}).textContent || '', btns: [...e.querySelectorAll('button')].map((b) => b.getAttribute('data-act')),
      h: Math.min(...[...e.querySelectorAll('button, a')].map((b) => b.getBoundingClientRect().height)) })));
    check(`${width}: banner button opens the list with 3 items in 긴급 → 확인 필요 → 연결 끊김 order`, items.length === 3 && /p0/.test(items[0].cls) && /p1/.test(items[1].cls) && /p2/.test(items[2].cls), JSON.stringify(items.map((i) => i.cls)));
    const lv = await page.$$eval('#alertList .al .lv', (e) => e.map((x) => x.textContent));
    check(`${width}: levels read 긴급 / 확인 필요 / 연결 끊김`, lv.join() === '긴급,확인 필요,연결 끊김', lv.join());
    check(`${width}: prompt lines start with prompt: and carry repo, SHA and run link`, /^prompt: @햄찌 \[Monomint\.Services\] .*1a2b3c4.*actions\/runs\/12345678/.test(items[0].prompt), items[0].prompt);
    check(`${width}: copy / notion / snooze / ignore buttons are ≥ 44px`, items[0].btns.join() === 'prompt,notion,snooze,ignore' && items[2].btns.join() === 'snooze,ignore' && items.every((i) => i.h >= 43.5), JSON.stringify(items.map((i) => [i.btns, i.h])));
    await page.click('#alertList .al.p0 button[data-act="prompt"]');
    await page.waitForFunction(() => /복사/.test(document.querySelector('#toast').textContent));
    await page.click('#alertList .al.p0 button[data-act="snooze"]');
    const S = await page.evaluate(() => ({ n: document.querySelectorAll('#alertList .al').length, badge: document.querySelector('#alertBadge').textContent,
      warn: document.querySelector('#warn').className, store: JSON.parse(localStorage.getItem('monomint.command.alerts.v1') || '{}'),
      restore: !document.querySelector('#alertRestore').hidden }));
    check(`${width}: snooze hides the item for 24h in localStorage, badge drops, banner turns amber`,
      S.n === 2 && S.badge === '2' && /\bp1\b/.test(S.warn) && S.store.snoozed && S.store.snoozed['ci_fail|services|main'] > Date.now() + 23 * 3600e3 && S.restore, JSON.stringify(S));
    await page.click('#alertList .al.p1 button[data-act="ignore"]');
    const I = await page.evaluate(() => ({ n: document.querySelectorAll('#alertList .al').length, badge: document.querySelector('#alertBadge').hidden ? '' : document.querySelector('#alertBadge').textContent,
      store: JSON.parse(localStorage.getItem('monomint.command.alerts.v1') || '{}') }));
    check(`${width}: ignore keeps the count it saw; the badge still matches the list`, I.n === 1 && I.badge === '1' && I.store.ignored['pr_conflict|global|claude/x#7'] === 3, JSON.stringify(I));
    await page.click('#refreshBtn');
    await page.waitForTimeout(300);
    check(`${width}: hidden items stay hidden after a refresh`, (await page.$$eval('#alertList .al', (e) => e.length)) === 1);
    await page.click('#alertRestore');
    check(`${width}: restore brings hidden items back`, (await page.$$eval('#alertList .al', (e) => e.length)) === 3 && (await page.textContent('#alertBadge')) === '3');
    check(`${width}: alerts flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 3) reduced motion
  {
    const { context, page } = await open({ width: 390, reduced: true });
    const R = await page.evaluate(() => ({ pulse: getComputedStyle(document.querySelector('.led.pulse, .cdot.pulse')).animationName,
      dot: getComputedStyle(document.querySelector('#dots span')).transitionDuration, toast: getComputedStyle(document.querySelector('#toast')).transitionDuration }));
    check('reduced motion: pulses and transitions stop', R.pulse === 'none' && /^0s/.test(R.dot) && /^0s/.test(R.toast), JSON.stringify(R));
    await context.close();
  }

  // 4) keyboard: tabs, chips, input and copy button are reachable; focus ring is drawn
  {
    const { context, page } = await open({ width: 1280 });
    const seen = new Set(['refreshBtn']);
    let ring = true;
    await page.click('.mchip[data-target="소피2"]');
    await page.focus('#refreshBtn');
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return { id: el.id, cls: typeof el.className === 'string' ? el.className : '', outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 };
      });
      if (!f) continue;
      seen.add(f.id || f.cls.split(' ')[0]);
      if (/(^|\s)(mchip|tb|fchip|bchip|now|btn-ghost)(\s|$)/.test(f.cls) && !f.outline) ring = false;
    }
    const need = ['tb-home', 'tb-board', 'tb-work', 'tb-crew', 'nowCard', 'mchip', 'mentionInput', 'copyBtn', 'refreshBtn'];
    const miss = need.filter((k) => !seen.has(k));
    check('keyboard reaches tabs, chips, input and copy', miss.length === 0, 'missing ' + miss.join(', '));
    check('keyboard focus ring is visible', ring);
    await context.close();
  }

  // 5) on-screen keyboard: the focused field stays in view on a short phone viewport
  {
    const { context, page } = await open({ width: 390, height: 360 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#mentionInput');
    await page.waitForTimeout(450);
    const box = await page.evaluate(() => { const r = document.querySelector('#mentionInput').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: window.innerHeight }; });
    check('focused input stays inside the visible area', box.top >= 0 && box.bottom <= box.h, JSON.stringify(box));
    await context.close();
  }

  // 6) profile settings (v3.3): add / reload / export / bad import / undo, then a whitelabel profile
  for (const width of [390, 1280]) {
    const { context, page, errors } = await open({ width });
    await show(page, 'crew');
    const before = await page.$$eval('#repoList .repo', (e) => e.length);
    await page.click('#repoFormSum');
    await page.fill('#nrKey', 'studio');
    await page.fill('#nrName', 'Monomint.Studio');
    await page.fill('#nrShort', 'Studio');
    await page.click('#nrAdd');
    await page.click('#agentFormSum');
    await page.fill('#naId', 'gemini');
    await page.fill('#naEmoji', '💎');
    await page.fill('#naName', '제미');
    await page.fill('#naRepos', 'studio');
    await page.fill('#naPreset', '스튜디오 QA 해줘');
    await page.click('#naSave');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#tTime').textContent !== '—');
    const A = await page.evaluate(() => ({ repos: document.querySelectorAll('#repoList .repo').length, studio: !!document.querySelector('.repo[data-key="studio"]'),
      chip: !!document.querySelector('.mchip[data-target="제미"]'), crew: !!document.querySelector('#officeFloor .oc[data-id="gemini"]'),
      member: !!document.querySelector('#teamGrid .member[data-id="gemini"]'), flow: !!document.querySelector('#flowList .flow[data-agent="gemini"]'),
      sends: document.querySelectorAll('#sendRow .send[data-for="제미"]').length }));
    check(`${width}: a repo and an agent added in settings survive a reload and extend chips, crew, team and flow`,
      A.repos === before + 1 && A.studio && A.chip && A.crew && A.member && A.flow && A.sends === 2, JSON.stringify(A));
    await show(page, 'crew');
    await page.click('[data-set="repo-edit"][data-key="studio"]');
    const E = await page.evaluate(() => ({ open: document.querySelector('#repoForm').open, sum: document.querySelector('#repoFormSum').textContent, name: document.querySelector('#nrName').value }));
    check(`${width}: 편집 opens the project form filled in`, E.open && /Studio/.test(E.sum) && E.name === 'Monomint.Studio', JSON.stringify(E));
    await page.fill('#nrKind', '스튜디오');
    await page.click('#nrAdd');
    check(`${width}: project edit saves in place`, await page.evaluate(() => !!document.querySelector('#pjFields .fchip[data-field="스튜디오"]') && document.querySelectorAll('#repoList .repo[data-key="studio"]').length === 1));
    await page.click('#setAdvanced > summary');
    const dl = page.waitForEvent('download');
    await page.click('#setExport');
    const file = await (await dl).path();
    const text = fs.readFileSync(file, 'utf8');
    const doc = JSON.parse(text);
    check(`${width}: export JSON holds the added repo and no tokens, keys, emails or phones`,
      doc.profile.github.repos.some((r) => r.key === 'studio') && !/ghp_|github_pat_|\bsk-[A-Za-z0-9]|xox[abprs]-|"[^"]*(token|secret|password|api[_-]?key)[^"]*"\s*:|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b\d{2,4}[\s.-]\d{3,4}[\s.-]\d{4}\b/i.test(text));
    await page.setInputFiles('#setImport', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":1,"profile":{"github":{"owner":"x"}}}') });
    await page.waitForSelector('#setMsg.bad');
    const B = await page.evaluate(() => ({ msg: document.querySelector('#setMsg').textContent, bad: document.querySelector('#setMsg').classList.contains('bad'),
      preview: document.querySelector('#setPreview').hidden, repos: document.querySelectorAll('#repoList .repo').length }));
    check(`${width}: an invalid import is refused with one line and the profile stays`, B.bad && B.preview && B.repos === before + 1 && B.msg.length < 80, JSON.stringify(B));
    // re-import what was exported → same result
    await page.setInputFiles('#setImport', { name: 'profile.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.waitForSelector('#setPreview:not([hidden])');
    await page.click('#setPvApply');
    check(`${width}: re-importing the export gives the same profile`, (await page.$$eval('#repoList .repo', (e) => e.length)) === before + 1);
    // Acme: a different org, no code change
    const acme = JSON.parse(text);
    acme.profile.id = 'acme'; acme.profile.displayName = 'Acme';
    acme.profile.brand = { name: 'Acme', mark: 'AC', accent: '#1d4ed8', locale: 'ko', timezone: 'America/New_York', tagline: 'Acme · Ops' };
    acme.profile.github = { owner: 'acme-co', repos: [{ key: 'web', name: 'acme-web', short: 'Web', accent: 'tool' }, { key: 'api', name: 'acme-api', short: 'API', accent: 'svc' }] };
    acme.profile.agents = [{ id: 'ann', name: 'Ann', emoji: '🦊', repos: ['*'], mention: true, preset: 'status?' }, { id: 'bob', name: 'Bob', repos: ['web'], queue: 'inbox', mention: true, preset: 'fix ci' }];
    acme.profile.notion = { logPageId: '', logName: 'Ops log', items: 10, waitTags: ['needs-review'] }; acme.profile.alerts = { prStaleHours: 24 };
    acme.profile.prompts = { all: '', quick: [], oneShot: [] }; acme.profile.links = { notion: [], web: [] }; acme.profile.liveApps = [];
    await page.setInputFiles('#setImport', { name: 'acme.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(acme)) });
    await page.waitForSelector('#setPreview:not([hidden])');
    check(`${width}: import shows a preview first`, /Acme/.test(await page.textContent('#setPvText')));
    await page.click('#setPvApply');
    const C = await page.evaluate(() => ({ title: document.title, mark: document.querySelector('#brandMark').textContent, repos: [...document.querySelectorAll('#repoList .repo h3')].map((h) => h.textContent),
      path: document.querySelector('#repoList .repo .path').textContent, chips: [...document.querySelectorAll('.mchip')].map((c) => c.getAttribute('data-target')),
      team: document.querySelector('#teamCount').textContent, info: document.querySelector('#infoNote').textContent,
      // regions drawn from the profile (live GitHub/Notion data in this fixture is MonoMint's, so it is left out)
      body: ['header.bar', '#mentions', '#sendRow', '#officeFloor', '#qlLinks', '#qlPrompts', '#repoList', '#teamGrid', '#flowList', '#flowNote', '#oneShot', '#notionLinks', '#webLinks', '#liveList', '#infoNote', '#setForm', '#nowLabel', '#boardProjects']
        .map((s) => [...document.querySelectorAll(s)].map((e) => e.textContent + ' ' + [...e.querySelectorAll('a[href], input, select')].map((x) => x.getAttribute('href') || x.value).join(' ')).join(' ')).join(' ') }));
    check(`${width}: Acme profile re-skins name, repos, team and chips`, /Acme/.test(C.title) && C.mark === 'AC' && C.repos.join() === 'acme-web,acme-api' &&
      /^acme-co\/acme-web/.test(C.path) && C.chips.join() === 'Ann,Bob' && /2/.test(C.team) && /Ann/.test(C.info), JSON.stringify(Object.assign({}, C, { body: '' })));
    check(`${width}: no MonoMint names leak into the Acme page`, !/MonoMint|Monomint|꼬망|소피|햄찌|Carpe/.test(C.body), (C.body.match(/.{0,30}(MonoMint|Monomint|꼬망|소피|햄찌|Carpe).{0,30}/) || [''])[0]);
    const Au = await page.evaluate(audit, TAP);
    check(`${width}: settings and Acme page keep tap targets ≥ 44px and no horizontal scroll`, Au.small.length === 0 && Au.overflow.length === 0 && Au.scrollWidth <= Au.vw, Au.small.concat(Au.overflow).slice(0, 6).join(' | '));
    await page.click('#setUndo');
    const U = await page.evaluate(() => ({ title: document.title, repos: document.querySelectorAll('#repoList .repo').length, undo: document.querySelector('#setUndo').disabled }));
    check(`${width}: undo restores the previous profile once`, /MonoMint/.test(U.title) && U.repos === before + 1 && U.undo, JSON.stringify(U));
    await page.click('#setReset');
    check(`${width}: back to the deployed profile.json`, (await page.$$eval('#repoList .repo', (e) => e.length)) === before);
    check(`${width}: settings flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 7) board (v3.4): now card → 내 확인, filters stay after reload, 4 columns on wide, filters above the tab bar on phones
  for (const width of [320, 390, 1280]) {
    const { context, page, errors } = await open({ width });
    const N = await page.evaluate(() => ({ label: document.querySelector('#nowLabel').textContent, cnt: +document.querySelector('#nowCnt').textContent,
      zero: document.querySelector('#nowCard').classList.contains('zero') }));
    check(`${width}: home now card counts the decision items`, /대표님/.test(N.label) && N.cnt >= 1 && !N.zero, JSON.stringify(N));
    await page.click('#nowCard');
    await page.waitForSelector('#screen-board:not([hidden])');
    const M = await page.evaluate(() => ({ mode: document.querySelector('.bchip[aria-pressed="true"]').dataset.m,
      cards: document.querySelectorAll('#board .bcard').length, review: document.querySelectorAll('#board .bcard[data-col="review"]').length }));
    check(`${width}: now card opens the board on 내 확인 대기`, M.mode === 'mine' && M.cards === N.cnt && M.review === M.cards, JSON.stringify(M));
    await page.click('.bchip[data-m="all"]');
    const S = await page.evaluate(() => {
      const all = +document.querySelector('[data-cnt="all"]').textContent;
      const sum = ['wait', 'doing', 'review', 'done'].reduce((n, c) => n + +document.querySelector(`[data-colcnt="${c}"]`).textContent, 0);
      const tops = [...document.querySelectorAll('#board .bcol')].map((c) => Math.round(c.getBoundingClientRect().top));
      const f = document.querySelector('#boardFilters').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect();
      const titles = [...document.querySelectorAll('#board .bcard .bt')].map((x) => x.textContent);
      return { all, sum, cards: document.querySelectorAll('#board .bcard').length, sameRow: new Set(tops).size === 1, fBottom: f.bottom, tTop: t.top,
        raw: titles.filter((x) => /^\[|→/.test(x)).length };
    });
    check(`${width}: 4 columns add up to every item and titles are easy`, S.all > 0 && S.sum === S.all && S.cards === S.all && S.raw === 0, JSON.stringify(S));
    if (width >= 1024) check(`${width}: wide board shows 4 columns side by side`, S.sameRow, JSON.stringify(S));
    else check(`${width}: board filters sit just above the tab bar`, !S.sameRow && S.fBottom <= S.tTop + 1, JSON.stringify(S));
    await page.click('.bchip[data-m="doing"]');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#tTime').textContent !== '—');
    await show(page, 'board');
    check(`${width}: board filter survives a reload`, (await page.getAttribute('.bchip[aria-pressed="true"]', 'data-m')) === 'doing');
    const Ab = await page.evaluate(audit, TAP);
    check(`${width}: board keeps tap targets ≥ 44px and no horizontal scroll`, Ab.small.length === 0 && Ab.overflow.length === 0 && Ab.scrollWidth <= Ab.vw, Ab.small.concat(Ab.overflow).slice(0, 6).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `cc-${width}-board-doing.png`), fullPage: true });
    check(`${width}: board flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 8) orchestration (v3.5): hand a task to a web AI (copy + new tab), paste the answer back, card moves to 완료
  for (const width of [390, 1280]) {
    const boot = JSON.parse(JSON.stringify(data.boot));
    const ag = boot.profile.profile.agents[1];
    ag.channel = { kind: 'web', url: 'https://example.com/new-chat' };
    const { context, page, errors } = await open({ width, boot });
    await page.evaluate(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push([u, t, f]); return null; }; });
    await show(page, 'board');
    await page.click('#orchSend > summary');
    await page.selectOption('#otTo', ag.name);
    await page.fill('#otTitle', '보드 문구 다듬기');
    await page.click('#otGo');
    const O = await page.evaluate(() => ({ opened: window.__opened, msg: document.querySelector('#otMsg').textContent,
      wait: [...document.querySelectorAll('#board .bcard[data-col="doing"] .bt')].map((x) => x.textContent) }));
    check(`${width}: 넘기기 opens the agent's web AI in a new tab and puts the task in 진행중`,
      O.opened.length === 1 && O.opened[0][0] === 'https://example.com/new-chat' && O.opened[0][2] === 'noopener' && O.wait.some((x) => x.includes('보드 문구 다듬기')), JSON.stringify(O));
    await page.click('#orchPaste > summary');
    await page.fill('#orPaste', '[완료] ' + ag.name + ' · 2026-12-13 10:05 · Global — 문구를 쉽게 바꿨어요');
    await page.click('#orGo');
    const P = await page.evaluate(() => ({ msg: document.querySelector('#orMsg').className, line: document.querySelector('#orLine').textContent,
      copy: document.querySelector('#orCopy').disabled, done: [...document.querySelectorAll('#board .bcard[data-col="done"] .bt')].map((x) => x.textContent) }));
    check(`${width}: a pasted [완료] line moves the card to 완료 and offers the Notion line`,
      P.msg === 'om' && !P.copy && /^\[완료\]/.test(P.line) && P.done.some((x) => x.includes('문구를 쉽게 바꿨어요')), JSON.stringify(P));
    await page.fill('#orPaste', '{"v":1,"taskId":"t-x","by":"a","status":"done","summary":"메일 a.b@example.com","finishedAt":"2026-12-13T00:00:00Z"}');
    await page.click('#orGo');
    check(`${width}: a result with an email is refused`, (await page.getAttribute('#orMsg', 'class')) === 'om bad');
    const Ao = await page.evaluate(audit, TAP);
    check(`${width}: open panels keep tap targets ≥ 44px and no horizontal scroll`, Ao.small.length === 0 && Ao.overflow.length === 0 && Ao.scrollWidth <= Ao.vw, Ao.small.concat(Ao.overflow).slice(0, 6).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `cc-${width}-board-orch.png`), fullPage: true });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#tTime').textContent !== '—');
    await show(page, 'board');
    check(`${width}: handed tasks and results survive a reload`, (await page.$$eval('#board .bcard[data-col="done"] .bt', (e) => e.map((x) => x.textContent))).some((x) => x.includes('문구를 쉽게 바꿨어요')));
    check(`${width}: orchestration flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 9) v3.8: 파티 카드(상태·퀘스트·토큰) → 상세 시트 → 내 확인 대기, and 작업 흐름 sticky note
  for (const width of [390, 1280]) {
    const { context, page, errors } = await open({ width });
    const O = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#officeFloor .oc')];
      return { n: cards.length, states: cards.map((b) => b.dataset.state),
        cnt: [...document.querySelectorAll('#officeCount b')].map((b) => +b.textContent),
        blocked: cards.filter((b) => b.dataset.state === 'blocked').length,
        bars: cards.filter((b) => b.querySelector('.mp-track')).length,
        mine: +document.querySelector('#mineCount').textContent, rows: document.querySelectorAll('#mineList .mrow').length,
        hud: { goal: document.querySelector('#hudGoalV').textContent, up: document.querySelector('#hbUpV').textContent, live: document.querySelector('#hbLiveV').textContent, stages: document.querySelectorAll('#hudStages li').length } };
    });
    check(`${width}: party has one card per member with a known state, counters add up`,
      O.n === 8 && O.states.every((x) => ['battle', 'idle', 'rest', 'blocked'].includes(x)) && O.cnt[0] + O.cnt[1] + O.cnt[2] === 8 && O.cnt[2] === O.blocked && O.bars === 8, JSON.stringify(O));
    check(`${width}: HUD shows the 1,000만 goal, uptime, live count and 5 stage pips`, /1,000만/.test(O.hud.goal) && /%/.test(O.hud.up) && O.hud.stages === 5, JSON.stringify(O.hud));
    check(`${width}: 내 확인 대기 lists up to 4 items`, O.mine >= 1 && O.rows === Math.min(4, O.mine), JSON.stringify(O));
    await page.click('#officeFloor .oc[data-id="hamzzi"]');
    await page.waitForSelector('#pcSheet:not([hidden])');
    const Sh = await page.evaluate(() => { const s = document.querySelector('#pcSheet'); const r = s.getBoundingClientRect();
      return { name: document.querySelector('#pcName').textContent, state: document.querySelector('#pcState').textContent, mine: !document.querySelector('#pcMine').hidden,
        inView: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= document.documentElement.clientWidth, focus: s.contains(document.activeElement) }; });
    check(`${width}: tapping a party card opens its detail sheet inside the screen`, Sh.name === '햄찌' && Sh.state && Sh.mine && Sh.inView && Sh.focus, JSON.stringify(Sh));
    const As = await page.evaluate(audit, TAP);
    check(`${width}: open sheet keeps tap targets ≥ 44px and no horizontal scroll`, As.small.length === 0 && As.overflow.length === 0 && As.scrollWidth <= As.vw, As.small.concat(As.overflow).slice(0, 6).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `cc-${width}-party-sheet.png`) });
    await page.keyboard.press('Escape');
    check(`${width}: Escape closes the sheet`, await page.evaluate(() => document.querySelector('#pcSheet').hidden));
    await page.click('#officeFloor .oc[data-id="hamzzi"]');
    await page.waitForSelector('#pcSheet:not([hidden])');
    await page.click('#pcMine');
    await page.waitForSelector('#screen-board:not([hidden])');
    check(`${width}: the sheet's button opens 내 확인 대기`, (await page.getAttribute('.bchip[aria-pressed="true"]', 'data-m')) === 'mine');
    await show(page, 'home');
    await page.click('#qtDoing');
    const Q = await page.evaluate(() => ({ doing: !document.querySelector('#qpDoing').hidden, mine: document.querySelector('#qpMine').hidden,
      sel: document.querySelector('#qtDoing').getAttribute('aria-selected'), cards: document.querySelectorAll('#questDoing .qcard').length }));
    check(`${width}: quest board switches to 진행 중 with at most 6 cards`, Q.doing && Q.mine && Q.sel === 'true' && Q.cards >= 1 && Q.cards <= 6, JSON.stringify(Q));
    await page.click('#hbTurn');
    check(`${width}: 내 턴 badge jumps back to the 내 턴 tab`, await page.evaluate(() => !document.querySelector('#qpMine').hidden));
    await show(page, 'board');
    await page.click('.bchip[data-m="all"]');
    const rows = await page.$$eval('#fcRows .fc-row', (e) => e.map((x) => x.dataset.key));
    check(`${width}: flow chart starts with 전체 and one row per project`, rows[0] === '_all' && rows.length >= 3, rows.join());
    if (width >= 1024) await page.hover('#fcRows .fc-row[data-key="services"]');
    else await page.click('#fcRows .fc-row[data-key="services"]');
    const N = await page.evaluate(() => { const n = document.querySelector('#fcNote'); const s = getComputedStyle(n);
      return { shown: !n.hidden, bg: s.backgroundColor, text: n.textContent, go: !!n.querySelector('[data-fc-board]') }; });
    check(`${width}: the yellow sticky note shows why it is stuck and a shortcut`, N.shown && /255, 243, 168/.test(N.bg) && /막힌 이유/.test(N.text) && N.go, JSON.stringify(N));
    const An = await page.evaluate(audit, TAP);
    check(`${width}: open sticky note keeps tap targets ≥ 44px and no horizontal scroll`, An.small.length === 0 && An.overflow.length === 0 && An.scrollWidth <= An.vw, An.small.concat(An.overflow).slice(0, 6).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `cc-${width}-flow-note.png`), fullPage: true });
    await page.keyboard.press('Escape');
    check(`${width}: Escape closes the note`, await page.evaluate(() => document.querySelector('#fcNote').hidden));
    check(`${width}: party, quest board and flow have 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 10) v3.8: 390×844 phone — real touch scrolling on every screen, no snap-back to a focused field, no sideways overflow
  {
    const { context, page, errors } = await open({ width: 390, height: 844 });
    const cdp = await context.newCDPSession(page);
    // 손가락 한 번: touchStart → 짧은 touchMove 여러 번 → touchEnd (실제 터치 이벤트, 브라우저가 스스로 스크롤한다)
    const swipe = async (dy) => {
      const x = 195, y0 = dy < 0 ? 700 : 200, steps = 16;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (dy / steps) * i }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    for (const screen of SCREENS) {
      await show(page, screen);
      await page.evaluate(() => window.scrollTo(0, 0));
      const pre = await page.evaluate(() => { const b = getComputedStyle(document.body), h = getComputedStyle(document.documentElement);
        return { bodyY: b.overflowY, htmlY: h.overflowY, scroller: document.scrollingElement === document.documentElement, tall: document.scrollingElement.scrollHeight, vh: window.innerHeight, touch: [b.touchAction, h.touchAction] }; });
      check(`390×844 ${screen}: the page itself is the scroller (html not clipped, no touch-action lock)`,
        pre.scroller && pre.htmlY === 'visible' && !pre.touch.includes('none'), JSON.stringify(pre));
      if (pre.tall > pre.vh + 40) {
        await swipe(-450);
        await page.waitForTimeout(400);
        const y1 = await page.evaluate(() => window.scrollY);
        for (let k = 0; k < 4; k++) await swipe(-450);
        await page.waitForTimeout(500);
        const y2 = await page.evaluate(() => ({ y: window.scrollY, max: document.scrollingElement.scrollHeight - window.innerHeight }));
        const wheel = y1 > 100 ? null : await page.evaluate(async () => { window.scrollTo(0, 0); window.scrollBy(0, 300); await new Promise((r) => setTimeout(r, 100)); const y = window.scrollY; window.scrollTo(0, 0); return y; });
        check(`390×844 ${screen}: a finger swipe scrolls down, and keeps going toward the bottom`, y1 > 100 && y2.y > y1, JSON.stringify({ y1, y2, scrollByWorks: wheel }));
        for (let k = 0; k < 14; k++) await swipe(450);
        await page.waitForTimeout(500);
        check(`390×844 ${screen}: swiping back up returns to the top`, (await page.evaluate(() => window.scrollY)) < 5);
      }
      const a = await page.evaluate(audit, TAP);
      check(`390×844 ${screen}: no sideways overflow`, a.scrollWidth <= a.vw && a.overflow.length === 0, a.overflow.slice(0, 5).join(' | '));
      await page.screenshot({ path: path.join(SHOTS, `cc-390x844-${screen}.png`) });
    }
    // 주소창이 접히고 펴질 때(visualViewport resize) 입력칸으로 되돌아가던 문제
    await show(page, 'home');
    await page.focus('#mentionInput');
    await page.waitForTimeout(450);
    const R = await page.evaluate(async () => {
      const el = document.querySelector('#mentionInput');
      const off = () => { const r = el.getBoundingClientRect(); return r.bottom < 0 || r.top > window.innerHeight; };
      window.scrollTo(0, 0);
      if (!off()) window.scrollTo(0, document.scrollingElement.scrollHeight);
      await new Promise((r) => setTimeout(r, 150));
      const y0 = window.scrollY, away = off();
      if (window.visualViewport) window.visualViewport.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      await new Promise((r) => setTimeout(r, 350));
      return { y0, away, y1: window.scrollY, focused: document.activeElement && document.activeElement.id };
    });
    check('390×844: a URL-bar resize does not yank the page back to the focused field', R.away && R.y1 === R.y0 && R.focused === 'mentionInput', JSON.stringify(R));
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    // 시트가 열린 상태에서도 페이지 스크롤은 살아 있어야 한다(모달 잠금 없음)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#officeFloor .oc[data-id="sophie2"]');
    await page.waitForSelector('#pcSheet:not([hidden])');
    const lock = await page.evaluate(() => ({ body: getComputedStyle(document.body).overflowY, html: getComputedStyle(document.documentElement).overflowY, sheetY: getComputedStyle(document.querySelector('#pcSheet')).overflowY }));
    check('390×844: the detail sheet does not lock page scrolling and scrolls itself', !/hidden/.test(lock.body + lock.html) && lock.sheetY === 'auto', JSON.stringify(lock));
    check('390×844: 0 console errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 11) v3.9: 🎛️ 운영 스위치 — fake GitHub API; token stays in memory; public needs a clean file scan + 3 ticks + the repo name
  for (const width of [390, 1280]) {
    const { context, page, errors } = await open({ width, height: width < 600 ? 844 : 800 });
    const calls = [];
    await context.route(/^https:\/\/api\.github\.com\//, (route) => {
      const req = route.request(), u = new URL(req.url()), auth = !!req.headers().authorization;
      calls.push(req.method() + ' ' + u.pathname + (auth ? ' [auth]' : ''));
      const m = u.pathname.match(/^\/repos\/[^/]+\/([^/]+)(\/.*)?$/), name = m ? decodeURIComponent(m[1]) : '', rest = (m && m[2]) || '';
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (!rest) {
        if (req.method() === 'PATCH') return json(200, {});
        if (name === 'Monomint.Global' && !auth) return json(404, { message: 'Not Found' });
        return json(200, { private: name === 'Monomint.Global' || name === 'Monomint.Tools', default_branch: 'main', has_pages: !/Global|Tools/.test(name), permissions: { admin: auth } });
      }
      if (rest === '/pages') return req.method() === 'DELETE' ? route.fulfill({ status: 204, body: '' }) : json(200, { html_url: 'https://example.github.io/' + name + '/', build_type: 'workflow' });
      if (rest.startsWith('/git/trees/')) return json(200, { truncated: false, tree: name === 'Monomint.Tools' ? [{ path: 'index.html', type: 'blob' }, { path: 'deploy/.env', type: 'blob' }] : [{ path: 'index.html', type: 'blob' }] });
      return json(404, {});
    });
    await show(page, 'crew');
    await page.waitForFunction(() => document.querySelectorAll('#opsRepos .ops-row .ops-b').length >= 10);
    const A = await page.evaluate(() => ({ rows: document.querySelectorAll('#opsRepos .ops-row').length, live: [...document.querySelectorAll('#opsRepos button[data-ops]')].filter((b) => !b.disabled).length,
      paid: document.querySelectorAll('#opsPaid .ops-sw').length }));
    check(`${width}: switch board lists every repo and keeps switches off without a token`, A.rows >= 10 && A.live === 0 && A.paid >= 1, JSON.stringify(A));
    await page.fill('#opsToken', 'ghp_' + 'T'.repeat(36));
    await page.click('#opsConnect');
    await page.waitForFunction(() => [...document.querySelectorAll('#opsRepos button[data-ops]')].some((b) => !b.disabled));
    const T = await page.evaluate(() => ({ box: document.querySelector('#opsToken').value, stored: (JSON.stringify(localStorage) + JSON.stringify(sessionStorage)).includes('ghp_') }));
    check(`${width}: the token box is cleared and the token is never stored`, T.box === '' && !T.stored, JSON.stringify(T));
    const An = await page.evaluate(audit, TAP);
    check(`${width}: switch board keeps tap targets ≥ 44px and no horizontal scroll`, An.small.length === 0 && An.overflow.length === 0 && An.scrollWidth <= An.vw, An.small.concat(An.overflow).slice(0, 6).join(' | '));
    // .env가 있는 저장소: 공개 전환이 막힌다
    await page.click('#opsRepos .ops-row[data-repo="Monomint.Tools"] [data-ops="public"]');
    await page.waitForSelector('#opsMScan .ops-scan.bad');
    for (const c of await page.$$('#opsMChecks input')) await c.check();
    await page.fill('#opsMType', 'Monomint.Tools');
    const B = await page.evaluate(() => ({ go: document.querySelector('#opsMGo').disabled, scan: document.querySelector('#opsMScan').textContent }));
    check(`${width}: a repo with a secret-looking file cannot be made public`, B.go === true && /deploy\/\.env/.test(B.scan), JSON.stringify(B));
    const M = await page.evaluate(() => { const r = document.querySelector('.ops-panel').getBoundingClientRect(); return { inView: r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.left >= 0 && r.right <= document.documentElement.clientWidth, focus: document.querySelector('.ops-panel').contains(document.activeElement) }; });
    check(`${width}: confirm window fits the screen and holds focus`, M.inView && M.focus, JSON.stringify(M));
    if (width === 390) await page.screenshot({ path: path.join(SHOTS, 'cc-390x844-ops-blocked.png') });
    await page.keyboard.press('Escape');
    check(`${width}: Escape closes the confirm window without a write`, await page.evaluate(() => document.querySelector('#opsModal').hidden) && !calls.some((c) => /^PATCH .*Tools/.test(c)));
    // 깨끗한 저장소: 체크 3개 + 이름 입력 뒤에만 공개
    await page.click('#opsRepos .ops-row[data-repo="Monomint.Global"] [data-ops="public"]');
    await page.waitForSelector('#opsMScan .ops-scan.ok');
    const g0 = await page.evaluate(() => document.querySelector('#opsMGo').disabled);
    for (const c of await page.$$('#opsMChecks input')) await c.check();
    const g1 = await page.evaluate(() => document.querySelector('#opsMGo').disabled);
    await page.fill('#opsMType', 'Monomint.Global');
    const g2 = await page.evaluate(() => document.querySelector('#opsMGo').disabled);
    check(`${width}: public needs the ticks and the typed name`, g0 && g1 && !g2, JSON.stringify([g0, g1, g2]));
    await page.click('#opsMGo');
    await page.waitForFunction(() => /공개로 바꿨어요/.test(document.querySelector('#opsMsg').textContent));
    check(`${width}: the switch sends one PATCH with the token`, calls.filter((c) => c === 'PATCH /repos/Monomint-Lab/Monomint.Global [auth]').length === 1, calls.filter((c) => !c.startsWith('GET')).join(' | '));
    // Pages 끄기
    await page.click('#opsRepos .ops-row[data-repo="Monomint.Services"] [data-ops="pagesOff"]');
    await page.fill('#opsMType', 'Monomint.Services');
    await page.click('#opsMGo');
    await page.waitForFunction(() => /Pages를 껐어요/.test(document.querySelector('#opsMsg').textContent));
    check(`${width}: Pages off sends DELETE …/pages`, calls.includes('DELETE /repos/Monomint-Lab/Monomint.Services/pages [auth]'));
    // 유료/무료
    await page.click('#opsPaid [data-paid="0"]');
    const P1 = await page.evaluate(() => ({ on: document.querySelector('#opsPaid [data-paid="0"]').getAttribute('aria-checked'), cnt: document.querySelector('#opsPaidCnt').textContent }));
    check(`${width}: paid switch flips and is counted`, P1.on === 'true' && /유료 1/.test(P1.cnt), JSON.stringify(P1));
    const real = errors.filter((e) => !/status of 404/.test(e));
    check(`${width}: switch board has 0 console errors (besides the private repo's expected 404)`, real.length === 0, real.join(' | '));
    await context.close();
  }

  // 7) static mode (GitHub Pages): no server API, the page boots from board.json { load, live } and refreshes from it
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: width < 600, isMobile: width < 600 });
    let boardHits = 0;
    await context.route(/\/api\/(load|live)$/, (route) => route.fulfill({ status: 404, body: 'not found' }));
    await context.route(/\/board\.json$/, (route) => { boardHits++; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 1, generated_at: NOW, load: Object.assign({ ok: true }, data.boot), live: data.live }) }); });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#tTime') && document.querySelector('#tTime').textContent !== '—', null, { timeout: 15000 });
    const S = await page.evaluate(() => ({ note: (document.querySelector('#infoNote') || {}).textContent || '', repos: document.querySelectorAll('#repoList > *').length }));
    check(`${width}: static mode boots from board.json and reads live data from it`, boardHits >= 2 && !/불러오지 못했어요/.test(S.note), JSON.stringify({ boardHits, S }));
    check(`${width}: static mode has 0 console errors (besides the expected api 404)`, errors.length === 0, errors.join(' | '));
    if (width === 390) await page.screenshot({ path: path.join(SHOTS, `cc-${width}-static.png`), fullPage: true });
    await context.close();
  }

  await browser.close();
  server.close();
  console.log(`\nScreenshots: ${SHOTS}`);
  console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll command center browser checks passed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
