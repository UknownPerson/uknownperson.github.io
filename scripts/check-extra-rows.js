// 首页 ⇄ 文章列表：没有共享元素飞行的条目的转场。判定按“任一页的视口内可见”算，只有两页都可见的才飞：
//   目标页视口内可见、但源页视口外（首页最近 6 篇之内却在首页视口外 / 不在首页的条目）→ 在目标页里各自淡入上移。
// 检查：1) 这类行在转场过程中透明度或位移有变化；2) 转场结束后可见（不透明度 1、没有残留动画）；3) 途中不出现在左上角；
// 4) 两页都可见的行（共享飞行）不再被额外升起。覆盖 1280x1500、390x1800、390x844 × 首页→列表、列表→首页。
// 用法：bash scripts/build-fixture.sh && node scripts/check-extra-rows.js [baseUrl]
const { chromium } = require('playwright');
const base = process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch(); let bad = 0, n = 0;
  for (const [W, H] of [[1280, 1500], [390, 1800], [390, 844]]) for (const [A, B] of [['/', '/posts/'], ['/posts/', '/'], ['/', '/posts/']]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } }); const page = await ctx.newPage();
    await page.goto(base + A); await page.waitForTimeout(1500);
    await page.evaluate(B => {
      const vis = () => document.querySelector('.view:not([inert])');
      const on = r => r.width > 0 && r.bottom > 70 && r.top < innerHeight - 2;
      const rowsOf = v => [...v.querySelectorAll('.post-row')].map(a => ({ p: a.pathname, on: on(a.closest('li').getBoundingClientRect()) }));
      window.__src = new Set(rowsOf(vis()).filter(r => r.on).map(r => r.p));
      window.__tr = {}; window.__corner = []; const t0 = performance.now();
      const target = () => document.querySelector('.view[data-path="' + B + '"]');
      (function f() { const t = performance.now() - t0, v = target();
        [...v.querySelectorAll('li')].forEach(li => { const a = li.querySelector('.post-row'); if (!a) return; const c = getComputedStyle(li), m = new DOMMatrix(c.transform), r = li.getBoundingClientRect();
          const o = window.__tr[a.pathname] = window.__tr[a.pathname] || { minOp: 1, maxDy: 0 };
          if (li.getAnimations().length) { o.minOp = Math.min(o.minOp, +c.opacity); o.maxDy = Math.max(o.maxDy, Math.abs(m.f)); }
          if (+c.opacity > .05 && r.left < 8 && r.top < 8 && r.width) window.__corner.push(a.pathname); });
        if (t < 2200) requestAnimationFrame(f); })();
      const a = document.createElement('a'); a.href = B; document.body.appendChild(a); a.click();
    }, B);
    await page.waitForTimeout(2600); n++;
    const out = await page.evaluate(B => {
      const v = document.querySelector('.view[data-path="' + B + '"]'), on = r => r.width > 0 && r.bottom > 70 && r.top < innerHeight - 2;
      return { corner: window.__corner, rows: [...v.querySelectorAll('.post-row')].map(a => { const li = a.closest('li'); return { p: a.pathname, on: on(li.getBoundingClientRect()), op: +getComputedStyle(li).opacity, anim: li.getAnimations().length, src: window.__src.has(a.pathname), ...window.__tr[a.pathname] }; }) };
    }, B);
    const errs = []; let need = 0;
    out.rows.forEach((r, i) => {
      if (r.on && r.op !== 1) errs.push(`行${i} 落定后不透明度 ${r.op}`);
      if (r.anim) errs.push(`行${i} 落定后还有动画`);
      if (r.on && !r.src) { need++; if (!(r.minOp < 1 || r.maxDy > 0)) errs.push(`行${i} 目标页可见、源页视口外，转场中却没有动`); }
      if (r.on && r.src && (r.minOp < 1 || r.maxDy > 0)) errs.push(`行${i} 两页都可见（飞行），不该再额外升起`);
    });
    if (out.corner.length) errs.push('行出现在左上角');
    if (errs.length) { bad++; console.log(`✗ [${W}x${H}] ${A} → ${B} (需要动的行 ${need}): ${[...new Set(errs)].slice(0, 4).join(' ; ')}`); }
    await ctx.close();
  }
  console.log(`\n${n} 种切换，${bad} 种有问题`); await browser.close(); process.exit(bad ? 1 : 0);
})();
