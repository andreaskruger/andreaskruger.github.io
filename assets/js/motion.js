const preference = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = preference.matches;
let paused = false;
let suspended = false;
try { paused = sessionStorage.getItem('project-space-motion') === 'paused'; } catch { /* Storage is optional. */ }

export const motionAllowed = () => !paused && !reducedMotion && !suspended && !document.hidden;
export const getMotionPreferences = () => ({ paused, reducedMotion, suspended, hidden: document.hidden });
export function setMotionPaused(value) {
  paused = Boolean(value);
  try { sessionStorage.setItem('project-space-motion', paused ? 'paused' : 'active'); } catch { /* Storage is optional. */ }
  update();
}

// Navigation can stop background work without changing the saved pause preference.
export function setMotionSuspended(value) {
  suspended = value;
  update();
}

function update() {
  document.body.dataset.motion = paused || reducedMotion || suspended ? 'paused' : 'active';
  const control = document.querySelector('.motion-control');
  if (control) {
    control.hidden = reducedMotion;
    control.querySelector('.motion-label').textContent = paused ? 'Resume motion' : 'Pause motion';
  }
  document.dispatchEvent(new Event('motionchange'));
}

document.querySelector('.motion-control')?.addEventListener('click', () => {
  setMotionPaused(!paused);
});
preference.addEventListener('change', event => { reducedMotion = event.matches; update(); });
document.addEventListener('visibilitychange', update);
update();

// Stop scheduling frames while paused or hidden. Resume without jumping ahead.
export function animateWhileActive(draw) {
  let frame = 0;
  let previous = 0;
  let elapsed = 0;
  function tick(now) {
    if (!motionAllowed()) { frame = 0; previous = 0; return; }
    if (previous) elapsed += Math.min(now - previous, 100);
    previous = now;
    draw(elapsed);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = 0;
    frame = motionAllowed() ? requestAnimationFrame(tick) : 0;
  }
  document.addEventListener('motionchange', sync);
  draw(0);
  sync();
}
