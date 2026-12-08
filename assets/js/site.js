/*
 * 全站交互脚本。由 <head> 里的 defer 引入，页面解析完后执行。
 *
 *   theme   明暗切换（墨滴动画，可中途倒回）
 *   header  顶栏滚动状态、回到顶部
 *   prose   文章正文：标题锚点、代码复制
 *   progress 阅读进度条
 *   reveal  进场与滚动浮现
 *   fresh   发现页面是旧版本（浏览器缓存）时自动刷新
 */
(function () {
  'use strict';

  window.__site = true; // 告诉 <head> 里的保底计时器：脚本已运行
  var root = document.documentElement;
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 某个模块出错时不影响其他模块，并撤掉进场隐藏，保证内容可见 */
  function run(name, fn) {
    try { fn(); } catch (error) {
      root.classList.remove('motion');
      if (window.console) console.error('[site] ' + name + ' 出错', error);
    }
  }

  function nextFrame(fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); }

  /* ============================== 明暗切换 ============================== */
  run('theme', function () {
    var KEY = 'theme';
    var button = document.getElementById('theme-toggle');
    if (!button) return;

    /*
     * 切换动画（样式与原理见 _includes/css/transitions.css）：
     *   最上层放一份浅色的页面副本，裁成墨滴形状；墨滴长满全屏 = 浅色，缩没 = 深色。
     *   动画进行中再点：墨滴原路倒回。动画在哪一头停下，就切成哪个主题。
     */
    var fx = null; // { overlay, animation, growing, direction }

    function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
    function save(theme) { try { localStorage.setItem(KEY, theme); } catch (e) {} }
    function systemTheme() { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
    function current() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
    function opposite(theme) { return theme === 'dark' ? 'light' : 'dark'; }

    function apply(theme, persist) {
      root.setAttribute('data-theme', theme);
      if (!fx) button.setAttribute('data-mode', theme); // 动画中图标已经提前切好
      button.setAttribute('aria-label', '切换到' + (theme === 'dark' ? '浅色' : '深色') + '模式');
      if (!fx) syncBrowserBar(); // 动画进行中先不改，等画面切完再改，否则浏览器顶栏会先跳色
      if (persist) save(theme);
    }

    /* 浏览器顶栏（iPhone 的状态栏、地址栏）颜色跟随页面背景；颜色只在 CSS 里定义一次 */
    function syncBrowserBar() {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
    }

    /* 切换时暂停页面上的颜色渐变，切完的下一帧恢复 */
    function withoutTransitions(fn) {
      root.classList.add('theme-switching');
      fn();
      nextFrame(function () { if (!fx) root.classList.remove('theme-switching'); });
    }

    var canAnimate = !reduceMotion && window.CSS && CSS.registerProperty &&
      (CSS.supports('mask-image', 'linear-gradient(#000, #000)') || CSS.supports('-webkit-mask-image', 'linear-gradient(#000, #000)'));

    /*
     * 复制当前页面，套上浅色主题，放进动画层。
     * 所有位置都用 getBoundingClientRect 量、并减去动画层自己的位置：
     * 页面缩放时按钮坐标、窗口尺寸、滚动距离可能不在同一个坐标系里，同一个接口量出来再相减就一定对得上。
     */
    function makeOverlay(growing) {
      var overlay = document.createElement('div');
      overlay.className = 'theme-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      overlay.inert = true;
      document.body.appendChild(overlay); // 先放进去才能量；还没加动画类，遮罩是空的，看不见

      // 页面整体缩放时，量出来的是缩放后的像素，写进 CSS 又会被放大一次：先除以实际缩放倍数
      var o = overlay.getBoundingClientRect();
      var zoom = overlay.offsetWidth ? o.width / overlay.offsetWidth : 1;
      function px(v) { return v / zoom + 'px'; }

      var b = button.getBoundingClientRect();
      var x = b.left + b.width / 2 - o.left;
      var y = b.top + b.height / 2 - o.top;
      overlay.style.setProperty('--tx', px(x));
      overlay.style.setProperty('--ty', px(y));
      overlay.style.setProperty('--tr', px(Math.ceil(Math.hypot(Math.max(x, o.width - x), Math.max(y, o.height - y)))));

      var body = document.body.getBoundingClientRect();
      var page = document.createElement('div');
      page.className = 'theme-overlay-page ' + document.body.className;
      page.setAttribute('data-theme', 'light');
      page.style.width = px(body.width);
      page.style.left = px(body.left - o.left);
      page.style.top = px(body.top - o.top);
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (el === overlay || el.tagName === 'SCRIPT' || el.classList.contains('theme-dock')) return;
        page.appendChild(el.cloneNode(true));
      });
      page.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });

      // 顶栏是吸顶的：副本里把它挪到真实顶栏此刻所在的位置
      var realHeader = document.querySelector('.site-header');
      var header = page.querySelector('.site-header');
      if (realHeader && header) {
        header.style.position = 'relative';
        header.style.top = px(realHeader.getBoundingClientRect().top - body.top); // 顶栏在文档流里就在 body 最顶端
      }
      // 阅读进度条靠滚动驱动的动画显示，副本里动画停了，按当前滚动比例直接画出来
      var progress = page.querySelector('.read-progress');
      if (progress) {
        var max = root.scrollHeight - innerHeight;
        progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(scrollY / max, 1) : 0) + ')';
      }

      overlay.appendChild(page);
      overlay.classList.add(growing ? 'is-growing' : 'is-shrinking'); // 量好了再开始动画
      return overlay;
    }

    function start() {
      var to = opposite(current());
      if (!canAnimate) { withoutTransitions(function () { apply(to, true); }); return; }

      var growing = to === 'light';
      root.classList.add('theme-switching');
      var overlay = makeOverlay(growing);
      var animation = overlay.getAnimations()[0];
      if (!animation) { overlay.remove(); withoutTransitions(function () { apply(to, true); }); return; }

      var state = fx = { overlay: overlay, animation: animation, growing: growing, direction: 1 };
      button.setAttribute('data-mode', to); // 图标在点击瞬间就切到目标主题，作为按下的反馈
      followInk(state);
      if (!growing) apply('dark', true); // 浅 → 深：真实页面先切成深色，墨滴从上面收走

      animation.addEventListener('finish', function () {
        if (fx !== state || animation.playState !== 'finished') return; // 刚好在结束时又点了一下，动画已经倒回去了
        // 墨滴最后是满的就是浅色，缩没了就是深色
        var full = state.growing === (state.direction > 0);
        fx = null;
        apply(full ? 'light' : 'dark', true);
        button.setAttribute('data-mode', full ? 'light' : 'dark');
        stopFollowing(); // 动画结束，按钮重新跟随页面（此刻颜色已与页面一致）
        overlay.remove();
        nextFrame(function () { if (!fx) root.classList.remove('theme-switching'); });
      });
    }

    /*
     * 按钮配色跟着墨滴走：每帧读墨滴当前半径，算出墨滴在按钮中心的覆盖程度。
     * 按钮就在墨滴圆心，主圆遮罩从 (r - 羽化宽度) 处的不透明线性过渡到 r 处的透明，
     * 圆心处的覆盖程度就是 r / 羽化宽度（羽化宽度 = 0.2r + 28px），夹在 0~1 之间。
     */
    function followInk(state) {
      button.classList.add('is-following');
      function frame() {
        if (fx !== state) return;
        var r = parseFloat(getComputedStyle(state.overlay).getPropertyValue('--r')) || 0;
        var cover = Math.max(0, Math.min(1, r / (0.2 * r + 28)));
        button.style.setProperty('--cover', cover.toFixed(3));
        requestAnimationFrame(frame);
      }
      frame();
    }

    function stopFollowing() {
      button.classList.remove('is-following');
      button.style.removeProperty('--cover');
    }

    function toggle() {
      if (!fx) { start(); return; }
      // 动画进行中：原路倒回。不用 reverse()，动画停在起点时它会先跳到终点再倒放
      fx.direction = -fx.direction;
      fx.animation.updatePlaybackRate(fx.direction);
      var target = fx.growing === (fx.direction > 0) ? 'light' : 'dark'; // 倒回后会停在哪个主题
      button.setAttribute('data-mode', target);
    }

    button.addEventListener('click', toggle);

    /* 没手动选过主题时跟随系统；后退回到缓存页面或别的标签页改过主题时同步 */
    function sync() {
      if (fx) return;
      var theme = saved();
      if (theme !== 'light' && theme !== 'dark') theme = systemTheme();
      if (current() !== theme) withoutTransitions(function () { apply(theme, false); });
    }
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
    addEventListener('pageshow', function (e) { if (e.persisted) sync(); });
    addEventListener('storage', function (e) { if (e.key === KEY) sync(); });

    apply(current(), false);
  });

  /* ============================== 顶栏 ============================== */
  run('header', function () {
    var ticking = false;
    function update() {
      ticking = false;
      root.classList.toggle('scrolled', scrollY > 8);
    }
    addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();

    // 首页：大字标滚出视口后，顶栏才显示小字标
    var hero = document.querySelector('.hero-name');
    if (hero && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        document.body.classList.toggle('past-hero', !entries[0].isIntersecting);
      }, { rootMargin: '-64px 0px 0px 0px' }).observe(hero);
    } else {
      document.body.classList.add('past-hero');
    }

    document.querySelectorAll('[data-to-top]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });
  });

  /* ============================== 文章正文 ============================== */
  run('prose', function () {
    var prose = document.querySelector('.prose');
    if (!prose) return;

    prose.querySelectorAll('h2[id], h3[id]').forEach(function (heading) {
      var anchor = document.createElement('a');
      anchor.className = 'heading-anchor';
      anchor.href = '#' + heading.id;
      anchor.setAttribute('aria-label', '链接到这一节');
      anchor.textContent = '#';
      heading.appendChild(anchor);
    });

    prose.querySelectorAll('pre').forEach(function (pre) {
      var host = pre.closest('.highlighter-rouge') || pre;
      host.classList.add('code-block');
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'copy-code';
      copy.textContent = '复制';
      copy.addEventListener('click', function () {
        copyText(pre.innerText.replace(/\n$/, '')).then(function () {
          copy.textContent = '已复制';
          copy.classList.add('done');
          setTimeout(function () { copy.textContent = '复制'; copy.classList.remove('done'); }, 1600);
        });
      });
      host.appendChild(copy);
    });

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
      }
      legacyCopy(text);
      return Promise.resolve();
    }
    function legacyCopy(text) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); } catch (e) {}
      area.remove();
    }
  });

  /* ============================== 阅读进度 ============================== */
  run('progress', function () {
    var bar = document.querySelector('.read-progress');
    if (!bar) return;
    var max = 1, last = -1, queued = false;
    function measure() { max = Math.max(root.scrollHeight - root.clientHeight, 1); }
    function draw() {
      queued = false;
      var ratio = Math.min(Math.max(scrollY / max, 0), 1);
      ratio = Math.round(ratio * 1000) / 1000; // 只在变化时写，避免每帧都触发样式更新
      if (ratio === last) return;
      last = ratio;
      bar.style.transform = 'scaleX(' + ratio + ')';
    }
    function schedule() { if (!queued) { queued = true; requestAnimationFrame(draw); } }
    measure(); draw();
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', function () { measure(); schedule(); });
    // 图片加载、字体替换等会改变页面高度
    if ('ResizeObserver' in window) new ResizeObserver(function () { measure(); schedule(); }).observe(document.body);
  });

  /* ============================== 进场浮现 ============================== */
  run('reveal', function () {
    if (reduceMotion) return;
    if (!('IntersectionObserver' in window)) { root.classList.remove('motion'); return; }

    if (navigator.deviceMemory && navigator.deviceMemory <= 2) root.classList.add('lite');

    // 正文拆成段落分别浮现：模糊整篇文章面积太大，拆开后每次只处理视口里的几段
    // 拆开时先关掉过渡：段落原本是可见的，直接加 data-reveal 会先“淡出”再淡入，正文反而比标题先露出来
    Array.prototype.forEach.call(document.querySelectorAll('.prose[data-reveal]'), function (prose) {
      var children = Array.prototype.slice.call(prose.children);
      children.forEach(function (child) { child.style.transition = 'none'; child.setAttribute('data-reveal', ''); });
      prose.style.transition = 'none';
      prose.removeAttribute('data-reveal');
      void prose.offsetHeight;
      prose.style.transition = '';
      children.forEach(function (child) { child.style.transition = ''; });
    });

    var pending = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));

    // 动画结束后撤掉图层提升（.done），文字恢复清晰渲染
    function settle(el) {
      var finished = false;
      function done() { if (finished) return; finished = true; el.classList.add('done'); el.removeEventListener('transitionend', onEnd); }
      function onEnd(e) { if (e.target === el && e.propertyName === 'opacity') done(); }
      el.addEventListener('transitionend', onEnd);
      setTimeout(done, 1800);
    }
    function showNow(el) { el.style.transition = 'none'; el.classList.add('in', 'done'); }

    // 同一帧里进入视口的元素依次错开出现
    var batch = [];
    function flush() {
      batch.forEach(function (el, i) {
        el.style.setProperty('--i', Math.min(i, 8));
        settle(el);
        el.classList.add('in');
      });
      batch = [];
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var above = entry.boundingClientRect.bottom <= 0;
        if (!entry.isIntersecting && !above) return;
        observer.unobserve(entry.target);
        if (above) showNow(entry.target); // 跳转越过的元素直接显示，往回看不会是空白
        else if (batch.push(entry.target) === 1) requestAnimationFrame(flush);
      });
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.01 });
    pending.forEach(function (el) { observer.observe(el); });

    // 元素从视口下方直接跳到上方时观察器不会回调，滚动时补一次检查
    var checking = false;
    function sweep() {
      checking = false;
      pending = pending.filter(function (el) {
        if (el.classList.contains('in')) return false;
        if (el.getBoundingClientRect().bottom > 0) return true;
        observer.unobserve(el);
        showNow(el);
        return false;
      });
      if (!pending.length) removeEventListener('scroll', onScroll);
    }
    function onScroll() { if (!checking) { checking = true; requestAnimationFrame(sweep); } }
    addEventListener('scroll', onScroll, { passive: true });
  });

  /* ============================== 页面是否最新 ==============================
     GitHub Pages 允许浏览器把页面缓存 10 分钟。点链接进入的页面可能是缓存里的旧版本，
     引用的也是旧样式和旧脚本。这里跳过缓存读一次最新构建号，不一致就刷新一次。 */
  run('fresh', function () {
    var build = root.getAttribute('data-build');
    if (!build || !window.fetch) return;
    function check() {
      fetch('/build.txt', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (latest) {
        latest = latest.trim();
        if (!/^\d+$/.test(latest) || latest === build) return;
        var key = 'reloaded-for-' + latest;
        try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { return; }
        location.reload();
      }, function () {});
    }
    check();
    addEventListener('pageshow', function (e) { if (e.persisted) check(); });
  });
})();
