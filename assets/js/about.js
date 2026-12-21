import { setupPlanetPortal } from './portal.js';
import { animateWhileActive, motionAllowed } from './motion.js';
import { createOrbitClock, systemPosition } from './galaxy-motion.js';

const thoughts = [
  'The prototype works. Please do not change the angle at which you are looking at it.',
  'I added a safety factor. I think.',
  'Every component is a smoke machine if you believe in it enough.',
  'The simulation and reality have agreed to disagree.',
  'There is no temporary fix more permanent than the one that works.',
  'The tolerance is plus or minus one very optimistic assumption.',
  'It is wireless now. The wire fell off.',
  'Measure twice. Order the wrong connector once.',
  'The code is self-documenting. Unfortunately, it writes fiction.',
  'The magic smoke was load-bearing.',
  'Engineers dont argue, they explain why they are correct.',
  'Im an Engeneer, Enginere, Engenere... Im goot with math.',
  'Engineer [en-juh-neer]. Someone who solved a problem you dident know you had in a way you dont understand. Also see "Wizard".',
  
];
const scene = document.querySelector('.cluster-camera');
const systems = [...document.querySelectorAll('.solar-system')];
const orbit = createOrbitClock();
let elapsed = 0;
let width = 0;
let height = 0;
let lastPhase;
let hovered;
let focused;
let tapped;
let selected;

function placeSystems(phase) {
  for (const system of systems) {
    const position = systemPosition(Number(system.dataset.radius), Number(system.dataset.phase) + phase);
    system.style.transform = `translate(${position.x * width}px, ${position.y * height}px) translate(-50%, -50%)`;
  }
  lastPhase = phase;
}

function placeQuote(system) {
  const quote = system.querySelector('.system-quote');
  quote.style.setProperty('--quote-shift', '0px');
  quote.classList.remove('below');
  const bounds = quote.getBoundingClientRect();
  const shift = Math.max(24 - bounds.left, Math.min(0, innerWidth - 24 - bounds.right));
  quote.style.setProperty('--quote-shift', `${shift}px`);
  if (bounds.top < 16) quote.classList.add('below');
}

function showQuote() {
  if (!selected) return;
  const quote = selected.querySelector('.system-quote');
  if (!quote.hidden) return;
  quote.hidden = false;
  const button = selected.querySelector('button');
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-describedby', quote.id);
  placeQuote(selected);
}

function selectSystem() {
  const next = hovered || focused || tapped;
  if (next === selected) return;
  if (selected) {
    selected.classList.remove('is-selected');
    selected.querySelector('.system-quote').hidden = true;
    selected.querySelector('button').setAttribute('aria-expanded', 'false');
    selected.querySelector('button').removeAttribute('aria-describedby');
  }
  selected = next;
  orbit.setMoving(!selected, elapsed);
  if (selected) {
    selected.classList.add('is-selected');
    selected.querySelector('.system-quote p').textContent = thoughts[Math.floor(Math.random() * thoughts.length)];
    if (!motionAllowed()) {
      orbit.setMoving(false, elapsed, true);
      showQuote();
    } else if (orbit.sample(elapsed).speed === 0) showQuote();
  }
}

for (const system of systems) {
  system.style.left = '50%';
  system.style.top = '50%';
  system.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovered = system;
    selectSystem();
  });
  system.addEventListener('pointerleave', () => {
    if (hovered === system) hovered = null;
    selectSystem();
  });
  system.addEventListener('focusin', event => {
    if (!event.target.matches(':focus-visible')) return;
    focused = system;
    selectSystem();
  });
  system.addEventListener('focusout', event => {
    if (system.contains(event.relatedTarget)) return;
    if (focused === system) focused = null;
    selectSystem();
  });
  system.querySelector('button').addEventListener('click', event => {
    if (event.pointerType === 'touch') {
      focused = null;
      tapped = tapped === system ? null : system;
    } else if (event.detail === 0) focused = system;
    selectSystem();
  });
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !selected) return;
  hovered = focused = tapped = null;
  selectSystem();
});
document.addEventListener('pointerdown', event => {
  if (event.target.closest('.solar-system')) return;
  hovered = focused = tapped = null;
  selectSystem();
});
document.addEventListener('motionchange', () => {
  if (!motionAllowed() && selected) {
    orbit.setMoving(false, elapsed, true);
    showQuote();
  }
});

new ResizeObserver(([entry]) => {
  width = entry.contentRect.width;
  height = entry.contentRect.height;
  placeSystems(orbit.sample(elapsed).phase);
  if (selected && !selected.querySelector('.system-quote').hidden) placeQuote(selected);
}).observe(scene);

animateWhileActive(time => {
  elapsed = time;
  const { phase, speed } = orbit.sample(time);
  if (phase !== lastPhase) placeSystems(phase);
  if (selected && speed === 0) showQuote();
});

setupPlanetPortal({ distant: true });
