import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation, stepSimulation, integrate, metrics, createClock, advanceClock } from '../assets/js/control/simulation.js';
import { defaults, examplePath, LAUNCH, STEP, presets, hazards } from '../assets/js/control/scenarios.js';
import { createPath, referenceAt, validatePath, routeWarning } from '../assets/js/control/path.js';
import { createController, command } from '../assets/js/control/controller.js';
import { createEstimate, updateEstimate } from '../assets/js/control/estimator.js';
import { createSensors, sampleSensors } from '../assets/js/control/sensors.js';
import { sweptCollision, projection, toScreen, toWorld } from '../assets/js/control/math.js';
import { approachPose, approachFrames } from '../assets/js/control/entry-flight.js';

const zeroForce = { x: 0, y: 0, torque: 0 };
const craft = () => ({ ...LAUNCH, ax: 0, ay: 0, fx: 0, fy: 0, torque: 0 });
const close = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
function fly(settings = {}, seconds = 100) {
  const run = createSimulation({ controller: true, asteroids: false, ...settings }, examplePath());
  run.status = 'running';
  for (let tick = 0; tick < seconds / STEP && run.status === 'running'; tick++) stepSimulation(run);
  return run;
}

test('coasting preserves momentum, mass scales acceleration, and inertia scales turning', () => {
  const free = { ...craft(), vx: 3, vy: -2, omega: .2 };
  for (let i = 0; i < 120; i++) integrate(free, zeroForce, defaults, zeroForce, STEP);
  close(free.vx, 3); close(free.vy, -2); close(free.omega, .2);
  close(free.x, LAUNCH.x + 3); close(free.y, LAUNCH.y - 2);
  const a = craft(), b = craft();
  a.theta = 0; b.theta = 0;
  integrate(a, { x: 500, y: 0, torque: 100 }, { ...defaults, lag: 0 }, zeroForce, STEP);
  integrate(b, { x: 500, y: 0, torque: 100 }, { ...defaults, lag: 0, mass: 1000, inertia: 3200 }, zeroForce, STEP);
  close(a.ax, 2 * b.ax); close(a.omega, 2 * b.omega);
});

test('the entrance follows a curved approach in depth and finishes at the observer', () => {
  for (const [width, height] of [[1440, 1100], [390, 844]]) {
    const origin = { x: width / 2 - 20, y: height / 2 + 30 };
    const first = approachPose(0, origin, width, height), last = approachPose(1, origin, width, height);
    close(first.x, origin.x); close(first.y, origin.y);
    close(last.x, width / 2); close(last.y, height / 2);
    let previous = first, excursion = 0;
    for (let i = 1; i <= 120; i++) {
      const pose = approachPose(i / 120, origin, width, height);
      assert.ok(pose.depth < previous.depth && pose.scale > previous.scale);
      assert.ok(Object.values(pose).every(Number.isFinite));
      excursion = Math.max(excursion, Math.hypot(pose.x - origin.x, pose.y - origin.y)); previous = pose;
    }
    assert.ok(excursion > width * .15, 'the approach must travel visibly across the view');
    const frames = approachFrames(origin, width, height);
    close(frames[0].opacity, 0); close(frames.at(-1).opacity, 0);
  }
});

test('balanced control keeps moving past intermediate waypoints and brakes at the destination', () => {
  const run = createSimulation({ controller: true, imu: true, reference: true, asteroids: true }, examplePath());
  run.status = 'running';
  for (const leg of run.path.legs.slice(0, -1)) {
    while (run.time < leg.start + leg.duration && run.status === 'running') stepSimulation(run);
    assert.equal(run.status, 'running');
    assert.ok(Math.hypot(run.craft.vx, run.craft.vy) > 1, 'a fly-through must not pause at the waypoint');
    assert.ok(Math.hypot(run.craft.x - leg.to.x, run.craft.y - leg.to.y) < 1);
  }
  while (run.status === 'running') stepSimulation(run);
  assert.equal(run.status, 'completed'); assert.ok(metrics(run).speed < .3);
});

test('the route passes through intermediate waypoints continuously and stops only at the end', () => {
  const path = createPath([{ x: 100, y: 60 }, { x: 10, y: 10 }, { x: 14, y: 10 }]);
  for (let time = 0; time <= path.duration; time += .02) {
    const ref = referenceAt(path, time);
    assert.ok(Math.hypot(ref.vx, ref.vy) <= 4.001);
    assert.ok(Math.hypot(ref.ax, ref.ay) <= 1.001);
    assert.ok(Math.abs(ref.alpha) <= .221);
  }
  for (const leg of path.legs) {
    const time = leg.start + leg.duration, ref = referenceAt(path, time);
    close(ref.x, leg.to.x); close(ref.y, leg.to.y);
    if (leg.index < path.legs.length - 1) {
      assert.ok(Math.hypot(ref.vx, ref.vy) > .05, 'intermediate waypoints retain nonzero speed, including reversals');
      const before = referenceAt(path, time - 1e-5), after = referenceAt(path, time + 1e-5);
      for (const key of ['vx', 'vy', 'ax', 'ay', 'theta', 'omega', 'alpha']) close(before[key], after[key], 1e-4);
      close(path.legs[leg.index + 1].start, time);
    } else {
      close(Math.hypot(ref.vx, ref.vy), 0);
      close(Math.hypot(ref.ax, ref.ay), 0);
      assert.equal(ref.done, true);
    }
  }
  close(Math.hypot(referenceAt(path, 0).vx, referenceAt(path, 0).vy), 0);
});

test('the same fixed-step flight is independent of 30, 60, and 144 Hz drawing', () => {
  const results = [30, 60, 144].map(rate => {
    const run = createSimulation({ controller: true, imu: true, reference: true, asteroids: false }, examplePath());
    run.status = 'running'; const clock = createClock();
    for (let i = 0; i < rate * 18; i++) advanceClock(clock, 1 / rate, () => stepSimulation(run));
    return { craft: run.craft, estimate: run.estimate, time: run.time, samples: run.samples };
  });
  assert.deepEqual(results[0], results[1]); assert.deepEqual(results[1], results[2]);
  const clock = createClock(); let steps = 0;
  advanceClock(clock, 300, () => steps++);
  assert.equal(steps, 12, 'a long stall must not create an unbounded catch-up loop');
});

test('paused and ready runs advance neither physical state nor measurement queues', () => {
  const run = fly({ imu: true, reference: true }, 2);
  for (const status of ['paused', 'ready']) {
    run.status = status; const before = JSON.stringify(run);
    for (let i = 0; i < 60; i++) stepSimulation(run);
    assert.equal(JSON.stringify(run), before);
  }
});

test('feedback sees only measurements; open-loop commands ignore a changed estimate', () => {
  const ref = referenceAt(createPath(examplePath()), 9);
  const config = { ...defaults, controller: true };
  const estimate = { ...LAUNCH, valid: false };
  assert.deepEqual(command(createController(), ref, estimate, config, 1 / 60, 9), command(createController(), ref, { ...estimate, x: -200, vx: 90 }, config, 1 / 60, 9));
  const feedbackConfig = { ...config, reference: true };
  assert.notDeepEqual(command(createController(), ref, { ...estimate, valid: true }, feedbackConfig, 1 / 60, 9), command(createController(), ref, { ...estimate, valid: true, x: 100 }, feedbackConfig, 1 / 60, 9));
  const a = fly({ imu: true, reference: true }, 1), b = fly({ imu: true, reference: true }, 1);
  b.craft.x += 8;
  // Until a new measurement arrives, hidden position cannot change commands.
  for (let i = 0; i < 4; i++) { stepSimulation(a); stepSimulation(b); assert.deepEqual(a.command, b.command); }
  for (let i = 0; i < 20; i++) { stepSimulation(a); stepSimulation(b); }
  assert.notDeepEqual(a.command, b.command);
});

test('sensors without a controller do not alter the trajectory', () => {
  const bare = fly({ controller: false }, 10);
  const observed = fly({ controller: false, imu: true, reference: true }, 10);
  assert.deepEqual(bare.craft, observed.craft);
});

test('balanced feedback beats open loop and poor damping over the same 30 seconds', () => {
  const balanced = fly({ imu: true, reference: true }, 30);
  const open = fly({}, 30);
  const poor = fly({ imu: true, reference: true, ...presets.oscillating }, 30);
  assert.ok(metrics(balanced).rms < 2);
  assert.ok(metrics(open).rms > metrics(balanced).rms * 3);
  assert.ok(metrics(poor).rms > metrics(balanced).rms * 3);
  assert.deepEqual(hazards(balanced.time), hazards(open.time));
});

test('the default asteroid route and nearby beginner gains reach the destination', () => {
  for (const [p, d] of [[1, 1], [.8, .8], [.8, 1.2], [1.2, .8], [1.2, 1.2]]) {
    const run = fly({ imu: true, reference: true, asteroids: true, p, d });
    assert.equal(run.status, 'completed');
    assert.ok(metrics(run).finalError < 1.5);
    assert.ok(metrics(run).speed < .3);
  }
});

test('an inertial estimate drifts and external measurements correct it', () => {
  const inertial = fly({ imu: true, bias: .03, disturbance: 'none' });
  const corrected = fly({ imu: true, reference: true, bias: .03, disturbance: 'none' });
  assert.equal(inertial.status, 'completed', 'the onboard estimate can incorrectly report arrival');
  assert.ok(metrics(inertial).finalError > 10);
  assert.ok(metrics(corrected).finalError < 1.5);
});

test('measurement latency, stale data, and separate random streams are respected', () => {
  const sensors = createSensors(42), config = { ...defaults, imu: true, reference: true, delay: .1 };
  assert.deepEqual(sampleSensors(sensors, craft(), 0, config), []);
  const packets = sampleSensors(sensors, craft(), .1, config);
  assert.equal(packets.length, 2); assert.equal(packets[0].sampled, 0); assert.equal(packets[0].delivered, .1);
  const estimate = createEstimate();
  updateEstimate(estimate, packets, .1, STEP, config); assert.equal(estimate.valid, true);
  updateEstimate(estimate, [], 2, STEP, config); assert.equal(estimate.valid, false);
  const a = fly({ imu: true }, 1), b = fly({ imu: true, reference: true }, 1);
  close(a.sensors.imuRandom(), b.sensors.imuRandom());
  const lost = fly({ reference: true, dropout: true }, 14); assert.equal(lost.estimate.valid, false);
  const aided = fly({ reference: true, imu: true, dropout: true }, 14); assert.equal(aided.estimate.imuValid, true);
});

test('limits and anti-windup keep extreme permitted gain settings finite', () => {
  const run = fly({ imu: true, reference: true, p: 3, i: 3, d: 0, thrust: 500 }, 30);
  assert.ok(Object.values(run.craft).every(Number.isFinite));
  assert.ok(Math.abs(run.controller.ix) <= 20 && Math.abs(run.controller.iy) <= 20);
  assert.ok(Math.hypot(run.command.x, run.command.y) <= 500.0001);
  assert.ok(Math.abs(run.command.torque) <= run.config.torque);
});

test('swept collisions detect fast craft and moving obstacles between frames', () => {
  assert.equal(sweptCollision({ x: -10, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 2), true);
  assert.equal(sweptCollision({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 0 }, 2), true);
  assert.equal(sweptCollision({ x: -10, y: 4 }, { x: 10, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 2), false);
  const run = createSimulation(defaults, examplePath());
  run.craft.x = 10; run.craft.y = 52; run.craft.vx = 2400; run.status = 'running';
  stepSimulation(run); assert.equal(run.status, 'collision');
});

test('resetting an experiment restores deterministic initial state', () => {
  const a = fly({ imu: true, reference: true }, 20), b = fly({ imu: true, reference: true }, 20);
  assert.deepEqual(a.craft, b.craft); assert.deepEqual(a.samples, b.samples);
  const fresh = createSimulation(a.config, a.path.points);
  assert.equal(fresh.time, 0); assert.equal(fresh.controller.ix, 0); assert.equal(fresh.sensors.queue.length, 0);
  assert.equal(fresh.samples.length, 0); assert.deepEqual(fresh.path.points, a.path.points);
});

test('pointer projection round-trips after viewport resizing and routes are validated', () => {
  for (const [width, height] of [[350, 350], [900, 550], [1200, 600]]) {
    const view = projection(width, height), point = { x: 73, y: 46 }, result = toWorld(toScreen(point, view), view);
    close(result.x, point.x); close(result.y, point.y);
  }
  assert.ok(validatePath([])); assert.ok(validatePath([{ x: NaN, y: 30 }])); assert.ok(validatePath([{ ...LAUNCH }]));
  assert.equal(validatePath(examplePath()), '');
  assert.ok(routeWarning([{ x: 22, y: 52 }]));
  assert.throws(() => createSimulation({ mass: 0 }, examplePath()), /mass/);
});
