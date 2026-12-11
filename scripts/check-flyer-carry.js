// 回归检查：字标替身飞到一半被打断（连续快速切换）时，新替身必须从“此刻画面上的样子”接着飞：
// 点击前后各字母的可见字号、位置、可见宽度（宽度乘上缩放）不能跳。
// 曾经的 bug：flyerBox 没乘 transform 的缩放，新替身按大字号、错误的裁宽起步，iPhone 上表现为 ukn 字母被裁、k 压进 n、圆点位置不对。
// 用法：bash scripts/build-fixture.sh 后  node scripts/check-flyer-carry.js [base]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4000';
const WIDTHS = (process.env.WIDTHS || '390,820,1280').split(',').map(Number);
const POINTS = (process.env.POINTS || '0.2,0.4,0.6,0.8').split(',').map(Number);

const sample = () => [...document.querySelectorAll('.brand-flyer')].map(s => {
  const c = getComputedStyle(s), m = new DOMMatrix(c.transform), k = m.a;
  return { ch: s.textContent, f: parseFloat(c.fontSize) * k, x: m.e, y: m.f, right: m.e + (parseFloat(c.width) + (s.querySelector('.brand-flyer-cut') ? new DOMMatrix(getComputedStyle(s.querySelector('.brand-flyer-cut')).transform).e : 0)) * k };
});
async function go(page, path) { await page.evaluate(p => { const a = document.createElement('a'); a.href = p; document.body.appendChild(a); a.click(); a.remove(); }, path); }

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  let bad = 0, n = 0;
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 } });
    const page = await ctx.newPage();
    const arts = await (async () => { await page.goto(base + '/posts/'); return page.$$eval('.view[data-view="posts"] .post-row', as => as.map(a => a.pathname)); })();
    for (const [A, B] of [['/', '/posts/'], ['/posts/', '/'], ['/', arts[0]]]) {
      for (const p of POINTS) {
        await page.goto(base + A); await page.waitForTimeout(1400);
        if (A !== '/' && A !== '/posts/') { /* 文章页：直接打开的是独立文档，页内切换从缓存的视图开始 */ }
        await go(page, B);
        await page.waitForFunction(p => { const v = window.__views.progress(); return v !== null && v >= p; }, p, { polling: 'raf', timeout: 8000 });
        const before = await page.evaluate(sample);
        if (!before.length) continue; // 这一程没有字标在飞
        // 在同一帧里再点一次（回到起点）：马上量新替身的第一帧
        // 同一个任务里点击，等两帧再量新替身（它从 before 的样子起步，两帧内只会沿路径挪动一点点）
        const after = await page.evaluate(path => {
          const a = document.createElement('a'); a.href = path; document.body.appendChild(a); a.click(); a.remove();
          return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r([...document.querySelectorAll('.brand-flyer')].map(s => {
            const c = getComputedStyle(s), m = new DOMMatrix(c.transform), k = m.a;
            return { ch: s.textContent, f: parseFloat(c.fontSize) * k, x: m.e, y: m.f, right: m.e + (parseFloat(c.width) + (s.querySelector('.brand-flyer-cut') ? new DOMMatrix(getComputedStyle(s.querySelector('.brand-flyer-cut')).transform).e : 0)) * k };
          })))));
        }, A);
        n++;
        const out = [];
        // 打断后新替身可能是 3 个字母（同样的字），逐个比较
        before.forEach((b, i) => {
          const a = after[i]; if (!a) { out.push(b.ch + ' 没了'); return; }
          // bug 的偏差：字号跳到另一头的大小（±70% 以上）、可见宽度错几十个 px；正常两帧的位移不到 20%
          if (Math.abs(a.f - b.f) > .4 * b.f + 4) out.push(`${b.ch} 字号 ${b.f.toFixed(0)} → ${a.f.toFixed(0)}`);
          if (Math.abs(a.right - b.right) > .45 * b.f + 4) out.push(`${b.ch} 右缘 ${b.right.toFixed(0)} → ${a.right.toFixed(0)}`);
        });
        if (out.length) { bad++; console.log(`✗ w=${w} ${A} → ${B} → ${A} @${p}: ${out.join('; ')}`); }
      }
    }
    await ctx.close();
  }
  console.log(`${n} 个打断点：${bad} 处字标替身在打断那一帧跳变`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
