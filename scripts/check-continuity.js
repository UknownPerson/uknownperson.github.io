// 途中改主意的那一刻画面不能跳：点击前后同一帧里，视图、页脚、飞行字标、标题替身的位置和透明度应当连续
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4000';
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base + '/posts/');
  const arts = await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
  const routes = ['/', '/posts/', arts[0], arts[1]];
  let bad = 0, n = 0;
  const cases = [];
  for (const A of routes) for (const B of routes) for (const C of routes) for (const p of (process.env.POINTS || '0.1,0.4,0.75').split(',').map(Number)) if (A !== B && B !== C) cases.push([A, B, C, p]);
  for (const [A, B, C, p] of require('./lib').pick(cases)) {
    await page.goto(base + '/'); await page.waitForTimeout(1200);
    const go = path => page.evaluate(path => { const a = document.createElement('a'); a.href = path; document.body.appendChild(a); a.click(); a.remove(); }, path);
    for (const r of routes.slice(2).concat([A])) { await go(r); await page.waitForFunction(r => window.__views.plan() && window.__views.plan().to === r || location.pathname === r && !window.__views.busy(), r); await page.waitForFunction(() => !window.__views.busy()); }
    await page.waitForTimeout(1200);
    await go(B); await page.waitForFunction(B => window.__views.plan().to === B, B);
    await page.waitForFunction(p => (window.__views.progress() ?? 1) >= p, p, { polling: 'raf' });
    const d = await page.evaluate(async C => {
      function look() {
        const out = {};
        const R = el => el.getBoundingClientRect();
        document.querySelectorAll('.view').forEach(v => { const o = +getComputedStyle(v).opacity; if (!v.hasAttribute('inert') || v.classList.contains('is-leaving')) out['view ' + v.dataset.path] = [o, o > .02 ? R(v).top : 0]; });
        const f = document.querySelector('.site-footer'); out.footer = [+getComputedStyle(f).opacity, R(f).top];
        document.querySelectorAll('.brand-flyer-group .brand-flyer').forEach((s, i) => { const r = R(s); out['flyer' + i] = [1, r.left, r.top, r.height]; });
        document.querySelectorAll('.dot-flyer').forEach(d => { const r = R(d); out.dotflyer = [1, r.left, r.top, r.width]; });
        // 标题、日期替身：同一个 key 下看得见的替身按透明度加权的位置（替身可能换成另一个，但看起来应该在同一处）
        const g = {};
        document.querySelectorAll('.morph-ghost').forEach(el => {
          const o = +getComputedStyle(el).opacity, r = R(el), k = (el.getAttribute('data-k') || '') + ' ' + el.textContent.trim();
          const q = g[k] = g[k] || [0, 0, 0]; q[0] += o; q[1] += o * r.left; q[2] += o * r.top;
        });
        for (const k in g) if (g[k][0] > .05) out['ghost ' + k] = [Math.min(g[k][0], 1), g[k][1] / g[k][0], g[k][2] / g[k][0]];
        return out;
      }
      const a = look();
      const x = document.createElement('a'); x.href = C; document.body.appendChild(x); x.click(); x.remove();
      for (let i = 0; i < 5; i++) await Promise.resolve();
      const b = look();
      const diffs = [];
      for (const k of Object.keys(a)) {
        if (k.startsWith('ghost') && b[k]) { a[k][0] = b[k][0] = 0; if (Math.abs(a[k][1] - b[k][1]) > 6 || Math.abs(a[k][2] - b[k][2]) > 6) diffs.push(`${k} ${a[k].map(v => v.toFixed(1))} → ${b[k].map(v => v.toFixed(1))}`); continue; }
        if (k.startsWith('ghost')) { diffs.push(k + ' 消失'); continue; }
        if (!b[k]) { if (a[k][0] > .02 && !k.startsWith('flyer') && k !== 'dotflyer') diffs.push(k + ' 消失'); continue; }
        a[k].forEach((v, i) => { if (Math.abs(v - b[k][i]) > (i === 0 ? .03 : 1.5)) diffs.push(`${k}[${i}] ${v.toFixed(2)} → ${b[k][i].toFixed(2)}`); });
      }
      for (const k of Object.keys(b)) if (!a[k] && b[k][0] > .02 && k.startsWith('view')) diffs.push(k + ' 突然出现 ' + b[k][0]);
      if (a.dotflyer && !b.dotflyer) diffs.push('圆点替身消失');
      if (Object.keys(a).some(k => k.startsWith('flyer')) && !Object.keys(b).some(k => k.startsWith('flyer'))) diffs.push('字标替身消失');
      return diffs;
    }, C);
    n++;
    if (d.length) { bad++; console.log(`✗ ${A} → ${B} @${p} → ${C}: ${d.join('; ')}`); }
  }
  console.log(`${n} 次途中改主意，${bad} 次点击那一帧画面跳了`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
