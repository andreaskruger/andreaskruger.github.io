import { getMotionPreferences, setMotionPaused } from './motion.js';
import { setupSpacePortal } from './portal.js';
import { defaults, examplePath, presets, lessons, STEP } from './control/scenarios.js';
import { createSimulation, stepSimulation, metrics, createClock, advanceClock } from './control/simulation.js';
import { validatePath, routeWarning } from './control/path.js';
import { createRenderer } from './control/renderer.js';

const $ = selector => document.querySelector(selector);
const copyPath = points => points.map(point => ({ ...point }));
let draft = { ...defaults }, points = examplePath(), run = createSimulation(draft, points);
let previous = null, needsReset = false, editing = false, frame = 0, lastFrame = 0, lastReadout = 0;
let history = [], viewOptions = { impact: false }, clock = createClock(), renderer;
let selectedWaypoint = -1, drag = null;
let priorReduced = getMotionPreferences().reducedMotion;

function message(text, error = false) { $('#status-message').textContent = text; $('#status-message').classList.toggle('is-error', error); }
function rememberRun() {
  if (!run.time) return;
  previous = { samples: run.samples.map(sample => ({ ...sample })), metrics: metrics(run), events: [...run.events], status: run.status,
    impact: run.status === 'collision' || run.status === 'outside' ? { x: run.craft.x, y: run.craft.y } : null };
}
const arenaOptions = () => ({ ...viewOptions, path: drag?.preview || points, selected: selectedWaypoint, invalidDrag: !!drag?.error });
function draw() {
  renderer?.draw(run, previous, arenaOptions());
  renderer?.drawPlots(run, viewOptions.previous === false ? null : previous);
}
function cancelFrame() { cancelAnimationFrame(frame); frame = 0; lastFrame = 0; clock = createClock(); }
function reset({ save = true, announce = true } = {}) {
  cancelDrag();
  cancelFrame();
  if (save) rememberRun();
  if (validatePath(points)) {
    needsReset = true; message(validatePath(points), true); syncControls(); draw(); return false;
  }
  run = createSimulation(draft, points); needsReset = false; viewOptions.impact = false;
  $('#show-impact').textContent = 'Show impact';
  $('#flight-notice').hidden = true;
  if (announce) message('Ready. Start repeats the same initial conditions, disturbance, and asteroid motion.');
  syncControls(); updateReadouts(); draw(); return true;
}
function experimentChanged() {
  $('#lesson').value = 'custom';
  $('#lesson-text').textContent = 'Your experiment. Change one setting, reset, and compare the same route and disturbance.';
  if (run.time > 0) {
    needsReset = true;
    message('Changes are ready. Press Reset to apply them from the launch state.');
  } else if (!validatePath(points)) {
    run = createSimulation(draft, points); needsReset = false;
    message('Ready to experiment. Start launches the spacecraft.');
  }
  syncControls(); updateReadouts(); draw();
}
function syncInputs() {
  for (const input of document.querySelectorAll('[data-setting]')) {
    if (input.type === 'checkbox') input.checked = draft[input.dataset.setting];
    else input.value = draft[input.dataset.setting];
  }
  for (const input of document.querySelectorAll('[data-gain]')) {
    input.value = draft[input.dataset.gain]; $('#out-' + input.dataset.gain).value = Number(input.value).toFixed(2);
  }
}
function syncControls() {
  const active = run.status === 'running', invalidPath = validatePath(points), pref = getMotionPreferences();
  const end = ['completed', 'finished'].includes(run.status);
  $('#start').disabled = active || needsReset || !!invalidPath || !renderer;
  $('#start').textContent = pref.paused ? 'Resume motion and start' : end ? 'Run again' : run.status === 'paused' ? 'Resume' : pref.reducedMotion ? 'Run simulation' : 'Start';
  $('#pause').disabled = !active;
  $('#step').disabled = active || needsReset || !!invalidPath || !renderer;
  $('#edit-route').disabled = active;
  $('#edit-route').setAttribute('aria-pressed', String(editing));
  $('#remove-waypoint').disabled = active || selectedWaypoint < 0;
  $('#remove-all-waypoints').disabled = active || !points.length;
  $('#clear-path').disabled = !points.length;
  $('#waypoint-selection').textContent = selectedWaypoint < 0 ? 'Select a waypoint to remove it, or drag it to move it.' : `Waypoint ${selectedWaypoint + 1} selected. Drag to move it, or remove it.`;
  for (const [index, item] of [...$('#waypoint-list').children].entries()) item.classList.toggle('is-selected', index === selectedWaypoint);
  $('#flight').classList.toggle('is-editing', editing && !active);
  $('#flight').classList.toggle('is-dragging', !!drag && drag.index >= 0);
  for (const fieldset of document.querySelectorAll('[data-lock]')) fieldset.disabled = active;
  $('#gains').disabled = !draft.controller || !(draft.imu || draft.reference) || needsReset;
  $('#preset').disabled = $('#gains').disabled;
  $('#sensor-count').textContent = `${Number(draft.imu) + Number(draft.reference)} connected`;
  $('#controller-count').textContent = draft.controller ? 'PID installed' : 'Not installed';
  $('#flow-controller').textContent = draft.controller ? 'PID control' : 'No controller';
  $('#feedback-return').classList.toggle('connected', draft.imu || draft.reference);
  $('#feedback-return').textContent = draft.imu || draft.reference ? `↳ ${[draft.imu && 'IMU', draft.reference && 'Navigation reference'].filter(Boolean).join(' + ')} → State estimate → ${draft.controller ? 'Controller' : 'No controller connected'}` : '↳ No sensor feedback';
  $('#feedback-status').textContent = !draft.controller ? 'Without a controller, Start applies a short launch impulse, then the craft coasts.' : !(draft.imu || draft.reference) ? 'Open loop. The planned maneuver runs without measurements. Add a sensor to enable PID corrections and tuning.' : 'Feedback uses the craft’s estimated state. Gains can change while running; hardware and route edits require a reset.';
  $('#gain-units').textContent = `Translation gains: P ${(400 * draft.p).toFixed(0)} N/m, D ${(900 * draft.d).toFixed(0)} N s/m, I ${(80 * draft.i).toFixed(0)} N/(m s). Heading gains scale 1,800 N m/rad and 2,400 N m s/rad.`;
  $('#path-count').textContent = `${points.length} ${points.length === 1 ? 'point' : 'points'}`;
  $('#path-warning').textContent = invalidPath || routeWarning(points, draft.asteroids) || 'Passes through each waypoint and brakes only at the last. Allow room for curved turns.';
  $('#run-state').textContent = needsReset ? 'Reset to apply' : ({ ready: 'Ready to experiment', running: 'In flight', paused: 'Paused', completed: 'Arrival reported', finished: 'Attempt finished' }[run.status] || 'Ready');
}
function updateReadouts() {
  const values = metrics(run);
  $('#metric-rms').textContent = `${values.rms.toFixed(2)} m`;
  $('#metric-cross').textContent = `${values.crossTrack.toFixed(2)} m`;
  $('#metric-final').textContent = `${values.finalError.toFixed(1)} m`;
  $('#metric-speed').textContent = `${values.speed.toFixed(2)} m/s`;
  $('#metric-peak').textContent = `${values.peak.toFixed(2)} m`;
  $('#metric-saturation').textContent = `${values.saturation.toFixed(1)}%`;
  const imu = run.sensors.lastImu, ref = run.sensors.lastReference;
  const lines = [];
  if (draft.imu) lines.push(imu ? `IMU ${run.estimate.imuValid ? 'live' : 'stale'} · ax ${imu.ax.toFixed(2)}, ay ${imu.ay.toFixed(2)} m/s² · ${(imu.omega * 180 / Math.PI).toFixed(1)}°/s` : 'IMU awaiting first measurement.');
  if (draft.reference) lines.push(ref ? `Reference ${run.estimate.referenceValid ? 'live' : 'stale'} · x ${ref.x.toFixed(1)}, y ${ref.y.toFixed(1)} m` : 'Reference awaiting first measurement.');
  if (run.estimate.valid) lines.push(`Estimated speed ${Math.hypot(run.estimate.vx, run.estimate.vy).toFixed(2)} m/s`);
  if (run.time && draft.controller && (draft.imu || draft.reference) && !run.estimate.valid) lines.push('Feedback unavailable. Only planned thrust is active.');
  $('#sensor-readout').textContent = lines.join('\n') || 'No measurements. The craft cannot observe a disturbance.';
  if (previous) $('#previous-summary').textContent = `Previous attempt · ${previous.metrics.time.toFixed(1)} s · RMS error ${previous.metrics.rms.toFixed(2)} m · final distance ${previous.metrics.finalError.toFixed(1)} m · ${previous.status}. Compare over the same duration when an attempt ends early.`;
  $('#event-summary').textContent = (run.events.length ? run.events : previous?.events || []).slice(-4).map(event => `${event.time.toFixed(1)} s · ${event.label}`).join(' / ');
}
function endAttempt() {
  cancelFrame();
  if (['collision', 'outside', 'error'].includes(run.status)) {
    const outcome = run.status, values = metrics(run);
    rememberRun();
    reset({ save: false, announce: false });
    $('#notice-text').textContent = outcome === 'collision' ? `Collision at ${values.speed.toFixed(1)} m/s. The craft has reset. Adjust the route or controller, then press Start.` : outcome === 'outside' ? 'The craft left the training area and has reset. Try feedback, more damping, or a route with more braking room.' : 'The simulation stopped after an invalid state. The craft has reset. Choose Balanced before trying again.';
    $('#show-impact').hidden = !previous?.impact;
    $('#flight-notice').hidden = false;
    message(outcome === 'collision' ? 'Collision. The experiment has reset and paused; your route and settings are preserved.' : 'Attempt stopped. The experiment has reset and paused; your route and settings are preserved.');
  } else {
    const values = metrics(run);
    message(run.status === 'completed' ? values.finalError < 1.5 && values.speed < .3 ? `Arrival confirmed in ${run.time.toFixed(1)} s. Actual final error ${values.finalError.toFixed(2)} m.` : `The craft reports arrival, but the observer measures ${values.finalError.toFixed(1)} m error and ${values.speed.toFixed(2)} m/s speed. Its estimate has drifted.` : 'Time is up. Compare the trails, adjust one setting, and reset for another attempt.');
  }
  syncControls(); updateReadouts(); draw();
}
function tick(now) {
  if (run.status !== 'running') return;
  if (lastFrame) advanceClock(clock, (now - lastFrame) / 1000, () => stepSimulation(run));
  const slow = lastFrame && now - lastFrame > 150;
  lastFrame = now;
  if (run.status !== 'running') { endAttempt(); return; }
  renderer.draw(run, previous, arenaOptions());
  if (now - lastReadout > 100) {
    updateReadouts(); renderer.drawPlots(run, viewOptions.previous === false ? null : previous); lastReadout = now;
    if (slow) message('Rendering is slow. Simulation time is advancing more slowly to keep the physics stable.');
  }
  frame = requestAnimationFrame(tick);
}
function start() {
  if (needsReset || validatePath(points) || !renderer || run.status === 'running') return;
  if (['completed', 'finished'].includes(run.status)) reset();
  if (getMotionPreferences().paused) setMotionPaused(false);
  cancelDrag(); selectedWaypoint = -1;
  editing = false; run.status = 'running'; lastFrame = 0;
  $('#flight-notice').hidden = true;
  message(draft.controller ? draft.imu || draft.reference ? 'Feedback active when measurements arrive. Try changing P or D while the craft flies.' : 'Open loop. Planned thrust cannot correct an unexpected push.' : 'A short launch pulse, then coasting. Sensors alone cannot steer.');
  syncControls(); frame = requestAnimationFrame(tick);
}
function pause(text = 'Paused. You can tune gains, or edit the experiment and reset.') {
  if (run.status !== 'running') return;
  run.status = 'paused'; cancelFrame(); message(text); syncControls(); updateReadouts(); draw();
}
function applyGains(values, log = true) {
  const oldI = run.config.i;
  Object.assign(draft, values);
  if (!needsReset) {
    Object.assign(run.config, values);
    if (values.i !== undefined) {
      const ratio = values.i && oldI ? oldI / values.i : 0;
      run.controller.ix *= ratio; run.controller.iy *= ratio;
    }
    if (log && run.time) { run.events.push({ time: run.time, label: `P ${draft.p.toFixed(2)}, I ${draft.i.toFixed(2)}, D ${draft.d.toFixed(2)}` }); run.events = run.events.slice(-100); }
  }
  syncInputs(); syncControls(); updateReadouts(); draw();
}
function renderWaypoints(focusIndex, axis) {
  const list = $('#waypoint-list'); list.replaceChildren();
  points.forEach((point, index) => {
    const item = document.createElement('li'), number = document.createElement('span'); number.textContent = String(index + 1); item.append(number);
    for (const key of ['x', 'y']) {
      const input = document.createElement('input'); input.type = 'number'; input.min = '4'; input.max = key === 'x' ? '116' : '76'; input.step = '0.1'; input.value = String(point[key]); input.dataset.axis = key;
      input.setAttribute('aria-label', `Waypoint ${index + 1} ${key}, meters`);
      input.addEventListener('focus', () => { selectedWaypoint = index; editing = true; syncControls(); draw(); });
      input.addEventListener('change', () => { const next = copyPath(points); next[index][key] = input.valueAsNumber; if (changePath(next)) renderWaypoints(index, key); else input.value = point[key]; }); item.append(input);
    }
    for (const [label, symbol, offset] of [['Move up', '↑', -1], ['Move down', '↓', 1], ['Remove', '×', 0]]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = symbol; button.setAttribute('aria-label', `${label} waypoint ${index + 1}`);
      button.disabled = offset === -1 && index === 0 || offset === 1 && index === points.length - 1;
      button.addEventListener('click', () => { const next = copyPath(points); if (offset) [next[index], next[index + offset]] = [next[index + offset], next[index]]; else next.splice(index, 1); changePath(next, true); const target = list.children[Math.min(next.length - 1, Math.max(0, index + offset))]; target?.querySelector('input')?.focus(); }); item.append(button);
    }
    list.append(item);
  });
  if (focusIndex !== undefined) list.children[focusIndex]?.querySelector(`[data-axis="${axis}"]`)?.focus();
}
function changePath(next, allowEmpty = false) {
  if (run.status === 'running') return false;
  const error = next.length || !allowEmpty ? validatePath(next) : '';
  if (error) { message(error, true); return false; }
  history.push(copyPath(points)); history = history.slice(-30); points = next; selectedWaypoint = -1;
  renderWaypoints(); experimentChanged(); return true;
}
function cancelDrag() {
  if (!drag) return;
  const pointer = drag.pointerId; drag = null;
  const canvas = $('#flight');
  if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  canvas.classList.remove('is-dragging');
}
function removeWaypoint() {
  if (selectedWaypoint < 0 || run.status === 'running') return;
  cancelDrag();
  const index = selectedWaypoint, next = copyPath(points); next.splice(index, 1);
  if (changePath(next, true)) {
    message(`Waypoint ${index + 1} removed.${needsReset ? ' Press Reset to apply the edited route.' : ''}`);
    $('#flight').focus();
  }
}
function clearPath() {
  cancelDrag();
  if (points.length && changePath([], true)) message('All waypoints removed. Add a new route, or use Undo to restore it.');
}
function setupPathPointer() {
  const canvas = $('#flight');
  const local = event => { const bounds = canvas.getBoundingClientRect(); return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }; };
  const world = event => { const p = local(event), point = renderer.worldPoint(p.x, p.y); return { x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 }; };
  canvas.addEventListener('pointerdown', event => {
    if (run.status === 'running' || !event.isPrimary || event.button !== 0 || drag) return;
    const p = local(event), index = renderer.waypointAt(p.x, p.y, points, event.pointerType === 'touch' ? 23 : 18);
    if (index < 0 && !editing) return;
    editing = true; selectedWaypoint = index;
    drag = { pointerId: event.pointerId, index, start: p, moved: false, preview: null, error: '' };
    canvas.setPointerCapture(event.pointerId); canvas.focus({ preventScroll: true }); event.preventDefault();
    syncControls(); draw();
  });
  canvas.addEventListener('pointermove', event => {
    const p = local(event);
    if (!drag) {
      canvas.classList.toggle('over-waypoint', run.status !== 'running' && renderer.waypointAt(p.x, p.y, points) >= 0);
      return;
    }
    if (drag.pointerId !== event.pointerId) return;
    if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 4) drag.moved = true;
    if (!drag.moved || drag.index < 0) return;
    const point = world(event); point.x = Math.min(116, Math.max(4, point.x)); point.y = Math.min(76, Math.max(4, point.y));
    drag.preview = copyPath(points); drag.preview[drag.index] = point; drag.error = validatePath(drag.preview);
    message(drag.error || `Move waypoint ${drag.index + 1}. Release to place it; Escape cancels.`, !!drag.error); draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const finished = drag; cancelDrag();
    if (finished.index >= 0 && finished.moved) {
      if (finished.preview && changePath(finished.preview)) {
        selectedWaypoint = finished.index;
        message(`Waypoint ${selectedWaypoint + 1} moved.${needsReset ? ' Press Reset to apply the edited route.' : ''}`);
      }
    } else if (finished.index < 0 && !finished.moved) {
      if (changePath([...points, world(event)])) selectedWaypoint = points.length - 1;
    }
    syncControls(); draw();
  });
  const cancel = () => { if (drag) { cancelDrag(); message('Waypoint move cancelled. The route is unchanged.'); syncControls(); draw(); } };
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  canvas.addEventListener('pointerleave', () => canvas.classList.remove('over-waypoint'));
}
function loadLesson(id) {
  const lesson = lessons.find(item => item.id === id);
  if (!lesson) return;
  rememberRun(); cancelFrame(); cancelDrag(); selectedWaypoint = -1;
  draft = { ...defaults, ...presets.balanced, ...lesson.config }; points = examplePath(); history = []; editing = false;
  syncInputs(); renderWaypoints(); reset({ save: false, announce: false });
  $('#lesson').value = id; $('#lesson-text').textContent = lesson.text;
  $('#sensor-card').open = !draft.controller;
  $('#preset').value = id === 'tune' ? 'oscillating' : 'balanced';
  message('Experiment loaded. Press Start, or Step 0.1 s to inspect it gradually.');
}

function setup() {
  setupSpacePortal();
  for (const lesson of lessons) { const option = document.createElement('option'); option.value = lesson.id; option.textContent = lesson.name; $('#lesson').append(option); }
  renderer = createRenderer($('#flight'), $('#plots'));
  if (!renderer) { message('Canvas is unavailable in this browser. You can still read the lessons and feedback explanation.', true); syncControls(); return; }
  renderer.resize(); renderer.onLoad(draw);
  for (const input of document.querySelectorAll('[data-setting]')) input.addEventListener('change', () => {
    const key = input.dataset.setting;
    if (input.type === 'number' && (!input.checkValidity() || !Number.isFinite(input.valueAsNumber))) { input.value = draft[key]; message('Use a value within the indicated range.', true); return; }
    draft[key] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value;
    if (key === 'mass') { draft.inertia = draft.mass / 500 * 1600; $('[data-setting="inertia"]').value = draft.inertia; }
    experimentChanged();
  });
  for (const input of document.querySelectorAll('[data-gain]')) {
    input.addEventListener('input', () => { applyGains({ [input.dataset.gain]: input.valueAsNumber }, false); $('#preset').value = 'custom'; });
    input.addEventListener('change', () => applyGains({ [input.dataset.gain]: input.valueAsNumber }));
  }
  $('#preset').addEventListener('change', event => { if (presets[event.target.value]) applyGains(presets[event.target.value]); });
  $('#lesson').addEventListener('change', event => loadLesson(event.target.value));
  $('#guided').addEventListener('click', () => loadLesson('feedback'));
  $('#start').addEventListener('click', start);
  $('#pause').addEventListener('click', () => pause());
  $('#reset').addEventListener('click', () => reset());
  $('#step').addEventListener('click', () => {
    if (needsReset || validatePath(points)) return;
    if (['completed', 'finished'].includes(run.status)) reset();
    cancelFrame(); run.status = 'running';
    for (let i = 0; i < Math.round(.1 / STEP); i++) stepSimulation(run);
    if (run.status !== 'running') endAttempt();
    else { run.status = 'paused'; syncControls(); updateReadouts(); draw(); message(`Stepped to ${run.time.toFixed(1)} s. No time passes between steps.`); }
  });
  $('#edit-route').addEventListener('click', () => { cancelDrag(); editing = !editing; if (!editing) selectedWaypoint = -1; $('#path-card').open = true; syncControls(); draw(); message(editing ? 'Click the flight plane to add points. Drag existing points to move them, or select a point to remove it. Escape exits editing.' : 'Path editing finished.'); if (editing) $('#flight').focus(); });
  setupPathPointer();
  $('#flight').addEventListener('keydown', event => {
    if (event.code === 'Space') { event.preventDefault(); if (run.status === 'running') pause(); else start(); }
    if (event.key === 'Escape') { cancelDrag(); editing = false; selectedWaypoint = -1; syncControls(); draw(); }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeWaypoint(); }
  });
  $('#add-coordinate').addEventListener('click', () => changePath([...points, { x: $('#new-x').valueAsNumber, y: $('#new-y').valueAsNumber }]));
  $('#clear-path').addEventListener('click', clearPath);
  $('#remove-all-waypoints').addEventListener('click', clearPath);
  $('#remove-waypoint').addEventListener('click', removeWaypoint);
  $('#example-path').addEventListener('click', () => changePath(examplePath()));
  $('#undo-path').addEventListener('click', () => { cancelDrag(); if (!history.length) { message('No waypoint changes to undo.'); return; } points = history.pop(); selectedWaypoint = -1; renderWaypoints(); experimentChanged(); });
  $('#dismiss-notice').addEventListener('click', () => { $('#flight-notice').hidden = true; });
  $('#show-impact').addEventListener('click', () => { viewOptions.impact = !viewOptions.impact; $('#show-impact').textContent = viewOptions.impact ? 'Hide impact' : 'Show impact'; draw(); });
  for (const input of document.querySelectorAll('[data-view]')) input.addEventListener('change', () => { viewOptions[input.dataset.view] = input.checked; draw(); });
  document.addEventListener('motionchange', () => {
    const pref = getMotionPreferences();
    if (pref.hidden || pref.suspended) { cancelDrag(); draw(); }
    if (pref.hidden || pref.paused || pref.suspended || (pref.reducedMotion && !priorReduced)) pause('Motion paused. Use Step to inspect the flight, or Resume when you are ready.');
    priorReduced = pref.reducedMotion; syncControls();
  });
  let priorWidth = $('#flight').clientWidth, priorHeight = $('#flight').clientHeight;
  const observer = new ResizeObserver(() => {
    const width = $('#flight').clientWidth, height = $('#flight').clientHeight;
    if (Math.abs(width - priorWidth) > 10 || Math.abs(height - priorHeight) > 10) { cancelDrag(); pause('Viewport changed. The flight is paused; world positions are unchanged.'); }
    priorWidth = width; priorHeight = height; renderer.resize(); draw();
  });
  observer.observe($('#flight'));
  window.addEventListener('pagehide', () => { pause(); cancelFrame(); observer.disconnect(); });
  window.addEventListener('pageshow', event => { if (event.persisted) { observer.observe($('#flight')); renderer.resize(); syncControls(); draw(); } });
  syncInputs(); renderWaypoints(); syncControls(); updateReadouts(); draw();
  message(getMotionPreferences().reducedMotion ? 'Reduced motion is enabled. Use Step 0.1 s, or choose Run simulation for continuous flight.' : 'An example route is ready. Add sensors and a controller, or start with a bare spacecraft.');
  try {
    const arrival = sessionStorage.getItem('project-space-control-entry'); sessionStorage.removeItem('project-space-control-entry');
    if (arrival && !getMotionPreferences().reducedMotion && !getMotionPreferences().paused) $('#flight-stage').animate([{ opacity: .5, transform: 'scale(.98)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 500, easing: 'ease-out' });
  } catch { /* A direct visit remains fully usable. */ }
}
try { setup(); } catch (error) { cancelFrame(); $('#start').disabled = true; $('#step').disabled = true; message('The flight lab could not start. Reload the page or use the explanations below.', true); console.error(error); }
