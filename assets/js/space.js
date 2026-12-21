import { animateWhileActive, motionAllowed } from './motion.js';
import { setupSpacePortal } from './portal.js';
import { validateSnapshot } from './project-data.js';
import { connectProjects, layoutProjects, normalizeTag, hash } from './graph.js';

const $ = selector => document.querySelector(selector);
const svg = $('#project-graph');
const cameraGroup = $('#camera');
const worlds = $('#worlds');
const connections = $('#connections');
const list = $('#project-list');
const search = $('#search');
const filter = $('#tag-filter');
const panel = $('#project-detail');
const message = $('#map-message');
const colors = ['#c3f98a', '#a6a0fa', '#81dacf', '#e3b58a', '#a8c9ef'];
setupSpacePortal();
const camera = { x: 0, y: 0, scale: 1 };
let nodes = [], edges = [], visible = new Set(), selected = null;
let width = 1000, height = 650, lastElapsed = 0;
let lastFocused = null;
const byId = new Map();
const pointers = new Map();
let drag = null, pinch = null;

function element(tag, attrs = {}, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
}
function text(tag, value, parent, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  parent?.append(node);
  return node;
}

function paintStars() {
  const field = $('#starfield');
  field.replaceChildren();
  for (let i = 0; i < 95; i++) {
    const seed = hash(`star-${i}`);
    element('circle', { cx: seed % 10000 / 10000 * width, cy: hash(`y-${i}`) % 10000 / 10000 * height, r: i % 9 === 0 ? 1 : .55, fill: '#d9e8e1', opacity: .12 + seed % 35 / 100 }, field);
  }
}

function applyCamera() {
  cameraGroup.setAttribute('transform', `translate(${camera.x} ${camera.y}) scale(${camera.scale})`);
  // Keep the planets, labels, and pointer targets readable at every zoom level.
  for (const node of nodes) {
    node.visual.setAttribute('transform', `scale(${1 / camera.scale})`);
  }
  updateLabels();
}
function updateLabels() {
  const occupied = [];
  const ordered = [...nodes].sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
  for (const node of ordered) {
    if (!visible.has(node.id)) continue;
    const x = node.x * camera.scale + camera.x;
    const y = node.y * camera.scale + camera.y + node.radius + 25;
    const halfWidth = node.label.textContent.length * 4.3;
    const box = { left: x - halfWidth - 8, right: x + halfWidth + 8, top: y - 16, bottom: y + 9 };
    const overlaps = occupied.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
    node.group.classList.toggle('is-label-hidden', overlaps && node.id !== selected);
    if (!overlaps || node.id === selected) occupied.push(box);
  }
}
function fitView() {
  const shown = nodes.filter(node => visible.has(node.id));
  if (!shown.length) return;
  const minX = Math.min(...shown.map(node => node.x)) - 100;
  const maxX = Math.max(...shown.map(node => node.x)) + 100;
  const minY = Math.min(...shown.map(node => node.y)) - 100;
  const maxY = Math.max(...shown.map(node => node.y)) + 100;
  camera.scale = Math.max(.15, Math.min(1.3, (width - 72) / (maxX - minX), (height - 150) / (maxY - minY)));
  camera.x = width / 2 - (maxX + minX) / 2 * camera.scale;
  camera.y = height / 2 - (maxY + minY) / 2 * camera.scale;
  applyCamera();
}
function zoom(factor, x = width / 2, y = height / 2) {
  const next = Math.max(.15, Math.min(3, camera.scale * factor));
  camera.x = x - (x - camera.x) * next / camera.scale;
  camera.y = y - (y - camera.y) * next / camera.scale;
  camera.scale = next;
  applyCamera();
}
function render(elapsed = lastElapsed) {
  lastElapsed = elapsed;
  for (const node of nodes) {
    node.px = node.x + Math.sin(elapsed / 14000 + node.phase) * 7;
    node.py = node.y + Math.cos(elapsed / 17000 + node.phase) * 6;
    node.group.setAttribute('transform', `translate(${node.px} ${node.py})`);
  }
  for (const edge of edges) {
    const a = byId.get(edge.source), b = byId.get(edge.target);
    edge.line.setAttribute('x1', a.px); edge.line.setAttribute('y1', a.py);
    edge.line.setAttribute('x2', b.px); edge.line.setAttribute('y2', b.py);
  }
}

function highlight() {
  const neighbors = new Set([selected]);
  for (const edge of edges) {
    const connected = edge.source === selected || edge.target === selected;
    if (connected) { neighbors.add(edge.source); neighbors.add(edge.target); }
    edge.line.classList.toggle('is-connected', connected);
    edge.line.classList.toggle('is-dim', !!selected && !connected);
  }
  for (const node of nodes) {
    node.group.classList.toggle('is-selected', node.id === selected);
    node.group.classList.toggle('is-dim', !!selected && !neighbors.has(node.id));
    node.group.setAttribute('aria-pressed', String(node.id === selected));
    node.button.setAttribute('aria-pressed', String(node.id === selected));
  }
  updateLabels();
}
function setProjectUrl(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set('project', id); else url.searchParams.delete('project');
  history.replaceState(null, '', url);
}
function closeDetails({ updateUrl = true, restoreFocus = false } = {}) {
  selected = null;
  panel.hidden = true;
  if (updateUrl) setProjectUrl(null);
  highlight();
  if (restoreFocus && lastFocused?.isConnected) lastFocused.focus();
}
function selectProject(id, { focus = true, updateUrl = true } = {}) {
  const node = byId.get(id);
  if (!node) return;
  if (!visible.has(id)) { search.value = ''; filter.value = ''; applyFilters(); }
  selected = id;
  lastFocused = document.activeElement;
  $('#detail-title').textContent = node.title;
  $('#detail-status').textContent = node.status;
  $('#detail-description').textContent = node.description;
  $('#detail-page').hidden = !node.content?.blocks.length;
  $('#detail-page').href = `detail/?project=${encodeURIComponent(id)}`;
  const tags = $('#detail-tags');
  tags.replaceChildren();
  for (const tag of node.tags) text('li', tag, tags);
  const related = $('#related-projects');
  related.replaceChildren();
  for (const edge of edges.filter(edge => edge.source === id || edge.target === id)) {
    const other = byId.get(edge.source === id ? edge.target : edge.source);
    const item = text('li', '', related);
    const button = text('button', other.title, item);
    button.type = 'button';
    text('span', edge.tags.join(' · '), button);
    button.addEventListener('click', () => selectProject(other.id));
  }
  $('#related-section').hidden = !related.children.length;
  panel.hidden = false;
  if (updateUrl) setProjectUrl(id);
  highlight();
  if (focus) {
    $('#detail-title').focus({ preventScroll: true });
    if (matchMedia('(max-width: 760px)').matches) panel.scrollIntoView({ block: 'start', behavior: motionAllowed() ? 'smooth' : 'auto' });
  }
}

function showMessage(title, description) {
  message.querySelector('h2').textContent = title;
  message.querySelector('p').textContent = description;
  message.hidden = false;
}
function applyFilters() {
  const query = search.value.trim().toLowerCase();
  const tag = filter.value;
  visible = new Set(nodes.filter(node => {
    const haystack = [node.title, node.description, node.status, ...node.tags].join(' ').toLowerCase();
    return (!query || haystack.includes(query)) && (!tag || node.tags.some(value => normalizeTag(value) === tag));
  }).map(node => node.id));
  for (const node of nodes) {
    node.group.style.display = visible.has(node.id) ? '' : 'none';
    node.item.hidden = !visible.has(node.id);
  }
  for (const edge of edges) edge.line.style.display = visible.has(edge.source) && visible.has(edge.target) ? '' : 'none';
  $('#visible-count').textContent = visible.size;
  $('#no-results').hidden = visible.size > 0 || nodes.length === 0;
  if (selected && !visible.has(selected)) closeDetails();
  if (nodes.length && !visible.size) showMessage('Nothing in this orbit.', 'Try a different search or choose another tag.');
  else if (nodes.length) message.hidden = true;
  fitView();
}

function createWorlds(projects, ignoredTags) {
  edges = connectProjects(projects, ignoredTags);
  nodes = layoutProjects(projects, edges);
  for (const node of nodes) byId.set(node.id, node);
  for (const edge of edges) edge.line = element('line', { class: 'graph-edge' }, connections);
  const tagNames = new Map();
  const ignored = new Set(ignoredTags.map(normalizeTag));
  for (const [index, node] of nodes.entries()) {
    for (const tag of node.tags) tagNames.set(normalizeTag(tag), tag);
    const colorTag = node.tags.find(tag => !ignored.has(normalizeTag(tag))) || node.id;
    const color = colors[hash(normalizeTag(colorTag)) % colors.length];
    const degree = edges.filter(edge => edge.source === node.id || edge.target === node.id).length;
    const radius = 11 + Math.min(degree, 5) * 1.3;
    node.radius = radius;
    const gradient = element('radialGradient', { id: `world-${index}`, cx: '30%', cy: '22%', r: '80%' }, $('#graph-defs'));
    element('stop', { offset: '0', 'stop-color': '#f5ffe7' }, gradient);
    element('stop', { offset: '.18', 'stop-color': color }, gradient);
    element('stop', { offset: '.65', 'stop-color': '#243032' }, gradient);
    element('stop', { offset: '1', 'stop-color': '#080b10' }, gradient);
    const halo = element('radialGradient', { id: `halo-${index}` }, $('#graph-defs'));
    element('stop', { offset: '0', 'stop-color': color, 'stop-opacity': '.2' }, halo);
    element('stop', { offset: '1', 'stop-color': color, 'stop-opacity': '0' }, halo);
    node.group = element('g', { class: 'project-node', 'data-id': node.id, role: 'button', tabindex: '0', 'aria-label': `${node.title}, ${node.status}. ${degree} connections.`, 'aria-pressed': 'false' }, worlds);
    node.visual = element('g', {}, node.group);
    element('circle', { class: 'node-hit', r: 28 }, node.visual);
    element('circle', { r: radius * 2.8, fill: `url(#halo-${index})`, 'pointer-events': 'none' }, node.visual);
    element('circle', { class: 'node-selection', r: radius + 8 }, node.visual);
    element('circle', { r: radius, fill: `url(#world-${index})`, stroke: color, 'stroke-width': '.6', 'stroke-opacity': '.7' }, node.visual);
    if (hash(node.id) % 2 === 0) element('ellipse', { rx: radius * 1.65, ry: radius * .4, transform: 'rotate(-32)', fill: 'none', stroke: color, 'stroke-width': '.7', opacity: '.7' }, node.visual);
    const label = element('text', { class: 'node-label', y: radius + 25, 'font-size': '14' }, node.visual);
    label.textContent = node.title.length > 29 ? `${node.title.slice(0, 27)}…` : node.title;
    node.label = label;
    node.group.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectProject(node.id); }
    });
    node.item = text('li', '', list);
    node.button = text('button', '', node.item);
    node.button.type = 'button';
    node.button.setAttribute('aria-pressed', 'false');
    const orb = text('span', '', node.button, 'mini-planet');
    orb.style.setProperty('--planet-color', color);
    orb.setAttribute('aria-hidden', 'true');
    text('span', node.title, node.button);
    node.button.addEventListener('click', () => selectProject(node.id));
  }
  for (const [key, name] of [...tagNames.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const option = text('option', name, filter);
    option.value = key;
  }
  $('#project-count').textContent = `${nodes.length} ${nodes.length === 1 ? 'project' : 'projects'} · ${edges.length} ${edges.length === 1 ? 'connection' : 'connections'}`;
  if (!nodes.length) showMessage('A universe waiting to unfold.', 'The first projects will appear here soon. Each one brings a new connection.');
  applyFilters();
  render();
  const initial = new URL(location.href).searchParams.get('project');
  if (initial && byId.has(initial)) selectProject(initial, { focus: false, updateUrl: false });
  animateWhileActive(render);
}

function point(event) {
  const box = svg.getBoundingClientRect();
  return { x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height };
}
function pinchState() {
  const [a, b] = [...pointers.values()];
  return { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
svg.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointers.size >= 2) return;
  const p = point(event);
  pointers.set(event.pointerId, p);
  svg.setPointerCapture(event.pointerId);
  if (pointers.size === 2) { pinch = pinchState(); drag = null; return; }
  const id = event.target.closest('[data-id]')?.dataset.id;
  drag = { id, x: p.x, y: p.y, distance: 0 };
});
svg.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  const p = point(event);
  const previous = pointers.get(event.pointerId);
  pointers.set(event.pointerId, p);
  if (pointers.size === 2) {
    const next = pinchState();
    zoom(next.distance / pinch.distance, pinch.x, pinch.y);
    camera.x += next.x - pinch.x; camera.y += next.y - pinch.y;
    applyCamera(); pinch = next;
    return;
  }
  if (!drag) return;
  const dx = p.x - previous.x, dy = p.y - previous.y;
  drag.distance += Math.hypot(dx, dy);
  if (drag.distance < 5) return;
  svg.classList.add('is-dragging');
  if (drag.id) {
    const node = byId.get(drag.id);
    node.x += dx / camera.scale; node.y += dy / camera.scale;
    render();
  } else {
    camera.x += dx; camera.y += dy;
    applyCamera();
  }
});
function releasePointer(event) {
  if (!pointers.has(event.pointerId)) return;
  if (event.type === 'pointerup' && drag?.id && drag.distance < 5) selectProject(drag.id);
  pointers.delete(event.pointerId);
  drag = null; pinch = null;
  svg.classList.remove('is-dragging');
}
svg.addEventListener('pointerup', releasePointer);
svg.addEventListener('pointercancel', releasePointer);
svg.addEventListener('lostpointercapture', releasePointer);
svg.addEventListener('wheel', event => {
  event.preventDefault();
  const p = point(event);
  zoom(Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * .0018), p.x, p.y);
}, { passive: false });
$('#zoom-in').addEventListener('click', () => zoom(1.2));
$('#zoom-out').addEventListener('click', () => zoom(1 / 1.2));
$('#fit-map').addEventListener('click', fitView);
$('#close-detail').addEventListener('click', () => closeDetails({ restoreFocus: true }));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && selected) closeDetails({ restoreFocus: true }); });
search.addEventListener('input', applyFilters);
filter.addEventListener('change', applyFilters);

new ResizeObserver(entries => {
  width = entries[0].contentRect.width;
  height = entries[0].contentRect.height;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  paintStars(); fitView();
}).observe($('.universe'));

try {
  if (sessionStorage.getItem('project-space-entry') === 'zoom' && motionAllowed()) document.body.classList.add('space-arrival');
  sessionStorage.removeItem('project-space-entry');
} catch { /* The map also works without storage. */ }

async function load() {
  try {
    const response = await fetch('../data/projects.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Project data unavailable');
    const data = validateSnapshot(await response.json());
    createWorlds(data.projects, data.ignoredTags);
    if (data.generatedAt && Number.isFinite(Date.parse(data.generatedAt))) {
      $('#snapshot-note').textContent = `Project data updated ${new Date(data.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
  } catch {
    $('#project-count').textContent = 'Projects unavailable';
    showMessage('The signal is quiet.', 'The projects could not be loaded. Please try reloading this page.');
  }
}
load();
