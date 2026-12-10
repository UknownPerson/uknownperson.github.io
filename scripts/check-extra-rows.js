// 首页 ⇄ 文章列表：两页都有的文章，只要目标页视口内可见、源页里的那份在视口内或视口上、下沿外一屏内（含源页已滚动），就从真实位置飞过来（共享元素飞行）；
//   源页里没有、或远在一屏之外的 → 在目标页里各自淡入上移。
// 检查：1) 这类行在转场过程中透明度或位移有变化；2) 转场结束后可见（不透明度 1、没有残留动画）；3) 途中不出现在左上角；
// 4) 两页都可见的行（共享飞行）不再被额外升起。覆盖 1280x1500、390x1800、390x844 × 首页→列表、列表→首页。
// 用法：bash scripts/build-fixture.sh && node scripts/check-extra-rows.js [baseUrl]
const { chromium } = require('playwright');
const base = process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch(); let bad = 0, n = 0;
  for (const [W, H] of [[1280, 1500], [390, 1800], [390, 844]]) for (const [A, B, SC] of [['/', '/posts/', 0], ['/posts/', '/', 0], ['/', '/posts/', 700], ['/posts/', '/', 700]]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } }); const page = await ctx.newPage();
    await page.goto(base + A); await page.waitForTimeout(1500);
    await page.evaluate(y => scrollTo(0, y), SC); await page.waitForTimeout(400);
    await page.evaluate(B => {
      const vis = () => document.querySelector('.view:not([inert])');
      const on = r => r.width > 0 && r.bottom > 70 && r.top < innerHeight - 2;
      const rowsOf = v => [...v.querySelectorAll('.post-row')].map(a => ({ p: a.pathname, on: on(a.querySelector('.post-title').getBoundingClientRect()) }));
      window.__src = new Set(rowsOf(vis()).filter(r => r.on).map(r => r.p));
      window.__near = new Set([...vis().querySelectorAll('.post-row')].filter(a => { const r = a.querySelector('.post-title').getBoundingClientRect(); return r.width > 0 && r.bottom > 70 - innerHeight && r.top < innerHeight * 2 - 40; }).map(a => a.pathname));
      window.__tr = {}; window.__clipBad = []; window.__clipVals = []; window.__clipSeen = 0; window.__flown = new Set(); window.__corner = []; const t0 = performance.now();
      const target = () => document.querySelector('.view[data-path="' + B + '"]');
      (function f() { const t = performance.now() - t0, v = target();
        const ce = document.querySelector('.morph-clip'), tl = document.querySelector('.morph-ghost[data-k="toprule"]');
        if (ce && tl) { const m = /inset\(([-\d.]+)px/.exec(getComputedStyle(ce).clipPath || ''), bot = tl.getBoundingClientRect().bottom;
          if (m) window.__clipVals.push(+m[1]);
          if (m) window.__clipSeen++; }
        document.querySelectorAll('.morph-ghost[data-k$="|title"]').forEach(g => window.__flown.add(g.dataset.k.split('|')[0]));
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
      const fin = document.querySelector('.view[data-path="' + B + '"] .post-list').previousElementSibling.getBoundingClientRect().bottom;
      return { fin, clipVals: window.__clipVals, corner: window.__corner, clipBad: window.__clipBad, clipSeen: window.__clipSeen, left: document.querySelectorAll('.morph-clip').length, rows: [...v.querySelectorAll('.post-row')].map(a => { const li = a.closest('li'); return { p: a.pathname, on: on(a.querySelector('.post-title').getBoundingClientRect()), op: +getComputedStyle(li).opacity, anim: li.getAnimations().length, src: window.__src.has(a.pathname), near: window.__near.has(a.pathname), flown: window.__flown.has(a.pathname), ...window.__tr[a.pathname] }; }) };
    }, B);
    const errs = []; let need = 0;
    out.rows.forEach((r, i) => {
      if (r.on && r.op !== 1) errs.push(`行${i} 落定后不透明度 ${r.op}`);
      if (r.anim) errs.push(`行${i} 落定后还有动画`);
      const rose = r.minOp < 1 || r.maxDy > 0;
      if (r.on && r.near) { need++; if (!r.flown) errs.push(`行${i} 源页里在视口内/下一屏内，应该飞行却没飞`); if (rose) errs.push(`行${i} 已经飞行，不该再额外升起`); }
      else if (r.on) { need++; if (!rose && !r.flown) errs.push(`行${i} 目标页可见、源页里没有近处的那份，转场中却没有动`); }
    });
    if (out.corner.length) errs.push('行出现在左上角');
    { const cv = out.clipVals, mid = cv[Math.floor(cv.length * .5)]; if (cv.length && Math.abs(mid - out.fin) > 1.5) errs.push(`转场过半时裁切线 ${mid.toFixed(1)} 还没到第一根线最终下沿 ${out.fin.toFixed(1)}`); }
    if (out.left) errs.push('落定后裁切容器还在');
    if (SC > 0 && out.clipSeen === 0) errs.push('源页已滚动，转场中却没有按第一根线裁切');
    if (errs.length) { bad++; console.log(`✗ [${W}x${H}] ${A} → ${B} 滚动${SC} (需要动的行 ${need}): ${[...new Set(errs)].slice(0, 4).join(' ; ')}`); }
    await ctx.close();
  }
  console.log(`\n${n} 种切换，${bad} 种有问题`); await browser.close(); process.exit(bad ? 1 : 0);
})();
