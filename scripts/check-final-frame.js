// 动画最后一帧必须和落定后的真页面一模一样：落定（settle）撤掉动画的那一刻，替身（字标字母、圆点、标题/日期/摘要）的位置
// 和真元素的位置之差，就是用户看到的“瞬移”。这里在 settle 取消动画的瞬间抓下替身的几何，落定后量真元素，按元素报告最大偏差。
// 用法：bash scripts/build-fixture.sh && node scripts/check-final-frame.js [baseUrl] [--tol=0.5] [--w=宽度]
// 覆盖：多个视口宽度 × 所有路由对 × 起点滚动位置 × 途中改主意（A→B 播到一半再去 C）
const { chromium } = require('playwright');
const { pick } = require('./lib');
const QUICK = !!process.env.QUICK; // 快速档：只做直接切换（起点不滚动）+ 每对路由一次途中改主意
const args = process.argv.slice(2);
const base = args.find(a => /^https?:/.test(a)) || 'http://localhost:4000';
const TOL = +((args.find(a => a.startsWith('--tol=')) || '--tol=0.5').slice(6));
const wArg = args.find(a => a.startsWith('--w='));
const VIEWPORTS = wArg ? [[+wArg.slice(4), 844]] : [[1280, 800], [820, 1100], [390, 844]];

// 页面里：在 settle 取消动画的那一刻抓替身几何
const INIT = () => {
  window.__snap = null; window.__arm = false;
  const orig = Animation.prototype.cancel;
  function baseline(el) {
    const p = document.createElement('span');
    p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    el.appendChild(p); const y = p.getBoundingClientRect().top; p.remove(); return y;
  }
  Animation.prototype.cancel = function () {
    if (window.__arm && window.__views && window.__views.progress() === null && !window.__snap) {
      const s = { flyer: [], dot: null, ghosts: [] };
      document.querySelectorAll('.brand-flyer-group .brand-flyer').forEach(sp => { const r = sp.getBoundingClientRect(); s.flyer.push({ ch: sp.textContent, left: r.left, base: baseline(sp) }); });
      const d = document.querySelector('.dot-flyer'); if (d) { const r = d.getBoundingClientRect(); s.dot = { left: r.left, top: r.top, w: r.width, h: r.height }; }
      document.querySelectorAll('.morph-ghost').forEach(g => {
        const o = +getComputedStyle(g).opacity; if (o < .5) return;
        const r = g.getBoundingClientRect(); s.ghosts.push({ text: g.textContent.replace(/\s+/g, ' ').trim(), left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, cls: g.className });
      });
      window.__snap = s;
    }
    return orig.apply(this, arguments);
  };
};

// 落定后：量真元素
const REAL = () => {
  const out = { flyer: [], dot: null, texts: [] };
  const R = e => e.getBoundingClientRect();
  function baseline(el) {
    const p = document.createElement('span');
    p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    el.appendChild(p); const y = p.getBoundingClientRect().top; p.remove(); return y;
  }
  const cur = [...document.querySelectorAll('.view')].find(v => !v.hasAttribute('inert'));
  const hero = cur && cur.querySelectorAll('.hero-letter');
  if (hero && hero.length) {
    hero.forEach(l => out.flyer.push({ ch: l.textContent, left: R(l).left, base: baseline(l) }));
    const d = cur.querySelector('.hero-dot'); if (d) { const r = R(d); out.dot = { left: r.left, top: r.top, w: r.width, h: r.height }; }
  } else {
    const wm = document.querySelector('.wordmark, .brand, .site-header .brand, header a[href="/"]');
    const node = wm && [...wm.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim())[0];
    if (node) {
      const t = node.textContent, rg = document.createRange(), b = baseline(wm);
      for (let i = t.search(/\S/); i < t.length && /\S/.test(t[i]); i++) { rg.setStart(node, i); rg.setEnd(node, i + 1); out.flyer.push({ ch: t[i], left: rg.getBoundingClientRect().left, base: b }); }
    }
  }
  const sel = '.article-header h1, .article-meta time, .article-meta .read-min, .post-row .read-min, .article-lead, .post-row .post-title, .post-row time, .post-row .post-desc, .section-head .label, .year-group .label';
  cur && cur.querySelectorAll(sel).forEach(e => { const r = R(e); if (r.width) out.texts.push({ text: e.textContent.replace(/\s+/g, ' ').replace(/→/g, '').trim(), left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }); });
  return out;
};

function compare(snap, real) {
  const dev = {};
  const put = (k, v) => { dev[k] = Math.max(dev[k] || 0, v); };
  snap.flyer.forEach((f, i) => { const r = real.flyer[i]; if (!r || r.ch !== f.ch) return; put(`字母${f.ch} 横向`, Math.abs(f.left - r.left)); put(`字母${f.ch} 基线`, Math.abs(f.base - r.base)); });
  if (snap.dot && real.dot) {
    put('圆点 横向', Math.abs((snap.dot.left + snap.dot.w / 2) - (real.dot.left + real.dot.w / 2)));
    put('圆点 底边', Math.abs((snap.dot.top + snap.dot.h) - (real.dot.top + real.dot.h)));
    put('圆点 大小', Math.abs(snap.dot.w - real.dot.w));
  }
  snap.ghosts.forEach(g => {
    const kind = /^\d{2,4}\.\d\d/.test(g.text) ? '日期' : null;
    // 同样的文字可能有好几处（几篇文章都是“· 4 分钟”）：取离替身最近的那个
    let r = real.texts.filter(t => t.text === g.text).sort((a, b) => Math.hypot(a.left - g.left, a.top - g.top) - Math.hypot(b.left - g.left, b.top - g.top))[0];
    if (!r && kind) r = real.texts.filter(t => /^\d{2,4}\.\d\d/.test(t.text) && g.text.endsWith(t.text))[0];
    if (!r) return; // 淡出的替身，没有对应的真元素
    const name = kind || (g.text.length > 12 ? g.text.slice(0, 8) + '…' : g.text);
    if (!kind) put(`${name} 左`, Math.abs(g.left - r.left)); // 日期替身是带年份的长串，落地时年份被裁掉，只比上沿
    put(`${name} 上`, Math.abs(g.top - r.top));
    if (!kind) { put(`${name} 宽`, Math.abs(g.w - r.w)); put(`${name} 高`, Math.abs(g.h - r.h)); }
  });
  return dev;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  const worst = {}; let bad = 0, n = 0;
  for (const [W, H] of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.addInitScript(INIT);
    await page.goto(base + '/posts/');
    const arts = await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
    const routes = ['/', '/posts/', arts[0], arts[1]];
    const go = path => page.evaluate(path => { const a = document.createElement('a'); a.href = path; document.body.appendChild(a); a.click(); a.remove(); }, path);
    const idle = () => page.waitForFunction(() => !window.__views.busy(), null, { polling: 50 });
    async function to(path) { await go(path); await page.waitForFunction(p => location.pathname === p, path); await page.waitForTimeout(60); await idle(); await page.waitForTimeout(700); }
    async function runCase(label, setup, act) {
      await page.goto(base + '/'); await page.waitForTimeout(1300);
      await setup();
      await page.evaluate(() => { window.__snap = null; window.__arm = true; });
      await act();
      await idle();
      await page.waitForTimeout(900); // 圆点落地、页面静止
      const snap = await page.evaluate(() => { window.__arm = false; return window.__snap; });
      n++;
      if (!snap) return;
      const dev = compare(snap, await page.evaluate(REAL));
      const over = Object.entries(dev).filter(([, v]) => v > TOL);
      for (const [k, v] of Object.entries(dev)) { const key = `${W}px ${k}`; worst[key] = Math.max(worst[key] || 0, v); }
      if (over.length) { bad++; console.log(`✗ [${W}px] ${label}: ${over.map(([k, v]) => `${k} ${v.toFixed(1)}px`).join('; ')}`); }
    }
    const cases = [];
    for (const A of routes) for (const B of routes) {
      if (A === B) continue;
      for (const sc of (QUICK ? [0] : [0, 240])) cases.push(['direct', A, B, sc]);
      const Cs = routes.filter(C => C !== B);
      for (const C of (QUICK ? [Cs[(routes.indexOf(A) + routes.indexOf(B)) % Cs.length]] : Cs)) cases.push(['mid', A, B, C]);
    }
    for (const [kind, A, B, X] of pick(cases)) {
      if (kind === 'direct') await runCase(`${A} → ${B} 起点滚动 ${X}`, async () => { if (A !== '/') await to(A); await page.evaluate(s => scrollTo(0, s), X); await page.waitForTimeout(150); }, async () => { await go(B); });
      else await runCase(`${A} → ${B} 播到一半 → ${X}`, async () => { if (A !== '/') await to(A); },
        async () => { await go(B); await page.waitForFunction(() => (window.__views.progress() ?? 1) >= .45, null, { polling: 'raf' }); await go(X); });
    }
    await page.close();
  }
  console.log(`\n${n} 种切换，${bad} 种最后一帧和真页面偏差超过 ${TOL}px。各元素最大偏差：`);
  Object.entries(worst).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${v.toFixed(2).padStart(6)}px  ${k}`));
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
