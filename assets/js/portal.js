import { motionAllowed, setMotionSuspended } from './motion.js';

let transitioning = false;
let overlay;
let animation;

// The spacecraft entry shares the existing navigation guard.
export function beginPortalTransition() {
  if (transitioning) return false;
  transitioning = true;
  return true;
}
export function releasePortalTransition() {
  transitioning = false;
  setMotionSuspended(false);
}

function resetPortal() {
  animation?.cancel();
  overlay?.remove();
  document.body.classList.remove('is-entering', 'is-leaving', 'has-portal');
  document.documentElement.classList.remove('is-returning', 'is-approaching', 'is-about-arriving');
  transitioning = false;
  setMotionSuspended(false);
}

window.addEventListener('pageshow', event => {
  if (event.persisted) resetPortal();
});

function followsLink(event) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function rememberPassage(direction) {
  try { sessionStorage.setItem('project-space-entry', direction); } catch { /* Plain navigation still works. */ }
}

function preloadDestination(link, modules, data, images = []) {
  if (navigator.connection?.saveData) return;
  const warm = () => {
    for (const [href, rel, as] of [
      [link.href, 'prefetch', 'document'],
      ...modules.map(href => [href, 'modulepreload', 'script']),
      ...(data ? [[data, 'prefetch', 'fetch']] : []),
      ...images.map(href => [href, 'prefetch', 'image']),
    ]) {
      const hint = document.createElement('link');
      hint.rel = rel;
      hint.href = href;
      hint.as = as;
      if (as === 'fetch') hint.crossOrigin = 'anonymous';
      document.head.append(hint);
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 1000 });
  else setTimeout(warm, 200);
}

// Rasterize at a bounded resolution once. Enlarging a live SVG would rerender its
// blur filters at every zoom level, including the final eight-times scale.
async function snapshotPlanet(planet) {
  let url;
  let image = planet;
  if (planet.tagName.toLowerCase() === 'svg') {
    const copy = planet.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', '640');
    copy.setAttribute('height', '640');
    for (const selector of ['.breath', '.responsive-core', '.iris']) {
      const style = getComputedStyle(planet.querySelector(selector));
      const target = copy.querySelector(selector);
      for (const property of ['transform', 'transform-origin', 'opacity']) {
        target.style.setProperty(property, style.getPropertyValue(property));
      }
    }
    url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    image = new Image();
    image.src = url;
  }
  const bounds = planet.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  const resolution = Math.min(Math.max(devicePixelRatio || 1, 2), 3);
  // Small galaxy systems still need enough detail for a full-screen zoom.
  canvas.width = Math.max(640, Math.ceil(bounds.width * resolution));
  canvas.height = Math.max(640, Math.ceil(bounds.height * resolution));
  let timeout;
  try {
    await Promise.race([
      image.decode(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Planet snapshot timed out')), 1000); }),
    ]);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    clearTimeout(timeout);
    if (url) URL.revokeObjectURL(url);
  }
}

async function zoomPlanet(planet, canvas, reverse = false, outward = false) {
  const bounds = planet.getBoundingClientRect();
  overlay = canvas;
  overlay.className = 'portal-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = `left:${bounds.left}px;top:${bounds.top}px;width:${bounds.width}px;height:${bounds.height}px`;
  document.querySelector('.page').append(overlay);
  document.body.classList.add('has-portal');
  setMotionSuspended(true);
  const x = innerWidth / 2 - (bounds.left + bounds.width / 2);
  const y = innerHeight / 2 - (bounds.top + bounds.height / 2);
  const scale = Math.max(8, Math.min(32, Math.max(innerWidth, innerHeight) * 1.6 / bounds.width));
  const frames = outward ? [
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${x * .15}px, ${y * .15}px) scale(.55)`, opacity: .65, offset: .6 },
    { transform: `translate(${x * .25}px, ${y * .25}px) scale(.24)`, opacity: .3 },
  ] : [
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${x * .35}px, ${y * .35}px) scale(1.7)`, opacity: 1, offset: .4 },
    { transform: `translate(${x * .8}px, ${y * .8}px) scale(${scale * .69})`, opacity: .5, offset: .82 },
    { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: .3 },
  ];
  animation = overlay.animate(frames, { duration: reverse ? 800 : 1100, easing: outward ? 'cubic-bezier(.35, 0, .2, 1)' : 'cubic-bezier(.55, 0, .2, 1)', direction: reverse ? 'reverse' : 'normal', fill: 'both' });
  await animation.finished;
}

export function setupPlanetPortal({ distant = false } = {}) {
  const planet = document.querySelector('.presence svg, .presence img');
  const links = [...document.querySelectorAll('[data-enter-space], [data-enter-about]')];
  const prefix = distant ? '../' : '';
  preloadDestination(document.querySelector('[data-enter-space]'), [`${prefix}assets/js/space.js`, `${prefix}assets/js/graph.js`], `${prefix}data/projects.json`);
  const about = document.querySelector('[data-enter-about]');
  if (about) preloadAbout(about, prefix);
  // Warm image decoding when the user approaches a link, keeping snapshots brief
  // enough that the orbit and pointer response still match the visible planet.
  let prepared;
  let preparedAt = -Infinity;
  function prepare() {
    if (performance.now() - preparedAt > 150) {
      preparedAt = performance.now();
      prepared = snapshotPlanet(planet).catch(() => null);
    }
    return prepared;
  }
  for (const link of links) {
    for (const type of ['pointerenter', 'focus']) link.addEventListener(type, () => {
      if (motionAllowed() && !transitioning) prepare();
    });
    link.addEventListener('click', async event => {
      if (!followsLink(event)) return;
      if (transitioning) { event.preventDefault(); return; }
      if (!motionAllowed()) return;
      event.preventDefault();
      transitioning = true;
      try {
        const canvas = await prepare();
        if (canvas && motionAllowed()) {
          document.body.classList.add('is-entering');
          const outward = link.hasAttribute('data-enter-about');
          rememberPassage(outward ? 'about' : 'zoom');
          await zoomPlanet(planet, canvas, false, outward);
        }
      } catch { /* Animation failure must not prevent navigation. */ }
      location.assign(link.href);
    });
  }
  const approaching = document.documentElement.classList.contains('is-approaching');
  if (document.documentElement.classList.contains('is-returning') || approaching) {
    transitioning = true;
    (async () => {
      try {
        if (motionAllowed()) await zoomPlanet(planet, await snapshotPlanet(planet), true, approaching);
      } catch { /* Reveal the welcome page even if drawing is unavailable. */ }
      finally { resetPortal(); }
    })();
  }
  if (distant) {
    bindReturnLink(document.querySelector('[data-back-space]'), 'from-about');
    if (document.documentElement.classList.contains('is-about-arriving')) revealCluster();
  }
}

async function revealCluster() {
  transitioning = true;
  let timeout;
  try {
    if (!motionAllowed()) return;
    setMotionSuspended(true);
    // Images rasterize once, then the compositor moves the complete scene.
    await Promise.race([
      Promise.all([...document.querySelectorAll('.deep-space img')].map(image => image.decode().catch(() => {}))),
      new Promise(resolve => { timeout = setTimeout(resolve, 200); }),
    ]);
    animation = document.querySelector('.cluster-camera').animate([
      { transform: 'scale(1.6)', opacity: .5 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 700, easing: 'cubic-bezier(.2, .65, .25, 1)', fill: 'both' });
    await animation.finished;
  } catch { /* The full scene stays accessible if animation is unavailable. */ }
  finally { clearTimeout(timeout); resetPortal(); }
}

function preloadAbout(link, prefix) {
  preloadDestination(link, [`${prefix}assets/js/about.js`, `${prefix}assets/js/galaxy-motion.js`], null,
    ['home-world.svg', 'noir-ring.svg', 'sparse-galaxy.svg'].map(file => `${prefix}assets/images/${file}`));
}

function bindReturnLink(link, passage) {
  if (passage === 'about') preloadAbout(link, '../');
  else preloadDestination(link, ['../assets/js/welcome.js']);
  link.addEventListener('click', async event => {
    if (!followsLink(event)) return;
    if (transitioning) { event.preventDefault(); return; }
    if (!motionAllowed()) return;
    event.preventDefault();
    transitioning = true;
    rememberPassage(passage);
    setMotionSuspended(true);
    document.body.classList.add('is-leaving');
    try {
      // Keep the header and some of the departing scene visible at the handoff.
      const outward = passage !== 'from-about';
      animation = document.querySelector('main').animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: `scale(${outward ? .94 : 1.06})`, opacity: .3 },
      ], { duration: 140, easing: 'ease-in', fill: 'forwards' });
      await animation.finished;
    } catch { /* Navigation also works without the animation API. */ }
    location.assign(link.href);
  });
}

export function setupSpacePortal() {
  bindReturnLink(document.querySelector('[data-leave-space]'), 'return');
  const about = document.querySelector('[data-enter-about]');
  if (about) bindReturnLink(about, 'about');
}
