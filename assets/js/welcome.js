import { animateWhileActive, motionAllowed } from './motion.js';
import { setupPlanetPortal } from './portal.js';
import { setupControlEntry } from './control-entry.js';

const core = document.querySelector('.responsive-core');
const art = document.querySelector('.presence');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const moons = [...document.querySelectorAll('.moon')];
const orbitPeriod = 60_000;
let frame = 0;

animateWhileActive((elapsed) => {
  for (const moon of moons) {
    const angle = Number(moon.dataset.phase) + elapsed / orbitPeriod * Math.PI * 2;
    moon.setAttribute('transform', `translate(${320 + Math.cos(angle) * 198} ${320 + Math.sin(angle) * 63})`);
  }
});

function resetGaze() {
  cancelAnimationFrame(frame);
  core.style.removeProperty('--gaze-x');
  core.style.removeProperty('--gaze-y');
}
document.addEventListener('pointermove', (event) => {
  if (!motionAllowed() || !finePointer.matches || event.pointerType === 'touch') return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const bounds = art.getBoundingClientRect();
    const clamp = value => Math.max(-12, Math.min(12, value * 18));
    core.style.setProperty('--gaze-x', `${clamp((event.clientX - bounds.left - bounds.width / 2) / bounds.width)}px`);
    core.style.setProperty('--gaze-y', `${clamp((event.clientY - bounds.top - bounds.height / 2) / bounds.height)}px`);
  });
}, { passive: true });
document.addEventListener('motionchange', () => { if (!motionAllowed()) resetGaze(); });
finePointer.addEventListener('change', resetGaze);
document.documentElement.addEventListener('pointerleave', resetGaze);
window.addEventListener('blur', resetGaze);

setupPlanetPortal();
setupControlEntry();
