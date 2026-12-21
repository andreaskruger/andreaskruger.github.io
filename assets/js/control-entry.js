import { getMotionPreferences, motionAllowed, setMotionSuspended } from './motion.js';
import { beginPortalTransition, releasePortalTransition } from './portal.js';
import { approachFrames } from './control/entry-flight.js';

export function setupControlEntry() {
  const link = document.querySelector('[data-enter-control]');
  if (!link) return;
  let running = false, craft, skip, animation, generation = 0, timeout;
  function cleanup() {
    generation++; running = false; clearTimeout(timeout); animation?.cancel(); animation = null;
    craft?.remove(); skip?.remove(); craft = null; skip = null;
    document.body.classList.remove('control-departing');
    releasePortalTransition();
  }
  function navigate(animated = false) {
    if (!running) return;
    if (animated) { try { sessionStorage.setItem('project-space-control-entry', 'zoom'); } catch { /* Optional arrival. */ } }
    cleanup(); location.assign(link.href);
  }
  let warmed = false;
  const warm = () => {
    if (warmed || navigator.connection?.saveData) return;
    warmed = true;
    for (const [href, rel, as] of [[link.href, 'prefetch', 'document'], ['assets/images/control/spacecraft.svg', 'prefetch', 'image'], ['assets/js/control.js', 'modulepreload', 'script']]) {
      const hint = document.createElement('link'); hint.href = href; hint.rel = rel; hint.as = as; document.head.append(hint);
    }
  };
  link.addEventListener('pointerenter', warm); link.addEventListener('focus', warm);
  // Cancel this entry before another navigation handler takes the shared guard.
  document.addEventListener('click', event => {
    const other = event.target.closest('a[href]');
    if (running && other && other !== link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) cleanup();
  }, true);
  link.addEventListener('click', async event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (running) { event.preventDefault(); return; }
    if (!motionAllowed()) return;
    if (!beginPortalTransition()) { event.preventDefault(); return; }
    event.preventDefault(); running = true; const token = ++generation;
    try {
      const iris = document.querySelector('.presence .iris');
      const matrix = iris?.getScreenCTM();
      if (!matrix) { navigate(); return; }
      const origin = new DOMPoint(320, 320).matrixTransform(matrix);
      craft = new Image(); craft.className = 'control-entry-craft'; craft.alt = ''; craft.setAttribute('aria-hidden', 'true');
      craft.src = new URL('../images/control/spacecraft.svg', import.meta.url).href;
      craft.style.left = `${origin.x - 60}px`; craft.style.top = `${origin.y - 42}px`;
      document.body.append(craft);
      skip = document.createElement('button'); skip.type = 'button'; skip.className = 'control-entry-skip'; skip.textContent = 'Skip animation'; skip.addEventListener('click', () => navigate()); document.body.append(skip); skip.focus({ preventScroll: true });
      await Promise.race([craft.decode(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Artwork timeout')), 900); })]);
      clearTimeout(timeout);
      if (!running || token !== generation) return;
      animation = craft.animate(approachFrames(origin, innerWidth, innerHeight), { duration: 4400, easing: 'linear', fill: 'forwards' });
      timeout = setTimeout(() => {
        if (running && token === generation) { document.body.classList.add('control-departing'); setMotionSuspended(true); }
      }, 3500);
      await animation.finished;
      if (running && token === generation) navigate(true);
    } catch { if (running && token === generation) navigate(); }
  });
  document.addEventListener('keydown', event => { if (running && event.key === 'Escape') { event.preventDefault(); navigate(); } });
  document.addEventListener('motionchange', () => { const pref = getMotionPreferences(); if (running && (pref.paused || pref.reducedMotion || pref.hidden)) navigate(); });
  window.addEventListener('pagehide', () => { if (running) cleanup(); });
  window.addEventListener('pageshow', event => { if (event.persisted && running) cleanup(); });
}
