/*
 * 全站交互脚本。由 <head> 里的 defer 引入，页面解析完后执行。
 *
 *   theme   明暗切换（圆形过渡、可中途倒回）
 *   header  顶栏滚动状态、回到顶部
 *   prose   文章正文：标题锚点、代码复制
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

    var state = null; // 正在进行的切换过渡，说明见下方 begin()

    function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
    function save(theme) { try { localStorage.setItem(KEY, theme); } catch (e) {} }
    function systemTheme() { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
    function current() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
    function opposite(theme) { return theme === 'dark' ? 'light' : 'dark'; }

    function apply(theme, persist) {
      root.setAttribute('data-theme', theme);
      button.setAttribute('aria-label', '切换到' + (theme === 'dark' ? '浅色' : '深色') + '模式');
      if (!state) syncBrowserBar(); // 过渡进行中先不改，等画面切完再改，否则浏览器顶栏会先跳色
      if (persist) save(theme);
    }

    /* 浏览器顶栏（iPhone 的状态栏、地址栏）颜色跟随页面背景；颜色只在 CSS 里定义一次 */
    function syncBrowserBar() {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
    }

    /* 不播动画、直接切换（减少动态效果 / 浏览器不支持过渡时） */
    function switchInstantly(theme) {
      root.classList.add('theme-instant');
      apply(theme, true);
      nextFrame(function () { root.classList.remove('theme-instant'); });
    }

    /*
     * 切换过渡的状态（state）。
     *   transition  正在进行的 View Transition
     *   circle      墨滴动画（CSS 动画，transition 就绪后才拿得到）
     *   direction   1 往前播，-1 倒回
     *   keepAlive   倒回时用来撑住过渡的占位动画，否则墨滴动画一结束过渡就消失
     *   queued      暂时没法处理的一次点击（过渡还没就绪，或墨滴动画刚好播完）
     */
    function begin() {
      var from = current();
      var to = opposite(from);
      if (reduceMotion || !document.startViewTransition) { switchInstantly(to); return; }

      var box = button.getBoundingClientRect();
      var x = box.left + box.width / 2;
      var y = box.top + box.height / 2;
      var radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.style.setProperty('--tx', x + 'px');
      root.style.setProperty('--ty', y + 'px');
      root.style.setProperty('--tr', Math.ceil(radius) + 'px');
      root.style.setProperty('--vt-bg', getComputedStyle(root).getPropertyValue('--bg').trim()); // 过渡层底色 = 切换前的背景色
      root.classList.add('theme-vt');
      root.classList.toggle('theme-vt-shrink', to === 'dark'); // 切到深色：浅色画面收缩回按钮

      var s = state = { from: from, circle: null, direction: 1, keepAlive: null, queued: false };
      s.transition = document.startViewTransition(function () { apply(to, true); });

      s.transition.ready.then(function () {
        if (state !== s) return;
        s.circle = root.getAnimations({ subtree: true }).filter(function (a) {
          return a.animationName === 'theme-expand' || a.animationName === 'theme-shrink';
        })[0] || null;
        if (!s.circle) return;
        s.circle.addEventListener('finish', function () {
          if (state !== s) return;
          // 倒回到了起点：此刻画面完全是旧主题，换回旧主题再结束过渡，不会闪
          if (s.direction < 0) apply(s.from, true);
          releaseKeepAlive(s);
        });
        if (s.queued) { s.queued = false; reverse(s); }
      }, function () {});

      s.transition.finished.then(end, end);
      function end() {
        if (state !== s) return;
        state = null;
        releaseKeepAlive(s);
        root.classList.remove('theme-vt', 'theme-vt-shrink');
        root.style.removeProperty('--vt-bg');
        syncBrowserBar();
        if (s.queued) nextFrame(toggle); // 动画刚播完时点的那一下，等过渡结束后补上
      }
    }

    function reverse(s) {
      if (s.circle.playState === 'finished') { s.queued = !s.queued; return; }
      if (!s.keepAlive) {
        s.keepAlive = root.animate({ opacity: [1, 1] }, { duration: 60000, pseudoElement: '::view-transition' });
      }
      // 不用 reverse()：动画停在起点时它会先跳到终点再倒放，画面会闪
      s.direction = -s.direction;
      s.circle.updatePlaybackRate(s.direction);
    }

    function releaseKeepAlive(s) {
      if (s.keepAlive) { s.keepAlive.cancel(); s.keepAlive = null; }
    }

    function toggle() {
      root.classList.add('theme-switched');
      if (!state) { begin(); return; }
      if (state.circle) reverse(state);
      else state.queued = !state.queued;
    }

    button.addEventListener('click', toggle);

    /* 过渡期间页面上盖着过渡层，按钮收不到点击；按下和松开分别落在过渡层和按钮上时，
       浏览器也不会把点击发给按钮。所以在整页监听点击，落点在按钮范围内就算点了按钮。 */
    document.addEventListener('click', function (e) {
      if (button.contains(e.target) || e.detail === 0) return;
      var box = button.getBoundingClientRect();
      var pad = 6;
      if (e.clientX >= box.left - pad && e.clientX <= box.right + pad &&
          e.clientY >= box.top - pad && e.clientY <= box.bottom + pad) {
        e.preventDefault();
        setTimeout(toggle, 0); // 不能在过渡层的事件里同步操作过渡
      }
    }, true);

    /* 没手动选过主题时跟随系统；后退回到缓存页面或别的标签页改过主题时同步 */
    function sync() {
      var theme = saved();
      if (theme !== 'light' && theme !== 'dark') theme = systemTheme();
      if (current() !== theme) apply(theme, false);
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

  /* ============================== 进场浮现 ============================== */
  run('reveal', function () {
    if (reduceMotion) return;
    if (!('IntersectionObserver' in window)) { root.classList.remove('motion'); return; }

    var pending = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));

    function showNow(el) { el.style.transition = 'none'; el.classList.add('in'); }

    // 同一帧里进入视口的元素依次错开出现
    var batch = [];
    function flush() {
      batch.forEach(function (el, i) {
        el.style.setProperty('--i', Math.min(i, 8));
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
