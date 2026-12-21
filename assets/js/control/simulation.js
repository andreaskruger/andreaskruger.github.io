import { clamp, distance, rotate, sweptCollision, wrap } from './math.js';
import { defaults, LAUNCH, STEP, WORLD, hazards, disturbance } from './scenarios.js';
import { createPath, referenceAt, crossTrack } from './path.js';
import { createSensors, sampleSensors } from './sensors.js';
import { createEstimate, updateEstimate } from './estimator.js';
import { createController, command } from './controller.js';

export function validateConfig(config) {
  const bounds = { p: [0, 3], i: [0, 3], d: [0, 3], mass: [250, 1500], inertia: [400, 8000], thrust: [500, 3000], torque: [100, 1200], lag: [0, .5], noise: [0, 5], bias: [0, .05], delay: [0, .3], imuRate: [10, 60], referenceRate: [2, 20], headingP: [0, 3], headingD: [0, 3] };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    if (!Number.isFinite(config[key]) || config[key] < min || config[key] > max) throw new Error(`Invalid ${key} setting.`);
  }
  if (!['none', 'push', 'constant'].includes(config.disturbance)) throw new Error('Choose a valid disturbance.');
  return config;
}
export function createSimulation(settings, points) {
  const config = validateConfig({ ...defaults, ...settings });
  return {
    config, path: createPath(points), craft: { ...LAUNCH, ax: 0, ay: 0, fx: 0, fy: 0, torque: 0 },
    estimate: createEstimate(), sensors: createSensors(config.seed), controller: createController(),
    command: { x: 0, y: 0, torque: 0 }, time: 0, tick: 0, status: 'ready', settled: 0,
    samples: [], events: [], metrics: { squaredError: 0, crossSquared: 0, peakError: 0, saturatedTime: 0, seconds: 0 },
  };
}
export function integrate(craft, input, config, force, dt) {
  const ratio = Math.min(1, config.thrust / (Math.hypot(input.x, input.y) || 1));
  const response = config.lag ? 1 - Math.exp(-dt / config.lag) : 1;
  craft.fx += response * (input.x * ratio - craft.fx);
  craft.fy += response * (input.y * ratio - craft.fy);
  craft.torque += response * (clamp(input.torque, -config.torque, config.torque) - craft.torque);
  const world = rotate(craft.fx, craft.fy, craft.theta);
  craft.ax = (world.x + force.x) / config.mass;
  craft.ay = (world.y + force.y) / config.mass;
  craft.vx += craft.ax * dt; craft.vy += craft.ay * dt;
  craft.x += craft.vx * dt; craft.y += craft.vy * dt;
  craft.omega += (craft.torque + force.torque) / config.inertia * dt;
  craft.theta = wrap(craft.theta + craft.omega * dt);
}
export function stepSimulation(run) {
  if (run.status !== 'running') return;
  const { config, craft } = run;
  const reference = referenceAt(run.path, run.time);
  const packets = sampleSensors(run.sensors, craft, run.time, config);
  updateEstimate(run.estimate, packets, run.time, STEP, config);
  if (run.tick % 2 === 0) run.command = command(run.controller, reference, run.estimate, config, 2 * STEP, run.time);
  const before = { x: craft.x, y: craft.y }, oldTime = run.time;
  integrate(craft, run.command, config, disturbance(run.time, config.disturbance), STEP);
  run.tick++; run.time = run.tick * STEP;
  if (!Object.values(craft).every(Number.isFinite)) { run.status = 'error'; return; }
  const currentReference = referenceAt(run.path, run.time);
  const error = distance(craft, currentReference), routeError = crossTrack(craft, run.path);
  run.metrics.squaredError += error ** 2 * STEP;
  run.metrics.crossSquared += routeError ** 2 * STEP;
  run.metrics.peakError = Math.max(run.metrics.peakError, error);
  run.metrics.saturatedTime += run.controller.saturated ? STEP : 0;
  run.metrics.seconds = run.time;
  if (run.tick % 12 === 0) {
    run.samples.push({ time: run.time, x: craft.x, y: craft.y, ex: run.estimate.x, ey: run.estimate.y,
      error, speed: Math.hypot(craft.vx, craft.vy), thrust: Math.hypot(craft.fx, craft.fy), estimated: run.estimate.valid });
    if (run.samples.length > 1800) run.samples.shift();
  }
  if (oldTime < 8 && run.time >= 8 && config.disturbance === 'push') run.events.push({ time: run.time, label: 'Sideways push' });
  if (oldTime < 6 && run.time >= 6 && config.disturbance === 'constant') run.events.push({ time: run.time, label: 'Constant force' });
  if (config.asteroids) {
    const oldRocks = hazards(oldTime), newRocks = hazards(run.time);
    if (oldRocks.some((rock, index) => sweptCollision(before, craft, rock, newRocks[index], WORLD.radius + rock.r))) run.status = 'collision';
  }
  if (run.status === 'running' && (craft.x < 0 || craft.x > WORLD.width || craft.y < 0 || craft.y > WORLD.height)) run.status = 'outside';
  if (run.status === 'running' && currentReference.done) {
    const estimatedArrival = run.estimate.valid && distance(run.estimate, run.path.points.at(-1)) < 1.5 && Math.hypot(run.estimate.vx, run.estimate.vy) < .3;
    run.settled = estimatedArrival ? run.settled + STEP : 0;
    if (config.controller && run.settled >= 1) run.status = 'completed';
    else if (run.time > run.path.duration + 18) run.status = 'finished';
  }
  if (run.time >= 180 && run.status === 'running') run.status = 'finished';
  if (run.status !== 'running') run.events.push({ time: run.time, label: run.status === 'collision' ? 'Collision' : 'Attempt ended' });
}
export function metrics(run) {
  const duration = run.metrics.seconds || 1;
  return { rms: Math.sqrt(run.metrics.squaredError / duration), crossTrack: Math.sqrt(run.metrics.crossSquared / duration),
    peak: run.metrics.peakError, saturation: run.metrics.saturatedTime / duration * 100,
    finalError: distance(run.craft, run.path.points.at(-1)), speed: Math.hypot(run.craft.vx, run.craft.vy), time: run.time };
}
export function createClock() { return { accumulator: 0 }; }
export function advanceClock(clock, elapsed, step) {
  clock.accumulator += Math.max(0, Math.min(elapsed, .1));
  let count = 0;
  while (clock.accumulator + 1e-10 >= STEP && count < 12) { step(); clock.accumulator -= STEP; count++; }
  if (clock.accumulator < 0) clock.accumulator = 0;
  return count;
}
