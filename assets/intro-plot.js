(() => {
  const canvas = document.querySelector('.intro-plot');
  const context = canvas?.getContext('2d');
  if (!context) return;

  const hero = canvas.closest('.hero');
  const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const target = { x: 0, y: 0 };
  const offset = { x: 0, y: 0 };
  const contourCount = 15;
  const samples = 144;
  let width = 0;
  let height = 0;
  let frame = null;

  function draw() {
    context.clearRect(0, 0, width, height);
    context.lineWidth = 0.85;

    for (let contour = 0; contour < contourCount; contour++) {
      const depth = contour / (contourCount - 1);
      const radius = height * (0.055 + depth * 0.345);
      const phase = depth * 1.65;
      const centerX = width * (0.49 + 0.075 * depth) + offset.x * (4 + 6 * depth);
      const centerY = height * (0.59 - 0.13 * depth) + offset.y * (4 + 6 * depth);

      context.beginPath();
      for (let sample = 0; sample < samples; sample++) {
        const angle = sample / samples * Math.PI * 2;
        const shape = 1
          + 0.16 * Math.sin(3 * angle + phase + offset.x * 0.28)
          + 0.10 * Math.cos(2 * angle - phase + offset.y * 0.25)
          + 0.045 * Math.sin(5 * angle + 0.8 - phase);
        const x = centerX + 1.37 * radius * shape * Math.cos(angle);
        const y = centerY + 0.93 * radius * shape * Math.sin(angle);
        if (sample === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.strokeStyle = `rgba(23, 23, 23, ${0.38 - depth * 0.16})`;
      context.stroke();
    }
  }

  function resize() {
    ({ width, height } = canvas.getBoundingClientRect());
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    draw();
  }

  function schedule() {
    if (frame === null) frame = requestAnimationFrame(tick);
  }

  function tick() {
    frame = null;
    const dx = target.x - offset.x;
    const dy = target.y - offset.y;
    const settled = Math.abs(dx) < 0.003 && Math.abs(dy) < 0.003;
    offset.x = settled ? target.x : offset.x + dx * 0.17;
    offset.y = settled ? target.y : offset.y + dy * 0.17;
    draw();
    if (!settled) schedule();
  }

  hero.addEventListener('pointermove', (event) => {
    if (!motion.matches || event.pointerType === 'touch') return;
    const bounds = hero.getBoundingClientRect();
    target.x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    target.y = (event.clientY - bounds.top) / bounds.height * 2 - 1;
    schedule();
  });

  hero.addEventListener('pointerleave', () => {
    if (!motion.matches) return;
    target.x = 0;
    target.y = 0;
    schedule();
  });

  motion.addEventListener('change', () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    target.x = offset.x = 0;
    target.y = offset.y = 0;
    draw();
  });

  new ResizeObserver(resize).observe(canvas);
  resize();
})();
