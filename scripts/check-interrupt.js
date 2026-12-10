// 自动对比：页内切换“途中改主意”和“等上一次播完再点”是否做了同样的选择、落到同样的状态。
// 用法：jekyll build 后在 4000 端口起静态服务，node scripts/check-interrupt.js [base]
// 需要至少两篇相邻的文章（上一篇/下一篇）；每组 A → B → C：
//   干净：A 静止 → 点 B 等它播完 → 点 C
//   打断：A 静止 → 点 B，播到进度 p 时点 C
// 对比最后一次切换的选择（views.plan()：方向、下划线、字标飞不飞/飞到哪、哪些标题飞、圆点、页脚）和落定 2 秒后的页面状态
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4000';
const POINTS = (process.env.POINTS || '0.1,0.4,0.75,0.95').split(',').map(Number);

async function main() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const probe = await ctx.newPage();
  await probe.goto(base + '/posts/');
  const arts = await probe.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
  await probe.close();
  if (arts.length < 2) throw new Error('需要至少两篇文章');
  // 第一篇和它的上一篇（相邻）
  const routes = ['/', '/posts/', arts[0], arts[1]];
  let triples = [];
  for (const A of routes) for (const B of routes) for (const C of routes) if (A !== B && B !== C) triples.push([A, B, C]);
  const { pick } = require('./lib');
  triples = pick(triples);
  const jobs = [];
  for (const t of triples) { jobs.push({ t, p: null }); for (const p of POINTS) jobs.push({ t, p }); }
  const results = new Map();
  const N = +(process.env.WORKERS || 6);
  let next = 0, failures = 0;
  await Promise.all(Array.from({ length: N }, async () => {
    const page = await ctx.newPage();
    let cur = null;
    page.on('pageerror', e => { if (/ViewTransition opt-in/.test(e.message)) return; console.log('PAGE ERROR', key(cur), e.stack); failures++; });
    page.on('framenavigated', f => { if (process.env.DEBUG && f === page.mainFrame()) console.log('NAV', f.url(), key(cur)); });
    while (next < jobs.length) {
      const job = cur = jobs[next++];
      results.set(key(job), await run(page, routes, job));
    }
    await page.close();
  }));
  let diffs = 0;
  for (const t of triples) {
    const clean = results.get(key({ t, p: null }));
    for (const p of POINTS) {
      const got = results.get(key({ t, p }));
      const d = compare(clean, got);
      if (d.length) { diffs++; console.log(`✗ ${t.join(' → ')} @${p}`); d.forEach(x => console.log('    ' + x)); }
    }
  }
  console.log(`${triples.length} 组 × ${POINTS.length} 个打断点：${diffs} 处不一致，${failures} 个脚本错误`);
  await browser.close();
  process.exit(diffs || failures ? 1 : 0);
}
function key(j) { return j.t.join('|') + '@' + j.p; }

async function go(page, path) {
  await page.evaluate(path => {
    const a = document.createElement('a'); a.href = path; document.body.appendChild(a); a.click(); a.remove();
  }, path);
}
async function idle(page) { await page.waitForFunction(() => window.__views && !window.__views.busy(), null, { polling: 'raf', timeout: 10000 }); }
async function at(page, p) { await page.waitForFunction(p => { const v = window.__views.progress(); return v === null || v >= p; }, p, { polling: 'raf', timeout: 10000 }); }
async function planTo(page, path) { await page.waitForFunction(path => { const pl = window.__views.plan(); return pl && pl.to === path; }, path, { polling: 'raf', timeout: 10000 }); }

async function run(page, routes, { t: [A, B, C], p }) {
  await page.goto(base + '/');
  await page.waitForTimeout(1300);
  // 先把文章都在本页打开一次（取回来缓存在页面里），两种情况起点一样
  for (const r of routes.slice(2)) { await go(page, r); await planTo(page, r); await idle(page); }
  await go(page, A); if (A !== '/') await planTo(page, A); await idle(page);
  await page.waitForTimeout(1500);
  await go(page, B); await planTo(page, B);
  if (p === null) { await idle(page); await page.waitForTimeout(100); }
  else await at(page, p);
  const mid = await page.evaluate(() => window.__views.progress());
  await go(page, C); await planTo(page, C);
  const plan = await page.evaluate(() => window.__views.plan());
  await idle(page);
  await page.waitForTimeout(2200);
  const state = await page.evaluate(snapshot);
  return { plan, state, mid };
}

function snapshot() {
  const R = el => { if (!el) return null; const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v)); };
  const cs = el => el ? getComputedStyle(el) : null;
  const vis = document.querySelector('.view:not([inert])');
  const foot = document.querySelector('.site-footer'), mark = document.querySelector('.wordmark'), dot = vis && vis.querySelector('.hero-dot');
  return {
    path: location.pathname, title: document.title, scrollY: Math.round(scrollY),
    rootCls: [...document.documentElement.classList].sort().join(' '),
    bodyCls: [...document.body.classList].sort().join(' '),
    navCls: document.querySelector('.site-nav').className,
    current: [...document.querySelectorAll('.site-nav a[aria-current]')].map(a => a.pathname).join(','),
    views: [...document.querySelectorAll('.view')].map(v => [v.dataset.path, v.hasAttribute('inert'), v.className, v.getAttribute('style') || '', v.getAnimations().length].join(' ')),
    leftovers: document.querySelectorAll('.brand-flyer-group, .brand-flyer, .morph-ghost, .morph-src').length,
    footer: R(foot), footerOp: cs(foot).opacity, footerAnims: foot.getAnimations().length,
    wordmark: R(mark), wordmarkStyle: [cs(mark).opacity, cs(mark).visibility, cs(mark).transform].join(' '),
    hero: R(vis && vis.querySelector('.hero-word')),
    dot: dot ? [dot.className, cs(dot).opacity, Math.round(dot.getBoundingClientRect().top)].join(' ') : null,
    shared: ['.article-header h1', '.article-meta time', '.article-lead', '.label', '.post-title', '.post-desc'].map(s => R(vis && vis.querySelector(s))),
    reveals: vis ? [...vis.querySelectorAll('[data-reveal]')].slice(0, 15).map(e => e.classList.contains('in') + ':' + cs(e).opacity) : [],
    ink: [...document.querySelectorAll('.nav-ink')].map(e => cs(e).transform + ' ' + cs(e).transformOrigin),
  };
}

function compare(a, b) {
  const out = [];
  // 选择：除了“途中已经在飞的字标接着飞完”（carry）这一点起点差异，其余必须一样
  const pa = Object.assign({}, a.plan), pb = Object.assign({}, b.plan);
  if (pb.fly === 'carry' && pa.fly === 'none' && pb.flyTo === 'mark') { pb.fly = 'none'; pb.flyTo = null; pa.flyTo = null; }
  if (pb.fly === 'carry') pb.fly = 'fly';
  if (pb.dot === 'carry' && pa.dot === 'none') pb.dot = 'none';
  if (pb.dot === 'carry') pb.dot = 'fly';
  for (const k of Object.keys(pa)) if (JSON.stringify(pa[k]) !== JSON.stringify(pb[k])) out.push(`选择 ${k}: 播完再点=${JSON.stringify(pa[k])} 途中=${JSON.stringify(pb[k])}`);
  for (const k of Object.keys(a.state)) if (JSON.stringify(a.state[k]) !== JSON.stringify(b.state[k])) out.push(`落定 ${k}: 播完再点=${JSON.stringify(a.state[k])} 途中=${JSON.stringify(b.state[k])}`);
  return out;
}

main().catch(e => { console.error(e); process.exit(2); });
