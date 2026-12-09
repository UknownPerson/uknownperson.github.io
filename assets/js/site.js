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
   * 字上盖一层 WebGL 画布。静止时画布只画字形本身（与页面文字逐像素重合，看起来就是普通文字）；
   * 鼠标或手指划过时，字被切成几千滴墨，被带着走、推开、拉成丝，离开字形的墨略往下坠，再慢慢流回原位。
   * 渲染：墨滴摊到低分辨率的密度场上，和字形遮罩合成后取 0.5 等值线，得到连续、带表面张力的液面；
   *       只在被搅动的地方根据液面法线加一点高光，静止处没有任何效果。
   * 只在动的时候逐帧计算，墨全部流回去以后停止。
   */
  run('liquid', function () {
    var word = document.querySelector('.hero-name');
    if (!word || reduceMotion || !window.WebGL2RenderingContext) return;
    var letters = word.querySelectorAll('.hero-letter');
    if (!letters.length) return;

    var PAD = 90, FR = 4; // PAD：墨能溅出字框的距离；FR：密度场每格的像素数
    var cv = document.createElement('canvas');
    cv.className = 'hero-liquid';
    cv.setAttribute('aria-hidden', 'true');
    var gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return;

    var VS = '#version 300 es\nin vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; uv.y = 1. - uv.y; gl_Position = vec4(p, 0., 1.); }';
    var FS = '#version 300 es\nprecision highp float; in vec2 uv; out vec4 o;\n' +
      'uniform sampler2D M, F; uniform vec3 C; uniform vec2 FT;\n' +
      'float field(vec2 q){ vec4 f = texture(F, q); return texture(M, q).a * (1. - f.g) + f.r * 2.; }\n' +
      'void main(){\n' +
      '  float f = field(uv);\n' +
      '  vec4 fv = texture(F, uv);\n' +
      '  float act = clamp(fv.r * 3. + fv.g * 2., 0., 1.);\n' +
      '  float aa = fwidth(f) * .75 + 1e-4;\n' +
      '  float a = mix(texture(M, uv).a, smoothstep(.5 - aa, .5 + aa, f), clamp(act * 6., 0., 1.));\n' +
      '  vec2 e = FT * 2.5;\n' +
      '  float fx = field(uv + vec2(e.x, 0.)) - field(uv - vec2(e.x, 0.));\n' +
      '  float fy = field(uv + vec2(0., e.y)) - field(uv - vec2(0., e.y));\n' +
      '  vec3 n = normalize(vec3(-fx, fy, .35));\n' +
      '  float spec = pow(max(dot(reflect(-normalize(vec3(-.5, .7, .8)), n), vec3(0., 0., 1.)), 0.), 24.) * act * smoothstep(.55, .95, f);\n' +
      '  float rim = (1. - n.z) * act * .25 * smoothstep(.5, .8, f);\n' +
      '  float lum = dot(C, vec3(.299, .587, .114));\n' +
      '  vec3 col = mix(C, vec3(1.), clamp(spec * mix(.4, .25, lum), 0., .4));\n' +
      '  col = mix(col, C * mix(.6, .82, lum), rim);\n' +
      '  o = vec4(col * a, a);\n' +
      '}';
    function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    function texture(unit) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
      return t;
    }
    var texMask = texture(0), texField = texture(1);
    gl.uniform1i(gl.getUniformLocation(prog, 'M'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'F'), 1);
    var uColor = gl.getUniformLocation(prog, 'C'), uTexel = gl.getUniformLocation(prog, 'FT');

    var W = 0, H = 0, cell = 6, P = [], fw = 0, fh = 0, dens, hole, pix;
    var host = word.parentNode;

    function inkColor() {
      var c = getComputedStyle(word).color.match(/[\d.]+/g) || [0, 0, 0];
      gl.uniform3f(uColor, c[0] / 255, c[1] / 255, c[2] / 255);
    }

    function setup() {
      var dpr = Math.min(window.devicePixelRatio || 1, 3); // 按屏幕实际像素画，字的边缘才和系统渲染的文字一样锐利
      var r = word.getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (!r.width) return false;
      W = Math.ceil(r.width + PAD * 2); H = Math.ceil(r.height + PAD * 2);
      // 画布左上角对齐到整数个物理像素，否则合成时会被挪半个像素，字的边缘和真实文字错开
      var sx = Math.round((r.left - PAD) * dpr) / dpr, sy = Math.round((r.top - PAD) * dpr) / dpr;
      var shiftX = r.left - PAD - sx, shiftY = r.top - PAD - sy;
      cv.style.left = (sx - hr.left) + 'px';
      cv.style.top = (sy - hr.top) + 'px';
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      gl.viewport(0, 0, cv.width, cv.height);

      // 字形遮罩：逐个字母按它在页面上的实际位置画，字体、字号与页面一致，静止时与真实文字重合
      var mask = document.createElement('canvas');
      mask.width = cv.width; mask.height = cv.height;
      var g = mask.getContext('2d');
      g.scale(dpr, dpr);
      Array.prototype.forEach.call(letters, function (el) {
        var cs = getComputedStyle(el), lr = el.getBoundingClientRect();
        g.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        g.textBaseline = 'alphabetic';
        // 基线位置直接从页面上量：在字母后面临时放一个贴着基线的零尺寸元素
        var probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        el.appendChild(probe);
        var baseline = probe.getBoundingClientRect().top - r.top + PAD + shiftY;
        probe.remove();
        // 每个字母在自己的槽里被裁切（入场动画用的遮罩），这里按同样的范围裁
        var sr = el.parentNode.getBoundingClientRect();
        g.save(); g.beginPath();
        g.rect(sr.left - r.left + PAD + shiftX, sr.top - r.top + PAD + shiftY, sr.width, sr.height); g.clip();
        g.fillText(el.textContent, lr.left - r.left + PAD + shiftX, baseline);
        g.restore();
      });
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texMask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);

      // 墨滴：把字形切成小格，每格一滴
      cell = Math.max(5, Math.round(parseFloat(getComputedStyle(letters[0]).fontSize) / 50));
      var img = g.getImageData(0, 0, mask.width, mask.height).data;
      P = [];
      for (var y = cell / 2; y < H; y += cell) for (var x = cell / 2; x < W; x += cell) {
        if (img[(Math.round(y * dpr) * mask.width + Math.round(x * dpr)) * 4 + 3] > 100) P.push({ hx: x, hy: y, x: x, y: y, vx: 0, vy: 0 });
      }
      fw = Math.ceil(W / FR); fh = Math.ceil(H / FR);
      dens = new Float32Array(fw * fh); hole = new Float32Array(fw * fh); pix = new Uint8Array(fw * fh * 4);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texField);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      gl.uniform2f(uTexel, 1 / fw, 1 / fh);
      inkColor();
      draw(true);
      return true;
    }

    function splat(arr, x, y, w, s) {
      var cx = x / FR, cy = y / FR, rad = Math.ceil(s * 2.5), inv = 1 / (2 * s * s);
      var x0 = Math.max(0, (cx - rad) | 0), x1 = Math.min(fw - 1, (cx + rad) | 0);
      var y0 = Math.max(0, (cy - rad) | 0), y1 = Math.min(fh - 1, (cy + rad) | 0);
      for (var j = y0; j <= y1; j++) {
        var dy = j + .5 - cy, row = j * fw;
        for (var i = x0; i <= x1; i++) { var dx = i + .5 - cx; arr[row + i] += w * Math.exp(-(dx * dx + dy * dy) * inv); }
      }
    }

    function draw(rest) {
      dens.fill(0); hole.fill(0);
      if (!rest) {
        var s = cell / FR * 1.15;
        for (var k = 0; k < P.length; k++) {
          var p = P[k], off = Math.hypot(p.x - p.hx, p.y - p.hy);
          if (off < .3) continue;
          var m = Math.min(1, off / (cell * .9));
          splat(hole, p.hx, p.hy, m * .36, s);
          splat(dens, p.x, p.y, m * .17, s);
        }
      }
      for (var i = 0; i < fw * fh; i++) { pix[i * 4] = Math.min(255, dens[i] * 127.5); pix[i * 4 + 1] = Math.min(255, hole[i] * 255); }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texField);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fw, fh, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 粘滞：速度摊到粗网格上求平均，每滴墨向周围的平均速度靠拢，整团墨一起动
    var GC = 24, gvx, gvy, gn;
    function viscosity() {
      var GW = Math.ceil(W / GC) + 1, GH = Math.ceil(H / GC) + 1, k, p, i;
      if (!gvx || gvx.length !== GW * GH) { gvx = new Float32Array(GW * GH); gvy = new Float32Array(GW * GH); gn = new Float32Array(GW * GH); }
      gvx.fill(0); gvy.fill(0); gn.fill(0);
      function idx(p) { return Math.min(GH - 1, Math.max(0, p.y / GC | 0)) * GW + Math.min(GW - 1, Math.max(0, p.x / GC | 0)); }
      for (k = 0; k < P.length; k++) { p = P[k]; if (p.moving) { i = idx(p); gvx[i] += p.vx; gvy[i] += p.vy; gn[i]++; } }
      for (k = 0; k < P.length; k++) { p = P[k]; if (p.moving) { i = idx(p); if (gn[i] > 1) { p.vx += (gvx[i] / gn[i] - p.vx) * .25; p.vy += (gvy[i] / gn[i] - p.vy) * .25; } } }
    }

    var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, on: false }, lastX = 0, lastY = 0;
    var running = false, still = 0, ready = false;
    function track(clientX, clientY) {
      if (!ready) return;
      var r = cv.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
      var inside = x > -40 && y > -40 && x < W + 40 && y < H + 40;
      if (!inside) { ptr.on = false; return; }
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

    function step() {
      var R = Math.max(48, cell * 9), energy = 0;
      for (var k = 0; k < P.length; k++) {
        var p = P[k];
        if (ptr.on) {
          var dx = p.x - ptr.x, dy = p.y - ptr.y, d2 = dx * dx + dy * dy;
          if (d2 < R * R) {
            var d = Math.sqrt(d2) || 1, f = (1 - d / R) * (1 - d / R);
            p.vx += ptr.vx * f * .32 + dx / d * f * .9; // 被带着走（粘滞），同时被轻轻推开
            p.vy += ptr.vy * f * .32 + dy / d * f * .9;
          }
        }
        var ox = p.hx - p.x, oy = p.hy - p.y, off = Math.hypot(ox, oy);
        if (off === 0 && p.vx === 0 && p.vy === 0) { p.moving = false; continue; }
        p.moving = true;
        var pull = .018 / (1 + off / 60); // 离家越远拉力越弱，墨丝能拉长；靠近后很快收回
        p.vx = (p.vx + ox * pull) * .9;
        p.vy = (p.vy + oy * pull + Math.min(off / 40, 1) * .06) * .9; // 离开字形的墨略往下坠
        p.x += p.vx; p.y += p.vy;
        if (off < .25 && Math.abs(p.vx) + Math.abs(p.vy) < .05) { p.x = p.hx; p.y = p.hy; p.vx = p.vy = 0; }
        energy += off + Math.abs(p.vx) + Math.abs(p.vy);
      }
      viscosity();
      ptr.vx *= .6; ptr.vy *= .6;
      if (energy < .5 && !(ptr.on && Math.abs(ptr.vx) + Math.abs(ptr.vy) > .1)) {
        if (++still > 20) { running = false; draw(true); return; }
      } else still = 0;
      draw(false);
      requestAnimationFrame(step);
    }

    function activate() {
      if (ready) return;
      host.appendChild(cv);
      if (!setup()) { cv.remove(); return; }
      word.classList.add('is-liquid');
      ready = true;
    }
    function reset() {
      if (!ready) return;
      P.forEach(function (p) { p.x = p.hx; p.y = p.hy; p.vx = p.vy = 0; });
      setup();
    }
    // 等字体加载完、字母升起的入场动画结束后再接管
    var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fontsReady.then(function () {
      var anims = word.getAnimations ? word.getAnimations({ subtree: true }) : [];
      Promise.all(anims.map(function (a) { return a.finished.catch(function () {}); })).then(function () { setTimeout(activate, 50); });
    });
    var resizeTimer;
    addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(reset, 150); });
    // 明暗切换后换墨的颜色
    new MutationObserver(function () { if (ready) { inkColor(); if (!running) draw(true); } }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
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
