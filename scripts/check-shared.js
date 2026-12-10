// 共享元素通用检查：模板里写了 data-shared 的元素都会被自动遍历，新增共享元素不用改这个脚本。
// 页内切换：落定瞬间（settle，见 site.js verifyShared）替身和真元素的框、第一个字的位置之差；超过 0.3px 就失败。
// 整页切换（跨文档 View Transitions）：把过渡动画拨到最后一帧，读 ::view-transition-group(名字) 的位置和大小，和落定后真元素比。
// 覆盖：首页/列表/文章 两两切换 × 起点滚动 × 途中改主意 × 390 宽 1x/3x。
// 用法：bash scripts/build-fixture.sh && node scripts/check-shared.js [baseUrl] [--tol=0.3] [--w=390] [--dprs=1,3] [--mode=page|doc|all]
const { chromium } = require('playwright');
const { pick } = require('./lib');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const base = args.find(a => /^https?:/.test(a)) || 'http://localhost:4000';
const TOL = +opt('tol', 0.3), W = +opt('w', 390), H = 844;
const DPRS = opt('dprs', process.env.DPRS || '1,3').split(',').map(Number);
const MODE = opt('mode', 'all');
const QUICK = !!process.env.QUICK;

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  let n = 0, bad = 0; const kinds = new Set();
  const fail = (label, msg) => { bad++; console.log(`✗ [${W}px] ${label}: ${msg}`); };

  // ---------- 页内 ----------
  async function inPage(dpr) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__sharedVerify = true; });
    await page.goto(base + '/posts/');
    const arts = await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
    const routes = ['/', '/posts/', arts[0], arts[1]];
    const go = p => page.evaluate(p => { const a = document.createElement('a'); a.href = p; document.body.appendChild(a); a.click(); a.remove(); }, p);
    const idle = () => page.waitForFunction(() => !window.__views.busy(), null, { polling: 50 });
    async function to(p) { await go(p); await page.waitForFunction(x => location.pathname === x, p); await page.waitForTimeout(60); await idle(); await page.waitForTimeout(600); }
    async function runCase(label, setup, act) {
      await page.goto(base + '/'); await page.waitForTimeout(1200);
      await setup();
      await page.evaluate(() => { window.__sharedDev = []; });
      await act(); await idle(); await page.waitForTimeout(500);
      const log = await page.evaluate(() => window.__sharedDev || []);
      n++;
      const last = log[log.length - 1];
      if (!last) return fail(label, '没有落定记录（校验没跑）');
      last.keys && last.keys.forEach(k => kinds.add(k.split('|')[1]));
      if (last.bad.length) fail(`${label} @${dpr}x`, last.bad.join(' ; '));
    }
    const cases = [];
    for (const A of routes) for (const B of routes) {
      if (A === B) continue;
      for (const sc of (QUICK ? [0] : [0, 240])) cases.push(['direct', A, B, sc]);
      const Cs = routes.filter(C => C !== B);
      for (const C of (QUICK ? [Cs[(routes.indexOf(A) + routes.indexOf(B)) % Cs.length]] : Cs)) cases.push(['mid', A, B, C]);
    }
    for (const [kind, A, B, X] of pick(cases)) {
      if (kind === 'direct') await runCase(`${A} → ${B} 滚动${X}`, async () => { if (A !== '/') await to(A); await page.evaluate(s => scrollTo(0, s), X); await page.waitForTimeout(150); }, async () => { await go(B); await page.waitForFunction(x => location.pathname === x, B); await page.waitForTimeout(80); });
      else await runCase(`${A} → ${B} 途中 → ${X}`, async () => { if (A !== '/') await to(A); },
        async () => { await go(B); await page.waitForFunction(x => location.pathname === x, B); await page.waitForFunction(() => (window.__views.progress() ?? 1) >= .45, null, { polling: 'raf' }); await go(X); await page.waitForFunction(x => location.pathname === x, X); await page.waitForTimeout(80); });
    }
    await ctx.close();
  }

  if (MODE === 'page' || MODE === 'all') for (const d of DPRS) await inPage(d);
  console.log('覆盖的共享种类：' + [...kinds].sort().join(' '));
  console.log(`\n${n} 种切换，${bad} 种有共享元素偏差超过 ${TOL}px`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
