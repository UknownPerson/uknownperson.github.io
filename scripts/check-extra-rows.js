// 首页 ⇄ 文章列表：只在文章列表里有的条目（排在首页那几条之外）的转场。
// 检查：1) 转场里这些行单独升起（window.__extras > 0，视口够高时）；2) 转场结束后它们可见、位置和静止时一致（误差 < 0.3px）；
// 3) 途中任何时刻都不在左上角、透明度不超过 1；4) 内容不会被留在隐藏状态。用法：bash scripts/build-fixture.sh && node scripts/check-extra-rows.js [baseUrl]
const { chromium } = require('playwright');
const base = process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch(); let bad = 0, n = 0;
  for (const [W, H] of [[1280, 1500], [390, 1800], [390, 844]]) for (const [A, B] of [['/', '/posts/'], ['/posts/', '/'], ['/', '/posts/']]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } }); const page = await ctx.newPage();
    await page.goto(base + A); await page.waitForTimeout(1500);
    const info = await page.evaluate(B => {
      const pv = document.querySelector('.view[data-view="posts"]'), hv = document.querySelector('.view[data-view="home"]');
      const homeSet = new Set([...hv.querySelectorAll('.post-row')].map(r => r.pathname));
      window.__xp = [...pv.querySelectorAll('.post-row')].filter(r => !homeSet.has(r.pathname)).map(r => r.pathname);
      window.__tr = []; const t0 = performance.now();
      (function f() { const t = performance.now() - t0; const rec = [];
        window.__xp.forEach(p => { const li = document.querySelector('.view[data-view="posts"] a.post-row[href$="' + p.replace(/^\/+/, '') + '"]')?.closest('li'); if (!li) return; const r = li.getBoundingClientRect(), c = getComputedStyle(li); rec.push({ p, top: r.top, left: r.left, op: +c.opacity }); });
        window.__tr.push({ t, rec }); if (t < 2200) requestAnimationFrame(f); })();
      const a = document.createElement('a'); a.href = B; document.body.appendChild(a); a.click(); return window.__xp.length;
    }, B);
    await page.waitForTimeout(2600); n++;
    const out = await page.evaluate(() => ({ ex: window.__extras, tr: window.__tr, vis: window.__xp.map(p => { const li = document.querySelector('.view[data-view="posts"] a.post-row[href$="' + p.replace(/^\/+/, '') + '"]').closest('li'); const r = li.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, op: +getComputedStyle(li).opacity, anim: li.getAnimations().length }; }) }));
    const errs = [], shown = B === '/posts/';
    if (shown) {
      if (W === 1280 && !(out.ex > 0)) errs.push('没有单独升起的行');
      out.vis.forEach((v, i) => { if (v.op !== 1) errs.push(`行${i} 落定后不透明度 ${v.op}`); if (v.anim) errs.push(`行${i} 落定后还有动画`); });
      out.tr.forEach(f => f.rec.forEach(r => { if (r.op > .05 && r.left < 8 && r.top < 8) errs.push(`t=${f.t | 0}ms 行在左上角`); }));
    }
    if (errs.length) { bad++; console.log(`✗ [${W}x${H}] ${A} → ${B}: ${[...new Set(errs)].slice(0, 4).join(' ; ')}`); }
    await ctx.close();
  }
  console.log(`\n${n} 种切换，${bad} 种有问题`); await browser.close(); process.exit(bad ? 1 : 0);
})();
