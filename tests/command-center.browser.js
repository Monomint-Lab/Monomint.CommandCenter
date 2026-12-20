// Command center browser QA — run: node tests/command-center.browser.js (exit 0 = PASS).
// Needs `playwright` + Chromium (same as tests/browser.test.js). Internal page only: it is not part of
// the public browser QA list. Checks UPGRADE_SPEC §2.3 on fixed sample data (no gh / notion calls):
//   widths 320 · 390 · 640 · 768 · 1024 · 1280 · 1600, light theme, every pane (현황 · 할 일 · 채팅 · 설정)
//   - 0 console errors, 0 horizontal scroll, tap targets ≥ 44px
//   - v4.1: ≥ 900px one screen in three panes (22 / 45 / 33), each pane scrolls itself and the page does not;
//     < 900px four bottom tabs, one pane at a time, KPI 2×2; rows open an in-app drawer with 승인 / 보류 / 지시 복사 fixed at the bottom
//   - reduced motion stops transitions; keyboard reaches agents, KPI, board tabs, rows, chips, input and the copy button
//   - alerts (v3.2): banner, ⚙ badge, urgent alerts in 내 확인 대기, list with copy / snooze / ignore, hidden items restorable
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
const PANES = ['agents', 'board', 'svc', 'settings'];
const TAB = { agents: '#tb-agents', board: '#tb-board', svc: '#tb-svc', settings: '#tb-crew' };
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
    { kind: '확인 필요', who: '소피2', when: '2026-12-13 07:30', text: '[Carpe.diem확인필요] 🌸 소피2 · 12-13 07:30 · 도메인 연결 결정 · ' + '본문 줄이 길게 이어집니다. '.repeat(60) },
    { kind: '', who: '쪼꼬', when: '2026-12-13 07:40', text: '[확인] 쪼꼬 · 12-13 07:40 · 대표 결정 필요 ① 요금제를 3단 구성으로 갈지 ② 무료 체험을 7일로 할지' },
    { kind: '', who: '쪼꼬', when: '2026-12-13 07:45', text: '[배정→햄찌] 쪼꼬 · 12-13 07:45 · 랜딩 문구 정리' },
  ].concat(Array.from({ length: 12 }, (_, i) => ({ kind: '', who: '햄찌', when: '2026-12-13 06:' + String(10 + i), text: '[보고] 🐹 햄찌 · 12-13 06:' + (10 + i) + ' · 샘플 보고 ' + i + ' — 피드가 화면보다 길어지도록 넣은 줄' })));
  const services = (PROFILE.profile.liveApps || []).map((a, i) => ({ url: a.url, ok: i !== 1, status: i === 1 ? 503 : 200, ms: 120 }));
  const calmServices = services.map((x) => Object.assign({}, x, { ok: true, status: 200 }));
  // 운영 한눈에 ①②: 노션 표에서 읽은 값(board.json live.usage · live.promo). 확인 시각은 지금 기준(KST)으로 만든다.
  const kst = (msAgo) => { const d = new Date(Date.now() + 9 * 3600e3 - msAgo); const p = (n) => String(n).padStart(2, '0'); return p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
  const usage = { ok: true, why: '', rows: [
    { who: '여왕1', used: '8%', elapsed: '37%', verdict: '더 쓰기', reset: '일요일 19:00', checked: kst(3600e3) },
    { who: '햄찌·클로드', used: '75%', elapsed: '48%', verdict: '아끼기', reset: '일요일 01:00', checked: kst(7200e3) },
    { who: '쪼꼬', used: '미확인', elapsed: '미확인', verdict: '미확인', reset: '금요일 07:57', checked: kst(1800e3) + ' (직접 못 봄)' },
    { who: '꼬망 (하루 한도)', used: '오늘 54%', elapsed: '오늘 약 30%', verdict: '아끼기', reset: '매일 04:00', checked: kst(3 * 86400e3) },
  ] };
  const promo = { ok: true, why: '', rows: [
    { date: '2026-12-16', channel: '스레드', topic: '월급 실수령 비교기', numbers: '좋아요 0 · 댓글 0 · 조회수 못 봄' },
    { date: '2026-12-17', channel: '스레드', topic: 'Orbit Merge', numbers: '좋아요 3 · 댓글 1' },
  ] };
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
  // v4.6 서비스 바로가기: 메인 단이 키보드 테스트에서도 길게 보이도록 20줄(1곳 안 열림)
  const directory = { ok: true, why: '', checked_at: NOW, sources: { catalog: { ok: true, why: '', n: 20 }, notion: { ok: true, why: '', n: 12 } },
    rows: Array.from({ length: 20 }, (_, i) => ({ name: '서비스 ' + (i + 1), type: i % 3 ? '도구' : '게임', repo: 'Monomint.Services',
      url: 'https://monomint-lab.github.io/Monomint.Services/apps/' + String(i + 1).padStart(2, '0') + '/', version: '', guide: '', state: '라이브', model: '', owner: '',
      src: ['허브'], live: { ok: i !== 4, status: i === 4 ? 404 : 200, ms: 100 } })) };
  return {
    // v3.3: the page draws itself from the deployed profile.json (repos, agents, links), like the server's initialData.
    boot: { profile: PROFILE, profile_filled: [], snapshot: { repos: [], notion: [], captured_at: '', source: 'none' } },
    live: { ok: true, captured_at: NOW, source: 'gh', notion_source: 'live', warnings: [], repos, notion, totals: null, alerts, alerts_summary: summary, services, services_checked_at: NOW, usage, promo, directory },
    calm: { ok: true, captured_at: NOW, source: 'gh', notion_source: 'live', warnings: [], repos, notion, totals: null, alerts: [], alerts_summary: { actionable: 0, p0: 0, p1: 0, p2: 0, degraded: 0, refresh_sec: 60 }, services: calmServices, services_checked_at: NOW },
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

const READY = () => document.querySelectorAll('#agentList .agent').length > 0 && !document.querySelector('#boardList .sk');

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
    await context.route(/\/api\/live$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.live || (opts.calm ? data.calm : data.live)) }));
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    // 운영 스위치(알림·설정)가 읽는 GitHub 상태: 기본은 조용한 가짜 응답(실제 네트워크 없음)
    await context.route(/^https:\/\/api\.github\.com\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ private: false, has_pages: false, default_branch: 'main', permissions: { admin: false } }) }));
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(READY);
    return { context, page, errors };
  }
  // 좁은 화면은 하단 탭으로, 넓은 화면은 3단이 늘 보이고 설정만 상단 ⚙ 로 연다.
  async function show(page, pane) {
    const st = await page.evaluate(() => ({ narrow: window.innerWidth < 900, set: !document.querySelector('#screen-crew').hidden }));
    if (pane === 'settings') {
      if (!st.set) await page.click(st.narrow ? TAB.settings : '#setBtn');
      await page.waitForSelector('#screen-crew:not([hidden])');
      return;
    }
    if (st.set) { await page.click('#setClose'); await page.waitForSelector('#screen-crew', { state: 'hidden' }); }
    if (st.narrow) {
      await page.click(TAB[pane]);
      await page.waitForFunction((p) => document.documentElement.dataset.pane === p, pane);
    }
  }

  // 1) every width × pane: errors, overflow, tap targets, screenshots
  for (const width of WIDTHS) {
    const { context, page, errors } = await open({ width, height: width < 600 ? 844 : 800 });
    for (const pane of PANES) {
      await show(page, pane);
      const a = await page.evaluate(audit, TAP);
      const tag = `${width}px ${pane}`;
      check(`${tag} no horizontal scroll`, a.scrollWidth <= a.vw && a.overflow.length === 0, `scrollWidth ${a.scrollWidth} > ${a.vw}; ${a.overflow.slice(0, 5).join(' | ')}`);
      check(`${tag} tap targets ≥ ${TAP}px`, a.small.length === 0, a.small.slice(0, 6).join(' | '));
      if ([320, 390, 1280].includes(width)) await page.screenshot({ path: path.join(SHOTS, `cc-${width}-${pane}.png`), fullPage: width < 900 });
    }
    check(`${width}px 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 2) layout: ≥ 900px three panes 22 / 45 / 33 in one screen, each pane scrolls itself; < 900px bottom tabs
  {
    const { context, page } = await open({ width: 1280 });
    const L = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const a = r('#agentsPane'), k = r('#kpiPane'), b = r('#boardPane'), c = r('#svcPane'), d = r('#dash');
      const y = (s) => getComputedStyle(document.querySelector(s)).overflowY;
      return { a: [a.left, a.width], k: [k.left, k.width], b: [b.left, b.top, k.bottom], c: [c.left, c.width], dw: d.width,
        tabbar: getComputedStyle(document.querySelector('.tabbar')).display, page: document.scrollingElement.scrollHeight - window.innerHeight,
        bottom: Math.max(a.bottom, b.bottom, c.bottom), vh: window.innerHeight, ys: [y('#agentsPane'), y('#boardPane'), y('#svcPane')],
        kpiRow: [...document.querySelectorAll('.kpi')].map((x) => Math.round(x.getBoundingClientRect().top)) };
    });
    const pct = (w) => Math.round((w / L.dw) * 100);
    check('1280: agents | KPI + board | 서비스 바로가기 side by side', L.a[0] < L.k[0] && L.k[0] < L.c[0] && Math.abs(L.b[0] - L.k[0]) < 2 && L.b[1] >= L.b[2] - 1, JSON.stringify(L));
    check('1280: pane widths about 22 / 45 / 33', Math.abs(pct(L.a[1]) - 21) <= 3 && Math.abs(pct(L.k[1]) - 44) <= 4 && Math.abs(pct(L.c[1]) - 32) <= 4, [pct(L.a[1]), pct(L.k[1]), pct(L.c[1])].join(' / '));
    check('1280: the page does not scroll; agents, board and services scroll on their own', L.page <= 1 && L.bottom <= L.vh + 1 && L.ys.every((v) => v === 'auto'), JSON.stringify(L));
    check('1280: no bottom tabs on desktop, KPI in one row of four', L.tabbar === 'none' && new Set(L.kpiRow).size === 1, JSON.stringify(L));
    const sc = await page.evaluate(() => { const c = document.querySelector('#svcPane'); c.scrollTop = 300; return { svc: c.scrollTop, can: c.scrollHeight > c.clientHeight, page: window.scrollY }; });
    check('1280: the services pane scrolls without moving the page', (!sc.can || sc.svc > 0) && sc.page === 0, JSON.stringify(sc));
    const C = await page.evaluate(() => ({ links: document.querySelectorAll('#screen-home a[href^="http"]:not(#svcList a)').length, colors: getComputedStyle(document.documentElement).getPropertyValue('--mint').trim(),
      bg: getComputedStyle(document.body).backgroundColor }));
    check('1280: no outside links on the dashboard, indigo accent, blue-gray background (v4.9)', C.links === 0 && /^#4f46e5$/i.test(C.colors) && C.bg === 'rgb(238, 241, 246)', JSON.stringify(C));
    // v4.9 에이전트 현황: 한 사람 한 줄(이름 · 지금 하는 일 · 상태가 같은 줄), 대기중은 맨 아래에 작게
    const A = await page.evaluate(() => [...document.querySelectorAll('#agentList .agent')].map((a) => {
      const r = (q) => a.querySelector(q).getBoundingClientRect();
      return { s: a.dataset.s, h: Math.round(a.getBoundingClientRect().height), one: Math.abs(r('.an').top - r('.aj').top) < 6 && Math.abs(r('.aj').top - r('.st').top) < 8 };
    }));
    const ord = { review: 0, doing: 1, wait: 2 };
    check('1280: agents are one line each, review → doing → waiting, waiting rows smaller', A.length > 0 && A.every((a) => a.one && a.h >= 44 && a.h <= 60) &&
      A.every((a, i) => !i || ord[A[i - 1].s] <= ord[a.s]) && (!A.some((a) => a.s === 'wait') || Math.max(...A.filter((a) => a.s === 'wait').map((a) => a.h)) <= Math.min(...A.filter((a) => a.s !== 'wait').map((a) => a.h)).valueOf()), JSON.stringify(A));
    await page.screenshot({ path: path.join(SHOTS, 'cc-1280-dashboard.png') });
    await context.close();
  }
  {
    // v4.9 다크 모드: 변수만 바뀐다(어두운 바탕 · 밝은 글자 · 콘솔 오류 없음)
    const { context, page, errors } = await open({ width: 1280, scheme: 'dark' });
    const D = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color,
      card: getComputedStyle(document.querySelector('.agent')).backgroundColor, over: document.documentElement.scrollWidth - window.innerWidth }));
    check('1280 dark: dark background, light text, dark cards, no errors', D.bg === 'rgb(11, 15, 26)' && D.ink === 'rgb(231, 234, 243)' && D.over <= 0 && !errors.length, JSON.stringify({ D, errors }));
    await page.screenshot({ path: path.join(SHOTS, 'cc-1280-dark.png') });
    await context.close();
  }
  {
    const { context, page } = await open({ width: 1024 });
    const K = await page.evaluate(() => [...document.querySelectorAll('.kpi')].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
    check('1024: KPI 2×2 in the middle pane', new Set(K.map((p) => p[0])).size === 2 && new Set(K.map((p) => p[1])).size === 2, JSON.stringify(K));
    await context.close();
  }
  {
    const { context, page } = await open({ width: 390, calm: true });
    const L = await page.evaluate(() => ({ app: document.querySelector('.app').getBoundingClientRect().width,
      badge: !document.querySelector('#alertBadge'), warn: document.querySelector('#warn').className,
      svc: document.querySelector('#kpiSvcN').textContent, svcBad: document.querySelector('#kpiSvcBad').hidden }));
    check('390 no alerts: no badge, no banner', L.app <= 390 && L.badge && !/\bon\b/.test(L.warn), JSON.stringify(L));
    check('390 all services up: 12/12 style number and no red badge', /^(\d+)\/\1$/.test(L.svc) && L.svcBad, JSON.stringify(L));
    await context.close();
  }
  // v4.3 → v4.5: 토큰 · PR · 결정 · 서비스는 맨 위 「관리 한눈에」 칸으로 올라가고, 아래 칸에는 홍보 숫자만 남는다(같은 숫자를 두 번 보이지 않게). 못 읽은 값은 '못 봄'.
  for (const width of [390, 1280]) {
    const { context, page, errors } = await open({ width });
    const G = await page.evaluate(() => {
      const box = document.querySelector('#glanceList'), r = box.getBoundingClientRect();
      const tile = (k) => { const b = document.querySelector('#cmdTiles [data-cmd="' + k + '"]'); return b ? b.querySelector('.cv').textContent + '|' + b.querySelector('.cs').textContent : ''; };
      return { keys: [...box.querySelectorAll('.trow')].map((b) => b.getAttribute('data-glance')), shown: r.width > 0 && r.height > 0,
        promo: ((document.querySelector('#glanceList [data-glance="promo"] .tm') || {}).textContent || ''),
        token: tile('token'), pr: tile('pr'), svc: tile('svc'), sw: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
    });
    check(`${width}: 홍보 숫자 stays below; token use, PR and services sit in 관리 한눈에 (no duplicate rows)`, G.keys.join() === 'promo' && G.shown && G.sw, JSON.stringify(G));
    check(`${width}: token tile counts 더 쓰기 and marks unseen or day-old numbers as 못 봄`,
      /^1\|/.test(G.token) && /아끼기 1/.test(G.token) && /더 쓰기 1/.test(G.token) && /못 봄 2/.test(G.token), JSON.stringify(G));
    check(`${width}: promo shows the latest recorded numbers; PR and service tiles flag trouble`,
      /Orbit Merge · 좋아요 3 · 댓글 1/.test(G.promo) && /^\d+\|/.test(G.pr) && /^19\/20\|안 열림 1/.test(G.svc), JSON.stringify(G));
    await page.click('#cmdTiles [data-cmd="token"]');
    await page.waitForSelector('#viewer:not([hidden])');
    const V = await page.evaluate(() => document.querySelector('#vwBody').textContent);
    check(`${width}: tapping the token tile opens the drawer with reset times and the day-old rule`, /초기화 일요일 19:00/.test(V) && /하루 넘음, 마지막 오늘 54%/.test(V), V.slice(0, 300));
    check(`${width}: token / promo views add no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { context, page } = await open({ width: 390, calm: true });
    const U = await page.evaluate(() => [(document.querySelector('#cmdTiles [data-cmd="token"] .cs') || {}).textContent, (document.querySelector('#glanceList [data-glance="promo"] .st') || {}).textContent]);
    check('390 no tables read: token tile and promo show 못 봄, never a guessed number', U.join() === '못 봄,못 봄', JSON.stringify(U));
    await context.close();
  }
  for (const width of [320, 390]) {
    const { context, page, errors } = await open({ width });
    const M = await page.evaluate(() => ({ badge: !document.querySelector('#alertBadge'), list: !document.querySelector('#alertList'),
      warn: document.querySelector('#warn').className, go: !!document.querySelector('#warn .wgo'),
      urgent: !!document.querySelector('#boardList .trow[data-view^="alert:"]'),
      svcBad: !document.querySelector('#kpiSvcBad').hidden, svcTone: document.querySelector('#kpiSvc').getAttribute('data-tone'),
      sw: document.documentElement.scrollWidth <= document.documentElement.clientWidth }));
    check(`${width}: v4.6 no 확인 필요 list or tab badge in 설정; the red banner stays with a button`, M.badge && M.list && /\bon\b/.test(M.warn) && /\bp0\b/.test(M.warn) && M.go, JSON.stringify(M));
    check(`${width}: an urgent alert shows up in 내 확인 대기`, M.urgent, JSON.stringify(M));
    check(`${width}: a service that is down shows a red badge on 라이브 서비스`, M.svcBad && M.svcTone === 'bad', JSON.stringify(M));
    check(`${width}: alerts add no horizontal scroll`, M.sw);
    await page.click('#warn .wgo');
    const G = await page.evaluate(() => ({ pane: document.documentElement.dataset.pane, tab: document.querySelector('#bt-mine').getAttribute('aria-selected'), set: document.querySelector('#screen-crew').hidden }));
    check(`${width}: the banner button opens 내 확인 대기, not settings`, G.pane === 'board' && G.tab === 'true' && G.set, JSON.stringify(G));
    check(`${width}: alerts flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 3) reduced motion
  {
    const { context, page } = await open({ width: 390, reduced: true });
    const R = await page.evaluate(() => ({ row: getComputedStyle(document.querySelector('.agent, .trow, .mchip')).transitionDuration,
      toast: getComputedStyle(document.querySelector('#toast')).transitionDuration, anim: [...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).animationName !== 'none').length }));
    check('reduced motion: transitions and animations stop', /^0s/.test(R.row) && /^0s/.test(R.toast) && R.anim === 0, JSON.stringify(R));
    await context.close();
  }

  // 4) keyboard: tabs, chips, input and copy button are reachable; focus ring is drawn
  {
    const { context, page } = await open({ width: 1280 });
    const seen = new Set(['refreshBtn']);
    let ring = true;
    await page.focus('#refreshBtn');
    for (let i = 0; i < 180; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return { id: el.id, cls: typeof el.className === 'string' ? el.className : '', outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 };
      });
      if (!f) continue;
      seen.add(f.id || f.cls.split(' ')[0]);
      if (/(^|\s)(mchip|agent|kpi|ctile|sig|cmd-state|btab|trow|btn-ghost)(\s|$)/.test(f.cls) && !f.outline) ring = false;
    }
    const need = ['cmdState', 'ctile', 'sig', 'agent', 'kpiMine', 'bt-mine', 'trow', 'svcQ', 'refreshBtn'];
    const miss = need.filter((k) => !seen.has(k));
    check('keyboard reaches agents, KPI, board tabs, rows and service search', miss.length === 0, 'missing ' + miss.join(', '));
    check('keyboard focus ring is visible', ring);
    await context.close();
  }

  // 5) on-screen keyboard: the focused field stays in view on a short phone viewport
  {
    const { context, page } = await open({ width: 390, height: 360 });
    await show(page, 'svc');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#svcQ');
    await page.waitForTimeout(450);
    const box = await page.evaluate(() => { const r = document.querySelector('#svcQ').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: window.innerHeight }; });
    check('focused input stays inside the visible area', box.top >= 0 && box.bottom <= box.h, JSON.stringify(box));
    await context.close();
  }

  // 6) profile settings (v3.3): add / reload / export / bad import / undo, then a whitelabel profile
  for (const width of [390, 1280]) {
    const { context, page, errors } = await open({ width });
    await show(page, 'settings');
    const before = await page.$$eval('#setRepos .set-row', (e) => e.length);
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
    await page.waitForFunction(READY);
    const A = await page.evaluate(() => ({ repos: document.querySelectorAll('#setRepos .set-row').length, studio: !!document.querySelector('#setRepos .set-row[data-repo="studio"]'),
      member: !!document.querySelector('#teamGrid .member[data-id="gemini"]'),
      card: !!document.querySelector('#agentList .agent[data-agent="제미"]'),
      flow: !!document.querySelector('#flowList .flow[data-agent="gemini"]') }));
    check(`${width}: a repo and an agent added in settings survive a reload and extend agent cards, team and flow`,
      A.repos === before + 1 && A.studio && A.member && A.card && A.flow, JSON.stringify(A));
    await show(page, 'settings');
    await page.click('[data-set="repo-edit"][data-key="studio"]');
    const E = await page.evaluate(() => ({ open: document.querySelector('#repoForm').open, sum: document.querySelector('#repoFormSum').textContent, name: document.querySelector('#nrName').value }));
    check(`${width}: 편집 opens the project form filled in`, E.open && /Studio/.test(E.sum) && E.name === 'Monomint.Studio', JSON.stringify(E));
    await page.fill('#nrKind', '스튜디오');
    await page.click('#nrAdd');
    check(`${width}: project edit saves in place`, await page.evaluate(() => /스튜디오/.test((document.querySelector('#setRepos .set-row[data-repo="studio"]') || {}).textContent || '') && document.querySelectorAll('#setRepos .set-row[data-repo="studio"]').length === 1));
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
      preview: document.querySelector('#setPreview').hidden, repos: document.querySelectorAll('#setRepos .set-row').length }));
    check(`${width}: an invalid import is refused with one line and the profile stays`, B.bad && B.preview && B.repos === before + 1 && B.msg.length < 80, JSON.stringify(B));
    // re-import what was exported → same result
    await page.setInputFiles('#setImport', { name: 'profile.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.waitForSelector('#setPreview:not([hidden])');
    await page.click('#setPvApply');
    check(`${width}: re-importing the export gives the same profile`, (await page.$$eval('#setRepos .set-row', (e) => e.length)) === before + 1);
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
    const C = await page.evaluate(() => ({ title: document.title, mark: document.querySelector('#brandMark').textContent, repos: [...document.querySelectorAll('#setRepos .set-row b')].map((h) => h.textContent), 
      cards: [...document.querySelectorAll('#agentList .agent')].map((c) => c.getAttribute('data-agent')),
      team: document.querySelector('#teamCount').textContent, info: document.querySelector('#infoNote').textContent,
      // regions drawn from the profile (live GitHub/Notion data in this fixture is MonoMint's, so it is left out)
      body: ['header.bar', '#agentList', '#setRepos', '#teamGrid', '#flowList', '#flowNote', '#oneShot', '#notionLinks', '#webLinks', '#infoNote', '#setForm', '#mnTitle', '#smTitle']
        .map((s) => [...document.querySelectorAll(s)].map((e) => e.textContent + ' ' + [...e.querySelectorAll('a[href], input, select')].map((x) => x.getAttribute('href') || x.value).join(' ')).join(' ')).join(' ') }));
    check(`${width}: Acme profile re-skins name, repos, team and agent cards`, /Acme/.test(C.title) && C.mark === 'AC' && C.repos.join() === 'Web,API' && C.cards.join() === 'Ann,Bob' && /2/.test(C.team) && /Ann/.test(C.info), JSON.stringify(Object.assign({}, C, { body: '' })));
    check(`${width}: no MonoMint names leak into the Acme page`, !/MonoMint|Monomint|꼬망|소피|햄찌|Carpe/.test(C.body), (C.body.match(/.{0,30}(MonoMint|Monomint|꼬망|소피|햄찌|Carpe).{0,30}/) || [''])[0]);
    const Au = await page.evaluate(audit, TAP);
    check(`${width}: settings and Acme page keep tap targets ≥ 44px and no horizontal scroll`, Au.small.length === 0 && Au.overflow.length === 0 && Au.scrollWidth <= Au.vw, Au.small.concat(Au.overflow).slice(0, 6).join(' | '));
    await page.click('#setUndo');
    const U = await page.evaluate(() => ({ title: document.title, repos: document.querySelectorAll('#setRepos .set-row').length, undo: document.querySelector('#setUndo').disabled }));
    check(`${width}: undo restores the previous profile once`, /MonoMint/.test(U.title) && U.repos === before + 1 && U.undo, JSON.stringify(U));
    await page.click('#setReset');
    check(`${width}: back to the deployed profile.json`, (await page.$$eval('#setRepos .set-row', (e) => e.length)) === before);
    check(`${width}: settings flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 7) v4.1 dashboard: KPI → board tab, agent filter, row → drawer (승인 / 보류 / 지시 복사 fixed), chat chip → send link
  for (const width of [320, 390, 1280]) {
    const narrow = width < 900;
    const { context, page, errors } = await open({ width, height: narrow ? 844 : 800 });
    const H = await page.evaluate(() => ({ mine: +document.querySelector('#kpiMineN').textContent, tab: document.querySelector('#bt-mine').getAttribute('aria-selected'),
      rows: document.querySelectorAll('#boardList .trow').length, pills: [...document.querySelectorAll('#boardList .trow .st')].map((s) => s.textContent),
      titles: [...document.querySelectorAll('#boardList .tt')].map((x) => x.textContent),
      cards: [...document.querySelectorAll('#agentList .agent')].map((a) => a.dataset.agent + ':' + a.querySelector('.st').textContent),
      sk: document.querySelectorAll('.sk').length,
      stuck: /불러오는/.test(document.querySelector('#screen-home').textContent) }));
    check(`${width}: 내 확인 대기 counts the owner's decisions, [확인] lines included`, H.mine >= 4 && H.tab === 'true' && H.rows === Math.min(20, H.mine) && H.pills.every((p) => p === '확인필요'), JSON.stringify(H));
    check(`${width}: ①② in one decision line become two plain rows, no raw tags`, H.titles.some((t) => /요금제를 3단 구성으로 갈지$/.test(t)) && H.titles.some((t) => /무료 체험을 7일로 할지$/.test(t)) &&
      !H.titles.some((t) => /^\[|→/.test(t)), JSON.stringify(H.titles));
    check(`${width}: one card per agent with a plain status badge`, H.cards.length === PROFILE.profile.agents.length && H.cards.every((c) => /:(작업중|대기중|확인필요)$/.test(c)) && H.cards.includes('쪼꼬:확인필요'), JSON.stringify(H.cards));
    check(`${width}: no skeleton or loading text left`, H.sk === 0 && !H.stuck, JSON.stringify(H));
    // KPI → 보드 탭
    await page.click('#kpiDoing');
    const K = await page.evaluate(() => ({ tab: document.querySelector('#bt-doing').getAttribute('aria-selected'), pane: document.documentElement.dataset.pane,
      rows: [...document.querySelectorAll('#boardList .trow .st')].map((s) => s.textContent) }));
    check(`${width}: a KPI card opens its board tab${narrow ? ' (and the 할 일 tab)' : ''}`, K.tab === 'true' && (!narrow || K.pane === 'board') && K.rows.length > 0 && !K.rows.includes('확인필요'), JSON.stringify(K));
    // 에이전트 고르기 → 거르기 → 다시 누르면 해제
    if (narrow) await show(page, 'agents');
    const all = await page.evaluate(() => ['#btMineN', '#btDoingN', '#btDoneN'].map((s) => +document.querySelector(s).textContent));
    await page.click('#agentList .agent[data-agent="햄찌"]');
    const F = await page.evaluate(() => ({ n: ['#btMineN', '#btDoingN', '#btDoneN'].map((s) => +document.querySelector(s).textContent), pressed: document.querySelector('#agentList .agent[data-agent="햄찌"]').getAttribute('aria-pressed'),
      border: getComputedStyle(document.querySelector('#agentList .agent[data-agent="햄찌"]')).borderTopColor, filter: document.querySelector('#bdFilter').textContent,
      titles: [...document.querySelectorAll('#boardList .tt')].map((x) => x.textContent), pane: document.documentElement.dataset.pane }));
    check(`${width}: picking an agent filters the board to that agent and marks the card in indigo`, F.pressed === 'true' && F.border === 'rgb(79, 70, 229)' && /햄찌/.test(F.filter) &&
      F.titles.some((t) => /햄찌|랜딩/.test(t)) && F.n.every((n, i) => n <= all[i]) && F.n.join() !== all.join() && (!narrow || F.pane === 'board'), JSON.stringify({ all, F }));
    if (narrow) await show(page, 'agents');
    await page.click('#agentList .agent[data-agent="햄찌"]');
    const F2 = await page.evaluate(() => ({ pressed: document.querySelector('#agentList .agent[data-agent="햄찌"]').getAttribute('aria-pressed'), filter: document.querySelector('#bdFilter').textContent }));
    check(`${width}: picking the same agent again clears the filter`, F2.pressed === 'false' && F2.filter === '', JSON.stringify(F2));
    // 행 → 서랍
    if (narrow) await show(page, 'board');
    await page.click('#bt-mine');
    const row = page.locator('#boardList .trow', { hasText: '도메인 연결 결정' }).first();
    await row.click();
    await page.waitForSelector('#viewer:not([hidden])');
    const V = await page.evaluate(() => { const v = document.querySelector('#viewer'), r = v.getBoundingClientRect(), sc = document.querySelector('.vw-scroll'), bt = document.querySelector('.vw-btns').getBoundingClientRect();
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      return { title: document.querySelector('#vwTitle').textContent, body: document.querySelector('#vwBody').textContent.length, state: document.querySelector('#vwState').textContent,
        inView: r.top >= 0 && r.bottom <= vh + 1 && r.left >= 0 && r.right <= vw + 1, y: getComputedStyle(sc).overflowY, scrolls: sc.scrollHeight > sc.clientHeight,
        btns: [...document.querySelectorAll('.vw-btns button')].map((b) => b.textContent.trim()), btnsIn: bt.top >= r.top && bt.bottom <= r.bottom + 1 && bt.bottom <= vh + 1,
        ok: !!document.querySelector('#vwOk') || !!document.querySelector('#vwHold'), focus: v.contains(document.activeElement), links: v.querySelectorAll('a[href]').length, side: r.left > vw / 2 }; });
    check(`${width}: a row opens the in-app drawer with the full text and no outside link`,
      /도메인 연결 결정/.test(V.title) && V.body > 400 && V.state === '확인필요' && V.inView && V.y === 'auto' && V.focus && V.links === 0, JSON.stringify(V));
    check(`${width}: only 지시 복사 sits at the bottom of the drawer (v4.9: no 승인 / 보류)`, V.btns.join() === '지시 복사' && V.btnsIn && !V.ok, JSON.stringify(V));
    if (!narrow) check(`${width}: on desktop the drawer slides in from the right`, V.side, JSON.stringify(V));
    if (V.scrolls) {
      const before = await page.evaluate(() => document.querySelector('.vw-btns').getBoundingClientRect().top);
      const sy = await page.evaluate(() => { const v = document.querySelector('.vw-scroll'); v.scrollTop = 200; return { v: v.scrollTop, page: window.scrollY, btn: document.querySelector('.vw-btns').getBoundingClientRect().top }; });
      check(`${width}: long text scrolls inside the drawer and the buttons stay put`, sy.v > 0 && Math.abs(sy.btn - before) < 1, JSON.stringify(sy));
    }
    const Av = await page.evaluate(audit, TAP);
    check(`${width}: open drawer keeps tap targets ≥ 44px and no horizontal scroll`, Av.small.length === 0 && Av.overflow.length === 0 && Av.scrollWidth <= Av.vw, Av.small.concat(Av.overflow).slice(0, 6).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `cc-${width}-drawer.png`) });
    await page.keyboard.press('Escape');
    check(`${width}: Escape closes the drawer`, await page.evaluate(() => document.querySelector('#viewer').hidden));
    await row.click();
    await page.waitForSelector('#viewer:not([hidden])');
    await page.click('#vwCopy');
    await page.waitForFunction(() => /지시를 복사했어요|복사가 막혔어요/.test(document.querySelector('#toast').textContent));
    const R = await page.evaluate(() => ({ toast: document.querySelector('#toast').textContent, chat: !!document.querySelector('#talkIn') }));
    check(`${width}: 지시 복사 copies the order (no chat box any more)`, !R.chat, JSON.stringify(R));
    await page.keyboard.press('Escape');
    const Ah = await page.evaluate(audit, TAP);
    check(`${width}: dashboard keeps tap targets ≥ 44px and no horizontal scroll`, Ah.small.length === 0 && Ah.overflow.length === 0 && Ah.scrollWidth <= Ah.vw, Ah.small.concat(Ah.overflow).slice(0, 6).join(' | '));
    check(`${width}: dashboard flow has 0 console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 10) 390×844 phone — real touch scrolling on both screens, no snap-back to a focused field, no sideways overflow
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
    const T = await page.evaluate(() => [...document.querySelectorAll('.tb')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.querySelector('.tl').textContent, top: Math.round(r.top), h: r.height, w: r.width }; }));
    check('390×844: four bottom tabs 현황 / 할 일 / 서비스 / 설정, each ≥ 44px', T.map((t) => t.t).join() === '현황,할 일,서비스,설정' && T.every((t) => t.h >= 44 && t.w >= 44 && t.top > 844 - 120), JSON.stringify(T));
    const K = await page.evaluate(() => [...document.querySelectorAll('.kpi')].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
    check('390×844: KPI cards in a 2×2 grid on 현황', K.length === 4 && new Set(K.map((p) => p[0])).size === 2 && new Set(K.map((p) => p[1])).size === 2 && K.every((p) => p[2] >= 140), JSON.stringify(K));
    for (const pane of ['agents', 'board', 'svc']) {
      await show(page, pane);
      const vis = await page.evaluate(() => ['.p-agents', '.p-kpi', '.p-board', '.p-svc'].map((s) => getComputedStyle(document.querySelector(s)).display !== 'none'));
      const want = { agents: [true, true, false, false], board: [false, false, true, false], svc: [false, false, false, true] }[pane];
      check(`390×844 ${pane}: only that pane is on screen`, vis.join() === want.join(), JSON.stringify(vis));
    }
    for (const screen of ['agents', 'board', 'svc']) {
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
        check(`390×844 ${screen}: a finger swipe scrolls down, and keeps going toward the bottom`, y1 > 100 && (y2.y > y1 || y1 >= y2.max - 1), JSON.stringify({ y1, y2, scrollByWorks: wheel }));
        for (let k = 0; k < 14; k++) await swipe(450);
        await page.waitForTimeout(500);
        check(`390×844 ${screen}: swiping back up returns to the top`, (await page.evaluate(() => window.scrollY)) < 5);
      }
      const a = await page.evaluate(audit, TAP);
      check(`390×844 ${screen}: no sideways overflow`, a.scrollWidth <= a.vw && a.overflow.length === 0, a.overflow.slice(0, 5).join(' | '));
      await page.screenshot({ path: path.join(SHOTS, `cc-390x844-${screen}.png`) });
    }
    // 설정은 위에 덮이는 창 — 창 안에서 스크롤하고 페이지는 그대로 스크롤 상자다
    await show(page, 'settings');
    const SET = await page.evaluate(() => { const s = document.querySelector('#screen-crew'), r = s.getBoundingClientRect();
      return { y: getComputedStyle(s).overflowY, tall: s.scrollHeight > s.clientHeight, bottom: Math.round(r.bottom), tabTop: Math.round(document.querySelector('.tabbar').getBoundingClientRect().top), html: getComputedStyle(document.documentElement).overflowY }; });
    check('390×844 settings: full screen above the bottom tabs, scrolls inside itself', SET.y === 'auto' && SET.bottom <= SET.tabTop + 1 && SET.html === 'visible', JSON.stringify(SET));
    await page.screenshot({ path: path.join(SHOTS, 'cc-390x844-settings.png') });
    // 주소창이 접히고 펴질 때(visualViewport resize) 입력칸으로 되돌아가던 문제
    await show(page, 'svc');
    await page.focus('#svcQ');
    await page.waitForTimeout(450);
    const R = await page.evaluate(async () => {
      const el = document.querySelector('#svcQ');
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
    check('390×844: a URL-bar resize does not yank the page back to the focused field', R.away && R.y1 === R.y0 && R.focused === 'svcQ', JSON.stringify(R));
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    // 서랍이 열린 상태에서도 페이지 스크롤은 살아 있어야 한다(모달 잠금 없음)
    await show(page, 'board');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#boardList .trow');
    await page.waitForSelector('#viewer:not([hidden])');
    const lock = await page.evaluate(() => { const v = document.querySelector('#viewer').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect();
      return { body: getComputedStyle(document.body).overflowY, html: getComputedStyle(document.documentElement).overflowY, sheetY: getComputedStyle(document.querySelector('.vw-scroll')).overflowY,
        above: v.bottom <= t.top + 1, ok: !!document.querySelector('#vwCopy').getBoundingClientRect().height }; });
    check('390×844: the drawer sits above the bottom tabs, does not lock page scrolling and scrolls itself', !/hidden/.test(lock.body + lock.html) && lock.sheetY === 'auto' && lock.above && lock.ok, JSON.stringify(lock));
    await page.screenshot({ path: path.join(SHOTS, 'cc-390x844-drawer.png') });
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
    await show(page, 'settings');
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

  // 8) v4.4 결정할 일 · 파트 카드 7개 · 향후 일정 — 노션 일 현황표·파트별 현황·계획의 거울(읽기 전용)
  const day = (n) => { const d = new Date(Date.now() + 9 * 3600e3 + n * 86400e3); return String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
  const planLive = Object.assign({}, data.live, {
    decisions: { ok: true, why: '', checked: '12-18 17:50', rows: [
      { order: '1', what: 'Services PR 35 약관 머지 결정', why: '약관 빈칸을 채워야 머지할 수 있어요' },
      { order: '2', what: 'ReviewReply PR 10 머지 결정', why: '법령 반영 검토 PASS' },
      { order: '3', what: '앱인토스 광고 사업자·정산 등록 결정', why: '자연 유입 조건 미확인' }] },
    decided: { ok: true, why: '', rows: [{ title: 'ReviewReply PR 10 머지 결정', kind: 'ok', at: '2026-12-19T16:41:00.000Z', done: false }] },
    plan: { ok: true, why: '', rows: [], at: NOW, parts: [
      ['1. 앱인토스', '1호 승인·출시 미룸, 2~13호 패키지 준비', '출시 시점, 광고·정산 등록'],
      ['2. 해외 포털', '계획서 완료, 가입·제출 전', 'Poki 독점 후보, 시작 시점'],
      ['3. 홍보', '스레드 매일 1개 진행 중', '없음(위임 범위 안)'],
      ['4. 블로그·애드센스', '개발로그 60편 일정 진행 중', '없음'],
      ['5. 서비스 개발·점검', '라이브 43종, 열린 PR 정리 중', '약관·법령 PR 머지'],
      ['6. 커맨드센터·운영', '읽기 전용 현황판 v4.10.3', '운영 스위치 토큰'],
      ['7. 수익화 준비', '정산 계좌·PayPal 준비 중', '유료 팩 가격·주소']].map(([part, now, decide]) => ({ part, now, next: '다음 단계', owner: '쪼꼬', decide, at: NOW })),
      schedule: [{ text: day(1) + ': 스레드 3일째' }, { text: day(-1) + ': 지난 일' }, { text: day(2) + ': 인스타·페이스북 시작 판단' }, { text: '사업자등록 완료 시: 앱인토스 1호 출시' }],
      daily: [{ text: '매시 50분 배정' }, { text: '09:00 스레드 1개' }, { text: '일요일 20:00 주간 회고' }] },
  });
  for (const width of [320, 390, 1280]) {
    const narrow = width < 900;
    const { context, page, errors } = await open({ width, height: narrow ? 844 : 800, live: planLive });
    await page.waitForFunction(() => document.querySelectorAll('#partList .part').length === 7);
    const Q = await page.evaluate(() => {
      const r = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; };
      return { kpi: document.querySelector('#kpiMineN').textContent, label: document.querySelector('#kpiMineL').textContent,
        rows: document.querySelectorAll('#decideList .trow').length, dc: document.querySelector('#dcCount').textContent,
        gate: (document.querySelector('#cmdTiles [data-cmd="decide"] .cv') || {}).textContent,
        parts: document.querySelectorAll('#partList .part').length, needs: document.querySelectorAll('#partList .pd').length,
        stages: [...document.querySelectorAll('#partList .st')].map((s) => s.textContent).join(','),
        partText: [...document.querySelectorAll('#partList .part')].map((e) => e.textContent).join('|'),
        sched: [...document.querySelectorAll('#schedList .sched-l li')].map((li) => li.textContent), daily: (document.querySelector('#schedList summary') || {}).textContent,
        small: [...document.querySelectorAll('#partList .part, #decideList .trow, #schedList summary')].filter((e) => e.getBoundingClientRect().height < 44).length,
        over: document.documentElement.scrollWidth - window.innerWidth, links: document.querySelectorAll('#screen-home a[href^="http"]:not(#svcList a)').length,
        decTop: (r('#decideList') || {}).top, partsBottom: (r('#partList') || {}).bottom, kpisTop: (r('.kpis') || {}).top, vh: window.innerHeight };
    });
    check(`${width}: 결정할 일 = 일 현황표 3건 on the list, the KPI and the 관리 한눈에 tile`, Q.kpi === '3' && Q.label === '결정할 일' && Q.rows === 3 && /^일 현황표 기준 3건/.test(Q.dc) && Q.gate === '3', JSON.stringify(Q));
    check(`${width}: 7 part cards, 대표 결정 on 5, stages read from the table`, Q.parts === 7 && Q.needs === 5 && Q.stages === '대기,준비,진행,진행,진행,단계 미정,준비', JSON.stringify(Q));
    check(`${width}: part cards show the current service count and cc version (v4.10.3) from the data`, /라이브 43종/.test(Q.partText) && /v4\.10\.3/.test(Q.partText) && !/라이브 12종|v4\.3\.0/.test(Q.partText), Q.partText);
    check(`${width}: 향후 일정 hides past days, dated first, 매일 반복 folded`, Q.sched.length === 3 && !Q.sched.some((t) => /지난 일/.test(t)) && /사업자등록 완료 시/.test(Q.sched[2]) && /매일 반복 3개/.test(Q.daily), JSON.stringify(Q.sched));
    check(`${width}: no overflow, no outside links, tap targets ≥ 44px`, Q.over <= 0 && Q.links === 0 && Q.small === 0, JSON.stringify(Q));
    check(`${width}: 결정할 일 and parts sit above the KPI cards`, Q.decTop < Q.partsBottom && Q.partsBottom <= Q.kpisTop + 1, JSON.stringify(Q));
    if (narrow && width === 390) {
      const F = await page.evaluate(() => { const r = document.querySelector('#cmdTiles [data-cmd="decide"]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: window.innerHeight, v: r.width > 0 }; });
      check('390: first screen shows 결정할 일 (관리 한눈에 tile) above the fold', F.v && F.top >= 0 && F.bottom < F.vh, JSON.stringify(F));
    }
    await page.click('#partList .part');
    const V = await page.evaluate(() => ({ open: !document.querySelector('#viewer').hidden, ok: !document.querySelector('#vwOk'), hold: !document.querySelector('#vwHold'),
      copy: document.querySelector('#vwCopy').hidden, body: document.querySelector('#vwBody').textContent }));
    check(`${width}: a part card opens a read-only drawer (no 승인 / 보류)`, V.open && V.ok && V.hold && !V.copy && /노션 원본에서/.test(V.body), JSON.stringify(V));
    await page.keyboard.press('Escape');
    // v4.6 결정 반영: 결정할 일 서랍에 승인·보류, 결정함에 있는 줄은 「승인함」
    const D = await page.evaluate(() => [...document.querySelectorAll('#decideList .trow')].map((b) => b.querySelector('.st').textContent + '|' + ((b.querySelector('.tm') || {}).textContent || '')));
    check(`${width}: a decision already in the 결정함 reads 승인함 with its time`, /^승인함\|승인함 \d\d\/\d\d \d\d:\d\d/.test(D[1]) && /^1순위/.test(D[0]), JSON.stringify(D));
    await page.click('#decideList .trow');
    const DV = await page.evaluate(() => ({ ok: !document.querySelector('#vwOk'), copy: !document.querySelector('#vwCopy').hidden, title: document.querySelector('#vwTitle').textContent }));
    check(`${width}: a decision row opens a drawer with 지시 복사 only (v4.9)`, DV.ok && DV.copy && /약관 머지 결정/.test(DV.title), JSON.stringify(DV));
    await page.click('#vwCopy');
    await page.waitForFunction(() => /지시를 복사했어요|복사가 막혔어요/.test(document.querySelector('#toast').textContent));
    await page.keyboard.press('Escape');
    await page.click('#kpiMine');
    const K = await page.evaluate(() => ({ focus: document.activeElement && document.activeElement.id, tab: document.querySelector('#bt-mine').getAttribute('aria-selected') }));
    check(`${width}: the 결정할 일 KPI jumps to the list`, K.focus === 'decideList', JSON.stringify(K));
    check(`${width}: plan view has 0 console errors`, errors.length === 0, errors.join(' | '));
    if (width === 390) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(SHOTS, 'cc-390-plan.png') });
      await page.screenshot({ path: path.join(SHOTS, 'cc-390-plan-full.png'), fullPage: true });
    }
    await context.close();
  }

  // 9) v4.5 관리 한눈에 — 전체 상태 · 관리 숫자 6칸 · 담당 신호등(노션 일 현황표 「오늘 한눈에」·「담당별 상태」·「지금 하는 일」의 거울)
  {
    const kstAgo = (msAgo) => { const d = new Date(Date.now() + 9 * 3600e3 - msAgo); const p = (n) => String(n).padStart(2, '0'); return p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
    const H = 3600e3;
    const ag = (who, state, now, ago) => ({ who, state, now, last: kstAgo(ago) });
    const cmdLive = Object.assign({}, planLive, {
      generated_at: new Date(Date.now() - 5 * 60e3).toISOString(),
      notion: [
        { kind: '', who: '쪼꼬', when: '', text: '[배정→여왕2] 쪼꼬 · ' + kstAgo(5 * H) + ' · 1219-28 · 루트 허브 라이브·390px 확인 / 금지: 새 기능' },
        { kind: '', who: '쪼꼬', when: '', text: '[배정→올라마] 쪼꼬 · ' + kstAgo(13 * H) + ' · 1219-13 · 소재 후보 분류만' },
        { kind: '', who: '쪼꼬', when: '', text: '[배정→꼬망] 쪼꼬 · ' + kstAgo(30 * 60e3) + ' · 1219-36 · 홍보 반응 숫자 모으기' },
      ].concat(data.live.notion),
      status: { ok: true, why: '', checked: kstAgo(15 * 60e3),
        glance: { overall: '🟡 확인 필요 · 여왕2 1219-28·올라마 1219-13 착수 기록 없음, 열린 PR 0개', mine: '3개 · 가장 급한 것: 약관 머지', blocked: '1개(1219-34)' },
        agents: [ag('쪼꼬', '🟢', '배정 관리 회차', 15 * 60e3), ag('여왕1', '🟡', '1219-31 배정, 착수 기록 없음', 3 * H), ag('여왕2', '🔴', '1219-28 허브 확인·착수 없음', 5 * H),
          ag('꼬망', '🟢', '1219-36~40 숫자·정리 5건', 20 * 60e3), ag('수박이', '🟢', '점검 정상, 고장 2개', H), ag('올라마', '🔴', '1219-13 배정, 착수 기록 없음', 9 * H),
          ag('햄찌', '🟢', '1219-27 Orbit Merge 착수', 25 * 60e3), ag('소피', '⚪', '부를 때만', 5 * H)],
        work: [{ no: '1219-34', what: 'Tools 외부 링크 확인 막힘', who: '햄찌', state: '막힘', next: '대표님 확인', at: kstAgo(H) },
          { no: '1218-34', what: '시그널 경매전 계획서 확정', who: '여왕1', state: '기다림', next: '대표님 확인', at: kstAgo(17 * H) },
          { no: '1219-36', what: '홍보 반응 숫자 모으기', who: '꼬망', state: '하는 중', next: '꼬망', at: kstAgo(20 * 60e3) },
          { no: '1219-33', what: 'PR 57 검토 취소', who: '여왕1', state: '끝', next: '여왕1', at: kstAgo(15 * 60e3) }] },
      ideas: { ok: true, why: '', rows: [
        { id: '437e8ab3-314b-818f-8920-e6a57ccaa795', title: '학습만화 제작기', state: '후보', prio: 'P1', score: 54, basis: '돈 20 · 찾는 사람 10 · 가정', at: '' },
        { id: '438e8ab3-314b-8188-800f-e504b4ac699f', title: 'WebGPU 체커', state: '후보', prio: '', score: 64, basis: '돈 10 · 품 20 · 가정', at: '' },
        { id: '438e8ab3-314b-8188-800f-e504b4ac6990', title: '니치 15선', state: '후보', prio: '', score: null, basis: '', at: '' },
        { id: '438e8ab3-314b-8188-800f-e504b4ac6991', title: '마음 노동 영수증 팩', state: '기획 중', prio: '', score: 67, basis: '', at: '' },
        { id: '438e8ab3-314b-8188-800f-e504b4ac6992', title: '허브 카드 문구 갱신', state: '보류', prio: '', score: 70, basis: '', at: '' }] },
      directory: { ok: true, why: '', checked_at: new Date(Date.now() - 10 * 60e3).toISOString(),
        sources: { catalog: { ok: true, why: '', n: 3 }, notion: { ok: true, why: '', n: 3 } },
        rows: [
          { name: 'Orbit Merge', type: '게임', repo: 'Monomint.Web-Arcade', url: 'https://monomint-lab.github.io/Monomint.Web-Arcade/apps/01-orbit-merge/', version: '1.10.2', guide: 'https://monomint-lab.github.io/Monomint.Web-Arcade/guide/orbit.html', state: '라이브', model: '유입', owner: '소피3', src: ['허브', '노션'], live: { ok: true, status: 200, ms: 140 } },
          { name: '시험지 메이커', type: '도구', repo: 'Monomint.Services', url: 'https://monomint-lab.github.io/Monomint.Services/apps/06-exam-maker/', version: '', guide: '', state: '라이브', model: '유입', owner: '소피1', src: ['허브', '노션'], live: { ok: false, status: 404, ms: 80 } },
          { name: '계약서 독소조항 체커', type: '도구', repo: '', url: '', version: '', guide: '', state: '라이브', model: '유료팩', owner: '소피1', src: ['노션'], live: null },
          { name: '닷지 러시', type: '게임', repo: 'Monomint.Web-Arcade', url: 'https://monomint-lab.github.io/Monomint.Web-Arcade/apps/08-dodge-rush/', version: '', guide: '', state: '', model: '', owner: '', src: ['허브'], live: { ok: true, status: 200, ms: 200 } }] },
      // v4.9 문구 규칙 검사(판 만들 때 build_board.tidy_live 가 채움)
      format: { ok: true, checked: 40, n: 2, rules: '커맨드센터 문구 규칙 v1', rules_page: '43be8ab3-314b-81b7-b04b-f3ca5b8aa846', issues: [
        { src: '노션 서비스 현황', row: '계약서 독소조항 체커', why: '라이브인데 URL 칸이 비어 있음', text: '계약서 독소조항 체커' },
        { src: '일 현황표 · 지금 하는 일', row: '번호 빈칸', why: "번호는 1219-12 처럼, 없으면 '번호 없음'", text: '' }] },
    });
    for (const width of [320, 390, 1024, 1280]) {
      const narrow = width < 900;
      const { context, page, errors } = await open({ width, height: narrow ? 844 : 800, live: cmdLive });
      await page.waitForFunction(() => document.querySelectorAll('#cmdTiles .ctile').length === 8 && document.querySelectorAll('#sigList .sig').length === 8);
      const C = await page.evaluate(() => {
        const r = (e) => e.getBoundingClientRect();
        const tiles = [...document.querySelectorAll('#cmdTiles .ctile')];
        return { state: document.querySelector('#cmdState').getAttribute('data-s'), text: document.querySelector('#cmdStateT').textContent,
          kpiSvc: document.querySelector('#kpiSvcN').textContent, kpiSvcS: document.querySelector('#kpiSvcS').textContent,
          kpiSvcBad: !document.querySelector('#kpiSvcBad').hidden,
          tiles: tiles.map((b) => b.getAttribute('data-cmd') + '=' + b.querySelector('.cv').textContent).join(' '),
          sigs: [...document.querySelectorAll('#sigList .sig')].map((b) => b.getAttribute('data-s') + ':' + b.querySelector('.sn').textContent.replace(/^\S+\s/, '')).join(','),
          stall: (document.querySelector('#sigList .sig .sw b') || {}).textContent || '',
          small: [...document.querySelectorAll('#cmdState, #cmdTiles .ctile, #sigList .sig')].filter((e) => r(e).height < 44 || r(e).width < 44).length,
          over: document.documentElement.scrollWidth - window.innerWidth,
          clipped: tiles.filter((b) => b.scrollWidth > b.clientWidth + 1).length,
          tilesBottom: Math.max(...tiles.map((b) => r(b).bottom)), stateTop: r(document.querySelector('#cmdState')).top, vh: window.innerHeight,
          cmdTop: r(document.querySelector('#cmdPane')).top, agTop: r(document.querySelector('#agentsPane')).top, kpiTop: r(document.querySelector('#kpiPane')).top,
          rowTops: [...new Set(tiles.map((b) => Math.round(r(b).top)))].length };
      });
      check(`${width}: 전체 상태 mirrors 「오늘 한눈에」`, C.state === 'review' && /여왕2·올라마 착수 기록 없음/.test(C.text) && !/\d{4}-\d/.test(C.text), JSON.stringify(C));
      check(`${width}: 관리 숫자 8칸 come from the data (결정 3 · 막힘 1 · 멈춤·지연 3 · 마감 D-day)`,
        /^decide=3 blocked=1 stall=3 svc=\d+\/\d+ done=\d+ pr=\d+ token=(\d+|–) due=(오늘|D-\d+)$/.test(C.tiles), C.tiles);
      check(`${width}: 하단 서비스 KPI 4칸 = 관리 숫자 서비스 칸 = 서비스 바로가기 수 (12/12 아닌 2/3)`,
        C.kpiSvc === '2/3' && /svc=2\/3/.test(C.tiles) && C.kpiSvcBad && /접속이 안 되는 곳 1곳/.test(C.kpiSvcS), JSON.stringify({ kpiSvc: C.kpiSvc, kpiSvcS: C.kpiSvcS, kpiSvcBad: C.kpiSvcBad, tiles: C.tiles }));
      check(`${width}: 담당 신호등 red first, the longest stall first, stall time in bold`, /^bad:올라마,bad:여왕2,review:여왕1,/.test(C.sigs) && /wait:소피$/.test(C.sigs) && /^착수 없음 1\d시간$/.test(C.stall), C.sigs + ' / ' + C.stall);
      check(`${width}: 관리 한눈에 no overflow, tap targets ≥ 44px`, C.over <= 0 && C.small === 0, JSON.stringify(C));
      check(`${width}: 관리 한눈에 sits above the three panes`, C.cmdTop < C.agTop && C.cmdTop < C.kpiTop, JSON.stringify(C));
      if (narrow) check(`${width}: phone first screen shows 전체 상태 and all 8 numbers`, C.stateTop >= 0 && C.tilesBottom <= C.vh - 60, JSON.stringify(C));
      if (width === 1280) check('1280: eight numbers in one row', C.rowTops === 1, JSON.stringify(C));
      await page.click('#sigList .sig');
      const V = await page.evaluate(() => ({ open: !document.querySelector('#viewer').hidden, ok: !document.querySelector('#vwOk'), copy: document.querySelector('#vwCopy').hidden,
        title: document.querySelector('#vwTitle').textContent, body: document.querySelector('#vwBody').textContent }));
      check(`${width}: a signal opens a read-only drawer with the stalled number`, V.open && V.ok && !V.copy && /올라마/.test(V.title) && /착수 없음/.test(V.body) && !/1219-13/.test(V.body), JSON.stringify(V));
      await page.keyboard.press('Escape');
      // v4.9 형식 확인 필요: 숨기지 않고 세어 보여 주고, 누르면 어디 · 왜 · 규칙 페이지
      const fb = await page.evaluate(() => { const b = document.querySelector('#fmtBtn'); return { shown: !b.hidden, text: b.textContent, h: b.getBoundingClientRect().height }; });
      check(`${width}: 형식 확인 필요 count shows in 관리 한눈에 (≥ 44px)`, fb.shown && fb.text === '형식 확인 필요 2' && fb.h >= 44, JSON.stringify(fb));
      await page.click('#fmtBtn');
      const FV = await page.evaluate(() => ({ open: !document.querySelector('#viewer').hidden, title: document.querySelector('#vwTitle').textContent, body: document.querySelector('#vwBody').textContent,
        link: document.querySelector('#vwLink').getAttribute('href'), shown: !document.querySelector('#vwLink').hidden }));
      check(`${width}: 형식 확인 필요 drawer lists where and why, with the rules page`, FV.open && /2줄/.test(FV.title) && /라이브인데 URL 칸이 비어 있음/.test(FV.body) && /40줄 중 2줄/.test(FV.body) && FV.shown && /^https:\/\/www\.notion\.so\/[0-9a-f]{32}$/.test(FV.link || ''), JSON.stringify(FV));
      await page.keyboard.press('Escape');
      if (width === 390 || width === 1280) {
        const I = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#ideaList .trow .tt')].map((e) => e.textContent).join(','), count: document.querySelector('#idCount').textContent,
          links: document.querySelectorAll('#screen-home a[href^="http"]:not(#svcList a)').length, small: [...document.querySelectorAll('#ideaList .trow, #idRule')].filter((e) => e.getBoundingClientRect().height < 44).length }));
        check(`${width}: 아이디어 뱅크 waits (후보·보류) by score, high first, unscored last, no outside link on the page`,
          I.rows === '허브 카드 문구 갱신,WebGPU 체커,학습만화 제작기,니치 15선' && /기다리는 4개 · 진행 1/.test(I.count) && I.links === 0 && I.small === 0, JSON.stringify(I));
        await page.click('#idRule');
        const R = await page.evaluate(() => ({ open: !document.querySelector('#viewer').hidden, ok: !document.querySelector('#vwOk'), body: document.querySelector('#vwBody').textContent,
          link: document.querySelector('#vwLink').getAttribute('href'), shown: !document.querySelector('#vwLink').hidden }));
        check(`${width}: 점수 기준 opens a read-only drawer with the rubric and its Notion page`, R.open && R.ok && /돈이 되나/.test(R.body) && /가정/.test(R.body) && R.shown && /^https:\/\/www\.notion\.so\/[0-9a-f]{32}$/.test(R.link || ''), JSON.stringify(R));
        await page.keyboard.press('Escape');
        await page.click('#ideaList .trow');
        const L = await page.evaluate(() => ({ title: document.querySelector('#vwTitle').textContent, link: document.querySelector('#vwLink').getAttribute('href') }));
        check(`${width}: an idea row opens its 근거 with a link only to its own Notion page`, /허브 카드 문구 갱신/.test(L.title) && L.link === 'https://www.notion.so/438e8ab3314b8188800fe504b4ac6992', JSON.stringify(L));
        await page.keyboard.press('Escape');
      }
      if (width === 390 || width === 1280) {
        if (narrow) await show(page, 'svc');
        const S = await page.evaluate(() => { const r = (e) => e.getBoundingClientRect();
          return { names: [...document.querySelectorAll('#svcList .svc-n')].map((e) => e.textContent).join(','), count: document.querySelector('#svcCount').textContent,
            src: document.querySelector('#svcSrc').textContent, st: [...document.querySelectorAll('#svcList .svc-st')].map((e) => e.textContent).join(','),
            links: [...document.querySelectorAll('#svcList a')].map((a) => a.getAttribute('href') + '|' + a.target + '|' + a.rel).join(' ; '),
            small: [...document.querySelectorAll('#svcList a, #svcType .mchip, #svcState .mchip, #svcQ, #svcClose')].filter((e) => r(e).height < 44).length,
            over: document.documentElement.scrollWidth - window.innerWidth, wide: [...document.querySelectorAll('#svcList .svc-row')].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
            focus: document.activeElement && document.activeElement.id }; });
        check(`${width}: 서비스 바로가기 lists every service, broken first, then games, with live state`, S.names === '시험지 메이커,닷지 러시,Orbit Merge,계약서 독소조항 체커' && /모두 4개/.test(S.count) && /허브 목록 3개/.test(S.src) && /노션 서비스 현황 3줄/.test(S.src) && /안 열림\(404\)/.test(S.st) && /주소 없음/.test(S.st), JSON.stringify(S));
        check(`${width}: 서비스 찾기 opens services in a new tab only (https, noopener), no overflow, 44px targets`,
          /^https:\/\/monomint-lab\.github\.io\//.test(S.links) && !/undefined|null\|/.test(S.links) && S.links.split(' ; ').every((x) => /\|_blank\|noopener noreferrer$/.test(x)) && S.over <= 0 && S.wide === 0 && S.small === 0, JSON.stringify(S));
        await page.fill('#svcQ', 'web-arcade');
        const Q1 = await page.evaluate(() => [...document.querySelectorAll('#svcList .svc-n')].map((e) => e.textContent).join(','));
        await page.fill('#svcQ', '');
        await page.click('#svcType .mchip:has-text("도구")');
        const Q2 = await page.evaluate(() => [...document.querySelectorAll('#svcList .svc-n')].map((e) => e.textContent).join(','));
        await page.click('#svcType .mchip:has-text("전체")');
        await page.click('#svcState .mchip:has-text("안 열림")');
        const Q3 = await page.evaluate(() => [...document.querySelectorAll('#svcList .svc-n')].map((e) => e.textContent).join(','));
        check(`${width}: 서비스 찾기 search, type and state filters`, Q1 === '닷지 러시,Orbit Merge' && Q2 === '시험지 메이커,계약서 독소조항 체커' && Q3 === '시험지 메이커', [Q1, Q2, Q3].join(' / '));
        if (width === 390) await page.screenshot({ path: path.join(SHOTS, 'cc-390-services.png') });
        if (narrow) await show(page, 'agents');
      }
      check(`${width}: 관리 한눈에 has 0 console errors`, errors.length === 0, errors.join(' | '));
      if (width === 390 || width === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(SHOTS, `cc-${width}-cmd.png`) });
        if (width === 390) await page.screenshot({ path: path.join(SHOTS, 'cc-390-cmd-full.png'), fullPage: true });
      }
      await context.close();
    }
    // 현황표를 못 읽으면 작업 기록으로만, 숫자는 '–'(짐작 없음)
    const { context, page } = await open({ width: 390, live: Object.assign({}, cmdLive, { status: { ok: false, why: '노션 시크릿이 없어 못 읽음', agents: [], work: [] }, decisions: { ok: false, why: 'x', rows: [] } }) });
    await page.waitForFunction(() => document.querySelectorAll('#cmdTiles .ctile').length === 8);
    const U = await page.evaluate(() => ({ tiles: [...document.querySelectorAll('#cmdTiles .ctile .cv')].map((e) => e.textContent).join(','),
      cnt: document.querySelector('#sigCount').textContent, fresh: document.querySelector('#cmdFresh').textContent }));
    check('390 status table unseen: decide / blocked show –, signals fall back to the work log', /^–,–,/.test(U.tiles) && /작업 기록 기준/.test(U.cnt), JSON.stringify(U));
    await context.close();
  }

  // 7) static mode (GitHub Pages): no server API, the page boots from board.json { load, live } and refreshes from it
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: width < 600, isMobile: width < 600 });
    let boardHits = 0;
    await context.route(/\/api\/(load|live)$/, (route) => route.fulfill({ status: 404, body: 'not found' }));
    await context.route(/\/board\.json(\?.*)?$/, (route) => { boardHits++; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 1, generated_at: NOW, load: Object.assign({ ok: true }, data.boot), live: data.live }) }); });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(READY, null, { timeout: 15000 });
    const S = await page.evaluate(() => ({ note: (document.querySelector('#infoNote') || {}).textContent || '', cards: document.querySelectorAll('#agentList .agent').length, mine: document.querySelector('#kpiMineN').textContent }));
    check(`${width}: static mode boots from board.json and uses its live part at once (one fetch, 1219-70)`, boardHits === 1 && S.cards > 0 && !/불러오지 못했어요/.test(S.note), JSON.stringify({ boardHits, S }));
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
