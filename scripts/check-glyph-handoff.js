// 字标替身 → 真字标的交接：用户在“替身换成真首页大字（或顶栏小字标）”那一刻看到的画面变化。
// 方法：切换动画播到终点后全部停住（替身还在、真字标还藏着），截图 F0；放行收尾，落定时替身撤掉的方式（硬切，或压在真字标上淡出）
// 被钩住并按 60Hz 的帧间隔逐帧推进（每帧截图），最后截落定后的真字标。检查相邻两帧之间的最大像素跳变：
// 硬切时这一跳就是整个替身和真字标的差（边缘半透明像素、整像素错位），交接做对了它被摊成很多小步。
// 用法：bash scripts/build-fixture.sh && node scripts/check-glyph-handoff.js [baseUrl] [--tol=N] [--w=宽度] [--dpr=倍率] [--out=目录]
const { chromium } = require('playwright');
const fs = require('fs');
const args = process.argv.slice(2);
const base = args.find(a => /^https?:/.test(a)) || 'http://localhost:4000';
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const TOL = +opt('tol', 24);      // 单像素差（0-255）超过它算“看得出”
const MAXPX = +opt('maxpx', 40);  // 看得出的像素数上限
const MAXMASS = +opt('maxmass', 0.01); // 墨迹总量相对变化上限
const OUT = opt('out', '');
const wArg = opt('w', ''), dArg = opt('dpr', '');
const VIEWPORTS = wArg ? [[+wArg, 844]] : [[1280, 800], [820, 1100], [390, 844]];
const DPRS = dArg ? [+dArg] : [1, 3];
const THEMES = ['light', 'dark'];
const DIRS = opt('dir', 'both') === 'both' ? ['article-home', 'home-article'] : [opt('dir')];
const STEP = +opt('step', 40);     // 相邻两帧之间任一像素允许的最大变化（0-255）
const FRAME = 1000 / 60;

// 钩住“替身撤掉时的交接动画”（只有 opacity 的两帧动画：真字标淡入、替身淡出）：一创建就停住，由脚本按 60Hz 逐帧推进
const INIT = () => {
  window.__hand = []; window.__arm = false;
  const orig = Element.prototype.animate;
  Element.prototype.animate = function (kf, o) {
    const a = orig.apply(this, arguments);
    if (window.__arm && Array.isArray(kf) && kf.length === 2 && kf.every(k => Object.keys(k).length === 1 && 'opacity' in k)) { a.pause(); a.currentTime = 0; window.__hand.push(a); }
    return a;
  };
};

async function diff(page, a, b) {
  return page.evaluate(async ([a, b, tol]) => {
    const load = async s => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const A = await load(a), B = await load(b);
    let max = 0, cnt = 0;
    for (let i = 0; i < A.length; i += 4) { let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(A[i + k] - B[i + k])); if (d > max) max = d; if (d > tol) cnt++; }
    return { max, cnt };
  }, [a, b, TOL]);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  let bad = 0, n = 0;
  for (const dir of DIRS) for (const [W, H] of VIEWPORTS) for (const dpr of DPRS) for (const theme of THEMES) {
    const tag = `[${dir} ${W}px@${dpr}x ${theme}]`;
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, colorScheme: theme });
    const page = await ctx.newPage(), cmp = await ctx.newPage();
    await cmp.goto('about:blank');
    await page.addInitScript(INIT);
    await page.goto(base + '/posts/');
    const art = (await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname)))[0];
    const go = p => page.evaluate(p => { const a = document.createElement('a'); a.href = p; document.body.appendChild(a); a.click(); a.remove(); }, p);
    const idle = () => page.waitForFunction(() => !window.__views.busy(), null, { polling: 50 });
    const to = async p => { await go(p); await page.waitForFunction(q => location.pathname === q, p); await page.waitForTimeout(60); await idle(); await page.waitForTimeout(1500); };
    if (dir === 'article-home') { await to(art); await go('/'); } else { await to('/'); await go(art); }
    await page.waitForFunction(() => window.__views.busy());
    await page.waitForFunction(() => (window.__views.progress() ?? 1) >= .5, null, { polling: 'raf' });
    const has = await page.evaluate(() => {
      window.__arm = true;
      document.getAnimations().forEach(a => { try { a.pause(); a.currentTime = a.effect.getComputedTiming().endTime; } catch (e) {} });
      return !!document.querySelector('.brand-flyer-group');
    });
    if (!has) { console.log(`? ${tag} 没有字标替身`); await ctx.close(); continue; }
    await page.addStyleTag({ content: '.hero-dot, .dot-flyer { visibility: hidden !important }' }); // 只比字母，圆点另算
    await page.waitForTimeout(150);
    const clip = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.brand-flyer')].map(e => e.getBoundingClientRect());
      const l = Math.min(...r.map(x => x.left)), t = Math.min(...r.map(x => x.top)), rr = Math.max(...r.map(x => x.right)), b = Math.max(...r.map(x => x.bottom));
      return { x: Math.max(0, Math.floor(l) - 8), y: Math.max(0, Math.floor(t) - 8), width: Math.ceil(rr - l) + 16, height: Math.ceil(b - t) + 16 };
    });
    clip.width = Math.min(clip.width, W - clip.x); clip.height = Math.min(clip.height, H - clip.y);
    const frames = [(await page.screenshot({ clip })).toString('base64')]; // F0：终点上的替身
    // 放行收尾：落定在 finish 回调里同步发生，交接动画被钩住
    await page.evaluate(() => { window.__hand = []; document.getAnimations().forEach(x => { try { x.finish(); } catch (e) {} }); });
    await page.waitForFunction(() => !window.__views.busy(), null, { polling: 20 });
    const T = await page.evaluate(() => Math.max(0, ...window.__hand.map(a => a.effect.getComputedTiming().endTime)));
    const fading = T > 0;
    if (fading) {
      for (let t = 0; t <= T + FRAME; t += FRAME) {
        await page.evaluate(t => window.__hand.forEach(a => { a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime - 0.001); }), t);
        await page.waitForTimeout(40);
        frames.push((await page.screenshot({ clip })).toString('base64'));
      }
      await page.evaluate(() => window.__hand.forEach(a => a.finish()));
    }
    await page.waitForTimeout(1500);
    frames.push((await page.screenshot({ clip })).toString('base64')); // 落定后的真字标
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/${dir}-${W}-${dpr}x-${theme}-first.png`, Buffer.from(frames[0], 'base64')); fs.writeFileSync(`${OUT}/${dir}-${W}-${dpr}x-${theme}-last.png`, Buffer.from(frames[frames.length - 1], 'base64')); }
    let worst = { max: 0, cnt: 0 }, total = await diff(cmp, frames[0], frames[frames.length - 1]);
    const steps = [];
    for (let i = 1; i < frames.length; i++) { const d = await diff(cmp, frames[i - 1], frames[i]); steps.push(d.max); if (d.max > worst.max) worst = d; }
    if (process.env.DEBUG) console.log('  steps', steps.join(' '));
    n++;
    const fail = worst.max > STEP;
    if (fail) bad++;
    console.log(`${fail ? '✗' : '✓'} ${tag} ${fading ? '淡出交接' : '硬切'}：替身和真字标相差最大 ${total.max}（${total.cnt} 像素），相邻帧最大跳变 ${worst.max}（${worst.cnt} 像素）`);
    await ctx.close();
  }
  console.log(`\n${n} 种情形，${bad} 种在交接那一刻有超过 ${STEP}/255 的单帧跳变`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
