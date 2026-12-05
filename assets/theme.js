// 主题规则：
// 1. 首次访问跟随系统；
// 2. 点击按钮后切换并记住，之后以手动选择为准；
// 3. 按钮文字是点击后会切换到的模式。
(() => {
  const root = document.documentElement;
  const button = document.querySelector('[data-theme-toggle]');
  if (!button) return;

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    const next = theme === 'dark' ? '浅色' : '深色';
    button.textContent = next;
    button.setAttribute('aria-label', '切换到' + next + '模式');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#151515' : '#f2f2f0');
  }

  apply(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  button.hidden = false;

  button.addEventListener('click', () => {
    const theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    apply(theme);
    try { localStorage.setItem('theme', theme); } catch (e) {}
  });
})();
