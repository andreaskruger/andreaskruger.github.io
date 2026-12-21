import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbitClock, systemPosition } from '../assets/js/galaxy-motion.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} should equal ${expected}`);

test('a solar system completes one revolution in 240 seconds of active time', () => {
  const clock = createOrbitClock();
  close(clock.sample(60_000).phase, Math.PI / 2);
  close(clock.sample(120_000).phase, Math.PI);
  close(clock.sample(240_000).phase, 0);
});

test('hover slows to rest over one second, holds position, and resumes over one second', () => {
  const clock = createOrbitClock();
  clock.setMoving(false, 0);
  close(clock.sample(500).speed, .5);
  const stopped = clock.sample(1000);
  close(stopped.speed, 0);
  close(stopped.phase, 500 / 240_000 * Math.PI * 2);
  close(clock.sample(9000).phase, stopped.phase);
  clock.setMoving(true, 9000);
  close(clock.sample(9500).speed, .5);
  close(clock.sample(10_000).speed, 1);
  close(clock.sample(10_000).phase, 1000 / 240_000 * Math.PI * 2);
});

test('leaving during deceleration changes neither position nor speed abruptly', () => {
  const clock = createOrbitClock();
  clock.setMoving(false, 100);
  const before = clock.sample(450);
  clock.setMoving(true, 450);
  assert.deepEqual(clock.sample(450), before);
  close(clock.sample(1450).speed, 1);
});

test('orbit distance does not depend on frame rate', () => {
  const frequent = createOrbitClock();
  const sparse = createOrbitClock();
  frequent.setMoving(false, 0);
  sparse.setMoving(false, 0);
  for (let time = 0; time < 1000; time += 17) frequent.sample(time);
  close(frequent.sample(2000).phase, sparse.sample(2000).phase);
});

test('a paused interaction stops immediately and resumes without advancing hidden time', () => {
  const clock = createOrbitClock();
  const before = clock.sample(2000);
  clock.setMoving(false, 2000, true);
  close(clock.sample(2000).phase, before.phase);
  close(clock.sample(2000).speed, 0);
  clock.setMoving(true, 2000);
  close(clock.sample(2000).phase, before.phase);
  close(clock.sample(3000).speed, 1);
});

test('projected orbits return to their starting positions after one revolution', () => {
  const initial = systemPosition(.38, 1.2);
  const fullTurn = systemPosition(.38, 1.2 + Math.PI * 2);
  close(initial.x, fullTurn.x);
  close(initial.y, fullTurn.y);
});
