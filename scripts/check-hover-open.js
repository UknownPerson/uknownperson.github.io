// 悬停后点开：鼠标先停在列表某一行上、等悬停动画（底部强调色线扫过）播完，再点开文章。
// 转场期间：1) 离开视图里的强调色悬停线（li::after）不能再有宽度（否则会在画面里留一小段橙线）；
// 2) 任何时刻共享元素替身都不能出现在 (0,0) 附近，必须在起点和终点的外接框内（给 40px 余量）；3) 分隔线替身的颜色等于真元素颜色。
// 用法：bash scripts/build-fixture.sh && node scripts/check-hover-open.js [baseUrl]
const { chromium } = require('playwright');
const base = process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch(); let bad = 0, n = 0;
  for (const [W, H] of [[1280, 800], [390, 844]]) for (const view of ['/', '/posts/']) for (const which of ['first', 'last']) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: false });
    const page = await ctx.newPage();
    await page.goto(base + view); await page.waitForTimeout(1500);
    const rows = await page.$$('.view:not([inert]) .post-row'); const row = which === 'first' ? rows[0] : rows[rows.length - 1];
    await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const bb = await row.boundingBox(); const px = bb.x + Math.min(40, bb.width / 2), py = bb.y + Math.min(20, bb.height / 2);
    await page.mouse.move(px, py); await page.waitForTimeout(1000); // 悬停动画 600ms 播完
    await page.evaluate(() => {
      window.__hv = []; const t0 = performance.now();
      const lineCol = getComputedStyle(document.querySelector('.post-list li .rule')).backgroundColor;
      (function f() {
        const t = Math.round(performance.now() - t0);
        const leaveW = [...document.querySelectorAll('.view .post-list li')].map(li => { const m = new DOMMatrix(getComputedStyle(li, '::after').transform); return m.a * li.getBoundingClientRect().width; });
        const ghosts = [...document.querySelectorAll('.morph-ghost')].map(g => { const r = g.getBoundingClientRect(); return { k: g.getAttribute('data-k'), x: r.left, y: r.top, op: +getComputedStyle(g).opacity, col: g.classList.contains('rule') ? getComputedStyle(g).backgroundColor : null }; });
        window.__hv.push({ leaving: !!document.querySelector('.view.is-leaving'), t, hoverW: Math.max(0, ...leaveW), ghosts, lineCol });
        if (t < 1400) requestAnimationFrame(f);
      })();
    });
    await page.mouse.click(px, py); await page.waitForTimeout(1800);
    const fr = await page.evaluate(() => window.__hv); n++;
    const errs = [];
    fr.forEach((f, i) => {
      if (f.leaving && f.hoverW > 1) errs.push(`t=${f.t}ms 悬停线还有 ${f.hoverW.toFixed(0)}px`);
      f.ghosts.forEach(g => {
        if (g.op > .05 && g.x < 8 && g.y < 8) errs.push(`t=${f.t}ms 替身 ${g.k} 在左上角 (${g.x.toFixed(0)},${g.y.toFixed(0)})`);
        if (g.col && g.op > .05 && g.col !== f.lineCol) errs.push(`t=${f.t}ms 线替身颜色 ${g.col} ≠ ${f.lineCol}`);
      });
    });
    if (errs.length) { bad++; console.log(`✗ [${W}px] ${view} ${which}: ${[...new Set(errs)].slice(0, 4).join(' ; ')}`); }
    await ctx.close();
  }
  console.log(`\n${n} 种悬停后点开，${bad} 种有问题`);
  await browser.close(); process.exit(bad ? 1 : 0);
})();
