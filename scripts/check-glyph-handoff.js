// 字标替身 → 真字标的交接：用户在“替身换成真首页大字（或顶栏小字标）”那一刻看到的画面变化。
// 交接在飞行后半段完成（site.js views 的 handoff）：真字标淡入、替身淡出，落定时替身正好消失。
// 方法：切换动画播到一半后全部停住，按 60Hz 的帧间隔把所有动画的 currentTime 逐帧推进到终点（每帧截图），最后截落定后的真字标。
// 指标（只看飞行的后 60%，此时字已经飞到差不多）：
//   1. 墨迹总量（每个像素和背景的差之和）相邻两帧的变化不超过 STEP%，并且全程在落定后墨迹量的 [LO, HI] 之间
//      —— 淡入淡出重叠处墨迹会变淡（同时淡出会出现“空档”），或者真字标和替身错开时墨迹变多（重影），都会被量出来
//   2. 终点那一帧和落定后的真字标一致（不再有“停住再换”）
// 用法：bash scripts/build-fixture.sh && node scripts/check-glyph-handoff.js [baseUrl] [--w=宽度] [--dpr=倍率] [--dir=article-home|home-article] [--out=目录]
const { chromium } = require('playwright');
const fs = require('fs');
const args = process.argv.slice(2);
const base = args.find(a => /^https?:/.test(a)) || 'http://localhost:4000';
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const STEP = +opt('step', 3);   // 相邻两帧墨迹总量变化上限（%）
const LO = +opt('lo', 0.97), HI = +opt('hi', 1.03);
const END_TOL = +opt('end', 12); // 终点帧和落定后真字标的最大像素差（0-255）
const OUT = opt('out', '');
const wArg = opt('w', ''), dArg = opt('dpr', '');
const VIEWPORTS = wArg ? [[+wArg, 844]] : [[1280, 800], [820, 1100], [390, 844]];
const DPRS = dArg ? [+dArg] : [1, 3];
const THEMES = opt('theme', 'light,dark').split(',');
const DIRS = opt('dir', 'both') === 'both' ? ['article-home', 'home-article'] : [opt('dir')];
const FRAME = 1000 / 60;
const START = +opt('start', .66); // 和 site.js HAND.inA 一致：重影就是在这之前真字标已经可见造成的

async function metrics(page, shots) {
  return page.evaluate(async shots => {
    const load = async b => { const img = new Image(); img.src = 'data:image/png;base64,' + b; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const D = []; for (const b of shots) D.push(await load(b));
    const bg = [D[0][0], D[0][1], D[0][2]];
    const mass = D.map(d => { let m = 0; for (let i = 0; i < d.length; i += 4) m += Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2])) / 255; return m; });
    const A = D[D.length - 2], B = D[D.length - 1]; let end = 0;
    for (let i = 0; i < A.length; i += 4) for (let k = 0; k < 3; k++) end = Math.max(end, Math.abs(A[i + k] - B[i + k]));
    return { mass, end };
  }, shots);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  let bad = 0, n = 0;
  for (const dir of DIRS) for (const [W, H] of VIEWPORTS) for (const dpr of DPRS) for (const theme of THEMES) {
    const tag = `[${dir} ${W}px@${dpr}x ${theme}]`;
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, colorScheme: theme });
    const page = await ctx.newPage(), cmp = await ctx.newPage();
    await cmp.goto('about:blank');
    await page.goto(base + '/posts/');
    const art = (await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname)))[0];
    const go = p => page.evaluate(p => { const a = document.createElement('a'); a.href = p; document.body.appendChild(a); a.click(); a.remove(); }, p);
    const idle = () => page.waitForFunction(() => !window.__views.busy(), null, { polling: 50 });
    const to = async p => { await go(p); await page.waitForFunction(q => location.pathname === q, p); await page.waitForTimeout(60); await idle(); await page.waitForTimeout(1500); };
    if (dir === 'article-home') { await to(art); await go('/'); } else { await to('/'); await go(art); }
    await page.waitForFunction(() => window.__views.busy());
    await page.waitForFunction(() => (window.__views.progress() ?? 1) >= .5, null, { polling: 'raf' });
    const has = await page.evaluate(() => {
      const anims = document.getAnimations();
      anims.forEach(a => a.pause());
      window.__anims = anims;
      window.__T = Math.max(0, ...anims.map(a => a.effect.getComputedTiming().endTime));
      return !!document.querySelector('.brand-flyer-group');
    });
    if (!has) { console.log(`? ${tag} 没有字标替身`); await ctx.close(); continue; }
    await page.addStyleTag({ content: '.hero-dot, .dot-flyer { visibility: hidden !important }' }); // 只比字母，圆点另算
    const T = await page.evaluate(() => window.__T);
    const seek = t => page.evaluate(t => window.__anims.forEach(a => { a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime); }), t);
    await seek(T);
    const clip = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.brand-flyer')].map(e => e.getBoundingClientRect());
      const l = Math.min(...r.map(x => x.left)), t = Math.min(...r.map(x => x.top)), rr = Math.max(...r.map(x => x.right)), b = Math.max(...r.map(x => x.bottom));
      return { x: Math.max(0, Math.floor(l) - 8), y: Math.max(0, Math.floor(t) - 8), width: Math.ceil(rr - l) + 16, height: Math.ceil(b - t) + 16 };
    });
    clip.width = Math.min(clip.width, W - clip.x); clip.height = Math.min(clip.height, H - clip.y);
    const shots = [], ts = []; let early = 0;
    for (let t = T * .4; t < T - 1; t += FRAME) { await seek(t); await page.waitForTimeout(40); shots.push((await page.screenshot({ clip })).toString('base64')); ts.push(t);
      if (t < T * START - 1) early = Math.max(early, await page.evaluate(() => Math.max(0, ...[document.querySelector('.hero-word'), document.querySelector('.hero-liquid'), document.querySelector('.topbar .brand, .brand')].filter(Boolean).filter(e => getComputedStyle(e).visibility !== 'hidden').map(e => +getComputedStyle(e).opacity)))); }
    await seek(T); await page.waitForTimeout(40);
    shots.push((await page.screenshot({ clip })).toString('base64')); ts.push(T); // 终点帧
    // 放行收尾，落定
    await page.evaluate(() => window.__anims.forEach(a => { try { a.finish(); } catch (e) {} }));
    await idle(); await page.waitForTimeout(1500);
    shots.push((await page.screenshot({ clip })).toString('base64')); // 落定后的真字标
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/${dir}-${W}-${dpr}x-${theme}-end.png`, Buffer.from(shots[shots.length - 2], 'base64')); fs.writeFileSync(`${OUT}/${dir}-${W}-${dpr}x-${theme}-settled.png`, Buffer.from(shots[shots.length - 1], 'base64')); }
    const m = await metrics(cmp, shots);
    const fin = m.mass[m.mass.length - 1];
    let step = 0, lo = 9, hi = 0;
    for (let i = 0; i < m.mass.length - 1; i++) {
      if (ts[i] < T * START) continue; // 交接开始（66%）之前只有替身，不会重影；真字标此时必须是透明的（下面单独量）
      if (i > 0 && ts[i - 1] >= T * START) step = Math.max(step, Math.abs(m.mass[i] - m.mass[i - 1]) / fin * 100);
      lo = Math.min(lo, m.mass[i] / fin); hi = Math.max(hi, m.mass[i] / fin);
    }
    n++;
    const fail = step > STEP || lo < LO || hi > HI || m.end > END_TOL || early > 0.02;
    if (fail) bad++;
    console.log(`${fail ? '✗' : '✓'} ${tag} 相邻帧墨迹量最大变化 ${step.toFixed(2)}%，全程墨迹量 ${(lo * 100).toFixed(1)}%–${(hi * 100).toFixed(1)}%，终点帧和落定后最大像素差 ${m.end}，交接前真字标最大不透明度 ${early.toFixed(2)}`);
    await ctx.close();
  }
  console.log(`\n${n} 种情形，${bad} 种交接有可见问题`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
