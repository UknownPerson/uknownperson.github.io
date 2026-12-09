/*
 * 全站交互脚本。由 <head> 里的 defer 引入，页面解析完后执行。
 *
 *   theme   明暗切换（墨滴动画，可中途倒回）
 *   header  顶栏滚动状态、回到顶部
 *   prose   文章正文：标题锚点、代码复制
 *   liquid  首页液体墨字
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
      // 首页液体墨字：副本里没有画布内容，改回显示普通文字
      page.querySelectorAll('.hero-liquid').forEach(function (el) { el.remove(); });
      page.querySelectorAll('.is-liquid').forEach(function (el) { el.classList.remove('is-liquid'); });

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

  /* ============================== 首页液体墨字 ==============================
   * 字上盖一层 WebGL 画布，分两层效果：
   *   1. 整个字是一块“液面”：字形贴在一张细网格上，网格点之间用弹簧连着。鼠标或手指划过时推动附近的网格点，
   *      波纹沿着网格传到整个字，整个字跟着晃动、起伏，再慢慢平静。
   *   2. 划得快的地方，墨从字上脱落成一颗颗大小不一的墨粒：字上留下圆形的缺口，墨粒被甩出去、略往下坠，
   *      再被拉回原位填上缺口。
   * 静止时网格没有位移、没有缺口，画布上就是字形本身，与页面文字重合，看起来就是普通文字。
   * 只在动的时候逐帧计算，全部平静以后停止。
   */
  run('liquid', function () {
    var word = document.querySelector('.hero-name');
    if (!word || reduceMotion || !window.WebGL2RenderingContext) return;
    var letters = word.querySelectorAll('.hero-letter');
    if (!letters.length) return;

    var PAD = 90;   // 画布比字框大出的范围，墨粒和晃动都不会被裁掉
    var G = 10;     // 网格间距（CSS 像素）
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
    // 第一层：贴着字形的网格。顶点位置随液面晃动，纹理坐标固定，缺口按纹理坐标挖，跟着字一起动
    var meshProg = program(
      '#version 300 es\nin vec2 pos; in vec2 tex; uniform vec2 S; out vec2 uv;' +
      'void main(){ uv = tex; gl_Position = vec4(pos / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y; }',
      '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D M, Hole; uniform vec3 C; out vec4 o;' +
      'void main(){ float a = texture(M, uv).a * (1. - texture(Hole, uv).a); o = vec4(C * a, a); }');
    // 第二层：脱落的墨粒，画成边缘柔和的圆点
    var dotProg = program(
      '#version 300 es\nin vec2 pos; in float size; uniform vec2 S; uniform float D; out float px;' +
      'void main(){ gl_Position = vec4(pos / S * 2. - 1., 0., 1.); gl_Position.y = -gl_Position.y; px = size * D; gl_PointSize = px; }',
      '#version 300 es\nprecision highp float; in float px; uniform vec3 C; out vec4 o;' +
      'void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = 1. - smoothstep(1. - 3. / px, 1., r); o = vec4(C * a, a); }');
    if (!meshProg || !dotProg) return;

    function texture(unit) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    var texMask = texture(0), texHole = texture(1);
    var meshBuf = gl.createBuffer(), uvBuf = gl.createBuffer(), idxBuf = gl.createBuffer(), dotBuf = gl.createBuffer();
    var meshVao = gl.createVertexArray(), dotVao = gl.createVertexArray();

    var host = word.parentNode, dpr = 1, W = 0, H = 0, cell = 6, ink = [0, 0, 0];
    var gw, gh, gx, gy, gvx, gvy, verts, indexCount;   // 网格
    var P = [], free = 0;                              // 墨粒
    var dotData = new Float32Array(0), holeData = new Float32Array(0), holeBuf = gl.createBuffer(), holeVao = gl.createVertexArray();
    var fbo = gl.createFramebuffer(), fw = 0, fh = 0;

    function inkColor() {
      var c = getComputedStyle(word).color.match(/[\d.]+/g) || [0, 0, 0];
      ink = [c[0] / 255, c[1] / 255, c[2] / 255];
    }

    function setup() {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      var r = word.getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (!r.width) return false;
      W = Math.ceil(r.width + PAD * 2); H = Math.ceil(r.height + PAD * 2);
      // 画布左上角对齐到整数个物理像素，否则字的边缘会和真实文字错开半个像素
      var sx = Math.round((r.left - PAD) * dpr) / dpr, sy = Math.round((r.top - PAD) * dpr) / dpr;
      var shiftX = r.left - PAD - sx, shiftY = r.top - PAD - sy;
      cv.style.left = (sx - hr.left) + 'px'; cv.style.top = (sy - hr.top) + 'px';
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      W = cv.width / dpr; H = cv.height / dpr;
      gl.viewport(0, 0, cv.width, cv.height);

      // 字形遮罩：逐个字母按页面上的实际位置、字体、裁切范围画
      var mask = document.createElement('canvas');
      mask.width = cv.width; mask.height = cv.height;
      var g = mask.getContext('2d');
      g.scale(dpr, dpr);
      Array.prototype.forEach.call(letters, function (el) {
        var cs = getComputedStyle(el), lr = el.getBoundingClientRect(), sr = el.parentNode.getBoundingClientRect();
        var probe = document.createElement('span'); // 贴着基线的零尺寸元素，直接量出基线
        probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        el.appendChild(probe);
        var baseline = probe.getBoundingClientRect().top - r.top + PAD + shiftY;
        probe.remove();
        g.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        g.textBaseline = 'alphabetic';
        g.save(); g.beginPath();
        g.rect(sr.left - r.left + PAD + shiftX, sr.top - r.top + PAD + shiftY, sr.width, sr.height); g.clip();
        g.fillText(el.textContent, lr.left - r.left + PAD + shiftX, baseline);
        g.restore();
      });
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texMask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);

      // 网格
      gw = Math.ceil(W / G) + 1; gh = Math.ceil(H / G) + 1;
      var n = gw * gh;
      gx = new Float32Array(n); gy = new Float32Array(n); gvx = new Float32Array(n); gvy = new Float32Array(n);
      verts = new Float32Array(n * 2);
      var uvs = new Float32Array(n * 2), idx = new Uint32Array((gw - 1) * (gh - 1) * 6), k = 0;
      for (var j = 0; j < gh; j++) for (var i = 0; i < gw; i++) {
        var v = j * gw + i, px = Math.min(i * G, W), py = Math.min(j * G, H);
        uvs[v * 2] = px / W; uvs[v * 2 + 1] = py / H;
        if (i < gw - 1 && j < gh - 1) { idx[k++] = v; idx[k++] = v + 1; idx[k++] = v + gw; idx[k++] = v + 1; idx[k++] = v + gw + 1; idx[k++] = v + gw; }
      }
      indexCount = k;
      writeVerts();
      gl.bindVertexArray(meshVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      var lp = gl.getAttribLocation(meshProg, 'pos'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
      var lt = gl.getAttribLocation(meshProg, 'tex'); gl.enableVertexAttribArray(lt); gl.vertexAttribPointer(lt, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

      // 墨粒：把字形切成小格，每格一粒
      cell = Math.max(5, Math.round(parseFloat(getComputedStyle(letters[0]).fontSize) / 55));
      var img = g.getImageData(0, 0, mask.width, mask.height).data;
      P = []; free = 0;
      for (var y = cell / 2; y < H; y += cell) for (var x = cell / 2; x < W; x += cell) {
        if (img[(Math.round(y * dpr) * mask.width + Math.round(x * dpr)) * 4 + 3] > 120) P.push({ hx: x, hy: y, x: x, y: y, vx: 0, vy: 0, free: false });
      }
      dotData = new Float32Array(P.length * 3); holeData = new Float32Array(P.length * 3);
      var dp = gl.getAttribLocation(dotProg, 'pos'), ds = gl.getAttribLocation(dotProg, 'size');
      [[dotVao, dotBuf], [holeVao, holeBuf]].forEach(function (pair) {
        gl.bindVertexArray(pair[0]);
        gl.bindBuffer(gl.ARRAY_BUFFER, pair[1]); gl.bufferData(gl.ARRAY_BUFFER, dotData.byteLength, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(dp); gl.vertexAttribPointer(dp, 2, gl.FLOAT, false, 12, 0);
        gl.enableVertexAttribArray(ds); gl.vertexAttribPointer(ds, 1, gl.FLOAT, false, 12, 8);
      });
      gl.bindVertexArray(null);

      // 缺口图：一张和画布同样大小的纹理，墨粒脱落的位置画成圆，按字形的原始坐标画，所以缺口跟着字一起晃
      fw = cv.width; fh = cv.height;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texHole);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texHole, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (var q = 0; q < P.length; q++) P[q].size = cell * (1.25 + Math.random() * .45);
      inkColor();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawHoles();
      render();
      return true;
    }

    function writeVerts() {
      for (var j = 0, v = 0; j < gh; j++) for (var i = 0; i < gw; i++, v++) {
        verts[v * 2] = Math.min(i * G, W) + gx[v]; verts[v * 2 + 1] = Math.min(j * G, H) + gy[v];
      }
    }
    // 液面在某点的位移（双线性插值）
    function disp(x, y, out) {
      var fx = Math.min(Math.max(x / G, 0), gw - 1.001), fy = Math.min(Math.max(y / G, 0), gh - 1.001);
      var i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, v = j * gw + i;
      out[0] = (gx[v] * (1 - tx) + gx[v + 1] * tx) * (1 - ty) + (gx[v + gw] * (1 - tx) + gx[v + gw + 1] * tx) * ty;
      out[1] = (gy[v] * (1 - tx) + gy[v + 1] * tx) * (1 - ty) + (gy[v + gw] * (1 - tx) + gy[v + gw + 1] * tx) * ty;
    }

    function drawHoles() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fw, fh);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      var n = 0;
      for (var k = 0; k < P.length; k++) {
        var p = P[k];
        if (!p.free) continue;
        var rr = cell * .8 * Math.min(1, p.gap / (cell * .7)); // 墨粒离得越远，缺口越大；墨粒回来时缺口跟着收拢
        if (rr < .3) continue;
        // 画到纹理里时 y 方向要反过来，纹理坐标和屏幕坐标才对得上
        holeData[n * 3] = p.hx; holeData[n * 3 + 1] = H - p.hy; holeData[n * 3 + 2] = rr * 2; n++;
      }
      if (n) {
        gl.useProgram(dotProg);
        gl.uniform2f(gl.getUniformLocation(dotProg, 'S'), W, H);
        gl.uniform1f(gl.getUniformLocation(dotProg, 'D'), dpr);
        gl.uniform3f(gl.getUniformLocation(dotProg, 'C'), 1, 1, 1);
        gl.bindVertexArray(holeVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, holeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, holeData, 0, n * 3);
        gl.drawArrays(gl.POINTS, 0, n);
        gl.bindVertexArray(null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cv.width, cv.height);
    }

    function render() {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(meshProg);
      gl.uniform2f(gl.getUniformLocation(meshProg, 'S'), W, H);
      gl.uniform3f(gl.getUniformLocation(meshProg, 'C'), ink[0], ink[1], ink[2]);
      gl.uniform1i(gl.getUniformLocation(meshProg, 'M'), 0);
      gl.uniform1i(gl.getUniformLocation(meshProg, 'Hole'), 1);
      gl.bindVertexArray(meshVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      if (free) {
        var n = 0;
        for (var k = 0; k < P.length; k++) {
          var p = P[k];
          if (!p.free) continue;
          dotData[n * 3] = p.x; dotData[n * 3 + 1] = p.y; dotData[n * 3 + 2] = p.size; n++;
        }
        gl.useProgram(dotProg);
        gl.uniform2f(gl.getUniformLocation(dotProg, 'S'), W, H);
        gl.uniform1f(gl.getUniformLocation(dotProg, 'D'), dpr);
        gl.uniform3f(gl.getUniformLocation(dotProg, 'C'), ink[0], ink[1], ink[2]);
        gl.bindVertexArray(dotVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dotData, 0, n * 3);
        gl.drawArrays(gl.POINTS, 0, n);
      }
      gl.bindVertexArray(null);
    }

    var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, on: false }, lastX = 0, lastY = 0;
    var running = false, still = 0, ready = false;
    function track(clientX, clientY) {
      if (!ready) return;
      var r = cv.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
      if (x < -40 || y < -40 || x > W + 40 || y > H + 40) { ptr.on = false; return; }
      if (ptr.on) { ptr.vx = x - lastX; ptr.vy = y - lastY; }
      lastX = x; lastY = y; ptr.x = x; ptr.y = y; ptr.on = true;
      if (!running) { running = true; still = 0; requestAnimationFrame(step); }
    }
    addEventListener('pointermove', function (e) { track(e.clientX, e.clientY); }, { passive: true });
    addEventListener('pointerdown', function (e) { ptr.on = false; track(e.clientX, e.clientY); }, { passive: true });
    // 手机上滚动时浏览器会取消指针事件，触摸事件仍会持续触发
    addEventListener('touchmove', function (e) { var t = e.touches[0]; if (t) track(t.clientX, t.clientY); }, { passive: true });
    addEventListener('touchend', function () { ptr.on = false; }, { passive: true });
    document.addEventListener('pointerleave', function () { ptr.on = false; });

    // 粘滞：墨粒的速度摊到粗网格上求平均，相邻墨粒一起动，像一股液体而不是四散的沙
    var VC = 22, avx, avy, an;
    function viscosity() {
      var VW = Math.ceil(W / VC) + 1, VH = Math.ceil(H / VC) + 1, k, p, i;
      if (!avx || avx.length !== VW * VH) { avx = new Float32Array(VW * VH); avy = new Float32Array(VW * VH); an = new Float32Array(VW * VH); }
      avx.fill(0); avy.fill(0); an.fill(0);
      function cellOf(p) { return Math.min(VH - 1, Math.max(0, p.y / VC | 0)) * VW + Math.min(VW - 1, Math.max(0, p.x / VC | 0)); }
      for (k = 0; k < P.length; k++) { p = P[k]; if (p.free) { i = cellOf(p); avx[i] += p.vx; avy[i] += p.vy; an[i]++; } }
      for (k = 0; k < P.length; k++) { p = P[k]; if (p.free) { i = cellOf(p); if (an[i] > 1) { p.vx += (avx[i] / an[i] - p.vx) * .2; p.vy += (avy[i] / an[i] - p.vy) * .2; } } }
    }

    var tmp = [0, 0];
    function step() {
      var R = Math.max(70, cell * 13), R2 = R * R, speed = Math.hypot(ptr.vx, ptr.vy);
      var n = gw * gh, i, j, v, energy = 0;

      // 1. 液面：推动鼠标附近的网格点，弹簧把位移传给邻居，形成传遍整个字的波纹
      if (ptr.on && speed > .2) {
        var i0 = Math.max(0, ((ptr.x - R) / G) | 0), i1 = Math.min(gw - 1, ((ptr.x + R) / G) | 0);
        var j0 = Math.max(0, ((ptr.y - R) / G) | 0), j1 = Math.min(gh - 1, ((ptr.y + R) / G) | 0);
        for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
          var dx = i * G - ptr.x, dy = j * G - ptr.y, d2 = dx * dx + dy * dy;
          if (d2 > R2) continue;
          var f = 1 - Math.sqrt(d2) / R; f *= f;
          v = j * gw + i; gvx[v] += ptr.vx * f * .09; gvy[v] += ptr.vy * f * .09;
        }
      }
      for (j = 0; j < gh; j++) for (i = 0; i < gw; i++) {
        v = j * gw + i;
        var lx = (i > 0 ? gx[v - 1] : gx[v]) + (i < gw - 1 ? gx[v + 1] : gx[v]) + (j > 0 ? gx[v - gw] : gx[v]) + (j < gh - 1 ? gx[v + gw] : gx[v]) - 4 * gx[v];
        var ly = (i > 0 ? gy[v - 1] : gy[v]) + (i < gw - 1 ? gy[v + 1] : gy[v]) + (j > 0 ? gy[v - gw] : gy[v]) + (j < gh - 1 ? gy[v + gw] : gy[v]) - 4 * gy[v];
        gvx[v] = (gvx[v] + lx * .22 - gx[v] * .012) * .965;
        gvy[v] = (gvy[v] + ly * .22 - gy[v] * .012) * .965;
      }
      for (v = 0; v < n; v++) {
        gx[v] = Math.max(-28, Math.min(28, gx[v] + gvx[v]));
        gy[v] = Math.max(-28, Math.min(28, gy[v] + gvy[v]));
        energy += Math.abs(gx[v]) + Math.abs(gvx[v]) + Math.abs(gy[v]) + Math.abs(gvy[v]);
      }
      energy /= 50;
      writeVerts();

      // 2. 墨粒：划得快的地方，墨从字上脱落
      free = 0;
      for (var k = 0; k < P.length; k++) {
        var p = P[k];
        disp(p.hx, p.hy, tmp);
        var tx = p.hx + tmp[0], ty = p.hy + tmp[1];
        if (!p.free) {
          if (ptr.on && speed > 5) {
            var ex = tx - ptr.x, ey = ty - ptr.y, e2 = ex * ex + ey * ey, RR = R * .55;
            if (e2 < RR * RR) {
              var ed = Math.sqrt(e2) || 1, ef = 1 - ed / RR;
              if (Math.random() < ef * Math.min(1, (speed - 5) / 12) * .6) {
                p.free = true; p.x = tx; p.y = ty; p.gap = 0;
                var kick = .5 + .7 * ef + Math.random() * .4;
                p.vx = ptr.vx * kick + ex / ed * ef * 3 + (Math.random() - .5) * 2.5;
                p.vy = ptr.vy * kick + ey / ed * ef * 3 + (Math.random() - .5) * 2.5;
              }
            }
          }
          if (!p.free) continue;
        }
        var ox = tx - p.x, oy = ty - p.y, gap = Math.hypot(ox, oy);
        var pull = .012 + .05 / (1 + gap / 20); // 远处拉力弱，墨粒能被甩远；靠近后加速归位
        p.vx = (p.vx + ox * pull) * .92;
        p.vy = (p.vy + oy * pull + Math.min(gap / 50, 1) * .12) * .92; // 离开字形的墨粒略往下坠
        p.x += p.vx; p.y += p.vy;
        p.gap = gap;
        if (gap < cell * .35 && Math.abs(p.vx) + Math.abs(p.vy) < .6) { p.free = false; continue; }
        free++;
        energy += gap * .05 + 1;
      }
      if (free) viscosity();
      drawHoles();
      ptr.vx *= .55; ptr.vy *= .55;
      render();

      if (energy < .4 && !free && !(ptr.on && speed > .2)) {
        if (++still > 15) {
          gx.fill(0); gy.fill(0); gvx.fill(0); gvy.fill(0); writeVerts(); drawHoles(); render();
          running = false; return;
        }
      } else still = 0;
      requestAnimationFrame(step);
    }

    function activate() {
      if (ready) return;
      host.appendChild(cv);
      if (!setup()) { cv.remove(); return; }
      word.classList.add('is-liquid');
      ready = true;
    }
    // 等字体加载完、字母升起的入场动画结束后再接管
    var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fontsReady.then(function () {
      var anims = word.getAnimations ? word.getAnimations({ subtree: true }) : [];
      Promise.all(anims.map(function (a) { return a.finished.catch(function () {}); })).then(function () { setTimeout(activate, 50); });
    });
    var resizeTimer;
    addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (ready) setup(); }, 150); });
    // 明暗切换后换墨的颜色
    new MutationObserver(function () { if (ready) { inkColor(); if (!running) render(); } }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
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
