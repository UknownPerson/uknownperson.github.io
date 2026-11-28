(() => {
  const root = document.getElementById('ukn-kinetic-home');
  const home = root.querySelector('.kinetic-home-page');
  const index = root.querySelector('.kinetic-index-page');
  const letters = [...home.querySelectorAll('.kinetic-letter')];
  const intro = [...home.querySelectorAll('[data-intro]')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canAnimate = typeof index.animate === 'function';
  const canAnimatePanels = canAnimate && CSS.supports('clip-path', 'polygon(0 0, 100% 0, 100% 100%, 0 100%)');
  let activePage = 'home';
  let opening = [];
  let transition;

  function playOpening() {
    if (!canAnimate || reducedMotion.matches) return;
    opening.forEach((animation) => animation.cancel());
    const directions = [-11, 9, -7];
    const reveal = letters.map((letter, position) => letter.animate(
      [
        { transform: 'translate3d(0, 116%, 0) rotate(' + directions[position] + 'deg)' },
        { transform: 'translate3d(0, 0, 0) rotate(0deg)' }
      ],
      { delay: position * 91, duration: 770, easing: 'cubic-bezier(.18,.88,.28,1)', fill: 'backwards' }
    ));
    const details = intro.map((part, position) => part.animate(
      [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
      { delay: 315 + position * 135, duration: 490, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }
    ));
    opening = [...reveal, ...details];
  }

  function shutter([top, upper, lower, bottom]) {
    return 'polygon(0 0, ' + top + '% 0, ' + top + '% 25%, ' + upper + '% 25%, ' +
      upper + '% 50%, ' + lower + '% 50%, ' + lower + '% 75%, ' + bottom +
      '% 75%, ' + bottom + '% 100%, 0 100%)';
  }

  function finishNavigation(destination) {
    const showIndex = destination === 'index';
    activePage = destination;
    home.hidden = home.inert = showIndex;
    index.hidden = index.inert = !showIndex;
    (showIndex ? index : home).querySelector('[tabindex="-1"]').focus({ preventScroll: true });
  }

  function navigate(destination) {
    if (transition || destination === activePage) return;
    if (!canAnimatePanels || reducedMotion.matches) {
      finishNavigation(destination);
      return;
    }

    home.hidden = index.hidden = false;
    home.inert = index.inert = true;
    const openings = [[0, 0, 0, 0], [31, 57, 43, 22], [78, 95, 87, 69], [100, 100, 100, 100]];
    if (destination === 'home') openings.reverse();
    const frames = openings.map((edges, step) => ({
      clipPath: shutter(edges),
      offset: [0, .31, .65, 1][step],
      easing: 'cubic-bezier(.24,.73,.28,1)'
    }));
    const animation = index.animate(frames, { duration: 780, fill: 'both' });
    transition = animation;
    const complete = () => {
      finishNavigation(destination);
      transition = undefined;
      animation.cancel();
    };
    animation.finished.then(complete, complete);
  }

  root.querySelectorAll('[data-go]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(link.dataset.go);
    });
  });

  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return;
    opening.forEach((animation) => animation.cancel());
    transition?.finish();
  });
  playOpening();
})();
