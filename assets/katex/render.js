/*
 * 把公式换成 KaTeX 渲染结果；同步执行，必须在文章显示、测量位置之前调用。
 * kramdown 把 $$...$$ 输出成 \(...\)（行内）和 \[...\]（块级）纯文本，旧版本输出 <script type="math/tex">，两种都处理；
 * 代码（code、pre）里的不动。块级公式包进一个 div，成为正文的独立一段，和其它段落一起浮现。
 */
window.__math = function (scope) {
  if (!window.katex) return;
  function tex(src, display) {
    var span = document.createElement(display ? 'div' : 'span');
    if (display) span.className = 'math-block';
    try { katex.render(src.trim(), span, { displayMode: display, throwOnError: false, strict: 'ignore' }); } catch (e) { span.textContent = src; }
    return span;
  }
  Array.prototype.forEach.call(scope.querySelectorAll('script[type^="math/tex"]'), function (s) {
    var display = /mode=display/.test(s.type), t = s.textContent.replace(/^\s*%\s*<!\[CDATA\[/, '').replace(/%\s*\]\]>\s*$/, '');
    s.parentNode.replaceChild(tex(t, display), s);
  });
  var re = /\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, nodes = [], w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) {
    if (n.data.indexOf('\\') < 0 || (n.parentNode.closest && n.parentNode.closest('code, pre, script, style, .katex'))) continue;
    nodes.push(n);
  }
  // 行内公式和紧挨着的标点粘在一起：窄屏折行时“，”“。”这类标点不会落到下一行行首，“（”也不会单独留在上一行行尾
  var NOSTART = /^[，。、；：！？）】」』》〉”’…,.;:!?)\]]+/, NOEND = /[（【「『《〈“‘(\[]+$/;
  nodes.forEach(function (node) {
    var s = node.data, last = 0, m, parts = [], hit = false;
    re.lastIndex = 0;
    while ((m = re.exec(s))) {
      hit = true;
      if (m.index > last) parts.push(s.slice(last, m.index));
      parts.push(m[1] != null ? tex(m[1], true) : tex(m[2], false));
      last = re.lastIndex;
    }
    if (!hit) return;
    if (last < s.length) parts.push(s.slice(last));
    var frag = document.createDocumentFragment();
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (typeof p === 'string') { if (p) frag.appendChild(document.createTextNode(p)); continue; }
      if (p.tagName !== 'SPAN') { frag.appendChild(p); continue; }
      var before = '', after = '', prev = parts[i - 1], next = parts[i + 1], k;
      if (typeof prev === 'string' && (k = NOEND.exec(prev))) {
        before = k[0];
        frag.lastChild && frag.lastChild.nodeType === 3 && (frag.lastChild.data = prev.slice(0, k.index));
        if (frag.lastChild && frag.lastChild.nodeType === 3 && !frag.lastChild.data) frag.removeChild(frag.lastChild);
      }
      if (typeof next === 'string' && (k = NOSTART.exec(next))) { after = k[0]; parts[i + 1] = next.slice(after.length); }
      if (!before && !after) { frag.appendChild(p); continue; }
      var glue = document.createElement('span');
      glue.className = 'math-nobr';
      if (before) glue.appendChild(document.createTextNode(before));
      glue.appendChild(p);
      if (after) glue.appendChild(document.createTextNode(after));
      frag.appendChild(glue);
    }
    node.parentNode.replaceChild(frag, node);
  });
};
