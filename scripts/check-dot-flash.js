// 回归检查：页内切换（首页 ⇄ 文章列表 / 文章）的每一帧，圆点替身 .dot-flyer 都必须在动画里，
// 不能出现在替身组的原点（左上角）。曾经的 bug：落定时圆点的动画被撤掉，而字标替身组还要留 240ms 做交接淡出，
// 圆点这时回到 left:0; top:0，在屏幕左上角闪一下（iPhone 上是一个半截的橙色圆）。
// 用法：bash scripts/build-fixture.sh 后  node scripts/check-dot-flash.js [base]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4000';
const WIDTHS = (process.env.WIDTHS || '390,820,1280').split(',').map(Number);

// 每个 rAF 记录：.dot-flyer 是否在、有没有动画、是否可见、贴在视口左缘（中心离左边不到半个圆点宽 + 一点余量）
const WATCH = () => {
  window.__bad = []; window.__frames = 0; window.__sawDot = false;
  let stop = false; window.__stopWatch = () => { stop = true; };
  (function tick() {
    window.__frames++;
    document.querySelectorAll('.dot-flyer').forEach(d => {
      window.__sawDot = true;
      const cs = getComputedStyle(d), r = d.getBoundingClientRect();
      const g = d.closest('.brand-flyer-group'), go = g ? +getComputedStyle(g).opacity : 1;
      const visible = go > .02 && +cs.opacity > .02 && r.width > 1;
      const anims = d.getAnimations().length;
      const atOrigin = g && Math.abs(r.left - g.getBoundingClientRect().left) < 1 && Math.abs(r.bottom - g.getBoundingClientRect().top) < r.height + 1 && cs.transform === 'none';
      if (visible && (!anims || atOrigin)) window.__bad.push({ f: window.__frames, anims, atOrigin, left: r.left, top: r.top, w: r.width, go });
    });
    if (!stop) requestAnimationFrame(tick);
  })();
};
async function go(page, path) { await page.evaluate(p => { const a = document.createElement('a'); a.href = p; document.body.appendChild(a); a.click(); a.remove(); }, path); }

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  let bad = 0, runs = 0;
  for (const w of WIDTHS) {
    for (const dpr of (process.env.DPRS || '1,3').split(',').map(Number)) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      await page.goto(base + '/posts/');
      const arts = await page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname));
      for (const [A, B] of [['/', '/posts/'], ['/posts/', '/'], ['/', arts[0]]]) {
        await page.goto(base + A); await page.waitForTimeout(1500);
        await page.evaluate(WATCH);
        await go(page, B);
        await page.waitForTimeout(1200); // 切换 + 交接都播完
        const r = await page.evaluate(() => { window.__stopWatch(); return { bad: window.__bad, frames: window.__frames, saw: window.__sawDot }; });
        runs++;
        const flies = (A === '/' || B === '/');
        if (r.bad.length || (flies && !r.saw && A === '/' && B === '/posts/')) {
          bad++;
          console.log(`FAIL ${w}@${dpr}x ${A} -> ${B}: ${r.bad.length} bad frames, sawDot=${r.saw}`, JSON.stringify(r.bad.slice(0, 2)));
        }
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(bad ? `check-dot-flash: ${bad}/${runs} FAILED` : `check-dot-flash: ok (${runs} runs)`);
  process.exit(bad ? 1 : 0);
})();
