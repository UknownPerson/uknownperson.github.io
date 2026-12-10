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


  // ---------- 整页（跨文档 View Transitions） ----------
  // 新页面 pagereveal 之后动画一就绪就把所有过渡动画拨到最后一帧（终点前 0.01ms），读每个被命名元素的 ::view-transition-group 的
  // 位置和大小；然后结束过渡，落定后量真元素。两者之差就是整页切换落地时的瞬移
  const VT_INIT = () => {
    window.__vtRes = null;
    addEventListener('pagereveal', e => {
      if (!e.viewTransition) return;
      e.viewTransition.ready.then(() => { try {
        const named = [...document.querySelectorAll('*')].filter(x => x.style.viewTransitionName);
        document.documentElement.getAnimations({ subtree: true }).forEach(a => {
          const pe = a.effect && a.effect.pseudoElement;
          if (pe && pe.startsWith('::view-transition')) { a.pause(); a.currentTime = Math.max(0, a.effect.getComputedTiming().endTime - 0.01); }
        });
        const res = {};
        named.forEach(el => {
          const nm = el.style.viewTransitionName, cs = getComputedStyle(document.documentElement, `::view-transition-group(${nm})`), m = new DOMMatrix(cs.transform);
          res[nm] = { x: m.e, y: m.f, w: parseFloat(cs.width), h: parseFloat(cs.height) };
        });
        window.__vtNamed = named;
        window.__vtRes = res;
        e.viewTransition.skipTransition();
      } catch (err) { window.__vtRes = { aborted: true, err: String(err) }; } }, () => { window.__vtRes = { aborted: true }; });
    });
  };
  async function crossDoc(dpr) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.addInitScript(VT_INIT);
    await page.goto(base + '/posts/');
    const arts = await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
    const pairs = [[arts[0], '/'], [arts[0], '/posts/'], ['/posts/', arts[0]], ['/', arts[0]], ['/posts/', '/'], ['/', '/posts/']];
    for (const [A, B] of pick(pairs)) {
      let ok = false;
      for (let t = 0; t < 2 && !ok; t++) { // 机器忙时浏览器偶尔会直接跳过过渡（不是页面的问题）：重试一次
        await page.goto(base + A); await page.waitForTimeout(1300);
        await page.evaluate(() => { window.__vtRes = null; });
        await page.evaluate(p => { location.href = p; }, B);
        await page.waitForFunction(p => location.pathname === p, B).catch(() => {});
        ok = await page.waitForFunction(() => window.__vtRes, null, { timeout: +(process.env.VT_WAIT || 5000) }).then(() => true, () => false);
      }
      const label = `整页 ${A} → ${B} @${dpr}x`;
      n++;
      if (!ok) { fail(label, '没有过渡（pagereveal 没拿到 viewTransition，或 ready 没有到来）'); continue; }
      await page.waitForTimeout(1200);
      const out = await page.evaluate(() => {
        const r = window.__vtRes; if (r.aborted) return { aborted: true, err: r.err };
        const real = {};
        window.__vtNamed.forEach(el => { const b = el.getBoundingClientRect(); real[el.dataset.shared ? 'post-' + el.dataset.shared : 'brand'] = { x: b.left, y: b.top, w: b.width, h: b.height }; });
        return { r, real };
      });
      if (out.aborted) { fail(label, '过渡被中止'); continue; }
      const dev = [];
      for (const [nm, g] of Object.entries(out.r)) {
        const rl = out.real[nm]; if (!rl) continue; kinds.add('doc:' + nm);
        if (nm === 'brand') continue; // 字标的框两头不同（大字槽 vs 文字），由 check-final-frame / glyph 检查负责
        const d = { x: Math.abs(g.x - rl.x), y: Math.abs(g.y - rl.y), w: Math.abs(g.w - rl.w), h: Math.abs(g.h - rl.h) };
        // 浏览器把过渡组的位置取整到整数 CSS 像素（真元素在 151.44 它画在 151），位置容差放宽到 0.5；大小不取整，仍用 TOL
        const w = Object.entries(d).filter(([k, v]) => v > (k === 'x' || k === 'y' ? Math.max(TOL, 0.5) : TOL));
        if (w.length) dev.push(`${nm} ` + w.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' '));
      }
      if (dev.length) fail(label, dev.join(' ; ') + (process.env.VERBOSE ? ' ' + JSON.stringify(out) : ''));
    }
    await ctx.close();
  }

  if (MODE === 'page' || MODE === 'all') for (const d of DPRS) await inPage(d);
  if (MODE === 'doc' || MODE === 'all') for (const d of DPRS) await crossDoc(d);
  console.log('覆盖的共享种类：' + [...kinds].sort().join(' '));
  console.log(`\n${n} 种切换，${bad} 种有共享元素偏差超过 ${TOL}px`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
