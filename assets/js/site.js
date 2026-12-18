/*
 * 全站交互脚本。由 <head> 里的 defer 引入，页面解析完后执行。
 *
 *   theme   明暗切换（墨滴动画，可中途倒回）
 *   header  顶栏滚动状态、回到顶部
 *   inkCenter 悬停胶囊对准文字墨迹（视觉居中）
 *   prose   文章正文：标题锚点、代码复制
 *   particles 首页粒子字
 *   progress 阅读进度条
 *   reveal  进场与滚动浮现
 *   views   首页 ⇄ 文章在同一个页面里切换，可随时打断、倒回
 *   prefetch 按下链接时预先确认目标页面，跳转更快、不拿旧缓存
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
      if (window.__dbg) window.__dbg('[' + name + '] 出错 ' + error);
    }
  }

  function nextFrame(fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); }

  /* 文章页左上角的“返回”：从首页（最近文章）打开的文章返回首页，其他情况返回文章列表。
     从哪来记在这条历史记录的 state 里（from 来源页，fromScroll 来源页的滚动位置，back 上一条记录就是来源页），
     刷新、前进后退都还在；直接打开的文章没有记录，默认回文章列表 */
  function withState(st, extra) {
    var o = {}, k;
    if (st && typeof st === 'object') for (k in st) o[k] = st[k];
    for (k in extra) o[k] = extra[k];
    return o;
  }
  window.__backLink = function (scope, st) {
    var home = !!(st && st.from === '/');
    scope.querySelectorAll('.back-link').forEach(function (a) {
      a.setAttribute('href', home ? '/' : '/posts/');
      var label = a.querySelector('.back-label');
      if (label) label.textContent = home ? '首页' : '全部文章';
    });
  };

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
      // 副本只露出视口这一块（遮罩层是 fixed 的，副本不跟着滚），所以比视口高得多的容器（文章正文）只复制和视口相交的子元素：
      // 视口上方的换成一块空白、高度量好后补齐，下方的不复制，容器固定成原来的高度。
      // 长文章副本的节点数因此只剩一屏左右，公式页尤其明显：复制、首帧样式计算和排版、结束时移除副本都跟着变少
      var vh = innerHeight, BAND = 120, gaps = [];
      function copy(el, depth) {
        var r = el.getBoundingClientRect();
        if (depth > 6 || r.height < vh * 1.5 || !el.children.length) return el.cloneNode(true);
        var n;
        for (n = el.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 3 && n.data.trim()) return el.cloneNode(true); // 直接含文字的容器：裁掉子元素会改变行内排版，整个复制
          if (n.nodeType === 1) {
            var d = getComputedStyle(n);
            if (d.display === 'contents' || d.display.indexOf('inline') === 0 || d.float !== 'none') return el.cloneNode(true);
          }
        }
        var c = el.cloneNode(false), first = null, above = false, below = false;
        for (n = el.firstChild; n; n = n.nextSibling) {
          if (n.nodeType !== 1) { c.appendChild(n.cloneNode(true)); continue; }
          var nr = n.getBoundingClientRect(), pos = getComputedStyle(n).position;
          var flow = pos === 'static' || pos === 'relative';
          if (flow && (nr.width || nr.height) && nr.bottom < -BAND && !first) { above = true; continue; }
          if (flow && (nr.width || nr.height) && nr.top > vh + BAND) { below = true; continue; }
          var k = copy(n, depth + 1);
          if (!first && flow) first = { real: n, copy: k };
          c.appendChild(k);
        }
        if (below) { c.style.boxSizing = 'border-box'; c.style.height = px(r.height); }
        if (above && first) {
          var gap = document.createElement('div');
          gap.style.height = '1px'; // 先给 1px，前后的外边距就不会从它身上穿过去叠在一起，量出来的差值才准
          c.insertBefore(gap, first.copy);
          gaps.unshift({ gap: gap, real: first.real, copy: first.copy }); // 里层的先进来，倒着放，外层先补
        }
        return c;
      }
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (el === overlay || el.tagName === 'SCRIPT' || el.classList.contains('theme-dock')) return;
        page.appendChild(copy(el, 0));
      });
      page.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });
      // 副本里的图（复制出来就带着 loading="lazy"）要等懒加载的观察器下一轮才去取，哪怕原图早已在缓存里，墨滴开头那几帧图会是空的。
      // 副本只有视口附近这一小段，直接改成立即加载
      page.querySelectorAll('img[loading="lazy"]').forEach(function (img) { img.setAttribute('loading', 'eager'); });
      // 公式页：KaTeX 每个公式都有一份看得见的 HTML 和一份只给读屏软件的 MathML（隐藏在 1px 的裁剪框里），
      // MathML 的节点数和 HTML 差不多。副本只用来看、整个 aria-hidden，留着 MathML 只会让切换开头那几帧的样式计算和排版多算将近一倍，
      // 所以从副本里拿掉；真实页面里的 MathML 不动
      page.querySelectorAll('.katex-mathml').forEach(function (el) { el.remove(); });
      // 首页粒子字：复制出来的画布是空的，换成一块“镜像”画布，由粒子模块每帧按副本的主题颜色画上同样的内容，
      // 切换过程中粒子效果照常可用；粒子模块没准备好时改回显示普通文字
      var mirrors = [];
      page.querySelectorAll('.hero-liquid').forEach(function (el) {
        if (window.__heroMirror) { var m = document.createElement('canvas'); m.className = el.className; m.style.cssText = el.style.cssText; el.replaceWith(m); mirrors.push(m); }
        else el.remove();
      });
      if (!mirrors.length) page.querySelectorAll('.is-liquid').forEach(function (el) { el.classList.remove('is-liquid'); });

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
      // 空白块从外往里逐个补齐：让视口里第一个复制出来的元素和真实页面对上
      gaps.forEach(function (g) {
        var dy = g.copy.getBoundingClientRect().top - g.real.getBoundingClientRect().top;
        g.gap.style.height = px(Math.max(0, zoom - dy));
      });
      mirrors.forEach(function (m) { var w = page.querySelector('.hero-name'); window.__heroMirror(m, w ? getComputedStyle(w).color : ''); });
      overlay.classList.add(growing ? 'is-growing' : 'is-shrinking'); // 量好了再开始动画
      return overlay;
    }

    function start() {
      var to = opposite(current());
      if (!canAnimate) { withoutTransitions(function () { apply(to, true); }); return; }

      var growing = to === 'light';
      if (window.__perf) window.__perf.begin('明暗→' + (growing ? '浅' : '深'));
      var lap = window.__perf ? window.__perf.lap : function () {};
      root.classList.add('theme-switching');
      var overlay = makeOverlay(growing);
      lap('副本');
      // 深 → 浅：墨滴从 0 开始长，开头几十毫秒什么也看不到。这段时间把整个动画层先藏起来，等动画跑起来了再亮出来，
      // 这样不管浏览器第一帧有没有把遮罩套上（iPhone Safari 在页面滚动过之后偶尔会漏），那张整张的浅色副本都不会露出来
      if (growing) overlay.style.visibility = 'hidden';
      var animation = overlay.getAnimations()[0];
      if (!animation) { overlay.remove(); withoutTransitions(function () { apply(to, true); }); return; }

      var state = fx = { overlay: overlay, animation: animation, growing: growing, direction: 1,
        tx: parseFloat(overlay.style.getPropertyValue('--tx')), ty: parseFloat(overlay.style.getPropertyValue('--ty')),
        gutter: overlay.getBoundingClientRect().right }; // 视口内容区的右边界；root.clientWidth 在没出现滚动条时不扣预留的那一条，不能用
      button.setAttribute('data-mode', to); // 图标在点击瞬间就切到目标主题，作为按下的反馈
      followInk(state);
      if (!growing) apply('dark', true); // 浅 → 深：真实页面先切成深色，墨滴从上面收走
      if (window.__perf) { lap('切色'); window.__perf.started(); }

      animation.addEventListener('finish', function () {
        if (animation.playState !== 'finished') return; // 刚好在结束时又点了一下，动画已经倒回去了
        settle(state);
      });
    }

    // 墨滴落定：最后是满的就是浅色，缩没了就是深色。
    // finish 事件要等到下一帧才派发，页面切换调用 finish() 时要当场落定（见 window.__theme.finish），所以单独拿出来
    function settle(state) {
      if (fx !== state) return; // 已经落定过
      var full = state.growing === (state.direction > 0);
      fx = null;
      apply(full ? 'light' : 'dark', true);
      button.setAttribute('data-mode', full ? 'light' : 'dark');
      stopFollowing(); // 动画结束，按钮重新跟随页面（此刻颜色已与页面一致）
      state.overlay.remove();
      nextFrame(function () { if (!fx) root.classList.remove('theme-switching'); if (window.__perf) window.__perf.end(); });
    }

    /*
     * 按钮配色跟着墨滴走：每帧读墨滴当前半径，算出墨滴在按钮中心的覆盖程度。
     * 按钮就在墨滴圆心，主圆遮罩从 (r - 羽化宽度) 处的不透明线性过渡到 r 处的透明，
     * 圆心处的覆盖程度就是 r / 羽化宽度（羽化宽度 = 0.2r + 28px），夹在 0~1 之间。
     */
    // 墨滴此刻的半径。按动画进度和缓动曲线自己算，不去读 --r：读它会让浏览器在这一帧里先把整份页面副本的样式算一遍。
    // 曲线和终点半径与 transitions.css、tokens.css（--ease-theme、--r-max）一致；拿不到进度时才退回去读 --r
    function bezier(x1, y1, x2, y2) {
      function a(p1, p2) { return 1 - 3 * p2 + 3 * p1; }
      function b(p1, p2) { return 3 * p2 - 6 * p1; }
      function c(p1) { return 3 * p1; }
      function at(t, p1, p2) { return ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t; }
      function slope(t, p1, p2) { return 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1); }
      return function (x) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        var t = x, i, d;
        for (i = 0; i < 8; i++) { d = at(t, x1, x2) - x; if (Math.abs(d) < 1e-7) return at(t, y1, y2); var sl = slope(t, x1, x2); if (Math.abs(sl) < 1e-6) break; t -= d / sl; }
        var lo = 0, hi = 1; t = x; // 牛顿法不收敛时二分
        while (lo < hi) { d = at(t, x1, x2); if (Math.abs(d - x) < 1e-7) break; if (x > d) lo = t; else hi = t; t = (lo + hi) / 2; if (hi - lo < 1e-9) break; }
        return at(t, y1, y2);
      };
    }
    // 开头的几帧（刚点下的那一刻）仍然像以前一样读 --r：这样每一帧都在绘制之前把墨滴的样式算好，首帧不会出现整张浅色副本露出来的闪烁。
    // 之后墨滴已经稳稳在动，改成按进度直接算，省掉每帧重算整份页面副本的样式
    var SAFE_FRAMES = 14;
    function inkRadius(state) {
      var p = state.animation.effect && state.animation.effect.getComputedTiming().progress;
      if (p == null || !state.ease || state.frames++ < SAFE_FRAMES) return parseFloat(getComputedStyle(state.overlay).getPropertyValue('--r')) || 0;
      var e = state.ease(p);
      return state.rMax * (state.growing ? e : 1 - e);
    }

    function followInk(state) {
      button.classList.add('is-following');
      state.frames = 0;
      var m = getComputedStyle(root).getPropertyValue('--ease-theme').match(/cubic-bezier\(([^)]+)\)/);
      var tr = parseFloat(state.overlay.style.getPropertyValue('--tr'));
      if (m && tr >= 0) { var v = m[1].split(',').map(parseFloat); if (v.length === 4 && v.every(isFinite)) { state.ease = bezier(v[0], v[1], v[2], v[3]); state.rMax = tr * 1.25 + 40; } }
      function frame() {
        if (fx !== state) return;
        if (state.overlay.style.visibility === 'hidden') {
          var ct = state.animation.currentTime;
          if (ct != null && ct >= 60 || state.animation.playState === 'finished') state.overlay.style.visibility = '';
        }
        var r = inkRadius(state);
        var cover = Math.max(0, Math.min(1, r / (0.2 * r + 28)));
        button.style.setProperty('--cover', cover.toFixed(3));
        paintGutter(state, r);
        requestAnimationFrame(frame);
      }
      frame();
    }

    /*
     * 滚动条那一条（html 上 scrollbar-gutter: stable 留出的位置，轨道透明，见 base.css）在视口外面，
     * fixed 的墨滴盖不到，浏览器在那里只画 html 的背景色（不画背景图）。
     * 所以切换期间按墨滴盖住这一条的比例，把 html 背景色在深浅之间混合，墨滴扫到哪、这一条就跟着变多少；
     * 页面本身改由 body 的背景托底（transitions.css .theme-switching body），不受影响。
     * 覆盖比例的公式和 transitions.css 里 .theme-overlay 的遮罩一致：三个软边圆叠加。
     */
    function paintGutter(state, r) {
      var left = state.gutter, w = innerWidth - left;
      if (w < 1) return; // 手机等浮动滚动条：没有这一条
      var x = left + w / 2, f = 0.2 * r + 28, h = innerHeight, n = 24, sum = 0;
      var circles = [[state.tx, state.ty, r], [state.tx - r * 0.3, state.ty + r * 0.14, r * 0.8], [state.tx - r * 0.06, state.ty + r * 0.36, r * 0.7]];
      for (var i = 0; i < n; i++) {
        var y = (i + 0.5) / n * h, clear = 1;
        for (var j = 0; j < 3; j++) {
          var c = circles[j], a = (c[2] - Math.hypot(x - c[0], y - c[1])) / f;
          clear *= 1 - Math.max(0, Math.min(1, a));
        }
        sum += 1 - clear;
      }
      var bg = 'color-mix(in srgb, var(--light-bg) ' + (sum / n * 100).toFixed(1) + '%, var(--dark-bg))';
      if (bg !== state.bg) { state.bg = bg; root.style.backgroundColor = bg; } // 墨滴还没碰到这一条（或已经盖满）时值不变，不再每帧改根元素背景（那会重画整页）
    }

    function stopFollowing() {
      button.classList.remove('is-following');
      button.style.removeProperty('--cover');
      root.style.removeProperty('background-color');
    }

    /*
     * 和首页 ⇄ 文章的页内切换互不打架：墨滴动画要复制整个页面，页面正在切换时复制出来的是一张静止的半成品。
     *   切换进行中点了明暗按钮：图标先变，墨滴等页面切换停稳后再开始；停稳前再点一次就取消
     *   墨滴进行中开始切换页面：墨滴直接走到终点（见 views 里的 window.__theme.finish）
     */
    var queued = false;
    function toggle() {
      var views = window.__views;
      if (queued) { queued = false; button.setAttribute('data-mode', current()); return; }
      if (!fx && views && views.busy()) {
        queued = true;
        button.setAttribute('data-mode', opposite(current()));
        views.whenIdle(function () { if (queued) { queued = false; start(); } });
        return;
      }
      if (!fx) { start(); return; }
      // 动画进行中：原路倒回。不用 reverse()，动画停在起点时它会先跳到终点再倒放
      fx.direction = -fx.direction;
      fx.animation.updatePlaybackRate(fx.direction);
      var target = fx.growing === (fx.direction > 0) ? 'light' : 'dark'; // 倒回后会停在哪个主题
      button.setAttribute('data-mode', target);
    }

    button.addEventListener('click', toggle);
    window.__theme = {
      finish: function () {
        if (queued) { queued = false; button.setAttribute('data-mode', current()); }
        if (!fx) return;
        // 当场落定：只调 animation.finish() 的话，finish 事件下一帧才到，这一帧里页面切换量到、复制的是还没换色的页面，
        // 而盖满全屏的浅色副本（旧页面）还压在最上面，换色和撤副本都晚一帧，切换开头就会错乱
        var state = fx;
        state.animation.finish();
        settle(state);
      }
    };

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

  /* ============================== 胶囊的视觉居中 ============================== */
  /* 悬停 / 按下的胶囊按行盒几何居中，可中文字面在行盒里并不居中：各平台字体（苹方、雅黑、思源黑体）上下留白不一样，
     文字墨迹会比行盒中心偏上或偏下约 0.3–1px；浏览器画字时基线、画胶囊时边缘又各自对齐到整像素，再差最多半像素。
     所以在胶囊要出现的那一刻（指针移入、按下、键盘聚焦）量这一个链接：放一个 0 高的探针找出文字基线，
     用 canvas 量出文字墨迹的上下边界（按页面语言选字形，放大到 200px 量再缩回，避开小字号取整），
     再按屏幕像素算出胶囊的上边和高度（高度在 1.2em + 0.6rem 上下取整，奇偶选能让中心落在墨迹中心的那个），写进这个链接的
     --pill-top / --pill-h。每次出现都现量，页面排版、字体、窗口尺寸怎么变都对得上；量不了时退回 CSS 的几何居中。 */
  run('inkCenter', function () {
    var ctx = document.createElement('canvas').getContext('2d');
    if (!ctx || !('actualBoundingBoxAscent' in ctx.measureText('a'))) return;
    if ('lang' in ctx) ctx.lang = root.lang || 'zh-CN';
    var SEL = '.text-link, .footer-nav a, .site-nav a, .wordmark, .article-end a, .not-found-links a';
    function tune(el) {
      // 只量文字本身：箭头悬停时会挪动，不算在墨迹里
      var text = el.textContent;
      el.querySelectorAll('.arrow').forEach(function (a) { text = text.replace(a.textContent, ''); });
      text = text.trim();
      if (!text) return;
      var cs = getComputedStyle(el), size = parseFloat(cs.fontSize), k = size / 200;
      ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' 200px ' + cs.fontFamily;
      var m = ctx.measureText(text), up = m.actualBoundingBoxAscent * k, down = m.actualBoundingBoxDescent * k;
      if (!(up + down > 0)) return;
      var probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      el.appendChild(probe);
      var base = probe.getBoundingClientRect().top, box = el.getBoundingClientRect();
      el.removeChild(probe);
      var dpr = window.devicePixelRatio || 1, rem = parseFloat(getComputedStyle(root).fontSize);
      // 元素本身可能正带着变换（字标切页飞行时整体位移 + 缩放，首页顶栏字标上滑出现时的位移）：探针和元素框量到的都是变换后的屏幕位置，
      // 相减得到的屏幕距离要除以此刻的缩放才是元素自己坐标里的距离，否则飞行途中指针停在字标上，胶囊按放大后的距离往下偏，落定后还留着
      var ky = el.offsetHeight > 0 && box.height > 0 ? box.height / el.offsetHeight : 1;
      if (Math.abs(ky - 1) > .002) { base = box.top + (base - box.top) / ky; box = { top: box.top, height: el.offsetHeight }; }
      var mid = Math.round(base * dpr) - (up - down) / 2 * dpr; // 墨迹中心，屏幕像素
      var want = (1.2 * size + 0.6 * rem) * dpr, best = null;
      [Math.floor(want), Math.ceil(want)].forEach(function (h) {
        var top = Math.round(mid - h / 2), miss = Math.abs(top + h / 2 - mid) + Math.abs(h - want) / 100;
        if (!best || miss < best.miss) best = { top: top, h: h, miss: miss };
      });
      el.style.setProperty('--pill-top', (best.top / dpr - box.top).toFixed(3) + 'px');
      el.style.setProperty('--pill-h', (best.h / dpr).toFixed(3) + 'px');
      el.style.setProperty('--pill-mt', '0px');
      if (window.__dbg) window.__dbg('ink ' + text + ' ' + size + 'px 墨迹↑' + up.toFixed(2) + ' ↓' + down.toFixed(2) + ' 基线' + base.toFixed(2) + ' 盒' + box.top.toFixed(2) + '+' + box.height.toFixed(2) + ' 墨迹中心' + (mid / dpr).toFixed(2) + ' 胶囊' + (best.top / dpr).toFixed(2) + '+' + (best.h / dpr).toFixed(2) + ' 中心差' + ((best.top + best.h / 2 - mid) / dpr).toFixed(2) + 'px dpr' + dpr);
    }
    function on(e) {
      var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (!el || (e.type === 'pointerover' && e.relatedTarget && el.contains(e.relatedTarget))) return;
      run('inkCenter', function () { tune(el); });
    }
    ['pointerover', 'pointerdown', 'focusin'].forEach(function (t) { document.addEventListener(t, on, true); });
    window.__inkTune = function (el) { if (el) tune(el); }; // 字标落定时重量一次：飞行途中量的是动着的位置
  });

  /* ============================== 文章正文 ============================== */
  run('prose', function () {
    window.__prose = enhance; // 页内打开文章时，新放进来的正文也要处理

    /*
     * 配图分深浅两张（article.css 的 .figure-light / .figure-dark），只显示当前主题那张。
     * 另一张是 display:none，又带 loading="lazy"：懒加载的图不显示就永远不会被取，
     * 要等切换主题、它显示出来那一刻才开始下载和解码，这段时间图是空的（取过一次就进了缓存，所以只在第一次打开时出现）。
     * 所以当前那张快进视口时（提前量和浏览器自己的懒加载差不多），把同一张图的两个版本一起取下来、解码好。
     * 不在页面一打开就取：长文章往下的图仍然按需加载
     */
    function warm(imgs) {
      imgs.forEach(function (img) {
        if (img.getAttribute('loading') === 'lazy') img.setAttribute('loading', 'eager'); // 改成 eager，不显示的图也会立即开始取
        if (img.decode) img.decode().catch(function () {});
      });
    }
    var twinWatch = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        twinWatch.unobserve(e.target);
        warm(e.target.__twins);
      });
    }, { rootMargin: '1500px 0px' }) : null;
    function watchTwins(prose) {
      prose.querySelectorAll('figure').forEach(function (fig) {
        var imgs = fig.querySelectorAll('a.figure-light img, a.figure-dark img');
        if (imgs.length < 2 || fig.__twins) return;
        fig.__twins = imgs;
        if (twinWatch) twinWatch.observe(fig); else warm(imgs);
      });
    }

    var first = document.querySelector('.prose');
    if (first) enhance(first);

    function enhance(prose) {
    watchTwins(prose);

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
    }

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

  /* ============================== 复制时去掉词连接符 ==============================
     标题、摘要里为按词断行插了 U+2060（见 head.html 的 __cjk）。看不见，但复制出去会夹在字中间，
     粘到搜索框或文档里就对不上了。复制时把它去掉。 */
  run('copy-clean', function () {
    document.addEventListener('copy', function (e) {
      var sel = getSelection(), data = e.clipboardData;
      if (!sel || sel.isCollapsed || !data) return;
      var text = sel.toString();
      if (text.indexOf('\u2060') < 0) return;
      var box = document.createElement('div');
      for (var i = 0; i < sel.rangeCount; i++) box.appendChild(sel.getRangeAt(i).cloneContents());
      data.setData('text/plain', text.replace(/\u2060/g, ''));
      data.setData('text/html', box.innerHTML.replace(/\u2060/g, ''));
      e.preventDefault();
    });
  });

  /* ============================== 首页粒子字 ==============================
   * 字上盖一层 WebGL 画布。字形被切成几万个 2 像素左右的小方块，每块是一颗粒子。
   * 静止时画布直接画字形本身，与页面文字重合，看起来就是普通文字。
   * 整个字贴在一张有弹性的网格上，划过时波纹传遍整个字，字整体跟着起伏，再慢慢平静。
   * 鼠标或手指划过时，字像一池墨被搅动：粒子被带着流动，相邻的粒子一起走（粘滞），
   * 能拉出长长的墨丝、坠下墨滴，再慢慢流回原位重新拼成字；鼠标停在字上时，周围的墨也会一直被推开、打转。
   * 整团墨由细小的圆形粒子组成，边缘是颗粒，没有切口。
   * 只在有粒子离开原位时逐帧计算，全部归位后停止。
   */
  run('particles', function () {
    // 六个效果各有一个开关，方便以后单独调或关掉对比：
    // rim 撕口的晕、glow 快粒子的柔光、trail 短拖尾、choreo 回位编排、breathe 静止时的呼吸、fluid 流体涡旋
    var FX = { rim: true, glow: true, trail: true, choreo: true, breathe: true, fluid: true };
    var word = document.querySelector('.hero-name');
    if (!word || reduceMotion || !window.WebGL2RenderingContext) return;
    var letters = word.querySelectorAll('.hero-letter');
    if (!letters.length) return;

    // 画布比字框大出的范围（CSS 像素），按字号算：搅动范围、甩出去的距离都跟字号走，固定的 120 在桌面大字上不够。
    // 手指按着墨一直拖到画布外时仍会到边上，所以边上一圈（EF）粒子、柔光、拖尾都淡出，边界还带一点起伏，看不到直边
    var PAD = 120, EF = 36;
    var cv = document.createElement('canvas');
    cv.className = 'hero-liquid';
    cv.setAttribute('aria-hidden', 'true');
    var gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return;

    function program(vs, fs) {
      function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
      var p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
    }
    // 字形：每个字母一张遮罩纹理，各自减去被粒子带走的墨。
    // 每个字母可以单独上下错开（入场时从下往上升起），并且只在自己的槽里显示，和页面上的入场动画一模一样。
    // 缺口不是一格一格的方块：每颗离开的粒子在缺口图上留一团柔和的“墨量”，叠起来再按 0.5 取等值线，
    // 被搅开的地方是圆润、抗锯齿的边（像墨被化开），单独一颗刚离开的粒子不够一团，字上不会出现针眼似的白点。
    // 等值线的抗锯齿按屏幕上的变化率算（fwidth），各种倍率下都是一个物理像素左右。
    // 取等值线用的不是缺口图本身，而是“离开的墨 ÷ 这里原有的墨”（Full：所有粒子都离开时的缺口图，建好后画一次）。
    // 直接用缺口图时，字的外沿只有一侧有粒子，墨量在字边上只有一半左右，正好卡在 0.5 上下，
    // 一整片被搅开后字的竖边会残留一条笔直的淡线；按比例算，字边和字里面一样，全部离开就是 1，挖得干干净净
    var maskProg = program(
      '#version 300 es\nin vec2 p; in vec2 tex; uniform vec2 S; out vec2 uv; void main(){ uv = tex; gl_Position = vec4(p / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y; }',
      '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D M0, M1, M2, Hole, Full; uniform vec4 SL[3]; uniform vec3 OF; uniform vec3 C;' +
      ' uniform float RIM, DPR, HA, HW; out vec4 o;' +
      // E：保留的墨（0~1），dd：到撕口等值线的有符号距离（物理像素，正数在缺口里）
      'float R(vec2 t){ return min(1., texture(Hole, t).a / max(texture(Full, t).a, .004)); }' +
      'float E(float off, out float dd){ vec2 t = vec2(uv.x, 1. - uv.y + off); float h = R(t);' +
      ' float fw = max(fwidth(h), 1e-4); float w = max(fw * .75, .004); dd = -1e4;' +
      // 到断面的距离用缺口图上相邻像素的差算（平滑，不会像 fwidth 那样按 2×2 像素一块块跳）；缺口图一个像素是 2 个物理像素
      ' if (RIM > .5 && h > .02) { vec2 e = 1. / vec2(textureSize(Hole, 0)); float gx = R(t + vec2(e.x, 0.)) - R(t - vec2(e.x, 0.)), gy = R(t + vec2(0., e.y)) - R(t - vec2(0., e.y));' +
      '  dd = (h - .5) / max(length(vec2(gx, gy)) / 4., 2e-3); }' +
      ' return 1. - smoothstep(.5 - w, .5 + w, h); }' +
      'float G(sampler2D m, vec4 sl, float off){ if (uv.x < sl.x || uv.x > sl.z || uv.y < sl.y || uv.y > sl.w) return 0.; return texture(m, vec2(uv.x, uv.y - off)).a; }' +
      'void main(){ float d0, d1, d2; float e0 = E(OF.x, d0), e1 = e0, e2 = e0; d1 = d0; d2 = d0;' +
      ' if (OF.y != OF.x) e1 = E(OF.y, d1); if (OF.z != OF.x) e2 = E(OF.z, d2);' +
      ' float g0 = G(M0, SL[0], OF.x), g1 = G(M1, SL[1], OF.y), g2 = G(M2, SL[2], OF.z);' +
      ' float a = 1. - (1. - g0 * e0) * (1. - g1 * e1) * (1. - g2 * e2);' +
      ' if (RIM < .5) { o = vec4(C * a, a); return; }' +
      // 撕口：缺口里贴着断面一圈柔和的晕（字的颜色：深色主题像透出来的光，浅色主题像纸被撕开后的阴影）
      ' float px = DPR;' +
      ' float hz = max(max(g0 * (1. - e0) * exp(-max(d0, 0.) / (HW * px)), g1 * (1. - e1) * exp(-max(d1, 0.) / (HW * px))), g2 * (1. - e2) * exp(-max(d2, 0.) / (HW * px)));' +
      ' float ha = hz * HA * (1. - a);' +
      ' o = vec4(C * (a + ha), a + ha); }');
    // 粒子：透明度取它原本那一小块字形的平均值（字的边缘处半透明）。
    // 形状由 rd 决定：0 是正好占满一格的方块（刚离开时和字严丝合缝，看不出接缝），1 是圆点（飞散开以后）。
    // 动起来的圆点沿速度方向拉长成椭圆（st 倍），同一滴墨被拉长、摊薄，快划时是一道道顺着流向的细丝，而不是一片均匀的噪点。
    // 圆点的抗锯齿只留 1 个物理像素，手机上的小圆点不会糊成中间深、外圈浅的“空心圈”。
    // 属性位置写死（layout），粒子和缺口两套顶点数组不依赖各自程序的查询结果
    // 画布边缘：粒子、柔光、拖尾在离画布边 VP.z 个物理像素内淡出，万一有粒子贴到边上也不会出现一条笔直的硬边（VP.xy 是当前画到的那张图的尺寸）
    // 离画布边越近越淡；淡出带的宽度沿着边起伏（按淡出宽度取的尺度，主画布和半分辨率的拖尾一致），不是一条笔直的线
    var EDGE = 'float fadeEdge(vec2 f){ vec2 d = min(f, VP.xy - f), g = f / VP.z; float w = VP.z * (.72 + .28 * sin(g.x * 1.1 + g.y * .7) * sin(g.y * 1.3 - g.x * .45)); return smoothstep(0., w, min(d.x, d.y)); }';
    var dotProg = program(
      '#version 300 es\nlayout(location=0) in vec2 pos; layout(location=1) in vec2 sa; layout(location=2) in float round; layout(location=3) in vec2 vel;' +
      'uniform vec2 S; uniform float D, MS; out float alpha; out float px; out float rd; out vec2 dir; out float st;' +
      'void main(){ gl_Position = vec4(pos / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y;' +
      ' float sp = length(vel); st = 1. + round * min(1.6, sp * .16); dir = sp > 1e-4 ? vel / sp : vec2(1., 0.);' +
      ' float g = MS > 0. ? smoothstep(MS, MS * 2.5, sp) : 1.;' +
      ' px = sa.x * D; gl_PointSize = g > 0. ? px * st : 0.; alpha = sa.y * g; rd = round; }',
      '#version 300 es\nprecision highp float; in float alpha; in float px; in float rd; in vec2 dir; in float st; uniform vec3 C; uniform vec3 VP; out vec4 o;' + EDGE +
      'void main(){ vec2 q = (gl_PointCoord - .5) * 2. * st;' +
      ' vec2 e = vec2(dot(q, dir) / st, dot(q, vec2(-dir.y, dir.x)));' +
      ' float r = mix(max(abs(q.x), abs(q.y)), length(e), rd);' +
      ' float aa = rd * min(.5, 1.6 / px);' +
      ' float edge = aa > 0. ? 1. - smoothstep(1. - aa, 1., r) : 1.;' +
      ' float a = alpha * edge / mix(1., st, .3) * fadeEdge(gl_FragCoord.xy); o = vec4(C * a, a); }');
    // 缺口：每颗粒子一团高斯形的墨量，画在半分辨率的缺口图上（叠加），由字形着色器取等值线。
    // 峰值 HP 按格距算好：一整片粒子都离开时，等值线正好落在最外一圈格子的外沿（挖掉的面积和离开的粒子一样多）；
    // 单独一颗粒子的峰值不到 0.5，不会挖出孤立的小洞
    var holeProg = program(
      '#version 300 es\nlayout(location=0) in vec2 pos; layout(location=1) in vec2 sa; uniform vec2 S; uniform float D; out float w;' +
      'void main(){ gl_Position = vec4(pos / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y; gl_PointSize = sa.x * D; w = sa.y; }',
      '#version 300 es\nprecision highp float; in float w; out vec4 o;' +
      'void main(){ vec2 q = (gl_PointCoord - .5) * 2.; float a = w * .442 * exp(-dot(q, q) * 3.125); o = vec4(a); }');
    // 2：快的粒子带一圈柔光。每颗动得够快的粒子多画一个大一圈的高斯光斑（慢的不画，点大小为 0）
    var glowProg = program(
      '#version 300 es\nlayout(location=0) in vec2 pos; layout(location=1) in vec2 sa; layout(location=2) in float round; layout(location=3) in vec2 vel;' +
      'uniform vec2 S; uniform float D; out float alpha;' +
      'void main(){ gl_Position = vec4(pos / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y;' +
      ' float sp = length(vel), g = smoothstep(1.2, 7., sp) * round; gl_PointSize = g > .01 ? sa.x * D * (4. + g * 3.) : 0.; alpha = sa.y * g; }',
      '#version 300 es\nprecision highp float; in float alpha; uniform vec3 C; uniform float K; uniform vec3 VP; out vec4 o;' + EDGE +
      'void main(){ vec2 q = (gl_PointCoord - .5) * 2.; float a = alpha * K * exp(-dot(q, q) * 4.5) * fadeEdge(gl_FragCoord.xy); o = vec4(C * a, a); }');
    // 3：拖尾。粒子按速度画进一张半分辨率的“残影”图，每帧整体衰减，再盖到字上
    var fadeProg = program(
      '#version 300 es\nlayout(location=0) in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }',
      '#version 300 es\nprecision highp float; uniform float K; out vec4 o; void main(){ o = vec4(K); }');
    var trailProg = program(
      '#version 300 es\nlayout(location=0) in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }',
      '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D T; uniform vec3 C; uniform float A; uniform vec3 VP; out vec4 o;' + EDGE +
      'void main(){ float a = texture(T, uv).a * A * fadeEdge(gl_FragCoord.xy); o = vec4(C * a, a); }');
    if (!maskProg || !dotProg || !holeProg || !glowProg || !fadeProg || !trailProg) return;
    var fsBuf = gl.createBuffer(), fsVao = gl.createVertexArray();
    gl.bindVertexArray(fsVao); gl.bindBuffer(gl.ARRAY_BUFFER, fsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    // uniform 的位置每帧都要用，查一次记下来（getUniformLocation 每次都要按名字去查）
    function uloc(p, name) { var c = p.__u || (p.__u = {}); return name in c ? c[name] : (c[name] = gl.getUniformLocation(p, name)); }

    function texture(unit, filter) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    var texMasks = [texture(0), texture(2), texture(3)], texHole = texture(1, gl.LINEAR), fbo = gl.createFramebuffer();
    var texFull = texture(4, gl.LINEAR), fboFull = gl.createFramebuffer();
    var texTrail = texture(5, gl.LINEAR), fboTrail = gl.createFramebuffer(), trailHold = 0, lastDk = 1;
    var slots = new Float32Array(12), offs = [0, 0, 0], li; // 每个字母的槽（纹理坐标）、当前的上下偏移（CSS 像素）、每颗粒子属于哪个字母
    // 字形贴在一张细网格上：网格点可以晃动，字跟着整体起伏
    var meshBuf = gl.createBuffer(), uvBuf = gl.createBuffer(), idxBuf = gl.createBuffer(), quadVao = gl.createVertexArray();
    var G = 10, gw = 0, gh = 0, mx, my, mvx, mvy, verts, indexCount = 0;
    var dotBuf = gl.createBuffer(), dotVao = gl.createVertexArray(), holeBuf = gl.createBuffer(), holeVao = gl.createVertexArray();
    // 粒子每颗 7 个数：位置、大小、透明度、圆度、速度；缺口每颗 4 个数：原位、大小、权重
    var DS = 7, HS = 4;
    gl.bindVertexArray(dotVao); gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, DS * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, DS * 4, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, DS * 4, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, DS * 4, 20);
    gl.bindVertexArray(holeVao); gl.bindBuffer(gl.ARRAY_BUFFER, holeBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, HS * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, HS * 4, 8);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    var host = word.parentNode, dpr = 1, W = 0, H = 0, hw = 1, hh = 1, cell = 2, fontPx = 300, ink = [0, 0, 0];
    var N = 0, cx, cy, hx, hy, x, y, vx, vy, al, wait, on, stir, seed, seed2, list = [], dotData, holeData;
    // 按原位分桶（BC×BC 的格子）：搅动时只看手指附近那几格里的粒子，不用每帧把几万颗粒子挨个过一遍
    var BC = 24, bw = 0, bh = 0, bStart, bItems, cand;

    var darkInk = false, rimC = [1, 1, 1];
    function inkColor() {
      var c = getComputedStyle(word).color.match(/[\d.]+/g) || [0, 0, 0];
      ink = [c[0] / 255, c[1] / 255, c[2] / 255];
      var bgc = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [255, 255, 255];
      var bg = [bgc[0] / 255, bgc[1] / 255, bgc[2] / 255];
      darkInk = ink[0] + ink[1] + ink[2] > 1.5; // 深色主题（字是浅色的）
      // 撕口内侧细线：深色主题是比字更亮、略偏冷的白；浅色主题是字和纸之间的灰，像纸被切开露出的断面
      rimC = darkInk ? [1, 1, 1] : [ink[0] + (bg[0] - ink[0]) * .5, ink[1] + (bg[1] - ink[1]) * .5, ink[2] + (bg[2] - ink[2]) * .5];
    }

    // 画布依赖的尺寸和位置。窗口尺寸变了但这些都没变（例如 iPhone 地址栏收起、展开，或页内切换回首页时
    // 浏览器多发的一次 resize）就不用重建：重建要重新读一遍字形像素，会卡一下
    var built = '';
    function layoutKey() {
      var r = word.getBoundingClientRect(), hr = host.getBoundingClientRect();
      return [Math.min(window.devicePixelRatio || 1, 3), r.width, r.height, r.left, r.top + scrollY, r.left - hr.left, r.top - hr.top,
        getComputedStyle(letters[0]).fontSize].map(function (v) { return typeof v === 'number' ? v.toFixed(2) : v; }).join();
    }
    // 页内切换（brand-flying、views-moving）和跨页过渡期间（scroll-hold）真字在飞：它的框带着缩放和位移，此刻量到的不是静止布局。
    // iPhone 上切换一开始页面滚回顶部，Safari 栏位恢复，立刻触发 resize；那时按飞行中的小字框建画布，画布就比真字窄一圈、偏高，
    // 等飞完再 resize 一次才跳回正确位置（录屏里的 bug）。所以飞行期间一律不重建，记下来，飞完补一次
    var rebuildLate = false;
    function inFlight() { return root.classList.contains('brand-flying') || root.classList.contains('views-moving') || root.classList.contains('scroll-hold'); }
    function rebuild() {
      if (inFlight()) { rebuildLate = true; return; }
      if (ready && layoutKey() !== built) setup();
    }
    new MutationObserver(function () { if (rebuildLate && !inFlight()) { rebuildLate = false; requestAnimationFrame(rebuild); } }).observe(root, { attributes: true, attributeFilter: ['class'] });

    // 准备分成几小步：setup() 一口气做完（窗口尺寸变化时），setup(true, done) 每帧之后只做几毫秒，
    // 不把页面卡住（首页入场时字母正在升起，一次做完会让动画顿一下）。分步期间 ready 仍是 false，画布不显示，
    // 页面上照常是普通文字，看起来完全一样
    var gen = 0;
    function afterFrame(fn) { requestAnimationFrame(function () { setTimeout(fn, 0); }); }
    function setup(sliced, done) {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      var r = word.getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (!r.width) return false;
      var token = ++gen, shiftX = 0, shiftY = 0, mask, g, lettersImg = [], px, img, mw, tmp = [], by = 0;
      var steps = [function () {
        built = layoutKey();
        if (window.__dbg) window.__dbg('setup key=' + built);
        PAD = Math.max(120, Math.round((parseFloat(getComputedStyle(letters[0]).fontSize) || 300) * .4)); EF = Math.round(PAD * .3);
        W = Math.ceil(r.width + PAD * 2); H = Math.ceil(r.height + PAD * 2);
        // 画布左上角对齐到整数个物理像素，否则字的边缘会和真实文字错开半个像素
        var sx = Math.round((r.left - PAD) * dpr) / dpr, sy = Math.round((r.top - PAD) * dpr) / dpr;
        shiftX = r.left - PAD - sx; shiftY = r.top - PAD - sy;
        cv.style.left = (sx - hr.left) + 'px'; cv.style.top = (sy - hr.top) + 'px';
        cv.style.width = W + 'px'; cv.style.height = H + 'px';
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        W = cv.width / dpr; H = cv.height / dpr;

        // 字形遮罩：每个字母单独画一张，按它静止时在页面上的位置、字体画。
        // 入场动画进行中也能量：从量到的位置里减掉字母此刻的上下偏移，就是它静止时的位置
        mask = document.createElement('canvas');
        mask.width = cv.width; mask.height = cv.height;
        // 这几张画布要读回像素：willReadFrequently 让它们留在内存里画，读的时候不用从显卡拷回来
        g = mask.getContext('2d', { willReadFrequently: true });
        g.scale(dpr, dpr);
        slots.fill(0);
      }];
      Array.prototype.forEach.call(letters, function (el, n) {
        if (n > 2) return;
        steps.push(function () {
          readOffsets(); // 分步时每个字母在不同的帧里量，偏移要现读
          var cs = getComputedStyle(el), lr = el.getBoundingClientRect(), sr = el.parentNode.getBoundingClientRect();
          var probe = document.createElement('span'); // 贴着基线的零尺寸元素，直接量出基线
          probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
          el.appendChild(probe);
          var baseline = probe.getBoundingClientRect().top - offs[n] - r.top + PAD + shiftY;
          probe.remove();
          var one = document.createElement('canvas'); one.width = cv.width; one.height = cv.height;
          var og = one.getContext('2d', { willReadFrequently: true }); og.scale(dpr, dpr);
          og.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; og.textBaseline = 'alphabetic';
          var tx = lr.left - r.left + PAD + shiftX;
          og.fillText(el.textContent, tx, baseline);
          gl.activeTexture(gl.TEXTURE0 + [0, 2, 3][n]); gl.bindTexture(gl.TEXTURE_2D, texMasks[n]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, one);
          // 只读回字形墨迹所在的那一块（外面全是空白），不读整张画布
          var tm = og.measureText(el.textContent), bx0 = 0, by0 = 0, bx1 = one.width, by1 = one.height;
          if (tm.actualBoundingBoxAscent != null) {
            bx0 = Math.max(0, Math.floor((tx - tm.actualBoundingBoxLeft) * dpr) - 4); bx1 = Math.min(one.width, Math.ceil((tx + tm.actualBoundingBoxRight) * dpr) + 4);
            by0 = Math.max(0, Math.floor((baseline - tm.actualBoundingBoxAscent) * dpr) - 4); by1 = Math.min(one.height, Math.ceil((baseline + tm.actualBoundingBoxDescent) * dpr) + 4);
          }
          lettersImg[n] = bx1 > bx0 && by1 > by0 ? { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0, d: og.getImageData(bx0, by0, bx1 - bx0, by1 - by0).data } : null;
          // 槽：字母只在这里面显示（页面上每个字母在自己的槽里被裁切）
          var x0 = sr.left - r.left + PAD + shiftX, y0 = sr.top - r.top + PAD + shiftY;
          slots[n * 4] = x0 / W; slots[n * 4 + 1] = y0 / H; slots[n * 4 + 2] = (x0 + sr.width) / W; slots[n * 4 + 3] = (y0 + sr.height) / H;
          // 合成一张总的遮罩，用来切粒子
          g.save(); g.beginPath(); g.rect(x0, y0, sr.width, sr.height); g.clip();
          g.drawImage(one, 0, 0, one.width / dpr, one.height / dpr);
          g.restore();
        });
      });
      steps.push(function () {
        // 粒子：每颗占 cell×cell 个 CSS 像素，边长取整数个物理像素，方块之间严丝合缝
        px = Math.max(2, Math.round((W * H > 4e5 ? 2 : 1.25) * dpr)); // 每颗粒子的物理像素边长；手机上字小，粒子也更细
        cell = px / dpr;
        fontPx = parseFloat(getComputedStyle(letters[0]).fontSize) || 300; // 影响范围按字号算，手机上字小，范围也跟着小
        img = g.getImageData(0, 0, mask.width, mask.height).data; mw = mask.width;
      });
      // 逐块扫描遮罩，分成几段（每段约 1/4 高）
      for (var part = 0; part < 4; part++) steps.push(function () {
        var end = by + Math.ceil(mask.height / 4 / px) * px;
        for (; by + px <= mask.height && by < end; by += px) for (var bx = 0; bx + px <= mw; bx += px) {
          var sum = 0;
          for (var j = 0; j < px; j++) for (var i = 0; i < px; i++) sum += img[((by + j) * mw + bx + i) * 4 + 3];
          if (sum > 0) {
            // 这颗粒子属于哪个字母：看块中心在哪个字母的遮罩里最实
            var ccx = bx + (px >> 1), ccy = by + (px >> 1), best = 0, bi = 0;
            for (var t2 = 0; t2 < lettersImg.length; t2++) {
              var li2 = lettersImg[t2], lx = ccx - (li2 ? li2.x : 0), ly = ccy - (li2 ? li2.y : 0);
              if (!li2 || lx < 0 || ly < 0 || lx >= li2.w || ly >= li2.h) continue;
              var av = li2.d[(ly * li2.w + lx) * 4 + 3];
              if (av > best) { best = av; bi = t2; }
            }
            tmp.push(bx / dpr + cell / 2, by / dpr + cell / 2, sum / (px * px * 255), bi);
          }
        }
      });
      steps.push(function () {
        N = tmp.length / 4;
        hx = new Float32Array(N); hy = new Float32Array(N); x = new Float32Array(N); y = new Float32Array(N);
        vx = new Float32Array(N); vy = new Float32Array(N); al = new Float32Array(N); wait = new Float32Array(N);
        cx = new Float32Array(N); cy = new Float32Array(N);
        on = new Uint8Array(N); stir = new Uint8Array(N); seed = new Float32Array(N); seed2 = new Float32Array(N); li = new Uint8Array(N); list = [];
        for (var k = 0; k < N; k++) {
          // 原位在格子里随机错开：粒子不排成整齐的网格，流动时就不会出现横竖条纹。
          // 缺口仍以格子中心（cx、cy）为准，各格的墨量叠起来正好铺满字形，挖开的边界是一条平滑的等值线
          cx[k] = tmp[k * 4]; cy[k] = tmp[k * 4 + 1];
          hx[k] = x[k] = tmp[k * 4] + (Math.random() - .5) * cell * .9;
          hy[k] = y[k] = tmp[k * 4 + 1] + (Math.random() - .5) * cell * .9;
          al[k] = tmp[k * 4 + 2]; li[k] = tmp[k * 4 + 3]; seed[k] = Math.random(); seed2[k] = Math.random();
        }
        dotData = new Float32Array(N * DS); holeData = new Float32Array(N * HS);
        bw = Math.ceil(W / BC) + 1; bh = Math.ceil(H / BC) + 1;
        bStart = new Int32Array(bw * bh + 1); bItems = new Int32Array(N); cand = new Int32Array(N);
        var bOf = new Int32Array(N);
        for (var k2 = 0; k2 < N; k2++) {
          var bi2 = Math.min(Math.max(Math.floor(hy[k2] / BC), 0), bh - 1) * bw + Math.min(Math.max(Math.floor(hx[k2] / BC), 0), bw - 1);
          bOf[k2] = bi2; bStart[bi2 + 1]++;
        }
        for (var b2 = 0; b2 < bw * bh; b2++) bStart[b2 + 1] += bStart[b2];
        var fill = bStart.slice(0, bw * bh);
        for (k2 = 0; k2 < N; k2++) bItems[fill[bOf[k2]]++] = k2;
        gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf); gl.bufferData(gl.ARRAY_BUFFER, dotData.byteLength, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, holeBuf); gl.bufferData(gl.ARRAY_BUFFER, holeData.byteLength, gl.DYNAMIC_DRAW);

        // 缺口图：粒子离开时，在它原来的位置留一团墨量（见 holeProg）。半分辨率就够：线性插值后取等值线，边缘仍是平滑的曲线，
        // 而每颗粒子要画的像素只有全分辨率的四分之一（手机上一次搅动有上万颗在动）
        hw = Math.ceil(cv.width / 2); hh = Math.ceil(cv.height / 2);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texHole);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hw, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texHole, 0);
        // 原有的墨量（所有粒子都离开时的缺口图），字形不变就不用重画
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texFull);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hw, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboFull);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texFull, 0);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texTrail);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hw, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboTrail);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texTrail, 0);
        gl.viewport(0, 0, hw, hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); trailHold = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboFull);
        fluidInit();
        for (var kf = 0; kf < N; kf++) { holeData[kf * HS] = cx[kf]; holeData[kf * HS + 1] = cy[kf]; holeData[kf * HS + 2] = cell * 3; holeData[kf * HS + 3] = 1; }
        gl.viewport(0, 0, hw, hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (N) {
          gl.useProgram(holeProg);
          gl.uniform2f(uloc(holeProg, 'S'), W, H); gl.uniform1f(uloc(holeProg, 'D'), dpr / 2);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.bindVertexArray(holeVao); gl.bindBuffer(gl.ARRAY_BUFFER, holeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, holeData, 0, N * HS);
          gl.drawArrays(gl.POINTS, 0, N);
          gl.bindVertexArray(null); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
        // 网格
        gw = Math.ceil(W / G) + 1; gh = Math.ceil(H / G) + 1;
        var nv = gw * gh;
        meshFlat = true; mx = new Float32Array(nv); my = new Float32Array(nv); mvx = new Float32Array(nv); mvy = new Float32Array(nv);
        verts = new Float32Array(nv * 2);
        var uvs = new Float32Array(nv * 2), idx = new Uint32Array((gw - 1) * (gh - 1) * 6), q = 0;
        for (var j2 = 0; j2 < gh; j2++) for (var i2 = 0; i2 < gw; i2++) {
          var v = j2 * gw + i2;
          uvs[v * 2] = Math.min(i2 * G, W) / W; uvs[v * 2 + 1] = Math.min(j2 * G, H) / H;
          if (i2 < gw - 1 && j2 < gh - 1) { idx[q++] = v; idx[q++] = v + 1; idx[q++] = v + gw; idx[q++] = v + 1; idx[q++] = v + gw + 1; idx[q++] = v + gw; }
        }
        indexCount = q;
        writeVerts();
        gl.bindVertexArray(quadVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
        var lq = gl.getAttribLocation(maskProg, 'p'); gl.enableVertexAttribArray(lq); gl.vertexAttribPointer(lq, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
        var lt = gl.getAttribLocation(maskProg, 'tex'); gl.enableVertexAttribArray(lt); gl.vertexAttribPointer(lt, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        inkColor();
        render(0);
      });
      if (!sliced) { steps.forEach(function (f) { f(); }); return true; }
      var i = 0;
      (function next() {
        if (token !== gen) return; // 期间又重新开始了一次，这一轮作废
        var t0 = performance.now();
        do steps[i++](); while (i < steps.length && performance.now() - t0 < 6);
        if (i < steps.length) afterFrame(next); else done();
      })();
      return true;
    }

    // 读页面上每个字母此刻的上下偏移（入场动画里的 translateY），画布按同样的偏移画，入场动画和粒子可以同时进行
    function readOffsets() {
      var moving = false;
      for (var n = 0; n < 3; n++) {
        var el = letters[n]; offs[n] = 0;
        if (!el) continue;
        var m = getComputedStyle(el).transform;
        // 动画快结束时位移很小，浏览器会写成科学计数法（如 8.1e-05），必须整体解析，否则会被读成 8.1px，字母在结束那一帧闪跳一下
        if (m && m !== 'none') { var v = m.match(/-?[\d.]+(?:e[-+]?\d+)?/gi); if (v) offs[n] = parseFloat(m.indexOf('3d') > 0 ? v[13] : v[5]) || 0; }
        if (Math.abs(offs[n]) > .01) moving = true;
      }
      return moving;
    }
    function entering() {
      // 只看字母自己的入场动画（圆点的动画与字形无关）
      return word.getAnimations ? Array.prototype.some.call(letters, function (el) { return el.getAnimations().some(function (a) { return a.playState === 'running' || a.playState === 'pending'; }); }) : false;
    }

    var meshDirty = true, meshFlat = true; // 网格点有没有改过（要不要重新上传）、是不是全在原位（位移全是 0）
    function writeVerts() {
      meshDirty = true;
      for (var j = 0, v = 0; j < gh; j++) for (var i = 0; i < gw; i++, v++) {
        verts[v * 2] = Math.min(i * G, W) + mx[v]; verts[v * 2 + 1] = Math.min(j * G, H) + my[v];
      }
    }
    // 液面在某点的位移（双线性插值）
    var dsp = [0, 0];
    function disp(px, py) {
      if (meshFlat) { dsp[0] = dsp[1] = 0; return; } // 网格没晃：位移处处为 0，不用插值
      var fx = Math.min(Math.max(px / G, 0), gw - 1.001), fy = Math.min(Math.max(py / G, 0), gh - 1.001);
      var i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, v = j * gw + i;
      dsp[0] = (mx[v] * (1 - tx) + mx[v + 1] * tx) * (1 - ty) + (mx[v + gw] * (1 - tx) + mx[v + gw + 1] * tx) * ty;
      dsp[1] = (my[v] * (1 - tx) + my[v + 1] * tx) * (1 - ty) + (my[v + gw] * (1 - tx) + my[v + gw + 1] * tx) * ty;
    }
    // 整个字的晃动：像一块有弹性的果冻。手指附近的网格被轻轻带动（影响范围很大、边缘平滑过渡），
    // 每个网格点被弹簧拉回原位，同时位移在相邻网格点之间慢慢扩散，整块字一起柔和地起伏、回弹一两下再停住。
    // 不用波动方程：那样会出现一圈圈细碎的波纹，看起来像信号干扰
    function wobble(speed) {
      var i, j, v, n = gw * gh, e = 0, S2 = 2 * (fontPx * .15) * (fontPx * .15), RW = fontPx * .45;
      if (ptr.on && speed > .3) {
        var gain = .045 * Math.min(1, 12 / Math.max(speed, 1)); // 快划时字只被带动一点
        var i0 = Math.max(0, ((ptr.x - RW) / G) | 0), i1 = Math.min(gw - 1, ((ptr.x + RW) / G) | 0);
        var j0 = Math.max(0, ((ptr.y - RW) / G) | 0), j1 = Math.min(gh - 1, ((ptr.y + RW) / G) | 0);
        for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
          var dx = i * G - ptr.x, dy = j * G - ptr.y, f = Math.exp(-(dx * dx + dy * dy) / S2);
          v = j * gw + i; mvx[v] += ptr.vx * f * gain; mvy[v] += ptr.vy * f * gain;
        }
      }
      for (v = 0; v < n; v++) {
        mvx[v] = (mvx[v] - mx[v] * .028) * .86;
        mvy[v] = (mvy[v] - my[v] * .028) * .86;
        mx[v] += mvx[v]; my[v] += mvy[v];
      }
      // 扩散：位移向周围摊开，形变始终是平滑的大曲面
      for (j = 1; j < gh - 1; j++) for (i = 1; i < gw - 1; i++) {
        v = j * gw + i;
        mx[v] += ((mx[v - 1] + mx[v + 1] + mx[v - gw] + mx[v + gw]) * .25 - mx[v]) * .3;
        my[v] += ((my[v - 1] + my[v + 1] + my[v - gw] + my[v + gw]) * .25 - my[v]) * .3;
      }
      for (v = 0; v < n; v++) {
        if (mx[v] > 12) mx[v] = 12; else if (mx[v] < -12) mx[v] = -12;
        if (my[v] > 12) my[v] = 12; else if (my[v] < -12) my[v] = -12;
        e += Math.abs(mx[v]) + Math.abs(my[v]) + Math.abs(mvx[v]) + Math.abs(mvy[v]);
      }
      if (e / n < .002) { mx.fill(0); my.fill(0); mvx.fill(0); mvy.fill(0); e = 0; }
      meshFlat = !e;
      writeVerts();
      return e;
    }

    // 明暗切换时页面副本里的镜像画布：把这块画布的内容按副本的颜色再画一遍
    var mirrors = [];
    window.__heroMirror = function (c, color) {
      if (!ready) return;
      c.width = cv.width; c.height = cv.height; c.__ink = color || 'rgb(0,0,0)';
      mirrors.push(c); render(lastN);
    };
    function paintMirrors() {
      if (!mirrors.length) return;
      mirrors = mirrors.filter(function (c) { return c.isConnected; });
      mirrors.forEach(function (c) {
        var g2 = c.getContext('2d');
        g2.globalCompositeOperation = 'copy'; g2.drawImage(cv, 0, 0);
        g2.globalCompositeOperation = 'source-in'; g2.fillStyle = c.__ink; g2.fillRect(0, 0, c.width, c.height);
      });
      // 镜像只在画布本身重画时跟着重画：粒子静止时画一次就够，不用逐帧刷新（有粒子在动时 step 本来就在逐帧画）
    }
    var lastN = 0;

    function render(n) {
      lastN = n;
      // 缺口（半分辨率，墨量叠加）
      gl.viewport(0, 0, hw, hh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (n) {
        gl.useProgram(holeProg);
        gl.uniform2f(uloc(holeProg, 'S'), W, H);
        gl.uniform1f(uloc(holeProg, 'D'), dpr / 2);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(holeVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, holeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, holeData, 0, n * HS);
        gl.drawArrays(gl.POINTS, 0, n);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cv.width, cv.height);
      // 字形
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(maskProg);
      gl.uniform1i(uloc(maskProg, 'M0'), 0);
      gl.uniform1i(uloc(maskProg, 'M1'), 2);
      gl.uniform1i(uloc(maskProg, 'M2'), 3);
      gl.uniform4fv(uloc(maskProg, 'SL'), slots);
      gl.uniform3f(uloc(maskProg, 'OF'), offs[0] / H, offs[1] / H, offs[2] / H);
      gl.uniform1i(uloc(maskProg, 'Hole'), 1);
      gl.uniform1i(uloc(maskProg, 'Full'), 4);
      gl.uniform3f(uloc(maskProg, 'C'), ink[0], ink[1], ink[2]);
      gl.uniform2f(uloc(maskProg, 'S'), W, H);
      gl.uniform1f(uloc(maskProg, 'RIM'), FX.rim ? 1 : 0);
      gl.uniform1f(uloc(maskProg, 'DPR'), dpr);
      gl.uniform1f(uloc(maskProg, 'HA'), darkInk ? .26 : .22);
      gl.uniform1f(uloc(maskProg, 'HW'), darkInk ? 4.5 : 2.6);
      gl.bindVertexArray(quadVao);
      if (meshDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts); meshDirty = false; }
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dotData, 0, n * DS); }
      // 3：残影图先整体衰减（乘一个系数，再减一点点，免得 8 位精度下最后一点残影永远减不掉），再画进这一帧动得快的粒子
      if (FX.trail && (n || trailHold > 0)) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboTrail); gl.viewport(0, 0, hw, hh);
        gl.useProgram(fadeProg); gl.bindVertexArray(fsVao);
        gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.blendColor(0, 0, 0, Math.pow(.84, lastDk));
        gl.uniform1f(uloc(fadeProg, 'K'), 0); gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform1f(uloc(fadeProg, 'K'), 1.5 / 255 * lastDk); gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (n) {
          gl.useProgram(dotProg);
          gl.uniform2f(uloc(dotProg, 'S'), W, H); gl.uniform1f(uloc(dotProg, 'D'), dpr / 2); gl.uniform1f(uloc(dotProg, 'MS'), 1.5);
          gl.uniform3f(uloc(dotProg, 'C'), 1, 1, 1); gl.uniform3f(uloc(dotProg, 'VP'), hw, hh, EF * dpr / 2);
          gl.bindVertexArray(dotVao); gl.drawArrays(gl.POINTS, 0, n);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
        gl.useProgram(trailProg); gl.bindVertexArray(fsVao);
        gl.uniform3f(uloc(trailProg, 'VP'), cv.width, cv.height, EF * dpr);
        gl.uniform1i(uloc(trailProg, 'T'), 5); gl.uniform3f(uloc(trailProg, 'C'), ink[0], ink[1], ink[2]); gl.uniform1f(uloc(trailProg, 'A'), darkInk ? .6 : .45);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      // 2：柔光画在粒子下面
      if (n && FX.glow) {
        gl.useProgram(glowProg);
        gl.uniform2f(uloc(glowProg, 'S'), W, H); gl.uniform1f(uloc(glowProg, 'D'), dpr);
        gl.uniform3f(uloc(glowProg, 'VP'), cv.width, cv.height, EF * dpr);
        gl.uniform3f(uloc(glowProg, 'C'), ink[0], ink[1], ink[2]); gl.uniform1f(uloc(glowProg, 'K'), darkInk ? .3 : .12);
        gl.bindVertexArray(dotVao); gl.drawArrays(gl.POINTS, 0, n);
      }
      // 粒子
      if (n) {
        gl.useProgram(dotProg);
        gl.uniform2f(uloc(dotProg, 'S'), W, H);
        gl.uniform1f(uloc(dotProg, 'D'), dpr); gl.uniform1f(uloc(dotProg, 'MS'), 0);
        gl.uniform3f(uloc(dotProg, 'C'), ink[0], ink[1], ink[2]); gl.uniform3f(uloc(dotProg, 'VP'), cv.width, cv.height, EF * dpr);
        gl.bindVertexArray(dotVao);
        gl.drawArrays(gl.POINTS, 0, n);
      }
      gl.bindVertexArray(null);
      paintMirrors();
    }

    var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, on: false }, lastX = 0, lastY = 0;
    var running = false, ready = false, t = 0;
    var pending = null; // 接管之前鼠标或手指的最后位置，接管后立即生效
    function track(clientX, clientY) {
      // 首页不在显示（页内切到了文章列表或文章）：不响应，免得鼠标停在原来字标的位置时看不见的画布一直逐帧计算
      if (word.closest('[inert]')) { ptr.on = false; pending = null; return; }
      if (!ready) {
        pending = [clientX, clientY];
        return;
      }
      var r = cv.getBoundingClientRect(), px = clientX - r.left, py = clientY - r.top;
      if (px < 0 || py < 0 || px > W || py > H) { ptr.on = false; return; }
      if (ptr.on) { ptr.vx = px - lastX; ptr.vy = py - lastY; }
      lastX = px; lastY = py; ptr.x = px; ptr.y = py; ptr.on = true;
      if (!running) { running = true; requestAnimationFrame(step); }
    }
    addEventListener('pointermove', function (e) { track(e.clientX, e.clientY); }, { passive: true });
    addEventListener('pointerdown', function (e) { ptr.on = false; track(e.clientX, e.clientY); }, { passive: true });
    // 手机上滚动时浏览器会取消指针事件，触摸事件仍会持续触发
    addEventListener('touchmove', function (e) { var tt = e.touches[0]; if (tt) track(tt.clientX, tt.clientY); }, { passive: true });
    addEventListener('touchend', function () { ptr.on = false; }, { passive: true });
    document.addEventListener('pointerleave', function () { ptr.on = false; });

    // 粘滞：每颗粒子的速度按双线性权重摊到周围 4 个网格点上，再按同样的权重取回平均速度，向它靠拢。
    // 权重是连续的，相邻粒子的平均速度平滑过渡，不会按格子分成一块块整体移动
    var VC = 16, avx, avy, an, VW, VH;
    function viscosity(dk) {
      var vb = 1 - Math.pow(.75, dk); // 每 1/120 秒向邻居的平均速度靠拢 25%，按实际间隔折算
      VW = Math.ceil(W / VC) + 2; VH = Math.ceil(H / VC) + 2;
      if (!avx || avx.length !== VW * VH) { avx = new Float32Array(VW * VH); avy = new Float32Array(VW * VH); an = new Float32Array(VW * VH); }
      avx.fill(0); avy.fill(0); an.fill(0);
      var i, k, gx, gy, ix, iy, fx, fy, c, w00, w10, w01, w11;
      for (i = 0; i < list.length; i++) {
        k = list[i];
        gx = Math.min(Math.max(x[k] / VC, 0), VW - 2.001); gy = Math.min(Math.max(y[k] / VC, 0), VH - 2.001);
        ix = gx | 0; iy = gy | 0; fx = gx - ix; fy = gy - iy; c = iy * VW + ix;
        w00 = (1 - fx) * (1 - fy); w10 = fx * (1 - fy); w01 = (1 - fx) * fy; w11 = fx * fy;
        avx[c] += vx[k] * w00; avx[c + 1] += vx[k] * w10; avx[c + VW] += vx[k] * w01; avx[c + VW + 1] += vx[k] * w11;
        avy[c] += vy[k] * w00; avy[c + 1] += vy[k] * w10; avy[c + VW] += vy[k] * w01; avy[c + VW + 1] += vy[k] * w11;
        an[c] += w00; an[c + 1] += w10; an[c + VW] += w01; an[c + VW + 1] += w11;
      }
      for (i = 0; i < list.length; i++) {
        k = list[i];
        gx = Math.min(Math.max(x[k] / VC, 0), VW - 2.001); gy = Math.min(Math.max(y[k] / VC, 0), VH - 2.001);
        ix = gx | 0; iy = gy | 0; fx = gx - ix; fy = gy - iy; c = iy * VW + ix;
        w00 = (1 - fx) * (1 - fy); w10 = fx * (1 - fy); w01 = (1 - fx) * fy; w11 = fx * fy;
        var sx = 0, sy = 0, sw = 0;
        if (an[c]) { sx += avx[c] / an[c] * w00; sy += avy[c] / an[c] * w00; sw += w00; }
        if (an[c + 1]) { sx += avx[c + 1] / an[c + 1] * w10; sy += avy[c + 1] / an[c + 1] * w10; sw += w10; }
        if (an[c + VW]) { sx += avx[c + VW] / an[c + VW] * w01; sy += avy[c + VW] / an[c + VW] * w01; sw += w01; }
        if (an[c + VW + 1]) { sx += avx[c + VW + 1] / an[c + VW + 1] * w11; sy += avy[c + VW + 1] / an[c + VW + 1] * w11; sw += w11; }
        if (sw > 0) { vx[k] += (sx / sw - vx[k]) * vb; vy[k] += (sy / sw - vy[k]) * vb; }
      }
    }

    // 墨里缓慢的暗流：无散度的“旋度噪声”（流函数取三组正弦的和，速度是它的旋度）。
    // 相邻的粒子顺着同一股流走，卷成一缕一缕，不会像随机抖动那样各自乱跳；流场既不汇聚也不发散，墨不会在某处莫名变浓或变稀。
    // 波长按字号算，手机上字小，涡旋也跟着小
    var fl = [0, 0], FK = [[1, .6, 1.9, 0, .6], [-.7, 1.3, -1.4, 2.1, .5], [1.7, -1.1, 1.1, 4.2, .35]];
    FK.forEach(function (q) { q[5] = q[4] / Math.hypot(q[0], q[1]); });
    function flow(px, py, tt) {
      var kk = 1 / Math.max(14, fontPx * .1), ux = 0, uy = 0;
      for (var i = 0; i < 3; i++) {
        var q = FK[i], c = Math.cos((px * q[0] + py * q[1]) * kk + tt * q[2] + q[3]) * q[5];
        ux += c * q[1]; uy -= c * q[0];
      }
      fl[0] = ux * 2.2; fl[1] = uy * 2.2;
    }

    // 6：真流体（粗版）。一张很粗的速度网格（格距约字号的 7%），手指把速度“抹”进去，
    // 每帧：涡量增强（把小涡旋放大，划过去会卷起来）→ 半拉格朗日平流 → 投影成无散度 → 衰减。离开原位的粒子跟着这张速度场走
    var FC = 12, FW = 0, FH = 0, fu, fv, fu0, fv0, fp, fdv, fcu, fE = 0, fAge = 0;
    function fluidInit() {
      FC = Math.max(9, fontPx * .07); FW = Math.ceil(W / FC) + 3; FH = Math.ceil(H / FC) + 3;
      var m = FW * FH; fu = new Float32Array(m); fv = new Float32Array(m); fu0 = new Float32Array(m); fv0 = new Float32Array(m);
      fp = new Float32Array(m); fdv = new Float32Array(m); fcu = new Float32Array(m); fE = 0;
    }
    function fluidStep(dk, speed) {
      if (!fu) return;
      // 网格数组先取成局部变量，循环里少走一层闭包查找
      var U = fu, V = fv, U0 = fu0, V0 = fv0, P = fp, D = fdv, Q = fcu, w_ = FW, h_ = FH;
      var i, j, c, m = w_ * h_;
      if (ptr.on && speed > .3) {
        var rad = Math.max(1.5, Math.max(18, fontPx * .15) / FC), r2 = rad * rad, gx = ptr.x / FC + 1, gy = ptr.y / FC + 1;
        // 抹进流场的速度和直接推粒子一样有上限（见 cap）：鼠标甩得再快，流场也只按约每秒 1700 像素的快划来算，
        // 否则跟着流场走的粒子会被甩出画布、在画布的边上被一刀切掉
        var fcap = speed > 14 ? 14 / speed : 1, ux = ptr.vx / dk * fcap, uy = ptr.vy / dk * fcap;
        for (j = Math.max(1, (gy - rad * 2) | 0); j < Math.min(h_ - 1, gy + rad * 2); j++) for (i = Math.max(1, (gx - rad * 2) | 0); i < Math.min(w_ - 1, gx + rad * 2); i++) {
          var d2 = (i - gx) * (i - gx) + (j - gy) * (j - gy), w = Math.exp(-d2 / r2) * .55;
          c = j * w_ + i; U[c] += (ux - U[c]) * w; V[c] += (uy - V[c]) * w;
        }
        fE = 1; fAge = 0;
      }
      if (!fE) return;
      fAge += dk;
      // 涡量增强
      for (j = 1; j < h_ - 1; j++) for (i = 1; i < w_ - 1; i++) { c = j * w_ + i; Q[c] = ((V[c + 1] - V[c - 1]) - (U[c + w_] - U[c - w_])) * .5; }
      // 涡量增强会往流场里补能量；松手后逐渐关掉，否则流场一直转、动画循环停不下来
      var eps = .22 * dk * Math.max(0, 1 - fAge / 120);
      for (j = 2; j < h_ - 2; j++) for (i = 2; i < w_ - 2; i++) {
        c = j * w_ + i;
        var nx = (Math.abs(Q[c + 1]) - Math.abs(Q[c - 1])) * .5, ny = (Math.abs(Q[c + w_]) - Math.abs(Q[c - w_])) * .5, ln = Math.sqrt(nx * nx + ny * ny) + 1e-5;
        U[c] += ny / ln * Q[c] * eps; V[c] -= nx / ln * Q[c] * eps;
      }
      // 平流
      U0.set(U); V0.set(V); var kf = dk / FC;
      for (j = 1; j < h_ - 1; j++) for (i = 1; i < w_ - 1; i++) {
        c = j * w_ + i; // 两个分量共用一次插值权重
        var bx = Math.min(Math.max(i - U0[c] * kf, 0), w_ - 1.001), by = Math.min(Math.max(j - V0[c] * kf, 0), h_ - 1.001);
        var bi = bx | 0, bj = by | 0, tx = bx - bi, ty = by - bj, b = bj * w_ + bi;
        var w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        U[c] = U0[b] * w00 + U0[b + 1] * w10 + U0[b + w_] * w01 + U0[b + w_ + 1] * w11;
        V[c] = V0[b] * w00 + V0[b + 1] * w10 + V0[b + w_] * w01 + V0[b + w_ + 1] * w11;
      }
      // 投影（Jacobi 迭代解压力）。压力从上一帧的结果接着迭代，流场每帧变化不大，少量迭代就够
      for (j = 1; j < h_ - 1; j++) for (i = 1; i < w_ - 1; i++) { c = j * w_ + i; D[c] = -.5 * (U[c + 1] - U[c - 1] + V[c + w_] - V[c - w_]); }
      for (var it = 0; it < 8; it++) for (j = 1; j < h_ - 1; j++) for (i = 1; i < w_ - 1; i++) { c = j * w_ + i; P[c] = (D[c] + P[c - 1] + P[c + 1] + P[c - w_] + P[c + w_]) * .25; }
      var dd = Math.pow(.966, dk), e = 0;
      for (j = 1; j < h_ - 1; j++) for (i = 1; i < w_ - 1; i++) {
        c = j * w_ + i;
        U[c] = (U[c] - .5 * (P[c + 1] - P[c - 1])) * dd; V[c] = (V[c] - .5 * (P[c + w_] - P[c - w_])) * dd;
        e += Math.abs(U[c]) + Math.abs(V[c]);
      }
      for (i = 0; i < w_; i++) { U[i] = V[i] = U[m - 1 - i] = V[m - 1 - i] = 0; }
      for (j = 0; j < h_; j++) { U[j * w_] = V[j * w_] = U[j * w_ + w_ - 1] = V[j * w_ + w_ - 1] = 0; }
      if (e / m < .01 && !ptr.on) { U.fill(0); V.fill(0); P.fill(0); fE = 0; } else fE = 1;
    }

    // 5：静止时的呼吸。没人碰的时候，每隔两三秒字边上有一小撮粒子轻轻松动、飘起一点，再自己落回去
    var breatheTimer = 0;
    function breatheLater() { clearTimeout(breatheTimer); if (FX.breathe) breatheTimer = setTimeout(breathe, 1400 + Math.random() * 1800); }
    function breathe() {
      breatheLater();
      if (!FX.breathe || !ready || ptr.on || running || !N || document.hidden || intro || inFlight() || word.closest('[inert]')) return;
      var k0 = -1;
      for (var tries = 0; tries < 80; tries++) { var c0 = (Math.random() * N) | 0; if (!on[c0] && al[c0] > .15 && al[c0] < .85) { k0 = c0; break; } }
      if (k0 < 0) return;
      var rb = Math.max(4, fontPx * .045), rb2 = rb * rb, ang = -Math.PI / 2 + (Math.random() - .5) * 2.2;
      var bi0 = Math.max(0, Math.floor((hx[k0] - rb) / BC)), bi1 = Math.min(bw - 1, Math.floor((hx[k0] + rb) / BC));
      var bj0 = Math.max(0, Math.floor((hy[k0] - rb) / BC)), bj1 = Math.min(bh - 1, Math.floor((hy[k0] + rb) / BC));
      for (var bj = bj0; bj <= bj1; bj++) for (var q = bStart[bj * bw + bi0]; q < bStart[bj * bw + bi1 + 1]; q++) {
        var k = bItems[q], dx = hx[k] - hx[k0], dy = hy[k] - hy[k0], d2 = dx * dx + dy * dy;
        if (on[k] || d2 > rb2 || Math.random() > 1 - d2 / rb2 * .6) continue;
        var sp = (.5 + Math.random() * .6) * (1 - d2 / rb2 * .5);
        on[k] = 1; list.push(k); x[k] = hx[k]; y[k] = hy[k]; wait[k] = 0; stir[k] = 0;
        vx[k] = Math.cos(ang) * sp + (Math.random() - .5) * .3; vy[k] = Math.sin(ang) * sp + (Math.random() - .5) * .3;
      }
      if (!running) { running = true; requestAnimationFrame(step); }
    }
    // 计算按真实时间走，各种刷新率下快慢一样。基准是 120Hz 屏上的手感：dk 以 1/120 秒为一步，
    // 120Hz 屏上每帧 dk = 1，60Hz 屏上 2，144Hz 屏上约 0.83。
    // （最早按帧计算，同一套参数在 iPhone、Mac 的 120Hz 屏上正好是现在的速度，60Hz 屏上只有一半；
    // 曾按 60Hz 统一过，结果在 120Hz 屏上整体慢了一倍，显得拖沓）。速度的单位是“每 1/120 秒多少像素”
    var intro = false, lastStep = 0;
    function step(now) {
      var p0 = window.__perf ? performance.now() : 0;
      now = now || performance.now();
      var dk = lastStep ? Math.min(Math.max((now - lastStep) / (1000 / 120), .25), 4) : 1;
      lastStep = now; lastDk = dk;
      t += dk / 60;
      if (ptr.on && word.closest('[inert]')) ptr.on = false; // 首页已经切走（藏起来了）：鼠标还停在原处也不再搅，否则会一直逐帧空转
      if (intro) { intro = readOffsets() || entering(); } else if (offs[0] || offs[1] || offs[2]) { offs[0] = offs[1] = offs[2] = 0; }
      var speed = Math.hypot(ptr.vx, ptr.vy) / dk; // 换算成每 1/120 秒划过的像素，各种刷新率下快慢的判断不变
      // 速度不同，影响不同：慢慢划，范围宽、力道柔，墨被整片带着走；快速划过，范围收窄、像刀一样只切开一道细痕
      var fast = Math.min(1, speed / 36);
      var R = Math.max(18, fontPx * .15) * (1 - fast * .5), R2 = R * R, k, i;
      var cap = speed > 14 ? 14 / speed : 1; // 给粒子的冲量有上限，快划不会把一大片墨甩得很远

      // 1. 手指像搅进一池墨：附近的粒子被带着走（粘滞），同时被推开。
      //    鼠标停住不动时也一直在搅：周围的墨被持续推开、绕着它打转，停留处始终是一个翻涌的空洞
      if (ptr.on) {
        var Rh = Math.max(12, fontPx * .1); // 停住时的作用范围
        var RR = Math.max(R, Rh) * 1.6, RR2 = RR * RR;
        // 作用在这一帧手指划过的整条线段上，快划时留下连续的一道，而不是间隔的几个点
        var ax = ptr.x - ptr.vx, ay = ptr.y - ptr.vy, sl2 = ptr.vx * ptr.vx + ptr.vy * ptr.vy;
        var minX = Math.min(ax, ptr.x) - RR, maxX = Math.max(ax, ptr.x) + RR, minY = Math.min(ay, ptr.y) - RR, maxY = Math.max(ay, ptr.y) + RR;
        // 候选：已经离开原位的粒子（位置任意）全部看；还在字上的只看原位落在范围附近格子里的（入场时按字母的上下偏移放宽）
        var nc = 0, c, oLo = Math.min(offs[0], offs[1], offs[2], 0), oHi = Math.max(offs[0], offs[1], offs[2], 0);
        for (i = 0; i < list.length; i++) cand[nc++] = list[i];
        var i0 = Math.min(Math.max(Math.floor(minX / BC), 0), bw - 1), i1 = Math.min(Math.max(Math.floor(maxX / BC), 0), bw - 1);
        var j0 = Math.min(Math.max(Math.floor((minY - oHi) / BC), 0), bh - 1), j1 = Math.min(Math.max(Math.floor((maxY - oLo) / BC), 0), bh - 1);
        for (var bj = j0; bj <= j1; bj++) for (var bb = bj * bw + i0, be = bStart[bj * bw + i1 + 1], q2 = bStart[bb]; q2 < be; q2++) if (!on[bItems[q2]]) cand[nc++] = bItems[q2];
        for (c = 0; c < nc; c++) {
          k = cand[c];
          // 还在字上的粒子，位置按它此刻在字上的位置算（入场时随字母升起）
          var PX = on[k] ? x[k] : hx[k], PY = on[k] ? y[k] : hy[k] + offs[li[k]];
          if (PX < minX || PX > maxX || PY < minY || PY > maxY) continue;
          // 入场时字母还没升出槽的部分看不见，不能被带走
          if (!on[k] && intro && (PY < slots[li[k] * 4 + 1] * H || PY > slots[li[k] * 4 + 3] * H)) continue;
          var u = sl2 > 0 ? Math.max(0, Math.min(1, ((PX - ax) * ptr.vx + (PY - ay) * ptr.vy) / sl2)) : 1;
          var dx = PX - (ax + ptr.vx * u), dy = PY - (ay + ptr.vy * u), d2 = dx * dx + dy * dy;
          if (d2 > RR2) continue;
          var d = Math.sqrt(d2) || 1, m = .7 + seed[k] * .6; // 每颗粒子的“轻重”略有不同，流动时不会保持整齐的网格
          // 作用范围不是正圆：边界随角度和时间起伏，像墨被搅开时不规则的边
          // 作用范围不是正圆，但边界只由位置决定（固定在页面上的空间起伏，不含时间和运动方向）：
          // 鼠标挪一点，缺口只跟着挪一点；停住就不再变；扫过的路径由整条线段留下连续的尾迹
          var shape = 1 + .16 * Math.sin(PX * .043 + PY * .029) + .13 * Math.sin(PX * .071 - PY * .053 + 2.1) + .1 * Math.sin(PX * .11 + PY * .09 + .6) + .06 * Math.sin(PX * .17 - PY * .13) + (seed[k] - .5) * .4;
          var de = d / shape;
          var f = de < R ? (1 - de / R) * (1 - de / R) : 0;
          var h = de < Rh ? (1 - de / Rh) : 0;
          if (!f && !h) continue;
          var drag = .5 * cap, side = .35 + fast * .5; // 快划时更多是往两边劈开，而不是整片带走
          // 停住时周围的墨被推开、绕着手指打转，再叠一点暗流让它翻涌（以前是每帧的随机数，看起来像噪点在原地闪）
          if (h) flow(PX, PY, t * 1.7);
          vx[k] += (ptr.vx * f * drag + (dx / d * (f * side + h * .32) - dy / d * h * .22 + fl[0] * h * .12) * dk) * m;
          vy[k] += (ptr.vy * f * drag + (dy / d * (f * side + h * .32) + dx / d * h * .22 + fl[1] * h * .12) * dk) * m;
          if (!on[k]) { on[k] = 1; list.push(k); disp(hx[k], hy[k]); x[k] = hx[k] + dsp[0]; y[k] = hy[k] + dsp[1] + offs[li[k]]; vx[k] += (Math.random() - .5) * .8; vy[k] += (Math.random() - .5) * .8; }
          wait[k] = 0;   // 还在被搅动的粒子不计时，不会被强制归位
          stir[k] = 2;   // 这一帧和下一帧内不允许落位，避免停在边界的粒子反复“落位—被推开”而跳动
        }
      }

      if (FX.fluid) fluidStep(dk, speed);
      // 2. 液体：离原位越远拉力越弱，能拉出长长的墨丝；离开字形的墨略往下坠；靠近后很快收回
      var n = 0, next = [], damp = Math.pow(.9, dk), dampC = Math.pow(.915, dk), dampH = damp, dampT = Math.pow(.88, dk), dampN = Math.pow(.85, dk);
      var FU = fu, FV = fv, fw = FW, fh = FH, ifc = 1 / FC, fk = 1 - Math.pow(.86, dk); // 流体网格取成局部变量，逐粒子插值时少走闭包
      for (i = 0; i < list.length; i++) {
        k = list[i];
        disp(hx[k], hy[k]); // 原位随液面一起晃，入场时还随字母一起升起
        var ox = hx[k] + dsp[0] - x[k], oy = hy[k] + dsp[1] + offs[li[k]] - y[k], od = Math.sqrt(ox * ox + oy * oy);
        var pull = .021 / (1 + od / 60), dmp = damp;
        // 松手 2 秒后还没回去的，拉力逐渐加大，在 3.5 秒的兜底之前自己流回原位，不会最后一下“跳”回去
        if (wait[k] > 240) pull *= 1 + (wait[k] - 240) / 60;
        // 4：回位编排。松手后拉力先减弱，粒子顺着甩出去的势头自然减速到最高点，
        // 再按离字的远近错开出发：近的先落、远的后到。拉力和阻力都连续变化，不会“停住—再被拽走”。
        // 横向（绕着原位转的方向）的速度另外多减一些：弱拉力下粒子会像行星一样绕着原位兜圈子，
        // 这样只留下甩出去时自带的一点弧度，落回的路线像被抛起又落下，而不是绕原位打转
        var tdmp = 1;
        if (FX.choreo && wait[k] > 1) {
          var dl = Math.min(1, od / fontPx) * 28 + seed[k] * 12; // 出发时刻按离字的远近（相对字号）错开，最晚约 0.33 秒
          var rr = Math.min(1, Math.max(0, (wait[k] - dl) / 30)); rr = rr * rr * (3 - 2 * rr);
          pull = pull * .45 + (Math.max(pull, .011) - pull * .45) * rr;
          // 落回原位附近时阻尼加大：只冲过一点点就停稳，不会整颗穿过字形、从另一边再弹回来
          var nr = 1 - Math.min(1, od / 30);
          dmp = dampH + (dampC - dampH) * rr + (dampN - dampC) * rr * nr;
          if (od > .5) tdmp = dampT / dmp; // 横向总阻尼 = dampT
        }
        // 离开原位的粒子一直在缓慢翻涌（随位置和时间变化的细小流动），不会停在某处一动不动；
        // 快回到原位时这股流动逐渐消失，保证能干净地落回去
        var live = Math.min(1, od / 20) * (.03 + seed[k] * .04) * Math.max(0, Math.min(1, 2 - wait[k] / 90)); // 被搅动时一直翻涌，松开后 0.75 秒内平息
        if (live) flow(x[k], y[k], t); else fl[0] = fl[1] = 0;
        if (fE && od > 2) { // 6：离开原位的粒子跟着流体走（松手后 0.25 秒内逐渐放开，交还给回位的拉力；放得慢了，粒子停在半空时会被残余的流动又带远一截）
          var fb = fk * Math.min(1, od / 14) * Math.max(0, Math.min(1, 1 - wait[k] / 30));
          if (fb > 0) {
            var gx = Math.min(Math.max(x[k] * ifc + 1, 0), fw - 1.001), gy = Math.min(Math.max(y[k] * ifc + 1, 0), fh - 1.001);
            var gi = gx | 0, gj = gy | 0, tx = gx - gi, ty = gy - gj, gc = gj * fw + gi;
            var w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
            var su = FU[gc] * w00 + FU[gc + 1] * w10 + FU[gc + fw] * w01 + FU[gc + fw + 1] * w11;
            var sv = FV[gc] * w00 + FV[gc + 1] * w10 + FV[gc + fw] * w01 + FV[gc + fw + 1] * w11;
            vx[k] += (su - vx[k]) * fb; vy[k] += (sv - vy[k]) * fb;
          }
        }
        vx[k] = (vx[k] + (ox * pull + fl[0] * live) * dk) * dmp;
        vy[k] = (vy[k] + (oy * pull + fl[1] * live + Math.min(od / 40, 1) * .06) * dk) * dmp;
        if (tdmp !== 1) { // 只衰减垂直于回家方向的那部分速度
          var ux = ox / od, uy = oy / od, vt = (vx[k] * -uy + vy[k] * ux) * (1 - tdmp);
          vx[k] += uy * vt; vy[k] -= ux * vt;
        }
        x[k] += vx[k] * dk; y[k] += vy[k] * dk;
        wait[k] += dk;
        if (stir[k]) stir[k]--;
        else if ((od < .5 && vx[k] * vx[k] + vy[k] * vy[k] < .04) || wait[k] > 420) {
          x[k] = hx[k] + dsp[0]; y[k] = hy[k] + dsp[1] + offs[li[k]]; vx[k] = vy[k] = 0; on[k] = 0; continue;
        }
        next.push(k);
        // 交界处的过渡交给字形本身：粒子刚离开一点时，字上只淡淡地开一点口、粒子也很淡，
        // 离开得越远，字上的缺口越实、粒子越清楚。这样交界处是字慢慢“化开”成细粉，而不是一圈粗大的圆点
        var sp = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]);
        // 缺口的墨量随离开的距离连续增加：字上的缺口是一条平滑推进的等值线，像墨被慢慢化开
        // 松手半秒后，停在原位附近、只差几个像素的粒子逐渐“化回”字里：缺口的起算距离慢慢放宽，
        // 疤痕从细处开始平滑地合拢，不会留下一串小坑等到最后才一起消失
        var g0 = .6 + Math.min(3, Math.max(0, wait[k] - 60) / 50);
        var gone = Math.min(1, Math.max(0, (od - g0) / 3.9)); gone = gone * gone * (3 - 2 * gone);
        // 每颗粒子在不同的时刻“脱离”：要么还在字上，要么已经是一颗实心的粒子，没有半透明的中间态，交界处是细碎的颗粒而不是灰色的方块
        var show = gone > seed[k] * .8 + .1 ? 1 : 0;
        // 离开得越远、动得越快，越接近圆点；刚离开或快落回时是一格方块，正好填回自己的缺口
        var move = Math.min(1, od / 8 + sp * .08);
        var rd = move * move * (3 - 2 * move);
        // 层次：每颗粒子另有一个随机数 s2，飘得远的粒子一部分变细、变淡，像散开的墨雾；离字近的仍是实心的墨，
        // 搅开的地方从浓到淡有景深，而不是一片同样大小、同样深浅的点
        var s2 = seed2[k], far = Math.min(1, Math.max(0, (od - 10) / 90));
        far = far * far * (3 - 2 * far);
        // 大小大致保持墨量：近处的圆点比方块略大一点（直径约 1.1～1.5 格），被搅开的地方不会显得发白、变淡
        var size = cell * (1 + rd * (.12 + s2 * .38)) * (1 - far * .3 * (1 - s2));
        // 画的位置：靠近原位时向格子中心靠拢，方块和缺口完全重合；离开后才是它真实的（错开的）位置
        var o = (1 - rd) * (1 - Math.min(1, od / 3));
        var j = n * DS;
        dotData[j] = x[k] + (cx[k] - hx[k]) * o; dotData[j + 1] = y[k] + (cy[k] - hy[k]) * o; dotData[j + 2] = size;
        dotData[j + 3] = (al[k] + (1 - al[k]) * Math.min(1, od / 4)) * show * (1 - far * (.08 + .27 * (1 - s2))); // 字边缘的粒子原本半透明，离开后变成实心
        dotData[j + 4] = rd;
        dotData[j + 5] = vx[k]; dotData[j + 6] = vy[k]; // 沿速度方向拉长（见 dotProg）
        j = n * HS;
        holeData[j] = cx[k]; holeData[j + 1] = cy[k]; holeData[j + 2] = cell * 3; holeData[j + 3] = gone; // 缺口：一团 3 格宽的墨量
        n++;
      }
      list = next;
      if (list.length) viscosity(dk);
      var waves = 0;
      var pd = Math.pow(.6, dk); ptr.vx *= pd; ptr.vy *= pd;
      render(n);
      if (p0) window.__perf.ink(performance.now() - p0);
      if (n) trailHold = 70; else if (trailHold > 0) trailHold -= dk;
      if (!n && !ptr.on && !waves && !intro && !(FX.trail && trailHold > 0) && !fE) {
        running = false; lastStep = 0; trailHold = 0;
        if (FX.trail) { gl.bindFramebuffer(gl.FRAMEBUFFER, fboTrail); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); render(0); }
        if (p0) window.__perf.inkStop(); return;
      }
      requestAnimationFrame(step);
    }

    var building = false;
    // 经页面切换（跨文档过渡）进来的首页：iPhone Safari 上文章页滚动后顶栏、底栏是收缩的，回到首页栏位恢复，视口尺寸在过渡期间还在变。
    // 过渡期间就做画布，量到的是栏位变化中的位置（录屏里：粒子字比真字小一圈、偏高，过半秒 resize 重建才跳到正确位置）。
    // 所以等过渡播完、而且布局连续两次读数一样（视口稳定）再接管；这期间页面上是普通文字，两者本来逐像素重合
    var settling = false;
    function activate() {
      if (ready || building || settling) return;
      if (window.__vt) {
        settling = true;
        var go = function () {
          var key = '', n = 0, t0 = Date.now();
          (function poll() {
            var k = layoutKey() + '|' + innerHeight + '|' + innerWidth;
            n = k === key ? n + 1 : 0; key = k;
            if (n >= 2 || Date.now() - t0 > 1200) { settling = false; activate(); } else setTimeout(poll, 100);
          })();
        };
        window.__vt.finished.then(go, go);
        return;
      }
      if (!cv.parentNode) host.appendChild(cv);
      // 分几帧准备好再接管（见 setup），期间页面上是普通文字
      building = true;
      if (!setup(true, function () {
        building = false;
        if (!ready) takeOver();
        if (layoutKey() !== built) setup(); // 准备期间尺寸变了：按新尺寸再做一次
      })) { building = false; cv.remove(); }
    }
    function takeOver() {
      // 入场动画还在进行：画布逐帧跟着字母升起，期间粒子效果照常可用。按字母此刻的位置画好再换上画布，衔接处不会错开
      intro = readOffsets() || entering();
      render(0);
      word.classList.add('is-liquid');
      ready = true;
      if (intro && !running) { running = true; requestAnimationFrame(step); }
      if (pending) { var p0 = pending; pending = null; track(p0[0] - 1, p0[1]); track(p0[0], p0[1]); }
      breatheLater();
      if (window.__dbg) window.__dbg('takeOver');
      if (root.classList.contains('vt-hero')) guard();
    }
    // 经页面切换进来后的前 3 秒，每帧核对一次画布按什么布局建的、页面现在是什么布局。
    // iPhone Safari 的栏位在这期间还在恢复，字的位置和宽度会变；录屏里画布比真字窄一圈、偏高，半秒后 resize 才重建。
    // 不管是什么触发的，只要布局和建画布时不一致，当帧就重建（同一个任务里重画，不会露出错位的那一帧）
    function guard() {
      var t0 = performance.now();
      (function tick() {
        if (!ready) return;
        if (!inFlight() && !word.closest('[inert]') && word.getBoundingClientRect().width && layoutKey() !== built) { if (window.__dbg) window.__dbg('guard rebuild'); setup(); }
        if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
      })();
    }
    // 字体一加载好就接管（不用等入场动画结束）
    var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fontsReady.then(function () { return document.fonts && document.fonts.load ? document.fonts.load(getComputedStyle(letters[0]).fontWeight + ' 100px ' + getComputedStyle(letters[0]).fontFamily) : null; })
      .catch(function () {})
      .then(function () {
        // 直接打开文章列表时首页藏着：等页面空闲了再准备，不和列表的进场动画抢时间
        if (word.closest('[inert]')) (window.requestIdleCallback || function (fn) { return setTimeout(fn, 800); })(activate, { timeout: 1500 });
        else requestAnimationFrame(activate);
      });
    // 从浏览器缓存里恢复页面（后退、前进）时重新量一次位置
    addEventListener('pageshow', function (e) { if (e.persisted) rebuild(); });
    var resizeTimer;
    addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(rebuild, 150); });
    // 视口变化（Safari 栏位收缩/恢复）：不等 150ms 的防抖，下一帧就核对
    if (window.visualViewport) visualViewport.addEventListener('resize', function () { requestAnimationFrame(rebuild); });
    // 明暗切换后换颜色
    new MutationObserver(function () { if (ready) { inkColor(); if (!running) render(0); } }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  });

  /* ============================== 首页圆点 ==============================
   * 圆点是一滴红墨，入场和交互都按真实物理逐帧计算，按时间积分（60Hz、120Hz 屏幕上速度一样）：
   *   入场：字母快升好时，它从上方受重力加速落下，下落时被拉长；落地时按冲击速度压扁，
   *         小小地弹起一次，再像果冻一样回形停稳。
   *   交互：手指或鼠标划过它附近时，被顺着划动方向带走、沿运动方向拉长，弹簧把它拉回原位。
   * 形变（拉长、压扁）都是有惯性的弹簧，不会从一个形状瞬间跳到另一个形状。静止后停止计算。
   */
  run('dot', function () {
    var word = document.querySelector('.hero-name'), dot = word && word.querySelector('.hero-dot');
    if (!dot || reduceMotion) { if (dot) dot.classList.add('dropped'); return; }
    var x = 0, y = 0, vx = 0, vy = 0;          // 相对原位的位移（px）和速度（px/s），y 向下为正
    var q = 0, vq = 0;                          // 压扁量：>0 横向变宽、竖向变矮
    var s = 1, ang = 0;                         // 沿运动方向的拉长量与方向（平滑跟随速度）
    var falling = false, opacity = 1, running = false, last = 0;
    var fs = 300, size = 30;
    function measure() { fs = parseFloat(getComputedStyle(word).fontSize) || 300; size = dot.offsetHeight || fs * .1; }

    function start() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
    function frame(now) {
      var dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60; last = now;
      for (var n = Math.ceil(dt / (1 / 240)), h = dt / n; n > 0; n--) integrate(h);
      draw();
      var moving = falling || Math.abs(x) + Math.abs(y) > .05 || Math.hypot(vx, vy) > 2 || Math.abs(q) > .002 || Math.abs(vq) > .02 || Math.abs(s - 1) > .002;
      if (moving) return requestAnimationFrame(frame);
      x = y = vx = vy = q = vq = 0; s = 1; running = false;
      dot.style.removeProperty('--t');
    }
    function integrate(h) {
      if (falling) {
        vy += fs * GRAV * h; // 重力
        if (opacity < 1) opacity = Math.min(1, opacity + h / .12);
      } else {
        // 弹簧拉回原位，略欠阻尼：回去时轻微过冲一下
        vx += (-260 * x - 11 * vx) * h; vy += (-260 * y - 11 * vy) * h;
      }
      x += vx * h; y += vy * h;
      if (falling && y >= 0) { // 落地
        var impact = vy;
        y = 0; vx = 0;
        vq += impact / fs * 3.2; // 冲击越大压得越扁
        vy = -impact * .12;      // 小小地弹起一次
        if (impact < fs * .6) { falling = false; vy = 0; } // 第二次落地基本没力气了，交给弹簧停稳
      }
      // 压扁：自己的弹簧，像果冻一样来回一两下
      vq += (-1400 * q - 24 * vq) * h; q += vq * h; // 回形快、晃一下就停
      if (q > .5) { q = .5; vq = Math.min(vq, 0); } else if (q < -.35) { q = -.35; vq = Math.max(vq, 0); }
      // 拉长：跟着速度平滑变化，不会在落地或转向时突然变形
      var sp = Math.hypot(vx, vy), target = 1 + Math.min(sp / fs * .12, .4);
      s += (target - s) * (1 - Math.exp(-h * 22));
      if (sp > fs * .05) ang = Math.atan2(vy, vx);
    }
    function draw() {
      // 形变后让底边仍然贴着原来的位置：落地时不会陷进地面，压扁时是贴着地面压下去
      var ey = (1 - q) * Math.hypot(s * Math.sin(ang), Math.cos(ang) / s);
      var lift = size * (1 - ey) / 2;
      dot.style.opacity = opacity < 1 ? opacity.toFixed(3) : '';
      dot.style.setProperty('--t',
        'translate(' + x.toFixed(2) + 'px,' + (y + lift).toFixed(2) + 'px) rotate(' + ang.toFixed(3) + 'rad) scale(' + s.toFixed(3) + ',' + (1 / s).toFixed(3) + ') rotate(' + (-ang).toFixed(3) + 'rad) scale(' + (1 + q).toFixed(3) + ',' + (1 - q).toFixed(3) + ')');
    }

    // 入场：u、k、n、圆点依次落地，间隔 STAGGER（与 CSS 里字母的延迟间隔一致）。
    // 字母冲过头后在 rise 动画的 LAND 处落回地面（与 CSS 的 82% 一致）；
    // 圆点从 HEIGHT 个字高处落下，用时 FALL 毫秒，所以提前 FALL 毫秒松手，字母还在上升时它就出现了
    var STAGGER = 80, LAND = .82, HEIGHT = 1.3, FALL = 600, GRAV = 2 * HEIGHT / (FALL / 1000) / (FALL / 1000);
    function drop() {
      if (dot.classList.contains('dropped')) return;
      measure();
      falling = true; opacity = 0; y = -fs * HEIGHT; vy = 0; ang = Math.PI / 2;
      draw(); dot.classList.add('dropped'); start();
    }
    function schedule() {
      var letters = word.querySelectorAll('.hero-letter'), el = letters[letters.length - 1];
      if (el) getComputedStyle(el).transform; // 先让浏览器算一次样式，入场动画才会被创建出来
      var a = el && el.getAnimations ? el.getAnimations()[0] : null;
      if (!a) return setTimeout(drop, root.classList.contains('nav-enter') ? 570 : 420);
      var t = a.effect.getComputedTiming();
      if (a.currentTime == null) return a.ready.then(schedule, drop);
      var land = t.delay + t.duration * LAND + STAGGER; // n 落回地面后再过一个间隔（相对动画开始）
      setTimeout(drop, Math.max(0, land - a.currentTime - FALL));
    }
    measure();
    schedule();
    addEventListener('resize', measure);
    // 页内切换回首页时（site.js 的 views）：离开前藏起圆点，大字飞回快落定时再滴一次
    window.__dot = {
      hide: function () {
        falling = false; opacity = 1; x = y = vx = vy = q = vq = 0; s = 1;
        dot.style.removeProperty('--t'); dot.style.opacity = '';
        dot.classList.remove('dropped');
      },
      drop: drop,
      // 圆点跟着飞行的字标一起回来（见 views 的 flyDot）：落定时替身已经停在这里，真圆点直接接上，不再滴一次
      show: function () { dot.classList.add('dropped'); }
    };

    // 交互
    var px = 0, py = 0, pt = 0, has = false;
    function poke(clientX, clientY, t) {
      var pvx = 0, pvy = 0;
      if (has && t > pt) { var dts = Math.max((t - pt) / 1000, 1 / 240); pvx = (clientX - px) / dts; pvy = (clientY - py) / dts; }
      px = clientX; py = clientY; pt = t; has = true;
      // 首页不在显示或正在切换（圆点藏着或由替身代替）：不量位置。量 getBoundingClientRect 会在每次指针移动时逼浏览器先把样式和排版算完
      if (!dot.classList.contains('dropped') || root.classList.contains('views-moving') || dot.closest('[inert]')) return;
      var r = dot.getBoundingClientRect();
      var dx = r.left + r.width / 2 - clientX, dy = r.top + r.height / 2 - clientY, d = Math.hypot(dx, dy) || 1, R = fs * .22;
      if (d > R) return;
      var f = (1 - d / R) * (1 - d / R), sp = Math.hypot(pvx, pvy), cap = sp > fs * 4 ? fs * 4 / sp : 1;
      vx += (pvx * .3 * cap + dx / d * fs * .5) * f; // 顺着划动方向带走，同时被轻轻推开
      vy += (pvy * .3 * cap + dy / d * fs * .5) * f;
      if (!falling) { var lim = fs * .3, m = Math.hypot(x, y); if (m > lim) { x *= lim / m; y *= lim / m; } }
      start();
    }
    addEventListener('pointermove', function (e) { poke(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
    addEventListener('pointerdown', function (e) { has = false; poke(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
    addEventListener('touchmove', function (e) { var t = e.touches[0]; if (t) poke(t.clientX, t.clientY, e.timeStamp); }, { passive: true });
    addEventListener('touchend', function () { has = false; }, { passive: true });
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
    function split(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll('.prose[data-reveal]'), function (prose) {
      var children = Array.prototype.slice.call(prose.children);
      children.forEach(function (child) { child.style.transition = 'none'; child.setAttribute('data-reveal', ''); });
      prose.style.transition = 'none';
      prose.removeAttribute('data-reveal');
      void prose.offsetHeight;
      prose.style.transition = '';
      children.forEach(function (child) { child.style.transition = ''; });
    });
    }
    split(document);

    var pending = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));

    // 判定线放在视口下沿之外，元素一露头就开始浮现：
    // 1. 未浮现的元素带着 translateY(14px)（motion.css），观察器量到的位置比排版位置低 14px，判定线外推 14px 正好抵消；
    //    原来非触屏是视口下沿内收 4% 再加这 14px，靠近底部那一条里已经露出来的段落、标题一直是空白，要再往下滚才出现，
    //    滚到某处停下时底部那一截就空着（桌面 Edge 上看到的）
    // 2. 触屏上（iPhone Safari）悬浮底栏盖住页面底部，观察器的根和 innerHeight 都不含底栏那一截，
    //    整段落在底栏后面的内容会一直不触发：触屏再多外推 96px，让底栏后面的内容一起浮现
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    var edgePad = 14 + (coarse ? 96 : 0);
    function revealEdge() { return innerHeight + edgePad; }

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
    // 浮现用 Web Animations 按“测一次位置、排好顺序、写死延迟”来播，不依赖 CSS 过渡在 Safari 里何时起算：
    // 起始样式（透明、下移、模糊）和延迟都明确写在动画里，fill: backwards 让延迟期间就停在起始样式
    var easeOut = '';
    function show(list, opts) {
      opts = opts || {};
      var navEnter = root.classList.contains('nav-enter');
      var dir = navEnter && root.classList.contains('vt-back') ? -14 : 14;
      var blur = !opts.noBlur && !root.classList.contains('lite');
      var base = opts.base || 0;
      var hold = window.__revealHold ? window.__revealHold - performance.now() : 0; // 页内切到文章：等页面开始浮现再播（见 views）
      if (hold > base) base = hold;
      // 按滚动速度连续缩放：k = 0（慢慢读、进页面）时和原来完全一样；越快 k 越接近 1，时长、模糊、位移、错开一起平滑变小，
      // 快速滑动时一屏里就不会同时挂着一大片半透明发虚的段落。进页面和页内切换的编排（base > 0）不受影响
      var k = base > 0 ? 0 : speedK();
      var dur = 900 - 540 * k, blurPx = 6 - 4.5 * k, rise = dir * (1 - .7 * k);
      if (k > 0) speedUp(k);
      if (!easeOut) easeOut = getComputedStyle(root).getPropertyValue('--ease-out').trim() || 'cubic-bezier(.2,.8,.2,1)';
      // 错开的顺序按“行”算：文章列表里一行拆成日期、标题、摘要、线几个浮现单元，按单元个数排会很快排满上限，后面的行就同时开始；
      // 所以同一行的单元只错开一点点，每换一行才错开一档
      var ord = [], rn = -1, lastRow = null, rp = 0;
      list.forEach(function (el) {
        var row = el.closest ? el.closest('li') : null;
        if (row && row === lastRow) rp++; else { rn++; rp = 0; lastRow = row; }
        ord.push({ n: rn, p: rp });
      });
      list.forEach(function (el, i) {
        var di = (Math.min(ord[i].n, 10) * 60 + Math.min(ord[i].p, 3) * 15) * (1 - k);
        el.style.setProperty('--i', Math.min(ord[i].n, 8));
        if (!el.animate) { settle(el); el.classList.add('in'); return; }
        el.style.transition = 'none';
        el.classList.add('in');
        var from = { opacity: 0, transform: 'translateY(' + rise.toFixed(1) + 'px)' }, to = { opacity: 1, transform: 'none' };
        var thin = el.classList.contains('rule'); // 分隔线只淡入：1px 的线不需要模糊和位移
        if (thin) from = { opacity: 0 };
        else if (blur && blurPx >= .3) { from.filter = 'blur(' + blurPx.toFixed(2) + 'px)'; to.filter = 'none'; }
        var a = el.animate([from, to], { duration: thin ? 700 * dur / 900 : dur, delay: base + di, easing: easeOut, fill: 'backwards' });
        a.__base = thin ? 700 : 900; // 原始时长：加速时按它和目标时长的比例算播放速率
        live.push(a);
        el.__rv = a;
        var end = function () { var j = live.indexOf(a); if (j >= 0) live.splice(j, 1); if (el.__rv !== a) return; el.__rv = null; el.style.transition = ''; el.classList.add('done'); };
        a.onfinish = end; a.oncancel = end;
        // 兜底：动画没按时结束（Safari 没跑完或没画）就强制取消，回到最终样式，不会停在半透明
        setTimeout(function () { if (el.__rv === a) { a.cancel(); } }, base + di + 1500);
      });
      if (window.__dbg) dbgReveal(list);
      if (window.__dbg && list.length) { window.__dbg('浮现 ' + list.length + '个 速度' + vEff().toFixed(2) + 'px/ms k' + k.toFixed(2) + ' 时长' + Math.round(dur) + 'ms 模糊' + blurPx.toFixed(1) + 'px'); dbgSoft(); }
    }

    // 滚动速度：每个 scroll 事件算瞬时速度（px/ms），按时间常数 50ms 平滑；再做一个“峰值保持、按 350ms 时间常数衰减”的有效速度，
    // 惯性滚动减速时有效速度跟着慢慢回落，新进来的段落是逐渐恢复完整效果，不会在减速阶段突然又全部带着模糊淡入
    var sY = scrollY, sT = performance.now(), vS = 0, vPeak = 0, vAt = sT, live = [];
    function trackSpeed() {
      var t = performance.now(), dt = Math.max(1, t - sT), v = Math.abs(scrollY - sY) / dt;
      if (dt > 100) vS = v; else vS += (v - vS) * (1 - Math.exp(-dt / 50));
      vPeak = Math.max(vS, vEff(t)); vAt = t; sY = scrollY; sT = t;
    }
    function vEff(t) { return vPeak * Math.exp(-((t || performance.now()) - vAt) / 350); }
    // 有效速度 1px/ms 以下 k = 0（慢读和现在一样），4px/ms 以上 k = 1，中间用 smoothstep 平滑过渡
    function speedK() { var x = (vEff() - 1) / 3; x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
    // 已经在淡入的元素按同样的比例加速收尾（只加速不减速，updatePlaybackRate 保持当前进度连续，不会跳）
    function speedUp(k) {
      var rate = 900 / (900 - 540 * k);
      live.forEach(function (a) { if (a.playState !== 'finished' && (a.playbackRate || 1) < rate && a.updatePlaybackRate) a.updatePlaybackRate(rate); });
    }
    // ?debug 面板：这一批开始后 2 秒内，视口里同时“发虚”（模糊 ≥ 0.5px 且看得见）的段落最多几个，以及 3 个以上同时发虚持续了多久
    var softRun = 0;
    function dbgSoft() {
      var id = ++softRun, t0 = performance.now(), last = t0, peak = 0, many = 0;
      (function poll() {
        if (id !== softRun) return;
        var n = 0, t = performance.now();
        document.querySelectorAll('[data-reveal].in:not(.done)').forEach(function (el) {
          var r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
          var c = getComputedStyle(el), m = /blur\(([\d.]+)px\)/.exec(c.filter);
          if (m && +m[1] >= .5 && +c.opacity > .05) n++;
        });
        if (n > peak) peak = n; if (n >= 3) many += t - last; last = t;
        if (t - t0 < 2000) requestAnimationFrame(poll); else window.__dbg('发虚 最多同时' + peak + '个 3个以上持续' + Math.round(many) + 'ms');
      })();
    }
    // ?debug 面板：浮现元素（日期、分钟、标题、摘要）每 150ms 的动画状态和计算样式，共 3 秒
    function dbgReveal(list) {
      var rows = list.filter(function (el) { if (!(el.matches && el.matches('li'))) return false; var r = el.getBoundingClientRect(); return r.bottom > innerHeight - 220 && r.top < innerHeight; }).slice(0, 2);
      if (!rows.length) return;
      var n = 0;
      (function tick() {
        rows.forEach(function (li) {
          var idx = Array.prototype.indexOf.call(li.parentNode.children, li);
          var parts = [['time', 'date'], ['.read-min', 'min'], ['.post-title', 'title'], ['.post-desc', 'desc']].map(function (pair) {
            var sel = pair[0];
            var e = li.querySelector(sel); if (!e) return '-';
            var c = getComputedStyle(e);
            return pair[1] + ' ' + (+c.opacity).toFixed(2) + ' ' + (c.filter === 'none' ? 'nf' : 'F');
          });
          var c = getComputedStyle(li), a = li.__rv, bt = Math.round(li.getBoundingClientRect().bottom);
          window.__dbg('rv' + idx + ' b' + bt + ' li ' + (+c.opacity).toFixed(2) + ' ' + (c.transform === 'none' ? 'T0' : 'T') + ' ' + (c.filter === 'none' ? 'nf' : 'F') + ' ' + (a ? (a.playState ? a.playState + '@' + Math.round(a.currentTime) : 'MANUAL') : 'noanim') + (li.classList.contains('done') ? ' done' : '') + ' | ' + parts.join(' / '));
        });
        if (++n < 12) setTimeout(tick, 150);
      })();
    }
    function flush() {
      var vt = window.__vt, list = batch.filter(function (el) { return !el.classList.contains('in'); }); // 已被切换动画直接标为已显示的（共享的标题、摘要、日期）不再浮现
      batch = [];
      // 观察器回调里的顺序不一定是文档顺序（iPhone 上看到过下面的段落先于上面的浮现）：按文档顺序排好再错开
      // 同一屏里已经该浮现、观察器却还没报上来的（回调分了两次到）一并带上，保证整屏按从上到下依次出现
      pending.forEach(function (el) {
        if (el.classList.contains('in') || list.indexOf(el) >= 0 || !el.offsetParent) return;
        var r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < revealEdge()) { observer.unobserve(el); list.push(el); }
      });
      // 文章列表按整体算：列表里有一条该浮现了，同一列表里还没浮现的其余条目一并跟着浮现（不再各自判定，底栏后面、观察器报不上来的条目也不会漏）
      list.slice().forEach(function (el) {
        var ul = el.parentNode;
        if (!ul || !ul.classList || !ul.classList.contains('post-list')) return;
        Array.prototype.forEach.call(ul.children, function (li) {
          if (li.hasAttribute('data-reveal') && !li.classList.contains('in') && list.indexOf(li) < 0 && li.offsetParent) { observer.unobserve(li); list.push(li); }
        });
      });
      list.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
      // 没在显示的视图（首页 / 文章列表放在同一页里，另一个带 inert）里的单元：直接标成已浮现，不参与错开。
      // 否则它们先把错开的档位占满，真正显示的这一页所有行都排在最后一档，同时开始、同时模糊
      var hiddenOnes = list.filter(function (el) { return el.closest && el.closest('.view[inert]'); });
      if (hiddenOnes.length) { hiddenOnes.forEach(function (el) { observer.unobserve(el); showNow(el); }); list = list.filter(function (el) { return hiddenOnes.indexOf(el) < 0; }); }
      // 整页切换（跨文档过渡）进行中：靠前的几个（标题、摘要、日期）照常无模糊地浮现，其余的等过渡播完再浮现，
      // 这样它们能带模糊（iPhone Safari 在过渡中合成模糊图层会画出品红线，所以过渡期间不能模糊；过渡结束后就没这个问题了）
      if (vt && vt.finished && root.classList.contains('nav-enter')) {
        // 过渡中：靠前的几个（标题、摘要、日期）无模糊地浮现；其余的等过渡播完再浮现，并带模糊
        show(list.slice(0, 4), { noBlur: true, base: 150 });
        var later = list.slice(4);
        if (later.length) {
          var go = function () { show(later); };
          vt.finished.then(go, go);
        }
        return;
      }
      show(list);
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var above = entry.boundingClientRect.bottom <= 0;
        if (!entry.isIntersecting && !above) return;
        observer.unobserve(entry.target);
        if (above) showNow(entry.target); // 跳转越过的元素直接显示，往回看不会是空白
        else if (batch.push(entry.target) === 1) requestAnimationFrame(flush);
      });
    }, { rootMargin: '0px 0px ' + edgePad + 'px 0px', threshold: 0 }); // threshold 0：很高的元素（大图、长代码块）露头就算，不用先露出自身高度的 1%
    pending.forEach(function (el) { observer.observe(el); });

    // 元素从视口下方直接跳到上方时观察器不会回调，滚动时补一次检查
    // 先把位置全部读完再统一改样式：边读边改，每改一个都会让下一次读位置强制重算布局，快速滑过长文章时会卡在这里
    var checking = false;
    function sweep() {
      checking = false;
      var jumped = [];
      pending = pending.filter(function (el) {
        if (el.classList.contains('in')) return false;
        if (el.getBoundingClientRect().bottom > 0) return true;
        jumped.push(el);
        return false;
      });
      jumped.forEach(function (el) { observer.unobserve(el); showNow(el); });
      if (!pending.length) removeEventListener('scroll', onScroll);
    }
    function onScroll() { trackSpeed(); if (!checking) { checking = true; requestAnimationFrame(sweep); } }
    addEventListener('scroll', onScroll, { passive: true });

    // 页内打开文章时，新放进来的内容也按同样的方式浮现
    window.__revealWatch = function (scope) {
      split(scope);
      scope.querySelectorAll('[data-reveal]:not(.in)').forEach(function (el) { if (pending.indexOf(el) < 0) pending.push(el); observer.observe(el); });
      addEventListener('scroll', onScroll, { passive: true });
    };
    // visible 为真时（页内切换途中掉头回到这篇文章），重置后浮现观察器马上就会判为“已进入视口”的那些直接恢复原样：
    // 屏幕上已经看得见的部分不重置，否则会一闪；判断和观察器一致（按未浮现时的位置加上切换起始帧的位移 dy、判定线同 revealEdge），落定后和播完再进来一样
    window.__revealReset = function (scope, visible, dy) {
      var els = Array.prototype.slice.call(scope.querySelectorAll('[data-reveal].in'));
      if (!els.length) return;
      els.forEach(function (el) {
        if (el.__rv) { el.__rv.oncancel = null; el.__rv.cancel(); el.__rv = null; }
        observer.unobserve(el);
        el.style.transition = 'none';
        el.style.removeProperty('--i');
        el.classList.remove('in', 'done');
      });
      void scope.offsetHeight;
      if (visible) els.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom + (dy || 0) > 0 && r.top + (dy || 0) < revealEdge()) el.classList.add('in', 'done');
      });
      void scope.offsetHeight;
      els.forEach(function (el) { el.style.transition = ''; });
      window.__revealWatch(scope);
    };
  });

  /* ============================== 直接打开的文章页：返回 ==============================
     首页、文章列表那个页面里打开的文章由 views 负责；这里管的是单独加载的文章页（刷新、从首页整页跳过来等） */
  run('backLink', function () {
    if (document.querySelector('.view[data-view]') || !document.querySelector('.back-link')) return;
    var st = history.state;
    if (!st || !st.from) {
      var ref = '';
      try { var u = new URL(document.referrer); if (u.origin === location.origin) ref = u.pathname; } catch (e) {}
      if (ref === '/') {
        st = withState(st, { from: '/', back: history.length > 1 });
        try { history.replaceState(st, ''); } catch (e) {}
      }
    }
    window.__backLink(document, st);
    // 在首页里打开的文章刷新过以后，前面那条首页记录和这一页在浏览器看来还是同一个文档：后退时只改了地址、内容不变。
    // 这时按那个地址重新加载（history.state 还在，首页会回到原来的滚动位置）
    var here = location.pathname;
    addEventListener('popstate', function () { if (location.pathname !== here) location.reload(); });
    // 上一条历史记录就是来源页：直接后退，和浏览器的返回键完全一样，来源页的滚动位置也原样回来
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a.back-link'), s = history.state;
      if (a && s && s.back && s.from === a.pathname) { e.preventDefault(); history.back(); }
    });
  });

  /* ============================== 首页 ⇄ 文章 ==============================
   * 两个视图在同一个页面里（_includes/views.html），点“首页”“文章”“全部 →”或顶栏字标时不重新加载，直接切换：
   *   旧视图淡出并轻轻离开，新视图浮现；首页大字标和顶栏小字标之间由一个替身飞过去；导航下划线按方向擦过去。
   * 所有动画共用一条时间线（同样的时长，用关键帧的位置错开先后），中途再点另一个就整体原路倒回，
   * 停在哪一头就切成哪个视图。浏览器的前进、后退同样走这套动画；iPhone 上滑动返回时 Safari 已经播了自己的动画，直接切换。
   */
  run('views', function () {
    var views = Array.prototype.slice.call(document.querySelectorAll('.view[data-view]'));
    if (views.length < 2 || !history.pushState) return;
    var nav = document.querySelector('.site-nav'), wordmark = document.querySelector('.wordmark');
    var container = views[0].parentNode;
    var current = views.filter(function (v) { return !v.hasAttribute('inert'); })[0] || views[0];
    var fx = null; // { from, to, views, anims, sTo, flyer, ghosts, hidden, p, v }
    try { history.scrollRestoration = 'manual'; } catch (e) {}

    function viewFor(path) { return views.filter(function (v) { return v.getAttribute('data-path') === path; })[0] || null; }
    function viewHome() { return views.filter(isHome)[0]; }
    function isHome(v) { return v.getAttribute('data-view') === 'home'; }
    function isArticle(path) { return /^\/posts\/\d{4}\//.test(path); }
    function depth(v) { var p = v.getAttribute('data-path'); return p === '/' ? 0 : isArticle(p) ? 2 : 1; }

    // 文章在本页打开：取回文章页，把它 <main> 里的内容放进一个新视图（取过的留着，来回切换不用再取）
    var loading = {}; // 正在取的文章：按下时开始取、松开时又要，两次用同一个请求，不会做出两个视图
    function load(path) {
      var have = viewFor(path);
      if (have) { attach(have); return Promise.resolve(have); }
      if (loading[path]) return loading[path];
      var p = loading[path] = fetch(path, { credentials: 'same-origin' }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      }).then(function (html) {
        var have2 = viewFor(path);
        if (have2) return have2;
        var doc = new DOMParser().parseFromString(html, 'text/html'), main = doc.querySelector('main');
        if (!main) throw new Error('no main');
        var v = document.createElement('div');
        v.className = 'view';
        v.setAttribute('data-view', 'article');
        v.setAttribute('data-path', path);
        v.setAttribute('data-title', doc.title);
        v.setAttribute('inert', '');
        while (main.firstChild) v.appendChild(document.adoptNode(main.firstChild));
        // KaTeX 正在取（或本页还没有）就等它连同 render.js、字体一起到齐：katex.min.js 先到、render.js 还没到时直接挂上去，公式会是原文
        if (needMath(doc) && (mathP || !window.katex || !window.__math)) return loadMath(doc).then(function () { return finish(v); });
        return finish(v);
      });
      p.then(function () { delete loading[path]; }, function () { delete loading[path]; });
      return p;
    }
    // 含公式的文章（head 里有 katex 样式表）：本页还没有 KaTeX 就先取回来，连字体一起等到，再渲染，免得挂上去之后高度变化
    function needMath(doc) { return !!doc.querySelector('link[href*="katex.min.css"]'); }
    var mathP = null;
    function loadMath() {
      if (mathP) return mathP;
      var base = new URL('../katex/', document.querySelector('script[src*="site.js"]').src).href;
      function tag(name, attrs) { return new Promise(function (ok) { var e = document.createElement(name); for (var k in attrs) e[k] = attrs[k]; e.onload = e.onerror = ok; document.head.appendChild(e); }); }
      mathP = Promise.all([tag('link', { rel: 'stylesheet', href: base + 'katex.min.css' }), tag('script', { src: base + 'katex.min.js', async: false }).then(function () { return tag('script', { src: base + 'render.js', async: false }); })]).then(function () {
        if (!document.fonts || !document.fonts.load) return;
        var fonts = Promise.all([document.fonts.load('1em KaTeX_Main'), document.fonts.load('italic 1em KaTeX_Math')]);
        return Promise.race([fonts, new Promise(function (ok) { setTimeout(ok, 1500); })]);
      });
      return mathP;
    }
    // 取过的文章不在显示时从页面上拿下来（只留在 views 里），要去的时候再放回去：
    // 一直挂着的话，藏起来的整篇文章（公式文章有几千个节点）每次重算样式、排版、明暗切换复制页面都要带上它，
    // 而且 KaTeX 给读屏准备的那份公式是绝对定位的，会越出隐藏视图，把首页的滚动范围撑长
    function attach(v) {
      if (v.parentNode) return;
      container.appendChild(v);
      setTimeout(function () { void v.offsetHeight; }, 0); // 和 finish 一样，先排一次版，不留到切换开始那一下
    }
    function finish(v) {
      return Promise.resolve(v).then(function (v) {
        // 先在脱离文档的状态下处理好（段落拆分里有强制排版，挂上去再做要给整篇文章排一次版，手机上要一百多毫秒），再挂上去
        if (window.__math) window.__math(v);
        if (window.__cjk) window.__cjk(v);
        if (window.__prose) v.querySelectorAll('.prose').forEach(window.__prose);
        if (window.__revealWatch) window.__revealWatch(v);
        adoptBar(v);
        container.appendChild(v);
        views.push(v);
        setTimeout(function () { void v.offsetHeight; }, 0); // 第一次排版（整篇文章）放在这里做，不留到切换开始那一下
        return v;
      });
    }

    // 阅读进度条：本页打开的文章用这里的（页面直接打开的文章由 progress 模块负责）。
    // 整页只留一根，挂在 body 上，不放在视图里：视图切换时带着 transform，fixed 的进度条会改成相对视图定位；
    // Safari 里切换途中滚动过、视图的 transform 撤掉以后，它还停在按旧位置算的地方（进度条错位）。放在视图外面就没有这层关系
    var pbar = null, barQueued = false;
    function adoptBar(v) {
      Array.prototype.forEach.call(v.querySelectorAll('.read-progress'), function (b) {
        if (pbar) { b.parentNode.removeChild(b); return; }
        pbar = b; document.body.appendChild(b);
      });
    }
    views.forEach(adoptBar);
    function bar() {
      barQueued = false;
      if (!pbar) return;
      var show = !fx && !!current && current.getAttribute('data-view') === 'article'; // 切换途中和不在文章上时藏起来，落定后按此刻的滚动位置重画
      if (pbar.hidden === show) pbar.hidden = !show;
      if (!show) return;
      var max = root.scrollHeight - innerHeight;
      pbar.style.transform = 'scaleX(' + (max > 0 ? Math.min(Math.max(scrollY / max, 0), 1) : 0).toFixed(3) + ')';
    }
    bar();
    addEventListener('scroll', function () { if (!barQueued) { barQueued = true; requestAnimationFrame(bar); } }, { passive: true });

    // 标题、导航高亮、body 上的 home 类（顶栏小字标的显隐靠它）跟着“要去的”视图走，倒回时立刻改回来
    function chrome(v, toLeft) {
      document.title = v.getAttribute('data-title') || document.title;
      document.body.classList.toggle('home', isHome(v));
      if (nav) {
        nav.classList.toggle('to-left', !!toLeft);
        nav.querySelectorAll('a').forEach(function (a) {
          var path = v.getAttribute('data-path');
          var on = a.pathname === path || (a.pathname === '/posts/' && isArticle(path));
          if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
      }
    }

    // ---------- 字标替身 ----------
    function baseline(el) {
      var probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      el.appendChild(probe);
      var y = probe.getBoundingClientRect().top;
      probe.remove();
      return y;
    }
    function headerBottom() { var h = document.querySelector('.site-header'); return h ? h.getBoundingClientRect().bottom : 0; }
    function textWidth(text, f) {
      var m = document.createElement('span');
      m.className = 'brand-flyer';
      m.style.cssText = 'visibility:hidden;font-size:' + f + 'px;letter-spacing:0';
      m.textContent = text;
      document.body.appendChild(m);
      var w = m.getBoundingClientRect().width;
      m.remove();
      return w;
    }
    // 首页大字：只要还有一部分露在顶栏下方、屏幕之内就飞（用户要求）。被顶栏挡住的那截在替身上也先裁掉（见 makeFlyer 的 cut），
    // 不会从顶栏后面突然冒出来；整个藏在顶栏后面或滚出屏幕时才不飞
    // 每个字母单独量位置：大字的字母各在自己的槽里（不参与字距调整），顶栏小字标是一整段文字（k 和 n 之间有字距调整），
    // 用一个统一字距的替身去飞，k 和 n 会在途中粘在一起、落地时再突然分开。所以替身也拆成三个字母，各飞各的
    function heroBox(v) {
      var letters = v.querySelectorAll('.hero-letter'), word = v.querySelector('.hero-word');
      if (letters.length < 2 || !word) return null;
      var r = word.getBoundingClientRect();
      var hb = headerBottom();
      if (!r.width || r.bottom <= hb + 2 || r.top >= (window.__fold ? __fold() : innerHeight) - 2) return null;
      var f = parseFloat(getComputedStyle(letters[0]).fontSize);
      var xs = Array.prototype.map.call(letters, function (el) { return el.getBoundingClientRect().left; });
      // 每个字母能露出来的右边界：槽会把超出的部分裁掉（k 的斜腿比它的字宽长，伸进 n 的位置，在大字里被槽裁平）
      var clip = Array.prototype.map.call(letters, function (el) { return el.parentNode.getBoundingClientRect().right; });
      var dot = v.querySelector('.hero-dot'), dr = dot ? dot.getBoundingClientRect() : null;
      return { xs: xs, clip: clip, cut: hb, chars: Array.prototype.map.call(letters, function (el) { return el.textContent; }), base: baseline(letters[0]), f: f, dot: dr && dr.width ? dr : null };
    }
    function wordmarkBox() {
      if (!wordmark) return null;
      var r = wordmark.getBoundingClientRect(), f = parseFloat(getComputedStyle(wordmark).fontSize);
      if (!r.width) return null;
      var node = Array.prototype.filter.call(wordmark.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); })[0];
      if (!node) return null;
      var text = node.textContent, start = text.search(/\S/), xs = [], chars = [], range = document.createRange();
      for (var i = start; i < text.length && /\S/.test(text[i]); i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        xs.push(range.getBoundingClientRect().left);
        chars.push(text[i]);
      }
      return { xs: xs, chars: chars, base: baseline(wordmark), f: f };
    }
    var lift = null; // 替身行高为 1 时，基线离顶边的距离 / 字号
    var inkLeft = {}; // 每个字母墨迹左缘离起笔点的距离 / 字号
    function measureInk(sp) {
      var c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(sp);
      c.font = cs.fontStyle + ' ' + cs.fontWeight + ' 1000px ' + cs.fontFamily;
      // 不用 measureText 的 actualBoundingBoxLeft：Safari（WebKit）只报超出字宽的那部分墨迹，字母墨迹在起笔点右边时一律给 0，
      // 替身就按下一个字母的框左缘裁，u、k 的右边比真字少一截（电脑上约 4px、手机上 1～2px），交接淡入淡出时字边会跳一下。
      // 改成把字画出来，直接找第一列有墨的像素，各浏览器结果一致
      return function (ch) {
        if (!(ch in inkLeft)) {
          var S = 200, cv = document.createElement('canvas'); cv.width = S * 2; cv.height = S * 2;
          var g = cv.getContext('2d', { willReadFrequently: true });
          g.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + S + 'px ' + cs.fontFamily; g.textBaseline = 'alphabetic';
          var ox = S / 2; g.fillText(ch, ox, S * 1.5);
          var d = g.getImageData(0, 0, cv.width, cv.height).data, first = -1;
          for (var x = 0; x < cv.width && first < 0; x++) for (var y = 0; y < cv.height; y++) if (d[(y * cv.width + x) * 4 + 3] > 0) { first = x; break; }
          var v = first < 0 ? -c.measureText(ch).actualBoundingBoxLeft / 1000 : (first - ox) / S;
          if (document.fonts && document.fonts.status !== 'loaded') return v; // 字体还没到：先用着，不缓存
          inkLeft[ch] = v;
        }
        return inkLeft[ch];
      };
    }
    // 替身字母的可见宽度：不能超过下一个字母墨迹的左缘（k 的斜腿伸出字宽，不裁的话途中会压进 n），
    // 大字那头再按槽的裁切。两头都按真实样子裁，宽度、位置、字号又都随进度线性变化，k 和 n 之间的空隙从头到尾不会变成负的，落地时也没有东西突然消失
    function widths(box, ink) {
      return box.xs.map(function (x, i) {
        var w = box.clip ? box.clip[i] - x : box.f * 2;
        if (i + 1 < box.xs.length) w = Math.min(w, box.xs[i + 1] + ink(box.chars[i + 1]) * box.f - x);
        return Math.max(w, 0);
      });
    }
    // 字号不再逐帧变：替身按两头中较大的字号排好版，飞行时只用 transform 缩放（合成线程完成，不触发文字重排和布局）。
    // 位置、字号、裁切宽度仍然随进度线性变化，所以中间补若干关键帧，和原来逐帧改 fontSize/width 的画面一致
    var FLY_STEPS = 16;
    function flyFrames(from, to, i, wa, wb, F, cw) {
      var K = [], CUT = [], CH = [];
      for (var n = 0; n <= FLY_STEPS; n++) {
        var p = n / FLY_STEPS, f = from.f + (to.f - from.f) * p, k = f / F;
        var x = from.xs[i] + (to.xs[i] - from.xs[i]) * p, y = (from.base - lift * from.f) + ((to.base - lift * to.f) - (from.base - lift * from.f)) * p;
        var w = wa[i] + (wb[i] - wa[i]) * p;
        K.push({ offset: p, transform: 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + k.toFixed(5) + ')' });
        var t = (w / k - cw).toFixed(2);
        CUT.push({ offset: p, transform: 'translateX(' + t + 'px)' });
        CH.push({ offset: p, transform: 'translateX(' + (-t).toFixed(2) + 'px)' });
      }
      return [K, CUT, CH];
    }
    function makeFlyer(from, to, opts) {
      if (from.chars.join('') !== to.chars.join('')) return null;
      var el = document.createElement('span');
      el.className = 'brand-flyer-group';
      el.setAttribute('aria-hidden', 'true');
      var box = document.createElement('span'); // 见下面的 cut：整组的裁线也用两层反向的位移来做
      box.className = 'brand-flyer-shift';
      el.appendChild(box);
      var anims = [];
      from.chars.forEach(function (c, i) {
        var sp = document.createElement('span');
        sp.className = 'brand-flyer';
        sp.textContent = c;
        box.appendChild(sp);
      });
      document.body.appendChild(el);
      // 基线离顶边的距离按替身实际排版的字号（两头较大的那个）量：基线位置会取整到像素，换个字号量再按比例换算会差零点几到几像素，
      // 落定时就是一次小瞬移（手机上首页大字落地差近 1px）。这样大字那头缩放系数为 1，基线和真元素一致
      var F = Math.max(from.f, to.f), sp0 = box.firstChild;
      sp0.style.fontSize = F.toFixed(2) + 'px';
      lift = (baseline(sp0) - sp0.getBoundingClientRect().top) / F;
      var ink = measureInk(box.firstChild), wa = widths(from, ink), wb = widths(to, ink);
      var ka = from.f / F, kb = to.f / F;
      Array.prototype.forEach.call(box.children, function (sp, i) {
        sp.style.fontSize = F.toFixed(2) + 'px';
        sp.style.transformOrigin = '0 0';
        // 右边的裁切不再逐帧改宽度（宽度只能在主线程播，每帧都要重新排版、重画大字）。改成三层，全部只动 transform：
        // 外层（字母本身）宽度固定为全程最大的可见宽度 cw，裁掉左边；中间层同样宽，向左挪 cw - 可见宽度，它的右边就是裁线；
        // 最里面的字再反向挪回来，位置不变。两条位移用同样的关键帧和缓动，任何时刻都正好抵消
        var cw = Math.ceil(Math.max(wa[i] / ka, wb[i] / kb)) + 2;
        var cut = document.createElement('span'), ch = document.createElement('span');
        cut.className = 'brand-flyer-cut'; ch.className = 'brand-flyer-ch';
        ch.textContent = sp.textContent; sp.textContent = '';
        cut.appendChild(ch); sp.appendChild(cut);
        sp.style.width = cut.style.width = cw + 'px';
        var ff = flyFrames(from, to, i, wa, wb, F, cw);
        anims.push(sp.animate(ff[0], opts), cut.animate(ff[1], opts), ch.animate(ff[2], opts));
      });
      // 大字那头：顶栏底边以上的部分本来被顶栏盖着，替身在那一刻也从顶栏底边裁起；裁线随进度线性收到 0（顶栏那头不裁）。
      // 大字完整露出时，字母顶端始终在裁线下面，这条裁线不会裁到任何东西
      // 裁线也不用 clip-path（同样只能在主线程播）：整组往下挪 cut，它的上边（contain: paint 的裁切边）就是裁线，里面那层再往上挪回来
      var cut = function (b, s) { return { transform: 'translateY(' + (s * (b.cut || 0)).toFixed(2) + 'px)' }; };
      anims.push(el.animate([cut(from, 1), cut(to, 1)], opts), box.animate([cut(from, -1), cut(to, -1)], opts));
      return { el: el, box: box, anims: anims, from: from, to: to };
    }

    // ---------- 圆点跟着字标飞 ----------
    // 顶栏的小字标没有圆点。回首页时，圆点从顶栏 n 的右下角冒出来，始终待在“句号”的位置上跟着字母一起飞、一起长大，
    // 途中往上跳起一道小弧线，在字母落定前一点落回原位、压扁回弹停稳；离开首页时正好倒过来：先蹲一下起跳，飞向顶栏、缩小消失。
    // 它是字标替身里的一员，和字母共用同一条进度，所以随时可以打断、原路倒回
    // cur：途中改主意时圆点替身此刻的位置和缩放（{ x, y, sx, sy }）。路径照常，只是起点挪到 cur，偏差随进度线性收掉
    function flyDot(group, hero, mark, opts, toHome, cur) {
      if (!hero.dot || !mark) return null;
      var d = hero.dot, n = hero.xs.length - 1, size = d.width;
      var k = mark.f / hero.f; // 顶栏一端按字号等比缩小
      // 圆点在两头的位置（左上角）：大字这头量真圆点；顶栏这头按字号把它相对 n 的位置等比缩小
      var hx = d.left, hy = d.top;
      var tx = mark.xs[n] + (d.left - hero.xs[n]) * k, ty = mark.base + (d.top - hero.base) * k;
      var LAND = .86; // 圆点在这一刻落回原位（字母还差一点才完全停稳）
      function lerp(a, b, t) { return a + (b - a) * t; }
      function f(p, sx, sy) {
        var g = lerp(k, 1, p); // 此刻字号相对大字的比例：圆点跟着字母一起长大
        var x = lerp(tx, hx, p), y = lerp(ty, hy, p);
        var u = Math.min(p / LAND, 1);
        y -= hero.f * .16 * g * Math.sin(Math.PI * u); // 跳起的弧线
        var sc = g * Math.min(1, p / .22); // 刚离开顶栏时从一点长出来
        // (x, y) 是此刻按比例缩小后的圆点左上角。替身本身是大字尺寸的盒子、以底边中点为原点缩放，
        // 所以要把盒子的底边中点对到缩小后圆点的底边中点上，圆点和 n 的距离才会跟着字号一起按比例缩放
        x += size * (g - 1) / 2; y += size * (g - 1);
        return { offset: p, x: x, y: y, sx: sc * sx, sy: sc * sy };
      }
      var K = [];
      for (var i = 0; i <= 12; i++) K.push(f(LAND * i / 12, 1, 1));
      // 落地：压扁、回弹、停稳
      K.push(f(.91, 1.32, .72), f(.955, .92, 1.08), f(1, 1, 1));
      // 途中改主意：只走剩下的那一段路径。原来从全程起点（大字或顶栏）重走一遍、再用偏移线性掰回来，
      // 圆点会先缩到一点、又鼓起来再缩小，在字标旁闪一下
      if (cur && cur.p != null) {
        var pc = toHome ? Math.min(cur.p, .98) : Math.max(cur.p, .02), c0 = f(pc, 1, 1);
        if (toHome) { K = [c0].concat(K.filter(function (x) { return x.offset > pc; })); K = K.map(function (x) { return { offset: (x.offset - pc) / (1 - pc), x: x.x, y: x.y, sx: x.sx, sy: x.sy }; }); }
        else { K = K.filter(function (x) { return x.offset < pc; }).concat([c0]); K = K.map(function (x) { return { offset: x.offset / pc, x: x.x, y: x.y, sx: x.sx, sy: x.sy }; }); }
      }
      if (!toHome) K = K.map(function (x) { return { offset: +(1 - x.offset).toFixed(4), x: x.x, y: x.y, sx: x.sx, sy: x.sy }; }).reverse();
      var d0 = cur ? { x: cur.x - K[0].x, y: cur.y - K[0].y, sx: cur.sx - K[0].sx, sy: cur.sy - K[0].sy } : { x: 0, y: 0, sx: 0, sy: 0 };
      K = K.map(function (q) {
        var w = 1 - q.offset;
        return { offset: q.offset, transform: 'translate(' + (q.x + d0.x * w).toFixed(2) + 'px,' + (q.y + d0.y * w).toFixed(2) + 'px) scale(' +
          (q.sx + d0.sx * w).toFixed(4) + ',' + (q.sy + d0.sy * w).toFixed(4) + ')' };
      });
      var el = document.createElement('span');
      el.className = 'dot-flyer';
      el.style.width = el.style.height = size.toFixed(2) + 'px';
      group.appendChild(el);
      return { el: el, anim: el.animate(K, opts), toHome: toHome };
    }

    // ---------- 两个视图共有的元素：同一篇文章的标题、日期、摘要，区块小标题 ----------
    // 旧位置和新位置各复制一份（替身），沿着同一条进度从旧位置移到新位置并交叉淡化；真元素在过程中先藏起来
    function shared(v) {
      // 声明式：模板里写 data-shared="title|date|min|dot|desc|label" 的元素就是共享元素，key = 所属文章的路径 + 种类
      // （label 和列表顶线按出现顺序编号配对，见下）。新增共享元素只要在模板里加这个属性，替身、跨页命名、自动检查都会跟着覆盖
      var list = [], art = v.getAttribute('data-view') === 'article', nLabel = 0, nTop = 0;
      v.querySelectorAll('[data-shared]').forEach(function (el) {
        var kind = el.getAttribute('data-shared');
        // 区块小标题按出现顺序一一配对：置顶文章 ⇄ 置顶文章，最近文章 ⇄ 文章页第一个年份（没有置顶时就是第一个对第一个）。
        // 文字不同的（最近文章 ⇄ 2026）也飞：两个替身沿同一条路径交叉淡化，见 morphs 里的 isLabel
        if (kind === 'label') { list.push({ key: 'label' + (nLabel++), el: el }); return; }
        // 每个列表最上面那条线：首页 ⇄ 文章列表之间按出现顺序一一配对（置顶 ⇄ 置顶，最近文章 ⇄ 最新年份；没有置顶时就是最近文章 ⇄ 最新年份）。
        // key 里不带 |（那是文章行的 key），以 rule 结尾走分隔线分支
        if (kind === 'toprule') { if (!art) list.push({ key: 'top' + (nTop++) + 'rule', el: el }); return; }
        var row = art ? v : el.closest('.post-row');
        var owner = art ? v.getAttribute('data-path') : row && row.pathname;
        if (owner) list.push({ key: owner + '|' + kind, el: el });
      });
      return list;
    }
    function docTop(el) { return el.getBoundingClientRect().top + scrollY; }
    function onScreen(r) { return r.width > 0 && r.bottom > headerBottom() + 2 && r.top < (window.__fold ? __fold() : innerHeight) - 2; } // 露出一部分就飞（替身在顶栏下面，被挡住的那截照样挡着）
    // 首页 → 文章页（往前走）：视口上沿、下沿外各一屏内也算“近”，两页同一篇文章只要有一头在视口里、另一头在附近，就从/向真实位置飞。
    // 文章页 → 首页（往回走）：起点必须在文章页画面里（目标在首页附近即可，飞到画面外的位置）；文章页画面外的，首页里原位淡入
    function near(r) { return r.width > 0 && r.bottom > headerBottom() + 2 - innerHeight && r.top < (window.__fold ? __fold() : innerHeight) + innerHeight; }
    // 元素此刻被祖先的 transform 缩放了多少。点开文章的那一下，整行正按着（.post-row:active 缩到 0.985，松开后 220ms 才回到 1），
    // 量到的框是缩小后的，字号却还是原来的。替身要按没缩放时的宽度排版，再用同样的缩放摆上去，否则同样的字放进窄了一截的框里，换行就变了
    function visScale(el) {
      var k = 1;
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) { var t = getComputedStyle(n).transform; if (t && t !== 'none') k *= new DOMMatrix(t).a || 1; }
      return k;
    }
    // r 是屏幕上的框，k 是此刻的缩放（见 visScale）：替身按 r.width / k 排版，和真元素没缩放时一样宽
    function ghost(el, r, k) {
      var c = el.cloneNode(true), cs = getComputedStyle(el);
      c.removeAttribute('id');
      c.removeAttribute('data-reveal');
      c.classList.add('morph-ghost');
      ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'color', 'letterSpacing', 'lineHeight', 'textAlign', 'whiteSpace', 'textTransform', 'fontVariantNumeric',
        // 换行方式也要一样：文章大标题、摘要用 text-wrap: balance，替身不带它会按满宽换行（“……开源协 / 议”），落地后又突然变成均衡的两行
        'textWrap', 'textWrapMode', 'textWrapStyle', 'wordBreak', 'overflowWrap', 'lineBreak', 'hyphens', 'textIndent', 'fontFeatureSettings', 'fontKerning', 'textRendering', 'wordSpacing'].forEach(function (k) { if (cs[k]) c.style[k] = cs[k]; });
      c.style.boxSizing = 'border-box'; ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].forEach(function (k) { c.style[k] = cs[k]; });
      c.style.width = r.width / (k || 1) + 'px';
      // 列表标题末尾的 → 平时透明，悬停时才出现：点下去那一刻它正露着，替身要从同样的样子出发，落地途中再淡出（见 recolor）
      var sa = el.querySelector('.post-arrow'), ca = c.querySelector('.post-arrow');
      if (sa && ca) { var as = getComputedStyle(sa); ca.style.transition = 'none'; ca.style.opacity = as.opacity; ca.style.transform = as.transform; }
      // 搜索结果里的高亮 <mark>：它的样子来自 .search 下的规则，替身放在 .morph-layer 里就不归那条规则管了，会掉回浏览器默认的黄底黑字。
      // 把此刻的样子写进替身，落地途中再退成新元素的样子（见 recolor）
      var sm = el.querySelectorAll('mark'), cm = c.querySelectorAll('mark');
      Array.prototype.forEach.call(cm, function (m, i) {
        var ms = sm[i] && getComputedStyle(sm[i]);
        if (!ms) return;
        ['color', 'backgroundColor', 'borderRadius', 'paddingLeft', 'paddingRight', 'marginLeft', 'marginRight'].forEach(function (k) { m.style[k] = ms[k]; });
        m.style.transition = 'none';
      });
      ghostLayer().appendChild(c);
      return c;
    }
    // 替身都放进一个铺满屏幕、排版独立的层（见 transitions.css 的 .morph-layer）：做替身时边加边量，
    // 直接放在 body 下每加一个都要让整页重新排版一次，放在这一层里只排这一层
    var layer = null;
    function ghostLayer() {
      if (!layer || !layer.isConnected) { layer = document.createElement('div'); layer.className = 'morph-layer'; document.body.appendChild(layer); }
      return layer;
    }
    // 列表标题不悬停时的颜色：悬停只改 .post-title 自己的颜色，不悬停时它跟整行一样（继承）。切换途中悬停照常生效，
    // 新视图里那行可能正被指着，直接量标题会量到强调色或过渡到一半的颜色
    function restColor(b) {
      var row = b.classList.contains('post-title') && b.closest('.post-row');
      return getComputedStyle(row || b).color;
    }
    // 切换途中悬停照常生效。列表标题在飞的时候真标题藏着（morph-src），屏幕上是替身，所以替身要跟着它要落到的那一行的悬停状态变：
    // 那行被指着，替身标题就像真标题悬停时那样变成强调色、→ 滑入；移开就退回去。时长、缓动和 CSS 里的悬停过渡一样。
    // 由 mouseover/mouseout 触发（指针移动、滚动、内容在指针下移动导致悬停对象变化时浏览器都会派发），平时不跑
    var fineHover = matchMedia('(hover: hover) and (pointer: fine)');
    function hoverSync() {
      var state = fx;
      if (!state || !state.hov.length) return;
      var rs = null;
      state.hov.forEach(function (g) {
        var on = fineHover.matches && g.row.matches(':hover');
        if (on === g.on) return;
        g.on = on;
        rs = rs || getComputedStyle(root);
        var el = g.el, ca = el.querySelector('.post-arrow'), ease = rs.getPropertyValue('--ease-out').trim() || 'ease-out';
        var c0 = getComputedStyle(el).color, a0 = ca ? getComputedStyle(ca) : null, ao = a0 && a0.opacity, at = a0 && a0.transform;
        stopHover(el, false);
        var hv = el.__hv = [el.animate([{ color: c0 }, { color: on ? rs.getPropertyValue('--accent').trim() : g.rest }], { duration: 300, easing: 'ease', fill: 'forwards' })];
        if (ca) {
          hv.push(ca.animate([{ opacity: ao }, { opacity: on ? 1 : 0 }], { duration: 300, easing: 'ease', fill: 'forwards' }));
          hv.push(ca.animate([{ transform: at === 'none' ? 'none' : at }, { transform: on ? 'none' : 'translateX(-0.5em)' }], { duration: 500, easing: ease, fill: 'forwards' }));
        }
      });
    }
    // 撤掉替身上的悬停动画；keep 时先把此刻的样子写进内联样式（途中再切换，替身从这个样子接着飞）
    function stopHover(el, keep) {
      (el.__hv || []).forEach(function (a) { if (keep) { try { a.commitStyles(); } catch (e) {} } a.cancel(); });
      el.__hv = null;
    }
    document.addEventListener('mouseover', hoverSync, { passive: true });
    document.addEventListener('mouseout', hoverSync, { passive: true });
    // 落地的替身：颜色从此刻（比如悬停时的强调色）渐变到新元素的颜色、悬停箭头淡出，落定换成真元素时没有突变
    function recolor(g, b, opts, anims) {
      var c1 = restColor(b), c0 = g.c || getComputedStyle(g.el).color;
      if (c0 !== c1) anims.push(g.el.animate([{ color: c0 }, { color: c1 }], opts));
      // 高亮的字（见 ghost）跟着整段一起退成落点的颜色，底色淡掉：落地的元素没有高亮
      g.el.querySelectorAll('mark').forEach(function (m) {
        var ms = getComputedStyle(m), bg = ms.backgroundColor, clear = 'rgba(0, 0, 0, 0)';
        if (ms.color !== c1 || bg !== clear) anims.push(m.animate([{ color: ms.color, backgroundColor: bg }, { color: c1, backgroundColor: clear }], opts));
      });
      var ca = g.el.querySelector('.post-arrow');
      if (ca) {
        var a0 = g.ao != null ? g.ao : num(getComputedStyle(ca).opacity, 0);
        if (a0 > 0) anims.push(ca.animate([{ opacity: a0 }, { opacity: 0 }], { duration: opts.duration * .3, easing: 'ease-out', fill: 'both' }));
      }
    }
    // 只比可见文字：列表标题末尾的 → 是装饰（aria-hidden），文章页大标题没有它，不能因此判为“文字不同”
    function words(el) {
      var c = el.cloneNode(true);
      c.querySelectorAll('[aria-hidden="true"]').forEach(function (x) { x.remove(); });
      return c.textContent.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
    }
    // ---------- 切换 ----------
    // 只有一条路：不管上一次切换播完没有，点了就从“此刻画面上的样子”出发，按同样的规则切到新目的地。
    // 静止时，此刻的样子就是当前视图本身；切换途中，就是各个视图、页脚、替身此刻的透明度和位置。
    // 所以途中改主意（倒回、或去第三个地方）和等上一次播完再点，飞不飞、谁飞、下划线方向、页脚、圆点、正文浮现、
    // 落定后的样子全都一样，只是起点不同（scripts/check-interrupt.js 自动对比两者）
    function num(v, d) { v = parseFloat(v); return isNaN(v) ? d : v; }
    // 替身（字标或标题）此刻的样子
    function matOf(el) { var t = getComputedStyle(el).transform; return t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix(); }
    function flyerBox(flyer, off) {
      var xs = [], clip = [], chars = [], f = 0, base = 0;
      off = off || 0; // 切换途中滚动过：里层（字母和圆点）带着一段竖直偏移（见 follow），屏幕位置要加上
      Array.prototype.forEach.call(flyer.el.querySelectorAll('.brand-flyer'), function (sp) {
        // 替身按两头较大的字号排版、用 transform 缩放（flyFrames）：此刻真正的字号和可见宽度要乘上缩放 m.a，
        // 否则途中改主意时新替身会从“大字号、错误裁宽”的样子起步（k 压进 n、u 被裁掉一截）
        var m = matOf(sp), cs = getComputedStyle(sp), sc = m.a || 1, cu = sp.querySelector('.brand-flyer-cut');
        f = num(cs.fontSize, 16) * sc;
        xs.push(m.e);
        clip.push(m.e + (num(cs.width, 0) + (cu ? matOf(cu).e : 0)) * sc); // 可见宽度 = 固定宽度 + 中间层此刻的位移（负数）
        chars.push(sp.textContent);
        base = m.f + lift * f;
      });
      return { xs: xs, clip: clip, chars: chars, base: base + off, f: f, cut: Math.max(matOf(flyer.el).f, 0) }; // 裁线在外层、不跟着滚（见 follow），不加 off
    }
    // 年份那段的真实宽度（offsetWidth 取整，会差零点几像素，落定时日期微微一跳）；替身可能带缩放，除掉
    function preW(el) { var g = el.closest('.morph-ghost'), k = g ? matOf(g).a || 1 : 1; return el.getBoundingClientRect().width / k; }
    function tf(x, y, k) { return 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + k.toFixed(4) + ')'; }
    // 两个元素长得一样（同样的文字、字号、大小）：一个替身直接移过去，不用交叉淡化
    function alike(a, b) {
      return a === b || (a.innerHTML === b.innerHTML && Math.abs(a.offsetWidth - b.offsetWidth) < 1 && Math.abs(a.offsetHeight - b.offsetHeight) < 1 &&
        getComputedStyle(a).fontSize === getComputedStyle(b).fontSize);
    }

    // 日期两头文字不同（文章列表按年分组时写 12.09，文章页写 2026.12.09）：短的是长的末尾时也飞，见 dateGhost
    function datePart(key, x, y) {
      if (!/\|date$/.test(key) || !x || !y || x === y) return null;
      var L = x.length > y.length ? x : y, S = L === x ? y : x;
      return L.slice(-S.length) === S ? { pre: L.slice(0, L.length - S.length), tail: S } : null;
    }
    // 日期替身：照长的那份（2026.12.09）复制一个，左边沿对齐两头的日期。整串字在框里横移：
    // 短的那头整串左移一个“2026.”的宽度，年份被框的左边沿裁掉并淡出，只露出 12.09，正好盖住列表里的日期；
    // 长的那头不移、全部露出，就是文章页的日期。两头的样子和真元素逐像素一致，落地不跳；中途没有两段字叠在一起
    function dateGhost(longEl, r, part, k) {
      var g = ghost(longEl, r, k);
      g.textContent = '';
      g.style.whiteSpace = 'nowrap';
      g.style.clipPath = 'inset(-.5em -.5em -.5em 0)'; // 只裁左边
      var row = document.createElement('span'), pre = document.createElement('span'), tail = document.createElement('span');
      row.style.display = 'inline-block';
      row.style.willChange = 'transform';
      pre.textContent = part.pre;
      tail.textContent = part.tail;
      row.appendChild(pre); row.appendChild(tail); g.appendChild(row);
      return { row: row, pre: pre, el: g };
    }

    // 共有元素：每个 key 的起点是已经在飞的替身（途中），或者旧视图里露在屏幕上的真元素（静止时）
    // srcs[key] = { ghosts: [{ el, src, x, y, k, op, f }], el, rect, op }
    function morphs(to, srcs, enter, opts, m, rise) {
      var anims = [], ghosts = [], hidden = [], plan = [];
      var byKey = {};
      shared(to).forEach(function (it) { byKey[it.key] = it.el; });
      // 文章页 → 首页（往回走）总判断：两页画面里是否有同一篇文章（起点、终点都在画面里）。一个都没有就整体不飞，全部走原有的淡入淡出
      var overlap = m < 0 || Object.keys(srcs).some(function (k) {
        var sk = srcs[k], bk = byKey[k];
        return k.indexOf('|') > 0 && bk && ((sk.ghosts && sk.ghosts.length) || (sk.rect && onScreen(sk.rect))) && onScreen(bk.getBoundingClientRect());
      });
      Object.keys(srcs).forEach(function (key) {
        var s = srcs[key], b = byKey[key], olds = s.ghosts || [];
        var dg = olds.filter(function (g) { return g.date; })[0];
        var ref = dg ? dg.src : olds.length ? olds[0].src : s.el;
        var rb = b && b.getBoundingClientRect();
        // 两头文字不一样的不飞，新位置不在屏幕上的也不飞：跟着各自的视图淡出、浮现。日期（datePart）、分钟数、区块小标题例外
        var wa = words(ref), wb = b && words(b), part = b ? datePart(key, wa, wb) : null;
        var isMin = /\|min$/.test(key); // 阅读分钟数：列表“· 4 分钟” ⇄ 文章页“约 4 分钟读完”，文字不同也飞（见下面 minutes）
        var isLabel = /^label\d+$/.test(key); // 区块小标题：最近文章 ⇄ 2026 文字不同也飞，走下面的通用分支（旧替身淡出、新替身淡入，同一条路径）
        var fly = b && (wa === wb || part || isMin || isLabel) && overlap && near(rb) && (onScreen(rb) || olds.length > 0 || onScreen(s.rect || rb));
        if (!fly) {
          // 途中已经在飞、这次不飞了：在原地跟着旧视图淡出、轻轻离开
          olds.forEach(function (g) {
            anims.push(g.el.animate([
              { offset: 0, transform: tf(g.x, g.y, g.k), opacity: g.op, easing: 'cubic-bezier(.33, 0, .67, 1)' },
              { offset: .3, transform: tf(g.x, g.y + rise * m, g.k), opacity: 0 },
              { offset: 1, transform: tf(g.x, g.y + rise * m, g.k), opacity: 0 }
            ], opts));
            // 日期替身里年份的收展（整串横移、年份淡入淡出）是单独的动画，上一次的动画撤掉后它会弹回完整的“2026.12.09”。
            // 停在此刻的样子，跟着替身一起淡出
            if (g.date) {
              var rx = 'translateX(' + g.rowX.toFixed(2) + 'px)';
              anims.push(g.date.row.animate([{ transform: rx }, { transform: rx }], opts), g.date.pre.animate([{ opacity: g.preOp }, { opacity: g.preOp }], opts));
            }
            ghosts.push(g);
            hidden.push(g.src); // 真元素等替身淡出后随旧视图一起收起，不重复出现
          });
          // 替身代表的是它在旧视图里的那个真元素（比如关文章途中，正往列表里那一行飞）：真元素继续藏着，只让替身淡出，不叠出两份
          if (olds.length && s.at) hidden.push(s.at);
          return;
        }
        plan.push(key);
        var host = b.closest('[data-reveal]');
        if (host && !host.classList.contains('in')) {
          // 替身会替它浮现：先让真元素到位再量落点。浮现前的元素带着偏移（约 14px），在偏移状态下量会让替身落在偏掉的位置，落定时瞬移
          host.style.transition = 'none'; host.classList.add('in', 'done');
          rb = b.getBoundingClientRect();
        }
        var fb = num(getComputedStyle(b).fontSize, 16);
        // 起点：替身里最显眼的那个，或者旧视图的真元素
        var lead = olds.slice().sort(function (p, q) { return q.op - p.op; })[0];
        var sk = s.k || 1; // 起点真元素此刻的缩放（按着的那一行）
        var ra = lead ? { left: lead.x, top: lead.y } : s.rect, fa = lead ? lead.f * lead.k : num(getComputedStyle(s.el).fontSize, 16) * sk;
        if (/rule$/.test(key)) {
          // 分隔线：列表里每行下面的线 ⇄ 文章页头部下面的线。两头都是一条 1px 的线，只有位置和宽度不同：
          // 一个替身用 translate + scaleX（只动 transform 和 opacity）从旧位置和宽度移到新的，落地就是真元素
          var tr = function (x, y, sx) { return 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + sx.toFixed(5) + ',1)'; };
          var rl = olds.slice();
          if (!rl.length) { rl.push({ el: ghost(s.el, s.rect, sk), src: s.el, x: s.rect.left, y: s.rect.top, k: sk, op: s.op, f: 16 }); hidden.push(s.el); }
          var clear = function (e) { return getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'; }, endOp = clear(b) ? 0 : 1; // 最后一条的线是透明的（页脚线收尾）：替身从无到有 / 从有到无
          if (!olds.length && clear(s.el)) rl[0].op = 0;
          var rlead = rl.slice().sort(function (p, q) { return q.op - p.op; })[0];
          rl.forEach(function (g) {
            var sxT = rb.width / (parseFloat(g.el.style.width) || rb.width); // 替身按创建时的宽度排版，用 scaleX 变宽变窄
            anims.push(g.el.animate(g === rlead ? [
              { offset: 0, transform: tr(g.x, g.y, g.k), opacity: g.op },
              { offset: .3 * (1 - g.op), opacity: g.op },
              { offset: 1, transform: tr(rb.left, rb.top, sxT), opacity: endOp }
            ] : [
              { offset: 0, transform: tr(g.x, g.y, g.k), opacity: g.op },
              { offset: .55, opacity: 0 },
              { offset: 1, transform: tr(rb.left, rb.top, sxT), opacity: 0 }
            ], opts));
            g.key = key;
            ghosts.push(g);
          });
          hidden.push(b);
          olds.forEach(function (g) { hidden.push(g.src); });
          return;
        }
        if (isMin) {
          // 分钟数：两头各一个替身，按“4 分钟”这段（.rm-core）对齐着一起飞，所以“4 分钟”看起来是同一段字在移动；
          // 旧的那份（“·”）淡出，新的那份（“约”“读完”）淡入，落地就是真元素
          // 列表里的“·”在分钟数里面，它自己作为共享元素（dot）单独飞，分钟数的替身里藏起来，不重复
          var noDot = function (c) { var d = c.querySelector('.rm-dot'); if (d) d.style.visibility = 'hidden'; return c; };
          var coreOf = function (el) { var c = el.querySelector('.rm-core'); return c ? c.getBoundingClientRect().left - el.getBoundingClientRect().left : 0; };
          var cb = coreOf(b), mlist = olds.slice(), mLanded = false;
          if (!olds.length) {
            mlist.push({ el: noDot(ghost(s.el, s.rect, sk)), src: s.el, x: s.rect.left, y: s.rect.top, k: sk, op: s.op, f: fa / sk });
            hidden.push(s.el);
          }
          var mlead = mlist.slice().sort(function (p, q) { return q.op - p.op; })[0], clead = coreOf(mlead.el);
          mlist.forEach(function (g) {
            var cg = coreOf(g.el), mine = words(g.el) === wb;
            anims.push(g.el.animate(mine ? [
              { offset: 0, transform: tf(g.x, g.y, g.k || 1), opacity: g.op },
              { offset: .3 * (1 - g.op), opacity: g.op },
              { offset: 1, transform: tf(rb.left, rb.top, 1), opacity: 1 }
            ] : [
              { offset: 0, transform: tf(g.x, g.y, g.k || 1), opacity: g.op },
              { offset: .55, opacity: 0 },
              { offset: 1, transform: tf(rb.left + cb - cg, rb.top, 1), opacity: 0 }
            ], opts));
            if (mine) mLanded = true;
            g.key = key;
            ghosts.push(g);
          });
          if (!mLanded) {
            var gmb = noDot(ghost(b, rb));
            var mx0 = enter.op > 0 ? rb.left : mlead.x + clead - cb, my0 = enter.op > 0 ? rb.top + enter.y : mlead.y;
            anims.push(gmb.animate([
              { offset: 0, transform: tf(mx0, my0, 1), opacity: enter.op },
              { offset: .3 * (1 - enter.op), opacity: enter.op },
              { offset: 1, transform: tf(rb.left, rb.top, 1), opacity: 1 }
            ], opts));
            ghosts.push({ el: gmb, src: b, key: key });
          }
          hidden.push(b);
          olds.forEach(function (g) { hidden.push(g.src); });
          return;
        }
        if (part || dg) {
          // 日期：一个替身（复制长的那份）从此刻的样子移到新日期上，年份按新日期长短展开或收起
          var longEl = dg ? dg.src : wa.length > wb.length ? ref : b;
          var d = dg;
          if (!d) {
            var made = dateGhost(longEl, longEl === b ? rb : s.rect || longEl.getBoundingClientRect(), part, longEl === b ? 1 : sk);
            var srcLong = longEl === ref, fl = num(getComputedStyle(longEl).fontSize, 16);
            d = { el: made.el, src: longEl, date: made, x: ra.left, y: ra.top, k: fa / fl, op: lead ? lead.op : s.op,
              f: fl, rowX: srcLong ? 0 : -preW(made.pre), preOp: srcLong ? 1 : 0 };
            if (s.el) hidden.push(s.el);
          }
          var pw = preW(d.date.pre), bLong = words(b) === words(d.src), c = d.preOp;
          anims.push(d.el.animate([
            { offset: 0, transform: tf(d.x, d.y, d.k), opacity: d.op },
            { offset: .3 * (1 - d.op), opacity: d.op },
            { offset: 1, transform: tf(rb.left, rb.top, fb / d.f), opacity: 1 }
          ], opts));
          anims.push(d.date.row.animate([{ transform: 'translateX(' + d.rowX.toFixed(2) + 'px)' }, { transform: bLong ? 'none' : 'translateX(' + (-pw).toFixed(2) + 'px)' }], opts));
          // 年份淡入淡出偏向短的那头：它在框外（被裁）那段几乎看不到，出现时已接近原位
          anims.push(d.date.pre.animate(bLong
            ? [{ offset: 0, opacity: c }, { offset: .3 * (1 - c), opacity: c }, { offset: 1, opacity: 1 }]
            : [{ offset: 0, opacity: c }, { offset: .7, opacity: 0 }, { offset: 1, opacity: 0 }], opts));
          d.key = key;
          ghosts.push(d);
          olds.forEach(function (g) {
            if (g === d) return;
            anims.push(g.el.animate([{ offset: 0, transform: tf(g.x, g.y, g.k), opacity: g.op }, { offset: .55, opacity: 0 }, { offset: 1, transform: tf(rb.left, rb.top, fb / g.f), opacity: 0 }], opts));
            ghosts.push(g);
          });
          hidden.push(b);
          olds.forEach(function (g) { hidden.push(g.src); });
          return;
        }
        var list = olds.slice();
        if (!olds.length) {
          var ga = ghost(s.el, s.rect, sk);
          list.push({ el: ga, src: s.el, x: s.rect.left, y: s.rect.top, k: sk, op: s.op, f: fa / sk });
          hidden.push(s.el);
        }
        var landed = false;
        list.forEach(function (g) {
          var mine = alike(g.src, b), k1 = fb / g.f;
          if (mine) {
            landed = true;
            g.land = b;
            recolor(g, b, opts, anims);
            // 落地后就是新元素的样子：保持（或逐渐变成）不透明
            anims.push(g.el.animate([
              { offset: 0, transform: tf(g.x, g.y, g.k), opacity: g.op },
              { offset: .3 * (1 - g.op), opacity: g.op },
              { offset: 1, transform: tf(rb.left, rb.top, k1), opacity: 1 }
            ], opts));
          } else {
            anims.push(g.el.animate([
              { offset: 0, transform: tf(g.x, g.y, g.k), opacity: g.op },
              { offset: .55, opacity: 0 },
              { offset: 1, transform: tf(rb.left, rb.top, k1), opacity: 0 }
            ], opts));
          }
          g.key = key;
          ghosts.push(g);
        });
        if (!landed) {
          // 新元素的替身：新视图本来就露着一部分（途中掉头）时从它此刻的位置和透明度出发，否则从旧元素的位置淡入
          var gb = ghost(b, rb);
          var x0 = enter.op > 0 ? rb.left : ra.left, y0 = enter.op > 0 ? rb.top + enter.y : ra.top, k0 = enter.op > 0 ? 1 : fa / fb;
          anims.push(gb.animate([
            { offset: 0, transform: tf(x0, y0, k0), opacity: enter.op },
            { offset: .3 * (1 - enter.op), opacity: enter.op },
            { offset: 1, transform: tf(rb.left, rb.top, 1), opacity: 1 }
          ], opts));
          ghosts.push({ el: gb, src: b, key: key, land: b });
        }
        hidden.push(b);
        olds.forEach(function (g) { hidden.push(g.src); });
      });
      ghosts.forEach(function (g) { if (g.key) g.el.setAttribute('data-k', g.key); }); // 自动检查按 key 认替身（几篇文章的分钟数、“·”文字一样）
      hidden.forEach(function (el) { el.classList.add('morph-src'); });
      return { anims: anims, ghosts: ghosts, hidden: hidden, plan: plan.sort() };
    }

    // 替身和真字标的交接：替身是 DOM 文字，首页大字是粒子画布里的文字（另一套光栅化，边缘和抗锯齿略有不同），硬换会看到字形微微一变。
    // 要在飞行途中换（运动盖住差别），两层就必须每一刻都重合，否则就是重影。做法：给真字标（首页是大字 + 粒子画布）套一条和替身
    // 同样的变换动画——起点把它的第一个字母摆到替身第一个字母的起点位置并按字号比缩放，终点是 none，用同一条弹簧曲线播放。
    // 替身每个字母的位置/字号本来就是起点到终点的线性插值，真字标整体的“位移+缩放”线性插值和它逐字重合。
    // 换层放在弹簧走完约 90%–98% 的时候（约 32%–52% 的时间），此时新视图已经基本不透明，又还在明显运动；全程只改 opacity 和 transform（合成线程）
    function handIn() { document.querySelectorAll('.hand-in').forEach(function (r) { r.classList.remove('hand-in'); r.style.translate = ''; }); }
    var HAND = { inA: .32, inB: .42, outA: .42, outB: .52 }; // 占整段飞行时间的比例：真字标 inA→inB 淡入，替身 outA→outB 淡出
    function handoff(flyer, to, sp, viewAnim) {
      var T = sp.T, out = [], from = flyer.from, dst = flyer.to;
      var homeDst = isHome(to);
      var real = homeDst ? [to.querySelector('.hero-word'), to.querySelector('.hero-liquid') || document.querySelector('.hero-liquid')] : [wordmark];
      var k0 = from.f / dst.f;
      var Lx = dst.xs[0], Ly = dst.base - lift * dst.f;       // 真字标第一个字母终点的左上角（屏幕坐标）
      var Fx = from.xs[0], Fy = from.base - lift * from.f;   // 替身第一个字母起点的左上角
      // 首页大字在新视图里，而新视图自己也在动（先停一会儿、再按自己的曲线滑回原位，不是和替身同一条线性路径）。
      // 真字标在视图里，屏幕位置 = 自己的变换 + 视图此刻的位移，所以自己的变换要把视图位移扣掉。视图位移不是线性的，逐点采样：
      // 临时建一条同关键帧、线性、暂停的动画，把进度拨到各点读视图的 transform，读完撤掉
      var N = 24, V = [];
      for (var i = 0; i <= N; i++) V.push(0);
      if (homeDst && viewAnim && viewAnim.effect && viewAnim.effect.getKeyframes) {
        var probe = to.animate(viewAnim.effect.getKeyframes(), { duration: 1000, easing: 'linear', fill: 'both' });
        probe.pause();
        for (var j = 0; j <= N; j++) { probe.currentTime = 1000 * j / N; V[j] = matOf(to).f; }
        probe.cancel();
      }
      var dv0 = V[0], easing = sp.css || 'linear';
      var comp = [];
      flyer.comp = comp; flyer.natural = homeDst ? 1 : 0; // 真字标自己跟着滚动的比例
      real.forEach(function (r) {
        if (!r || !r.animate) return;
        var rc = r.getBoundingClientRect(), Ox = rc.left, Oy = rc.top - dv0; // 变换原点：元素自己的左上角在没有视图位移时的位置
        var kf = [];
        for (var i = 0; i <= N; i++) {
          var o = i / N, k = k0 + (1 - k0) * o;
          var fx = Fx + (Lx - Fx) * o, fy = Fy + (Ly - Fy) * o; // 替身第一个字母此刻的位置（线性，和 flyFrames 一致）
          var tx = i === N ? 0 : fx - Ox - k * (Lx - Ox), ty = i === N ? 0 : fy - Oy - k * (Ly - Oy) - V[i];
          // 用 transform，每一帧都是同样的 translate() scale() 两个函数（终点也写成 0 和 1，不写 none）。
          // 以前用独立的 translate / scale 属性，外加一条 composite: 'add' 的 translate 做滚动补偿：iPhone 的 Safari 上这条位移+缩放
          // 整个没生效，真字标停在静止位置、只跟着视图动，淡入那一段和飞行中的替身错开成两个 ukn（桌面 WebKit 不出这个问题）。
          // transform 动画和替身、视图用的是同一种，iPhone 上一直正常。顶栏字标飞行期间的 transform: none !important 已经让开 .hand-in
          kf.push({ offset: o, transform: 'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px) scale(' + k.toFixed(5) + ')' });
        }
        // 变换原点和 visibility 不写进关键帧（它们不能在合成线程播，写进去整条动画都会回到主线程逐帧算），改用 .hand-in：
        // 原点设成左上角；飞行中真字标被 .brand-flying 藏着，这里让它算作可见（淡入之前 opacity 为 0，看不见）。落定或途中改主意时撤掉
        r.classList.add('hand-in');
        out.push(r.animate(kf, { duration: T, easing: easing, fill: 'both' }));
        // 途中滚动时的补偿（平时是 0）：替身按 follow() 的比例跟着滚动挪，真字标却按自己的位置挪
        // （首页大字在页面里，滚多少挪多少；顶栏小字标固定，不挪）。两者不一致，交接时真字和替身错开、圆点替身离开字母，落定还会跳。
        // follow() 把差值写进真字标的 style.translate（独立属性，先于 transform 作用，就是一段屏幕上的平移），和替身外框的做法一样
        r.style.translate = '';
        comp.push(r);
        out.push(r.animate([{ opacity: 0 }, { opacity: 1 }],
          { delay: T * HAND.inA, duration: T * (HAND.inB - HAND.inA), easing: 'linear', fill: 'both' }));
      });
      // 只淡出替身的字母；圆点替身（在同一个组里）要一直留到落定，它还在跳弧线，落定时再换成真圆点
      Array.prototype.forEach.call(flyer.el.querySelectorAll('.brand-flyer'), function (l) {
        if (l.animate) out.push(l.animate([{ opacity: 1 }, { opacity: 0 }], { delay: T * HAND.outA, duration: T * (HAND.outB - HAND.outA), easing: 'linear', fill: 'both' }));
      });
      return out;
    }

    function start(to, sTo) {
      if (window.__theme) window.__theme.finish(); // 墨滴进行中：先让它直接落定，再切换页面
      root.classList.add('views-moving'); // 切换中：粒子画布不重建（见 inFlight）
      if (pbar) pbar.hidden = true; // 阅读进度条途中藏起来，落定时 bar() 再按此刻的滚动位置画出来
      var old = fx;
      var from = old ? old.to : current; // 从哪儿出发：静止时是当前视图，途中是上一次要去的地方（和等它播完再点一样）
      var forward = depth(to) > depth(from); // 往深处走（首页 → 文章列表 → 文章）算“前进”：旧内容往上走、新内容从下面上来
      var m = forward ? -1 : 1, rise = 18;
      var sp = spring(), opts = sp.css ? { duration: sp.T, fill: 'both', easing: sp.css } : { duration: sp.T, fill: 'both' };
      var foot = document.querySelector('.site-footer');
      var lap = window.__perf ? window.__perf.lap : function () {};

      // 1. 记下此刻画面上每样东西的样子（透明度、屏幕位置）
      var seen = (old ? old.views : [current]).map(function (v) {
        var r = v.getBoundingClientRect();
        return { v: v, op: num(getComputedStyle(v).opacity, 1), top: r.top, w: r.width };
      });
      function seenOf(v) { return seen.filter(function (s) { return s.v === v; })[0] || { op: 0 }; }
      var fromOp = seenOf(from).op;
      var footSeen = foot ? { op: num(getComputedStyle(foot).opacity, 1), top: foot.getBoundingClientRect().top } : null;
      if (old) follow(); // 先把滚动偏移更新到此刻，下面量到的才是屏幕上真实的位置
      var gOff = old ? old.gOff : 0, fOff = old ? old.fOff : 0;
      var oldFly = old && old.flyer ? flyerBox(old.flyer, fOff) : null;
      var oldDot = null;
      if (old && old.dotFly) { var dm = matOf(old.dotFly.el); var pr = old.dotFly.anim.effect.getComputedTiming().progress; oldDot = { x: dm.e, y: dm.f + fOff, sx: dm.a, sy: dm.d, p: pr == null ? null : old.dotFly.toHome ? pr : 1 - pr }; }
      var heroFrom = !oldFly && isHome(from) && fromOp > .01 ? heroBox(from) : null;
      var srcs = {}, fromAbove = false;
      (old ? old.ghosts : []).forEach(function (g) {
        if (!g.key) return;
        var mm = matOf(g.el);
        (srcs[g.key] = srcs[g.key] || { ghosts: [] }).ghosts.push({
          el: g.el, src: g.src, key: g.key, x: mm.e, y: mm.f + gOff, k: mm.a || 1,
          op: num(getComputedStyle(g.el).opacity, 1), f: num(getComputedStyle(g.el).fontSize, 16), c: getComputedStyle(g.el).color,
          ao: g.el.querySelector('.post-arrow') ? num(getComputedStyle(g.el.querySelector('.post-arrow')).opacity, 0) : null,
          date: g.date, rowX: g.date ? matOf(g.date.row).e : 0, preOp: g.date ? num(getComputedStyle(g.date.pre).opacity, 1) : 0
        });
      });
      // 没有替身的 key：从上一次要去的视图（静止时就是当前视图）里的真元素出发，和播完再点时飞的是同一批元素。
      // 途中刚出发时那个视图还几乎透明，替身就从透明淡入；更早那个视图里露着的元素跟着它的视图淡出
      shared(from).forEach(function (it) {
        if (srcs[it.key]) { srcs[it.key].at = it.el; return; } // 途中：替身正代表着它（飞向它或从它飞走），这次不飞时它要继续藏着，见 morphs
        var r = it.el.getBoundingClientRect();
        if (forward ? near(r) : onScreen(r)) { srcs[it.key] = { el: it.el, rect: r, op: fromOp, k: visScale(it.el), ghosts: [] }; if (r.top < headerBottom()) fromAbove = true; }
      });
      // 从搜索浮层打开文章（见 __views.openFrom）：这篇文章的标题、日期、摘要从浮层里那一行出发，不用浮层下面列表里同一篇的那一行（它被遮罩盖着）。
      // 已经有替身在飞的 key 照旧接着飞（替身元素要由它收尾），浮层里那一份跟着浮层淡出
      if (extra) {
        var ex = extra; extra = null;
        ex.items.forEach(function (it) {
          var sk0 = srcs[it.key];
          if (sk0 && sk0.ghosts.length) return;
          var r = it.el.getBoundingClientRect();
          if (r.width && onScreen(r)) srcs[it.key] = { el: it.el, rect: r, op: 1, k: visScale(it.el), ghosts: [] };
          else if (sk0) delete srcs[it.key];
        });
        Object.keys(srcs).forEach(function (k) { if (k.indexOf(ex.path + '|') === 0 && !srcs[k].ghosts.length && srcs[k].el.closest('.view')) delete srcs[k]; });
      }

      lap('量');
      // 2. 撤掉上一次的动画（替身元素先留着，下面接着用），把页面排成新视图
      if (old) {
        old.anims.forEach(function (a) { a.cancel(); });
        handIn();
        old.hidden.forEach(function (el) { el.classList.remove('morph-src'); });
        old.ghosts.forEach(function (g) { stopHover(g.el, true); if (!g.key) g.el.remove(); else g.el.style.translate = ''; }); // 有 key 的都在 srcs 里，下面接着飞或者淡出（滚动偏移已经算进起点）
      }
      root.classList.add('brand-flying'); // 先藏起小字标并去掉它的位移，量到的才是它静止时的位置
      chrome(to, !forward);
      var leaving = seen.filter(function (s) { return s.v !== to && s.op > .001; });
      views.forEach(function (v) {
        var isLeaving = leaving.some(function (s) { return s.v === v; });
        v.classList.toggle('is-leaving', isLeaving);
        if (v === to) v.removeAttribute('inert'); else v.setAttribute('inert', '');
      });
      // 页脚在视图下面：切换期间几个视图叠着，页脚的位置由最高的那个决定。量出它在新视图下该在哪、现在排在哪
      var footNew = 0, footNow = 0, endH = null;
      if (foot) {
        // 用 position:absolute 把离开的视图挪出排版流来量，不用 display:none：display 切一下会让里面所有 CSS 动画
        // （首页大字的 rise 入场）从头重播，播放期间粒子画布会逐帧读样式、重画，整段切换都拖在主线程上
        // 宽度按此刻的定死：绝对定位、宽度 auto 时浏览器要先算整篇内容的最小/最大宽度（公式文章几千个节点），量完又排回原样
        leaving.forEach(function (s) { s.v.style.position = 'absolute'; if (s.w > 0) s.v.style.width = s.w + 'px'; });
        footNew = docTop(foot);
        leaving.forEach(function (s) { s.v.style.position = ''; s.v.style.width = ''; });
        footNow = docTop(foot);
        // 落定后页面能滚到的最远处：页脚挪到新位置，下面的部分不变。途中滚动不越过它，否则长文章切回首页时
        // 会滚进只剩旧文章在淡出的空白里，落定时页面变短又一下跳回来
        // 记的是落定后的页面高度而不是“最远滚动位置”：手机上一滚，浏览器的地址栏会收起、视口变高，最远位置跟着变
        endH = root.scrollHeight - (footNow - footNew);
      }
      scrollTo(0, sTo);
      var y = function (s) { return s.top - s.v.getBoundingClientRect().top; }; // 此刻屏幕位置 - 新排版下的位置 = 起点位移
      var toSeen = seenOf(to), enter = toSeen.op > .001 ? { op: toSeen.op, y: y(toSeen) } : { op: 0, y: -rise * m };
      // 每次进入文章都重新浮现正文；途中掉头回来时屏幕上已经看得见的部分不重置，否则会一闪
      if (to.getAttribute('data-view') === 'article' && window.__revealReset) window.__revealReset(to, enter.op > 0, -rise * m); // 按播完再进来时观察器看到的位置（新视图起始帧偏开 18px）判断

      lap('排');
      // 3. 字标：首页大字 ⇄ 顶栏小字标。起点是正在飞的替身（途中）或者首页大字/顶栏字标（静止时），终点按要去的视图定
      var mark = wordmarkBox(), homeTo = isHome(to) ? heroBox(to) : null;
      var flySrc = oldFly || heroFrom || (homeTo ? mark : null), flyDst = homeTo || mark;
      var flyer = flySrc && flyDst && flySrc !== flyDst ? makeFlyer(flySrc, flyDst, opts) : null;
      // 圆点跟着字标飞（回首页时从顶栏 n 的右下角冒出来，离开首页时缩回去）：途中改主意就从它此刻的位置接着飞
      // 首页大字那一头：要去首页用它的终点；离开首页用出发时量的；途中（字标已经在飞）按首页此刻的排版量，那一头是起点，反正会被挪到圆点此刻的位置
      var heroSide = homeTo || heroFrom || (flyer && (isHome(from) || oldDot) ? heroBox(viewHome()) : null);
      var dotFly = flyer && heroSide && mark && (isHome(to) || isHome(from) || oldDot) ? flyDot(flyer.box, heroSide, mark, opts, isHome(to), oldDot) : null;
      if (old && old.flyer) old.flyer.el.remove();
      if (!flyer) root.classList.remove('brand-flying');
      document.querySelectorAll('.view .hero-dot').forEach(function (x) { x.classList.toggle('dot-away', !!dotFly); }); // 飞行途中真圆点让位给替身
      var bigFrom = !!flyer && isHome(from); // 从首页大字飞走：新内容等大字差不多飞走、缩小了再出现，两者不叠在一起
      // 首页的圆点：要回首页、而首页此刻看不见时先藏起来，大字快落定时再滴；首页还露着（途中掉头）就留在原处，不闪
      var dotHide = isHome(to) && enter.op === 0 && !dotFly;
      if (dotHide && window.__dot) window.__dot.hide();

      // 4. 先量新位置、做好替身，再给视图加位移动画：否则量到的是新视图起始帧（还偏着 18px）的位置，替身落地后差一截
      lap('字标');
      var mo = morphs(to, srcs, enter, opts, m, rise);
      lap('替身');
      var anims = [];
      // 关键帧的 offset 是弹簧进度，不是时间（缓动套在整段上）。弹簧开头走得很快：进度 0.42 只用了约 100ms，
      // 以前从首页大字切走时新页面在 99ms 开始浮现、184ms 就到了 90%，那时大字才飞了一半多，和新页面的大标题（“文章”）叠在一起。
      // 所以从首页大字切走时，透明度单独按时间走：约 210ms（大字已飞完 80% 多）开始，420ms 慢起慢收，
      // 一半在约 350ms（大字已贴近顶栏），90% 在约 475ms。位移仍跟着弹簧，等到进度 0.84（约 230ms）再升起
      // 其他方向（文章 / 列表 → 首页、列表 ⇄ 文章）以前在进度 0.2（约 56ms）就开始浮现、约 150ms 到 90%，旧页面 74ms 才淡完，
      // 新旧内容叠在一起，飞行的标题还没到位新页面就已经亮了。现在所有方向都按上面这一套：旧内容先退场，等飞行的元素到位八成以上再浮现，
      // 透明度按时间走（约 210ms 起、420ms 慢起慢收），位移同样等到进度 0.84 再升起
      var hold = .84, fadeAt = sp.T * .275, fadeFor = sp.T * .55, fadeEase = 'cubic-bezier(.33, 0, .2, 1)';
      // 文章正文、返回链接、元信息这些浮现单元自己还带上移和模糊：等页面开始浮现时再播，否则播到一大半页面才亮出来，看不见
      window.__revealHold = to.getAttribute('data-view') === 'article' && enter.op === 0 ? performance.now() + fadeAt : 0;
      // 旧视图（途中可能有两个）：从此刻的透明度、位置淡出并轻轻离开
      leaving.forEach(function (s) {
        var y0 = y(s);
        anims.push(s.v.animate([
          { offset: 0, opacity: s.op, transform: 'translateY(' + y0.toFixed(1) + 'px)', easing: 'cubic-bezier(.33, 0, .67, 1)' },
          { offset: .3, opacity: 0, transform: 'translateY(' + (y0 + rise * m).toFixed(1) + 'px)' },
          { offset: 1, opacity: 0, transform: 'translateY(' + (y0 + rise * m).toFixed(1) + 'px)' }
        ], opts));
      });
      // 新视图：从此刻的样子（看不见时是偏开 18px、透明）等一会儿再浮现；已经露出多少，等待就缩短多少
      var rise0 = 'translateY(' + enter.y.toFixed(1) + 'px)';
      var viewAnim = to.animate([
        { offset: 0, transform: rise0 },
        { offset: hold * (1 - enter.op), transform: rise0, easing: 'cubic-bezier(.25, .6, .35, 1)' },
        { offset: 1, transform: 'none' }
      ], opts);
      anims.push(viewAnim);
      // 首页大字（.hero-name）的不透明度由字标交接自己控制。视图整体淡入会把它再乘一次，
      // 交接后到页面全亮之前就会发暗（顶栏小字标不在视图里，所以只有切回首页才有）。
      // 所以首页只让大字以外的部分淡入，大字那一层保持不透明。
      var fade = { delay: fadeAt * (1 - enter.op), duration: fadeFor, easing: fadeEase, fill: 'both' };
      if (isHome(to)) {
        to.querySelectorAll('.hero .intro-text, .recent').forEach(function (el) {
          anims.push(el.animate([{ opacity: enter.op }, { opacity: 1 }], fade));
        });
      } else {
        anims.push(to.animate([{ opacity: enter.op }, { opacity: 1 }], fade));
      }
      // 页脚：在此刻的位置淡出，看不见的时候换到新位置，再跟在新内容后面浮现。落定时撤掉动画，页脚正好就在那个位置上，不会跳
      if (foot) {
        var fa = footSeen.top - (footNow - sTo), fb = footNew - footNow, ty = function (v) { return 'translateY(' + v.toFixed(1) + 'px)'; };
        // 位移跟着弹簧（进度 0.3 时看不见了，换到新位置，0.84 起升起）；透明度按时间走，淡出和以前一样（进度 0.3 对应的时刻淡完），
        // 淡入和新页面同一时刻、同样的时长和缓动，不再抢在新内容前面（以前约 90～120ms 就开始）
        anims.push(foot.animate([
          { offset: 0, transform: ty(fa), easing: 'cubic-bezier(.33, 0, .67, 1)' },
          { offset: .3, transform: ty(fa + rise * m) },
          { offset: .3, transform: ty(fb - rise * m) },
          { offset: hold, transform: ty(fb - rise * m), easing: 'cubic-bezier(.25, .6, .35, 1)' },
          { offset: 1, transform: ty(fb) }
        ], opts));
        var outAt = timeAt(sp, .3) / sp.T, inAt = fadeAt / sp.T;
        anims.push(foot.animate([
          { offset: 0, opacity: footSeen.op, easing: 'cubic-bezier(.33, 0, .67, 1)' },
          { offset: outAt, opacity: 0 },
          { offset: Math.max(inAt, outAt), opacity: 0, easing: fadeEase },
          { offset: Math.min(inAt + fadeFor / sp.T, 1), opacity: 1 },
          { offset: 1, opacity: 1 }
        ], { duration: sp.T, easing: 'linear', fill: 'both' }));
      }
      if (flyer) anims = anims.concat(flyer.anims, handoff(flyer, to, sp, viewAnim));
      if (dotFly) anims.push(dotFly.anim);
      anims = anims.concat(mo.anims);
      // 新视图里没有共享飞行的条目（文章列表里排在首页那 6 条之外的）：整个视图淡入时它们会挤成一整块一起出现。
      // 改成各自从下面轻轻升起，从上到下错开，等飞行的元素差不多到位（约 30% 进度）以后才开始，不抢在它们前面。
      // 只处理目标页视口内的行（按各自页面的视口算，视口外的由滚动浮现负责）；只用 opacity 和 transform；
      // 这些动画随 anims 一起，落定时统一撤掉，撤掉后就是静止状态（内容不会因为动画被留在隐藏状态）
      var extras = 0;
      // 有条目从上方（源页视口顶栏以上）飞进来时，目标页本来就在那里的标题区元素（大标题、年份小标题、“最近文章”标题行）晚一点淡入，
      // 等飞行基本到位（约 45% 进度）再出现，免得和飞入的条目叠在一起；只用透明度，动画随 anims 统一撤掉，之后就是静止状态
      if (fromAbove && enter.op === 0) {
        Array.prototype.forEach.call(to.querySelectorAll('.archive-head, .year-group > .label, .section-head'), function (el) {
          anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: sp.T * .4, delay: sp.T * .45, easing: 'ease-out', fill: 'backwards' }));
        });
      }
      if (enter.op === 0 && to.getAttribute('data-view') !== 'article') {
        var xd = Math.min(600, sp.T * .7);
        Array.prototype.forEach.call(to.querySelectorAll('.post-list li'), function (li) {
          var row = li.querySelector('.post-row');
          if (!row || mo.plan.indexOf(row.pathname + '|title') >= 0) return;
          if (!onScreen(li.getBoundingClientRect())) return; // 和共享飞行同一条判定线（含触屏底栏）：在目标页视口内的才动
          var delay = Math.min(sp.T * .3 + Math.min(extras, 8) * 50, sp.T - xd);
          // 不飞的条目：往前走（首页 → 文章页）淡入上移；往回走（文章页 → 首页）原位淡入，不带位移
          anims.push(li.animate(forward ? [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }],
            { duration: xd, delay: delay, easing: forward ? 'cubic-bezier(.2, .8, .2, 1)' : 'ease-out', fill: 'backwards' }));
          extras++;
        });
      }
      lap('动画');
      window.__extras = extras; // 自动检查用：这次切换里单独升起的行数
      // 字标替身两头各自是否跟着页面滚动：首页大字在页面里（1），顶栏小字标固定在屏幕上（0）；途中接着飞的从它此刻的比例出发
      var fSrc = oldFly ? old.fW : heroFrom ? 1 : 0, fDst = homeTo ? 1 : 0;
      fx = { from: from, to: to, views: [to].concat(leaving.map(function (s) { return s.v; })), anims: anims, sTo: sTo, flyer: flyer,
        ghosts: mo.ghosts, hidden: mo.hidden, dotFly: dotFly, sp: sp, fSrc: fSrc, fDst: fDst, fW: fSrc, gOff: 0, fOff: 0, endH: endH,
        hov: mo.ghosts.filter(function (g) { return g.land && g.land.classList.contains('post-title') && g.land.closest('.post-row'); }) };
      fx.hov.forEach(function (g) { g.row = g.land.closest('.post-row'); g.rest = restColor(g.land); g.on = false; });
      hoverSync(); // 那一行此刻已经在指针下（比如途中掉头）
      // 这次切换做了哪些选择（自动检查用来对比“途中改主意”和“播完再点”）
      plan = { from: from.getAttribute('data-path'), to: to.getAttribute('data-path'), forward: forward, toLeft: nav ? nav.classList.contains('to-left') : null,
        fly: flyer ? (oldFly ? 'carry' : 'fly') : 'none', flyTo: flyer ? (homeTo ? 'hero' : 'mark') : null, bigFrom: bigFrom,
        morph: mo.plan, dot: dotFly ? (oldDot ? 'carry' : 'fly') : isHome(to) ? 'drop' : 'none', foot: !!foot };
      // 动画自己在合成线程上按弹簧曲线播放（见 spring()），主线程不再逐帧改 currentTime；播完落定、快落定时让圆点往下滴都用定时回调
      var state = fx, a0 = anims[0];
      if (sp.css) {
        a0.onfinish = function () { if (fx === state) settle(state.to, landScroll(state)); };
        if (!dotFly && isHome(to) && window.__dot) setTimeout(function () { if (fx === state) window.__dot.drop(); }, sp.t85);
      } else {
        // 不支持 linear() 缓动的旧浏览器：回到按帧改 currentTime 的做法（动画暂停，进度由弹簧曲线算出）
        anims.forEach(function (an) { an.pause(); an.currentTime = 0; });
        requestAnimationFrame(function tick(now) {
          if (fx !== state) return;
          state.t0 = state.t0 || now;
          var el = now - state.t0, ps = sp.ps, pr = ps[Math.min(Math.round(el / sp.T * (ps.length - 1)), ps.length - 1)];
          anims.forEach(function (an) { an.currentTime = pr * sp.T; });
          if (!dotFly && el >= sp.t85 && isHome(to) && window.__dot) window.__dot.drop();
          if (el >= sp.T) { settle(state.to, landScroll(state)); return; }
          requestAnimationFrame(tick);
        });
      }
    }
    var plan = null;

    // 弹簧：略过阻尼，约 0.4 秒到位，不会冲过头，到了目标就自然停住。
    // 这条曲线只和时间有关（从静止出发），所以事先积分一次，做成缓动函数（linear()）交给动画本身：
    // 所有位移、透明度动画由合成线程自己播，不用主线程每一帧去改 currentTime（那样每帧都要重算样式）
    var W = 15, ZETA = 1.05, springCache = null;
    function spring() {
      if (springCache) return springCache;
      var p = 0, v = 0, h = 1 / 4000, t = 0, ps = [0], t85 = 0;
      while (t < 3) {
        v += (W * W * (1 - p) - 2 * ZETA * W * v) * h;
        p += v * h; t += h;
        if (p > 1) { p = 1; v = 0; }
        ps.push(p);
        if (!t85 && p > .85) t85 = t * 1000;
        if (1 - p < .0005 && Math.abs(v) < .02) break;
      }
      var N = 96, pts = [];
      for (var i = 0; i <= N; i++) pts.push((i === N ? 1 : ps[Math.round(i / N * (ps.length - 1))]).toFixed(4));
      var ok = window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)');
      // 调试用慢放：地址加 ?slow=8 后这个标签页里的页内切换放慢 8 倍（?slow=1 恢复），方便看清途中打断、滚动时的每一帧
      var slow = 1;
      try { var q = /[?&]slow=(\d+(?:\.\d+)?)/.exec(location.search); if (q) sessionStorage.setItem('views-slow', q[1]); slow = Math.min(Math.max(+sessionStorage.getItem('views-slow') || 1, 1), 20); } catch (e) {}
      springCache = { T: Math.round(t * 1000 * slow), t85: t85 * slow, ps: ps, css: ok ? 'linear(' + pts.join(',') + ')' : '' };
      return springCache;
    }
    (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(spring); // 曲线事先算好，点击时不占时间
    // 弹簧走到进度 p 的时刻（毫秒，含慢放）
    function timeAt(sp, p) {
      var ps = sp.ps, lo = 0, hi = ps.length - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (ps[mid] < p) lo = mid + 1; else hi = mid; }
      return lo / (ps.length - 1) * sp.T;
    }
    function progressOf(state) {
      var ct = state.anims[0].currentTime, ps = state.sp.ps;
      if (ct == null) return 0;
      if (!state.sp.css) return ct / state.sp.T;
      var i = Math.min(Math.max(Math.round(ct / state.sp.T * (ps.length - 1)), 0), ps.length - 1);
      return ps[i];
    }

    // 落定校验（开发用）：撤掉动画前量替身，落定后量同一个 key 的真元素，第一个字的位置和整个框都要对上。
    // 偏差超过 0.3px 就记进 window.__sharedDev，?debug 面板里也会显示。平时（没开 ?debug、也没设 __sharedVerify）不量，不花时间
    var DEV_TOL = .3;
    function glyphRect(el) {
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return /\S/.test(n.nodeValue) && !(n.parentNode.closest && n.parentNode.closest('[aria-hidden="true"]') && n.parentNode.closest('[aria-hidden="true"]') !== el) ? 1 : 3; } }), n = w.nextNode();
      if (!n) return null;
      var i = n.nodeValue.search(/\S/), rg = document.createRange();
      rg.setStart(n, i); rg.setEnd(n, i + 1);
      return rg.getBoundingClientRect();
    }
    function snapShared(state) {
      if (!(window.__dbg || window.__sharedVerify)) return null;
      return state.ghosts.filter(function (g) { return g.key && num(getComputedStyle(g.el).opacity, 1) >= .5; }).map(function (g) {
        return { key: g.key, date: !!g.date, box: g.el.getBoundingClientRect(), glyph: g.date ? null : glyphRect(g.el) };
      });
    }
    function verifyShared(snaps, keep) {
      if (!snaps) return;
      var real = {}, bad = [];
      shared(keep).forEach(function (it) { real[it.key] = it.el; });
      snaps.forEach(function (sn) {
        var el = real[sn.key];
        if (!el) return;
        var r = el.getBoundingClientRect();
        if (!r.width) return;
        var d = { top: Math.abs(sn.box.top - r.top) };
        if (!sn.date) { d.left = Math.abs(sn.box.left - r.left); d.width = Math.abs(sn.box.width - r.width); d.height = Math.abs(sn.box.height - r.height); var g = glyphRect(el); if (g && sn.glyph) { d.glyphX = Math.abs(sn.glyph.left - g.left); d.glyphY = Math.abs(sn.glyph.top - g.top); } }
        var worst = Object.keys(d).filter(function (k) { return d[k] > DEV_TOL; });
        if (worst.length) bad.push(sn.key + ' ' + worst.map(function (k) { return k + ' ' + d[k].toFixed(2); }).join(' '));
      });
      var log = window.__sharedDev = window.__sharedDev || [];
      log.push({ to: keep.getAttribute('data-path'), n: snaps.length, keys: snaps.map(function (x) { return x.key; }), bad: bad });
      if (log.length > 30) log.shift();
      if (bad.length && window.__dbg) window.__dbg('shared-dev ' + bad.join(' ; '));
    }
    // 停在目的地：撤掉所有动画，把页面整理成那个视图的静止状态
    function settle(keep, scroll) {
      var state = fx;
      fx = null;
      if (state && window.__perf) window.__perf.end();
      var snaps = state ? snapShared(state) : null;
      // 落地的列表标题：记下替身最后的样子（颜色、→），换成真标题后真标题从这个样子按 CSS 过渡到它此刻该有的悬停状态，不会一下跳过去
      var hand = state ? state.hov.map(function (g) {
        var ca = g.el.querySelector('.post-arrow'), a = ca && getComputedStyle(ca), e = a && a.transform !== 'none' ? new DOMMatrix(a.transform).e / num(a.fontSize, 16) : 0;
        return { b: g.land, c: getComputedStyle(g.el).color, ao: a ? num(a.opacity, 0) : 0, ax: ca ? e : -.5 };
      }) : [];
      if (state) {
        state.anims.forEach(function (a) { a.cancel(); });
        handIn();
        state.ghosts.forEach(function (g) { stopHover(g.el, false); });
        if (state.flyer) state.flyer.el.remove();
        state.ghosts.forEach(function (g) { g.el.remove(); });
        state.hidden.forEach(function (el) { el.classList.remove('morph-src'); });
      }
      views.forEach(function (v) { v.classList.remove('is-leaving'); });
      root.classList.remove('brand-flying', 'views-moving');
      if (state && state.flyer && wordmark && wordmark.matches(':hover') && window.__inkTune) window.__inkTune(wordmark); // 指针停在字标上：按落定后的位置重量胶囊
      views.forEach(function (v) {
        if (v === keep) { v.removeAttribute('inert'); return; }
        v.setAttribute('inert', '');
        if (v.getAttribute('data-view') === 'article' && v.parentNode) v.remove(); // 见 attach
      });
      chrome(keep, nav && nav.classList.contains('to-left'));
      if (typeof scroll === 'number') scrollTo(0, scroll);
      var changed = keep !== current;
      current = keep;
      if (changed && isHome(keep)) dispatchEvent(new Event('resize')); // 首页粒子字、圆点重新量一次位置
      document.querySelectorAll('.hero-dot.dot-away').forEach(function (x) { x.classList.remove('dot-away'); });
      hand.forEach(function (h) {
        var b = h.b, ba = b.querySelector('.post-arrow'), bs = getComputedStyle(b), as = ba && getComputedStyle(ba);
        if (bs.color === h.c && (!ba || Math.abs(num(as.opacity, 0) - h.ao) < .02)) return;
        b.style.transition = 'none'; b.style.color = h.c;
        if (ba) { ba.style.transition = 'none'; ba.style.opacity = h.ao; ba.style.transform = 'translateX(' + h.ax.toFixed(3) + 'em)'; }
        void getComputedStyle(b).color; if (ba) void getComputedStyle(ba).opacity; // 先按替身的样子算一次样式，下面撤掉内联样式时才会触发过渡
        b.style.transition = b.style.color = '';
        if (ba) ba.style.transition = ba.style.opacity = ba.style.transform = '';
      });
      // 圆点跟着字标飞回来的：替身已经停在原位，真圆点直接接上；否则滴一次（已经滴过的不会再滴）
      if (isHome(keep) && window.__dot) { if (state && state.dotFly) window.__dot.show(); else window.__dot.drop(); }
      bar();
      verifyShared(snaps, keep);
      var waiting = idle; idle = [];
      waiting.forEach(function (fn) { requestAnimationFrame(fn); });
    }

    // 切换途中可以滚动。旧视图、新视图、页脚都在页面里，本来就跟着滚；替身（标题、日期、字标）是按屏幕位置飞的，
    // 滚了多少就用 translate（和动画的 transform 分开，叠在外面）把它们挪多少，始终和真内容对齐，落定时也不会跳。
    // 字标替身的两头不一样：首页大字在页面里，顶栏小字标固定在屏幕上，所以按飞行进度在两者之间取比例
    function landScroll(state) { return Math.abs(scrollY - state.sTo) > 1 ? null : state.sTo; } // 用户滚过就停在用户滚到的地方
    var following = false;
    function follow() {
      following = false;
      var state = fx;
      if (!state) return;
      var d = scrollY - state.sTo, w = state.fSrc + (state.fDst - state.fSrc) * progressOf(state);
      var g = Math.abs(d) < .5 ? 0 : -d, f = g * w;
      if (g !== state.gOff) {
        state.ghosts.forEach(function (x) { x.el.style.translate = g ? '0 ' + g.toFixed(1) + 'px' : ''; });
        state.gOff = g;
      }
      // 滚动偏移挪的是里面那层（box，字母和圆点都在里面），不是外层：外层的上边是裁线（首页大字被顶栏盖住的那截，见 makeFlyer 的 cut），
      // 裁线对着的是固定在屏幕上的顶栏底边，不能跟着内容一起滚。原来挪外层，往下滚时裁线跟着往上走，回首页途中滚过头，
      // 已经滑到顶栏后面的圆点替身（它要留到落定）就露在顶栏上面
      if (state.flyer && Math.abs(f - state.fOff) > .05) { state.flyer.box.style.translate = f ? '0 ' + f.toFixed(1) + 'px' : ''; state.fOff = f; }
      if (state.flyer && state.flyer.comp) {
        var c = f - g * state.flyer.natural; // 真字标还差多少才和替身挪得一样
        if (Math.abs(c - (state.cOff || 0)) > .05) {
          var tc = '0px ' + c.toFixed(1) + 'px';
          state.flyer.comp.forEach(function (el) { el.style.translate = c ? tc : ''; });
          state.cOff = c;
        }
      }
      state.fW = w;
      if (g && state.flyer && !following) { following = true; requestAnimationFrame(follow); } // 字标的比例随进度变，滚过之后逐帧跟到落定
    }
    addEventListener('scroll', function () {
      if (!fx) return;
      var end = fx.endH != null ? Math.max(fx.endH - innerHeight, 0) : null;
      if (end != null && scrollY > end + 1) scrollTo(0, Math.max(end, fx.sTo)); // 到新页面的底就停
      if (!following) { following = true; requestAnimationFrame(follow); }
    }, { passive: true });

    var idle = [];
    window.__views = {
      busy: function () { return !!fx; },
      whenIdle: function (fn) { if (!fx) fn(); else idle.push(fn); },
      progress: function () { return fx ? progressOf(fx) : null; }, // 自动检查用
      plan: function () { return plan; },
      has: function (path) { return !!viewFor(path); }, // 已缓存的文章（不在页面上时也算），预取就不用再取
      // 搜索浮层打开文章：和点列表里的链接一样走页内切换，只是起点换成 hook 返回的元素（见 navigate、start）
      openFrom: function (path, hook) { if (isArticle(path) || viewFor(path)) { navigate(path, true, 0, true, hook); return true; } return false; },
      // 页内切换的节奏：T 整段时长，out 旧内容淡完的时刻，fadeAt 新内容开始浮现的时刻（毫秒，含慢放）
      timing: function () { var sp = spring(); return { T: sp.T, out: timeAt(sp, .3), fadeAt: sp.T * .275 }; }
    };

    function go(target, sTo, animate) {
      attach(target);
      var dest = fx ? fx.to : current; // 正在去哪儿（静止时就是当前视图）
      if (target === dest) {
        if (fx) { if (!animate) settle(target, sTo); } // 已经在去那儿了
        else if (typeof sTo === 'number' && !animate) scrollTo(0, sTo);
        return;
      }
      if (!animate || reduceMotion || !Element.prototype.animate) {
        if (target.getAttribute('data-view') === 'article' && window.__revealReset) window.__revealReset(target);
        settle(target, sTo);
        return;
      }
      // 从别的页面切换进来、那段切换动画还没播完时又点了：先让它直接播完
      if (window.__vt && window.__vt.skipTransition) { try { window.__vt.skipTransition(); } catch (e) {} }
      if (window.__perf) window.__perf.begin((current.getAttribute('data-view') || '?') + '→' + (target.getAttribute('data-view') || '?'));
      start(target, sTo);
      if (window.__perf) window.__perf.started();
    }

    function remember() {
      try { history.replaceState(withState(history.state, { view: true, scroll: scrollY }), ''); } catch (e) {} // 保留来源记录（文章的 from 等）
    }

    var want = null; // 最近一次要去的地址：文章还在取的时候又点了别处，以最后一次为准
    var extra = null; // 这次切换另外的起点：{ path, items: [{ key, el }] }，由 start() 取走（搜索浮层里的结果行）
    // hook：文章取到、切换开始前的那一刻调用，参数是这次会不会播切换动画；返回额外的起点（见 extra）
    function navigate(path, push, scroll, animate, hook) {
      want = path;
      load(path).then(function (target) {
        if (want !== path) return;
        var dest = fx ? fx.to : current; // 正在去哪儿
        if (hook) {
          var items = hook(target !== dest && !!animate && !reduceMotion && !!Element.prototype.animate);
          extra = items && items.length ? { path: path, items: items } : null;
        }
        if (push) {
          if (target === dest) {
            extra = null;
            if (!fx && scrollY > 0) scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' }); // 点当前页：回到顶部
            return;
          }
          remember(); // 途中滚动过也记此刻的位置：回来时就是离开时看到的地方
          var next = { view: true, scroll: 0 };
          if (isArticle(path)) {
            var here = dest.getAttribute('data-path'), cur = history.state || {};
            // 从首页或列表打开：记下来源和它的滚动位置，上一条记录就是来源页。从一篇文章翻到另一篇：沿用那篇的来源
            if (isArticle(here)) { next.from = cur.from || '/posts/'; next.fromScroll = cur.fromScroll; }
            else { next.from = here; next.fromScroll = scrollY; next.back = true; }
          }
          history.pushState(next, '', path);
        }
        if (isArticle(path)) window.__backLink(target, history.state);
        go(target, scroll, animate);
        extra = null; // 没播动画（减少动态效果、已经在那儿）时没被 start() 取走
      }, function () { if (want === path) location.href = path; }); // 取不到就按普通方式跳转
    }

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target || a.origin !== location.origin || a.hash) return;
      if (!viewFor(a.pathname) && !isArticle(a.pathname)) return;
      e.preventDefault();
      // 文章里的“返回”：上一条记录就是来源页就直接后退（和返回键一样，切换动画原路倒回，来源页滚动位置也回来）；
      // 翻过几篇文章之后再返回，就新开一条记录回到来源页当时的位置
      var s = history.state;
      if (a.classList.contains('back-link') && s && s.from === a.pathname) {
        if (s.back) history.back();
        else navigate(a.pathname, true, s.fromScroll || 0, true);
        return;
      }
      navigate(a.pathname, true, 0, true);
    });
    // 手指（或鼠标）按下文章链接时就先把文章取回来、排好版，松开时切换直接开始，不用再等排版
    addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target || a.origin !== location.origin || a.hash || !isArticle(a.pathname)) return;
      var have = viewFor(a.pathname);
      if (have && (have.parentNode || fx)) return; // 切换途中不动排版
      load(a.pathname).catch(function () {});
    }, { passive: true, capture: true });
    // 含公式的文章（链接上标了 data-math）：第一次打开要先取 KaTeX 的脚本、样式和字体（字体最多等 1.5 秒）才能排版，点下去会停一会儿。
    // 指针移上去、获得焦点时就先取；页面上有这样的链接时，空闲时也先取好（省流量模式除外）
    function warmMath(a) { if (a && a.hasAttribute('data-math') && !(window.katex && window.__math)) loadMath().catch(function () {}); }
    ['pointerover', 'focusin', 'pointerdown'].forEach(function (t) {
      document.addEventListener(t, function (e) { warmMath(e.target.closest && e.target.closest('a[data-math]')); }, { passive: true, capture: true });
    });
    if (!(navigator.connection && navigator.connection.saveData)) {
      (window.requestIdleCallback || function (fn) { return setTimeout(fn, 1500); })(function () { warmMath(document.querySelector('a[data-math]')); }, { timeout: 4000 });
    }

    addEventListener('popstate', function (e) {
      var path = location.pathname;
      if (!viewFor(path) && !isArticle(path)) return;
      var s = e.state && typeof e.state.scroll === 'number' ? e.state.scroll : 0;
      navigate(path, false, s, !e.hasUAVisualTransition);
    });

    // 离开去文章页之前记下滚动位置，从文章页后退回来时（没进浏览器缓存的情况）能回到原处
    addEventListener('pagehide', remember);
    var st = history.state;
    if (st && typeof st.scroll === 'number' && st.scroll > 0) scrollTo(0, st.scroll);
  });

  /* ============================== 搜索 ==============================
   * 居中浮层（样式见 _includes/css/search.css）：顶栏放大镜、/ 或 Ctrl/⌘ K 打开，Esc、点遮罩或“取消”关闭。
   * 索引 /search.json 构建时生成，第一次打开（或指针移到放大镜上）时才下载。
   * 搜标题、摘要、正文，空格隔开的几个词都要出现；标题命中 4 分、摘要 2 分、正文 1 分，同分新文章在前。命中的字用强调色标出。
   * 空着时列最近 6 篇。方向键选择，回车打开；指针移到哪行就选中哪行。
   * 打开文章走页内切换（views）：浮层里那一行的标题、日期、分钟数、摘要、分隔线就是切换的起点（见 row 的 data-sk），
   * 替身从浮层飞到文章页上，和从列表点开一样；浮层和旧页面一起淡出。
   * 没有页内切换的页面（直接打开的文章页等）走跨页切换，这些元素同样飞过去（head.html 的 __searchSwap，交出的是整行）。
   */
  run('search', function () {
    var btn = document.getElementById('search-toggle');
    if (!btn) return;
    // 苹果设备（Mac、iPhone、接了键盘的 iPad，iPad 的桌面模式也报 MacIntel）：提示写 ⌘ K、回车键写 ↩，和系统菜单里的写法一致；其他系统写 Ctrl K、↵
    var uad = navigator.userAgentData, apple = /mac|iphone|ipad|ipod|ios/i.test((uad && uad.platform) || navigator.platform || navigator.userAgent || '');
    btn.title = '搜索（/ 或 ' + (apple ? '⌘ K' : 'Ctrl K') + '）';
    btn.setAttribute('aria-keyshortcuts', apple ? '/ Meta+K Control+K' : '/ Control+K Meta+K');
    var ui = null, posts = null, loading = null, failed = false;
    var isOpen = false, sel = -1, results = [], lastFocus = null, closeTimer = 0, swapEl = null, query = '';
    var outside = function () { return document.querySelectorAll('.skip-link, .site-header, main, .site-footer, .theme-dock'); };
    var buildNo = root.getAttribute('data-build') || '';

    function load() {
      if (posts || loading) return loading || Promise.resolve(posts);
      failed = false;
      loading = fetch('/search.json?v=' + buildNo, { credentials: 'same-origin' }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }).then(function (list) {
        posts = list.map(function (p, i) { return { i: i, t: p.t || '', u: p.u, d: p.d || '', s: p.s || '', b: p.b || '', r: p.r || 1, m: !!p.m, lt: (p.t || '').toLowerCase(), ls: (p.s || '').toLowerCase(), lb: (p.b || '').toLowerCase() }; });
        loading = null;
        if (isOpen) render(false);
        return posts;
      }, function () { loading = null; failed = true; if (isOpen) render(false); });
      return loading;
    }
    btn.addEventListener('pointerenter', load, { passive: true });
    btn.addEventListener('focus', load);

    function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    // 把命中的几段标出来（几个词的命中区间先合并，不会套出 <mark><mark>）
    function hl(text, terms) {
      if (!terms.length) return esc(text);
      var lo = text.toLowerCase(), marks = [];
      terms.forEach(function (t) { for (var j = lo.indexOf(t); j >= 0; j = lo.indexOf(t, j + t.length)) marks.push([j, j + t.length]); });
      if (!marks.length) return esc(text);
      marks.sort(function (a, b) { return a[0] - b[0]; });
      var out = '', at = 0, cur = marks[0].slice();
      marks.slice(1).concat([[Infinity, Infinity]]).forEach(function (m) {
        if (m[0] <= cur[1]) { cur[1] = Math.max(cur[1], m[1]); return; }
        out += esc(text.slice(at, cur[0])) + '<mark>' + esc(text.slice(cur[0], cur[1])) + '</mark>';
        at = cur[1]; cur = m.slice();
      });
      return out + esc(text.slice(at));
    }
    function search(q) {
      var terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return null;
      var res = [];
      posts.forEach(function (p) {
        var score = 0, first = -1, inDesc = false;
        for (var i = 0; i < terms.length; i++) {
          var t = terms[i], a = p.lt.indexOf(t) >= 0, d = p.ls.indexOf(t) >= 0, b = p.lb.indexOf(t);
          if (!a && !d && b < 0) return; // 每个词都要出现
          score += (a ? 4 : 0) + (d ? 2 : 0) + (b >= 0 ? 1 : 0);
          if (d) inDesc = true;
          if (b >= 0 && (first < 0 || b < first)) first = b;
        }
        // 摘要：摘要里有命中就用摘要；只有正文命中时截命中附近的一段；只有标题命中时照常显示摘要
        var snip, isDesc = true;
        if (inDesc || first < 0) snip = hl(p.s, terms);
        else {
          var from = Math.max(0, first - 18), to = Math.min(p.b.length, first + 64);
          snip = (from > 0 ? '…' : '') + hl(p.b.slice(from, to), terms) + (to < p.b.length ? '…' : '');
          isDesc = false;
        }
        res.push({ p: p, score: score, title: hl(p.t, terms), snip: snip, isDesc: isDesc && !!p.s });
      });
      return res.sort(function (x, y) { return y.score - x.score || x.p.i - y.p.i; }).slice(0, 50);
    }

    var arrow = '<span class="post-arrow" aria-hidden="true">→</span>';
    // data-sk：从这一行飞到文章页头部的元素，和列表里的 data-shared 一一对应（日期、分钟数、圆点、标题、摘要、分隔线）。
    // 摘要只有显示的是文章摘要时才飞；显示的是正文片段就和文章页的摘要文字不同，摘要随页面浮现
    function row(r, n) {
      var p = r.p;
      return '<li role="none"><a class="post-row" id="search-opt-' + n + '" role="option" aria-selected="false" tabindex="-1" href="' + esc(p.u) + '"' + (p.m ? ' data-math' : '') + ' data-n="' + n + '">' +
        '<span class="post-meta"><time data-sk="date">' + esc(p.d) + '</time><span class="read-min" data-sk="min"><span class="rm-dot" data-sk="dot" aria-hidden="true">·</span> <span class="rm-core">' + p.r + ' 分钟</span></span></span>' +
        '<span class="post-main"><span class="post-title" data-sk="title">' + r.title + arrow + '</span>' +
        (r.snip ? '<span class="post-desc"' + (r.isDesc ? ' data-sk="desc"' : '') + '>' + r.snip + '</span>' : '') + '</span>' +
        '<span class="rule" data-sk="rule" aria-hidden="true"></span></a></li>';
    }

    function build() {
      if (ui) return ui;
      var el = document.createElement('div');
      el.className = 'search';
      el.hidden = true;
      el.innerHTML =
        '<div class="search-scrim"></div>' +
        '<div class="search-panel" role="dialog" aria-modal="true" aria-label="搜索文章">' +
          '<div class="search-field">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2 20 20"/></svg>' +
            '<input class="search-input" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="search-list" aria-label="搜索标题、摘要和正文" placeholder="搜索标题、摘要和正文" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">' +
            '<button class="search-close" type="button" aria-label="关闭搜索"><span class="on-key">Esc</span><span class="on-touch">取消</span></button>' +
          '</div>' +
          '<div class="search-body"></div>' +
          '<div class="search-foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd>选择</span><span><kbd>' + (apple ? '↩' : '↵') + '</kbd>打开</span><span><kbd>Esc</kbd>关闭</span></div>' +
          '<p class="sr-only" role="status" aria-live="polite"></p>' +
        '</div>';
      document.body.appendChild(el);
      ui = { el: el, scrim: el.querySelector('.search-scrim'), panel: el.querySelector('.search-panel'), input: el.querySelector('.search-input'),
        close: el.querySelector('.search-close'), body: el.querySelector('.search-body'), status: el.querySelector('[role="status"]') };
      ui.scrim.addEventListener('click', function () { close(true); });
      ui.close.addEventListener('click', function () { close(true); });
      ui.input.addEventListener('input', function () { query = ui.input.value; render(false); });
      ui.panel.addEventListener('keydown', onKey);
      // 指针移到哪一行就选中哪一行。只认真的指针移动：滚动时内容从指针下经过、方向键滚动列表，都不改选中
      ui.body.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var a = e.target.closest && e.target.closest('.post-row');
        if (a) select(+a.getAttribute('data-n'), false);
      });
      ui.body.addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('.post-row');
        if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // 新标签页打开照浏览器默认
        e.preventDefault();
        openResult(+a.getAttribute('data-n'));
      });
      return ui;
    }

    // 进场：结果行从下面轻轻升起、依次错开；打字时只做很轻的一下，不拖慢输入
    function rise(els, enter) {
      if (reduceMotion || !Element.prototype.animate) return;
      els.forEach(function (el, i) {
        el.animate([{ opacity: 0, transform: 'translateY(' + (enter ? 8 : 3) + 'px)' }, { opacity: 1, transform: 'none' }],
          { duration: enter ? 360 : 200, delay: enter ? 90 + Math.min(i, 8) * 30 : 0, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
      });
    }
    function render(enter) {
      if (!ui) return;
      var q = query.trim(), html, say = '';
      results = [];
      if (!posts) {
        html = '<p class="search-hint">' + (failed ? '搜索索引没能载入。检查网络后关掉再打开一次。' : '正在载入…') + '</p>';
        if (!loading && !failed) load();
      } else {
        var res = search(q);
        if (!res) {
          results = posts.slice(0, 6).map(function (p) { return { p: p, title: esc(p.t), snip: esc(p.s), isDesc: !!p.s }; });
          html = '<span class="label">最近文章</span><span class="rule" aria-hidden="true"></span>';
        } else if (!res.length) {
          html = '<p class="search-hint">没有找到“' + esc(q) + '”。<br>换个词试试，标题、摘要和正文都会搜。</p>';
          say = '没有找到';
        } else {
          results = res;
          html = '<span class="label">' + res.length + ' 篇</span><span class="rule" aria-hidden="true"></span>';
          say = '找到 ' + res.length + ' 篇';
        }
        if (results.length) html += '<ul class="post-list" id="search-list" role="listbox" aria-label="搜索结果">' + results.map(row).join('') + '</ul>';
      }
      ui.body.innerHTML = html;
      if (window.__cjk) window.__cjk(ui.body); // 标题、摘要按词断行，和列表、文章页一样（替身飞过去时换行位置一致）
      ui.input.setAttribute('aria-expanded', results.length ? 'true' : 'false');
      if (ui.status.textContent !== say) ui.status.textContent = say;
      ui.body.scrollTop = 0;
      rise(Array.prototype.slice.call(ui.body.querySelectorAll('li, .search-hint')), enter);
      select(results.length ? 0 : -1, false);
    }
    function select(n, scroll) {
      sel = n;
      Array.prototype.forEach.call(ui.body.querySelectorAll('.post-row'), function (a) {
        var on = +a.getAttribute('data-n') === n;
        a.setAttribute('aria-selected', on ? 'true' : 'false');
        a.parentNode.classList.toggle('is-sel', on);
        if (on && scroll) a.scrollIntoView({ block: 'nearest' });
      });
      if (n >= 0) ui.input.setAttribute('aria-activedescendant', 'search-opt-' + n); else ui.input.removeAttribute('aria-activedescendant');
    }
    function onKey(e) {
      if (e.isComposing || e.keyCode === 229) return; // 输入法选字中
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!results.length) return;
        e.preventDefault();
        var d = e.key === 'ArrowDown' ? 1 : -1;
        select((sel + d + results.length) % results.length, true);
        return;
      }
      if (e.key === 'Enter' && e.target === ui.input) {
        e.preventDefault();
        if (sel >= 0) openResult(sel);
        return;
      }
      // 焦点留在浮层里：输入框和关闭按钮之间来回
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === ui.input ? ui.close : ui.input).focus();
      }
    }

    // 手机键盘弹起时可见高度变小：面板最多到键盘上沿
    function fitViewport() { if (ui && window.visualViewport) ui.panel.style.setProperty('--search-vh', visualViewport.height + 'px'); }
    if (window.visualViewport) visualViewport.addEventListener('resize', function () { if (isOpen) fitViewport(); });

    function setOutside(on) { Array.prototype.forEach.call(outside(), function (n) { if (on) n.setAttribute('inert', ''); else n.removeAttribute('inert'); }); }
    function open() {
      build();
      if (isOpen) { ui.input.focus({ preventScroll: true }); ui.input.select(); return; }
      if (window.__theme) window.__theme.finish(); // 墨滴进行中：先落定
      clearTimeout(closeTimer);
      isOpen = true;
      swapEl = null;
      var wasHidden = ui.el.hidden;
      if (!lastFocus || !ui.el.contains(document.activeElement)) lastFocus = document.activeElement;
      root.classList.remove('search-lift'); // 上一次打开文章的替身还在飞：回到平时的层级，不浮在新打开的浮层上面
      root.classList.add('search-lock');
      setOutside(true);
      btn.setAttribute('aria-expanded', 'true');
      ui.el.hidden = false;
      ui.el.classList.remove('is-leaving');
      fitViewport();
      render(wasHidden);
      // 从隐藏状态打开：先按起始样子算一次样式，再加 is-open，过渡才会播；途中（正在关）再打开，直接从此刻的样子接着走
      if (wasHidden) void ui.panel.offsetWidth;
      ui.el.classList.add('is-open');
      ui.input.focus({ preventScroll: true });
      ui.input.select();
    }
    // 收起浮层。restore：把焦点还给打开前的地方。leaving：打开文章时的收法（跟着页内切换旧内容的节奏）
    function close(restore, leaving) {
      if (!isOpen || !ui) return;
      isOpen = false;
      btn.setAttribute('aria-expanded', 'false');
      root.classList.remove('search-lock');
      setOutside(false);
      var out = 200;
      if (leaving) {
        var tm = window.__views && window.__views.timing ? window.__views.timing() : null;
        out = Math.round(tm ? Math.max(tm.out, 120) : 170);
        ui.el.style.setProperty('--search-out', out + 'ms');
        ui.el.classList.add('is-leaving');
      }
      ui.el.classList.remove('is-open');
      if (restore && lastFocus && lastFocus.isConnected && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      lastFocus = null;
      clearTimeout(closeTimer);
      closeTimer = setTimeout(function () {
        if (isOpen) return;
        ui.el.hidden = true;
        ui.el.classList.remove('is-leaving');
        ui.input.removeAttribute('aria-activedescendant');
      }, reduceMotion ? 0 : out + 60);
    }

    // 打开第 n 个结果
    var pendingN = -1;
    function openResult(n) {
      var r = results[n];
      if (!r) return;
      var a = ui.body.querySelector('#search-opt-' + n), path = r.p.u;
      pendingN = n;
      var hook = function (animate) {
        if (pendingN !== n || !isOpen) return null; // 等文章取回来的时候已经关掉、或者改选了别的
        pendingN = -1;
        var items = [];
        if (animate && a && a.isConnected) {
          Array.prototype.forEach.call(a.querySelectorAll('[data-sk]'), function (el) { items.push({ key: path + '|' + el.getAttribute('data-sk'), el: el }); });
          root.classList.add('search-lift');
          var lift = function () { if (!isOpen) root.classList.remove('search-lift'); };
          // 等这次切换开始以后再挂（hook 在切换开始前调用，这时挂上会立刻执行），落定时撤掉
          Promise.resolve().then(function () { window.__views.whenIdle(lift); });
        }
        close(false, true);
        // 焦点交给正文（读屏从文章开头读起），不滚动
        var main = document.getElementById('main');
        if (main) main.focus({ preventScroll: true });
        return items;
      };
      if (window.__views && window.__views.openFrom && window.__views.openFrom(path, hook)) return;
      // 没有页内切换：跨页跳过去，这一行带 data-sk 的元素由浏览器的跨页切换飞到文章页（见 head.html）
      swapEl = a;
      location.href = path;
    }
    window.__searchSwap = function () { return swapEl && swapEl.isConnected ? swapEl : null; };
    // 从缓存回到这一页（iPhone 滑动返回等）：浮层还开着的样子不保留
    addEventListener('pageshow', function (e) { if (e.persisted && isOpen) { swapEl = null; close(false); } });
    // 浏览器前进、后退：页面要换了，浮层收起
    addEventListener('popstate', function () { if (isOpen) close(false); });

    btn.addEventListener('click', function () { if (isOpen) close(true); else open(); });
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.isComposing) return;
      var k = e.key && e.key.toLowerCase();
      if (k === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        // Mac 上 Control+K 在输入框里是系统的“删到行尾”：打字时把它留给系统，不拿来开关浮层（⌘ K 照常）
        var tt = e.target, typing = tt && (tt.tagName === 'INPUT' || tt.tagName === 'TEXTAREA' || tt.isContentEditable);
        if (apple && e.ctrlKey && !e.metaKey && typing) return;
        e.preventDefault(); // 浏览器自己的 Ctrl/⌘ K（有的浏览器拿来在地址栏里搜索）不再触发
        if (isOpen) close(true); else open();
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isOpen) {
        var t = e.target, tag = t && t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
        e.preventDefault();
        open();
      }
    });
  });

  /* ============================== 预取 ==============================
     手指按下（或鼠标移到）站内链接时，先在后台把目标页面向服务器重新确认一遍，并更新浏览器缓存：
       1. 真正跳转时直接从缓存拿，新页面几乎立刻出现，切换动画不会卡在等网络上；
       2. 拿到的是最新版本，不会先显示缓存里的旧页面、再被下面的“页面是否最新”刷新一次（那会让切换动画播两遍）。
     顶栏的“首页”“文章”在空闲时就先确认好。 */
  run('prefetch', function () {
    if (!window.fetch) return;
    var conn = navigator.connection, frugal = conn && conn.saveData;
    var warmed = {};
    function warm(a) {
      if (!a || a.origin !== location.origin || a.target || a.hasAttribute('download')) return;
      var path = a.pathname;
      if (path === location.pathname || warmed[path] || /\.[a-z0-9]+$/i.test(path)) return; // 只管页面，不管 RSS、图片等文件
      if (window.__views && window.__views.has(path)) return; // 首页 ⇄ 文章在本页切换，不用取
      warmed[path] = true;
      fetch(path, { cache: 'no-cache', credentials: 'same-origin' }).catch(function () { warmed[path] = false; });
    }
    function onIntent(e) { warm(e.target.closest && e.target.closest('a[href]')); }
    addEventListener('pointerdown', onIntent, { passive: true, capture: true });
    addEventListener('mouseover', onIntent, { passive: true });
    addEventListener('focusin', onIntent);
    if (!frugal) {
      var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 1200); };
      idle(function () { document.querySelectorAll('.site-nav a').forEach(warm); });
    }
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
