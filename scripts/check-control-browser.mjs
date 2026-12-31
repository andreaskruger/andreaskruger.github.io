// Optional browser integration checks. Uses an installed Chromium browser and
// its local debugging protocol, with no npm packages or existing user profile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPreviewServer } from './serve.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = process.env.CONTROL_TEST_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(path => existsSync(path));
if (!browser) throw new Error('Set CONTROL_TEST_BROWSER to an installed Chromium browser executable.');
if (!existsSync(join(root, 'dist/learn-control/index.html'))) throw new Error('Run npm run build:offline first.');
const screenshotArg = process.argv.find(arg => arg.startsWith('--screenshots='));
const screenshots = screenshotArg ? resolve(screenshotArg.slice('--screenshots='.length)) : null;
if (screenshots) await mkdir(screenshots, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'project-control-browser-'));
const server = createPreviewServer(join(root, 'dist'));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket, child;
const pending = new Map(), errors = [];
let serial = 0;
function send(method, params = {}) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text + ': ' + response.exceptionDetails.exception?.description);
  return response.result.value;
}
async function until(expression, milliseconds = 9000) {
  const end = Date.now() + milliseconds;
  while (Date.now() < end) { if (await evaluate(expression)) return; await delay(80); }
  throw new Error(`Browser condition did not become true: ${expression}`);
}
async function load(path) {
  await send('Page.navigate', { url: base + path });
  await until(`location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`);
}
async function ready() { await until(`document.querySelector('#run-state')?.textContent === 'Ready to experiment'`); }
async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); }
async function key(key, code, windowsVirtualKeyCode) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
}
async function flightPoint(x, y) {
  return evaluate(`(async () => { const {projection,toScreen} = await import('/assets/js/control/math.js'); const rect = document.querySelector('#flight').getBoundingClientRect(); const point = toScreen({x:${x},y:${y}},projection(rect.width,rect.height)); return {x:rect.left+point.x,y:rect.top+point.y}; })()`);
}
async function mouseDrag(from, to, cancel = false) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8, buttons: 1 });
  if (cancel) await key('Escape', 'Escape', 27);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', buttons: 0, clickCount: 1 });
}
async function waypoint(index) {
  return evaluate(`(() => { const item = document.querySelectorAll('#waypoint-list li')[${index}]; return {x:item.querySelector('[data-axis="x"]').valueAsNumber,y:item.querySelector('[data-axis="y"]').valueAsNumber}; })()`);
}
async function shot(name) {
  if (!screenshots) return;
  const capture = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(screenshots, `${name}.png`), Buffer.from(capture.data, 'base64'));
}
function report(text) { console.log(`PASS ${text}`); }

try {
  child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,1100', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  child.on('error', error => { launchError = error; });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !existsSync(portFile) && !launchError; i++) await delay(100);
  if (launchError) throw launchError;
  if (!existsSync(portFile)) throw new Error('Chromium did not expose a local debugging port.');
  const port = (await readFile(portFile, 'utf8')).split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  socket.addEventListener('message', event => {
    const packet = JSON.parse(event.data), task = pending.get(packet.id);
    if (task) { clearTimeout(task.timer); pending.delete(packet.id); if (packet.error) task.reject(new Error(packet.error.message)); else task.resolve(packet.result); }
    if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description || packet.params.exceptionDetails.text);
    if (packet.method === 'Runtime.consoleAPICalled' && packet.params.type === 'error') errors.push(packet.params.args.map(arg => arg.description || arg.value).join(' '));
    if (packet.method === 'Network.responseReceived' && packet.params.response.status >= 400 && packet.params.response.url.startsWith(base)) errors.push(`${packet.params.response.status} ${packet.params.response.url}`);
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await load('/learn-control/'); await ready();
  assert.equal(await evaluate(`document.querySelector('[data-leave-space]').textContent.trim()`), 'Back into space');
  assert.ok(await evaluate(`document.querySelector('[data-leave-space]').getBoundingClientRect().left < innerWidth / 3`));
  assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`));
  await shot('desktop-ready'); report('direct route, upper-left return link, and desktop layout');

  await click('#guided'); await click('#edit-route');
  await evaluate(`document.querySelector('#flight').scrollIntoView({block:'center'})`);
  await mouseDrag(await flightPoint(38, 24), await flightPoint(44, 32));
  assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 3);
  assert.ok(Math.abs((await waypoint(0)).x - 44) < .3 && Math.abs((await waypoint(0)).y - 32) < .3);
  await shot('waypoint-editing'); await click('#undo-path');
  assert.deepEqual(await waypoint(0), {x:38,y:24});
  await mouseDrag(await flightPoint(70, 44), await flightPoint(70, 44));
  await click('#remove-waypoint'); assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 2);
  await click('#undo-path'); assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 3);
  await click('#remove-all-waypoints'); assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 0);
  assert.equal(await evaluate(`document.querySelector('#start').disabled`), true);
  await click('#undo-path');
  await mouseDrag(await flightPoint(38, 24), await flightPoint(70, 44));
  assert.deepEqual(await waypoint(0), {x:38,y:24});
  assert.match(await evaluate(`document.querySelector('#status-message').textContent`), /3 m/);
  await mouseDrag(await flightPoint(38, 24), await flightPoint(44, 32), true);
  assert.deepEqual(await waypoint(0), {x:38,y:24});
  await mouseDrag(await flightPoint(70, 44), await flightPoint(70, 44));
  await key('Delete', 'Delete', 46);
  assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 2);
  await click('#guided'); await click('#step');
  const speedBeforeEdit = await evaluate(`document.querySelector('#metric-speed').textContent`);
  await mouseDrag(await flightPoint(38, 24), await flightPoint(44, 32));
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Reset to apply');
  assert.equal(await evaluate(`document.querySelector('#start').disabled`), true);
  assert.equal(await evaluate(`document.querySelector('#metric-speed').textContent`), speedBeforeEdit);
  await click('#reset');
  assert.equal(await evaluate(`document.querySelector('#start').disabled`), false);
  assert.ok(Math.abs((await waypoint(0)).x - 44) < .3);
  await evaluate(`scrollTo(0,0)`);
  report('mouse drag, selected removal, remove all, undo, invalid moves, Escape, Delete, and reset after an edited flight');

  await click('#guided');
  const result = await evaluate(`(() => { let steps = 0; while (steps++ < 700) { document.querySelector('#step').click(); if (document.querySelector('#run-state').textContent === 'Arrival reported' || !document.querySelector('#flight-notice').hidden) break; } return { steps, state: document.querySelector('#run-state').textContent, text: document.querySelector('#status-message').textContent }; })()`);
  assert.equal(result.state, 'Arrival reported', JSON.stringify(result));
  assert.match(result.text, /Arrival confirmed/); await shot('desktop-completed');
  report('guided experiment reaches the destination through real UI step controls');

  await click('#reset'); await click('#start'); await delay(500); await click('#pause');
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  await evaluate(`const mass = document.querySelector('[data-setting="mass"]'); mass.value = '750'; mass.dispatchEvent(new Event('change', {bubbles:true}));`);
  assert.equal(await evaluate(`document.querySelector('#start').disabled`), true);
  await click('#reset'); assert.equal(await evaluate(`document.querySelector('#start').disabled`), false);
  report('continuous run, pause, and pending hardware changes require Reset');

  await click('#guided'); await evaluate(`document.querySelector('#flight').focus()`);
  await key(' ', 'Space', 32); await delay(150);
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'In flight');
  await key(' ', 'Space', 32);
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  await evaluate(`document.querySelector('#gain-p').focus()`);
  const priorGain = await evaluate(`document.querySelector('#gain-p').valueAsNumber`);
  await key('ArrowRight', 'ArrowRight', 39);
  assert.ok(await evaluate(`document.querySelector('#gain-p').valueAsNumber`) > priorGain);
  await key(' ', 'Space', 32);
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  await click('#start'); await click('.motion-control');
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  assert.equal(await evaluate(`document.querySelector('#start').textContent`), 'Resume motion and start');
  await click('#start');
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 1000, deviceScaleFactor: 1, mobile: false });
  await until(`document.querySelector('#run-state').textContent === 'Paused'`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  report('keyboard flight controls, slider keys, global pause, and viewport resize pause');

  await click('#guided'); await click('#clear-path');
  assert.equal(await evaluate(`document.querySelector('#start').disabled`), true);
  await evaluate(`document.querySelector('#new-x').value = '22'; document.querySelector('#new-y').value = '52';`); await click('#add-coordinate');
  assert.match(await evaluate(`document.querySelector('#path-warning').textContent`), /asteroid/);
  await evaluate(`(() => { for(let i=0;i<500;i++){document.querySelector('#step').click();if(!document.querySelector('#flight-notice').hidden)break;} })()`);
  assert.match(await evaluate(`document.querySelector('#notice-text').textContent`), /Collision/);
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Ready to experiment');
  assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 1);
  await click('#show-impact'); await shot('collision-reset'); report('unsafe route warning, collision popup, automatic reset, and retained settings');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
  await delay(150); await click('#guided');
  assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`)); await shot('mobile-ready');
  await evaluate(`document.querySelector('.control-panel').scrollIntoView()`); await shot('mobile-controls');
  report('mobile layout and configuration panel');
  await click('#clear-path'); await click('#edit-route');
  await evaluate(`document.querySelector('#flight').scrollIntoView({block:'center'})`);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touchPoint = await evaluate(`(async () => { const {projection,toScreen} = await import('/assets/js/control/math.js'); const rect = document.querySelector('#flight').getBoundingClientRect(); const point = toScreen({x:38,y:24},projection(rect.width,rect.height)); return {x:rect.left+point.x,y:rect.top+point.y}; })()`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchPoint, radiusX: 2, radiusY: 2, force: 1, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await until(`document.querySelectorAll('#waypoint-list li').length === 1`);
  // Browsers round the synthesized touch click to CSS pixels before projection.
  const tapError = await evaluate(`(async () => { const {projection,toScreen} = await import('/assets/js/control/math.js'); const rect = document.querySelector('#flight').getBoundingClientRect(); const view = projection(rect.width,rect.height); const actual = toScreen({x:document.querySelector('#waypoint-list [data-axis="x"]').valueAsNumber,y:document.querySelector('#waypoint-list [data-axis="y"]').valueAsNumber},view); const target = toScreen({x:38,y:24},view); return Math.hypot(actual.x-target.x,actual.y-target.y); })()`);
  assert.ok(tapError < 1.5, `Touch projection differed by ${tapError} CSS pixels`);
  const touchFrom = await waypoint(0), touchStart = await flightPoint(touchFrom.x, touchFrom.y), touchEnd = await flightPoint(52, 40);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchStart, radiusX: 2, radiusY: 2, force: 1, id: 2 }] });
  for (let i = 1; i <= 8; i++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{x:touchStart.x+(touchEnd.x-touchStart.x)*i/8,y:touchStart.y+(touchEnd.y-touchStart.y)*i/8,radiusX:2,radiusY:2,force:1,id:2}] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await evaluate(`document.querySelectorAll('#waypoint-list li').length`), 1);
  assert.ok(Math.abs((await waypoint(0)).x - 52) < .7 && Math.abs((await waypoint(0)).y - 40) < .7);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  report('touch placement and dragging use the same flight-plane coordinates');

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await load('/'); await until(`!!document.querySelector('[data-enter-control]')`);
  await click('[data-enter-control]'); await delay(150);
  assert.equal(await evaluate(`location.pathname`), '/');
  await until(`!!document.querySelector('.portal-overlay')`);
  assert.equal(await evaluate(`document.querySelectorAll('.control-entry-craft, .control-entry-skip').length`), 0);
  const zoom = await evaluate(`(() => { const animation = document.querySelector('.portal-overlay').getAnimations()[0]; return {duration:animation.effect.getTiming().duration, frames:animation.effect.getKeyframes().map(f=>f.transform)}; })()`);
  assert.equal(zoom.duration, 1100);
  await click('[data-enter-control]');
  assert.equal(await evaluate(`document.querySelectorAll('.portal-overlay').length`), 1);
  await shot('control-planet-zoom');
  await until(`location.pathname === '/learn-control/'`); await ready();
  report('control uses the shared planet zoom, repeated-click guard, and arrival');

  await click('[data-leave-space]'); await until(`location.pathname === '/'`); await delay(1000);
  let navigation = await send('Page.getNavigationHistory');
  await send('Page.navigateToHistoryEntry', { entryId: navigation.entries[navigation.currentIndex - 1].id });
  await until(`location.pathname === '/learn-control/' && document.readyState === 'complete'`);
  await until(`document.querySelector('#run-state')?.textContent === 'Ready to experiment'`);
  await click('#guided'); await click('#step');
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  navigation = await send('Page.getNavigationHistory');
  await send('Page.navigateToHistoryEntry', { entryId: navigation.entries[navigation.currentIndex + 1].id });
  await until(`location.pathname === '/' && document.readyState === 'complete'`); await delay(1000);
  report('browser back and forward restore working navigation and simulation controls');
  await click('[data-enter-control]');
  await until(`location.pathname === '/learn-control/'`); await ready(); report('return into space and reopen the control page');

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await load('/'); await click('[data-enter-control]'); await until(`location.pathname === '/learn-control/'`); await ready();
  assert.equal(await evaluate(`document.querySelector('#start').textContent`), 'Run simulation');
  await click('#step'); assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  report('reduced motion skips the zoom and supports deliberate stepping');

  await send('Emulation.setEmulatedMedia', { features: [] });
  await load('/'); await click('[data-enter-control]'); await delay(100); await click('[data-enter-about]');
  await until(`location.pathname === '/learn-control/'`); report('shared navigation guard prevents conflicting transitions');
  await load('/'); await click('[data-enter-space]'); await until(`!!document.querySelector('.portal-overlay')`);
  const projectZoom = await evaluate(`(() => { const animation = document.querySelector('.portal-overlay').getAnimations()[0]; return {duration:animation.effect.getTiming().duration, frames:animation.effect.getKeyframes().map(f=>f.transform)}; })()`);
  assert.deepEqual(projectZoom, zoom);
  await until(`location.pathname === '/projects/'`);
  await until(`document.querySelectorAll('#project-list button').length > 0`); report('existing project navigation still works');

  const storageScript = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage unavailable', 'SecurityError'); } });` });
  await load('/learn-control/'); await ready(); await click('#guided'); await click('#step');
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), 'Paused');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: storageScript.identifier });
  report('storage failure leaves the simulation usable');
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  report('no JavaScript exceptions or failed local asset requests');
  if (screenshots) console.log(`Screenshots: ${screenshots}`);
} finally {
  if (socket?.readyState === WebSocket.OPEN) { try { await send('Browser.close'); } catch { /* The browser may close before replying. */ } socket.close(); }
  for (const task of pending.values()) clearTimeout(task.timer);
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  if (child && child.exitCode === null) { child.kill(); await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(3000)]); }
  // Only remove the disposable profile created by this invocation.
  if (existsSync(profile) && !(await lstat(profile)).isSymbolicLink() && dirname(await realpath(profile)) === await realpath(tmpdir()) && basename(profile).startsWith('project-control-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
