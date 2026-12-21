export const STEP = 1 / 120;
export const WORLD = { width: 120, height: 80, radius: 2.8 };
export const LAUNCH = { x: 12, y: 14, vx: 0, vy: 0, theta: .4, omega: 0 };
export const examplePath = () => [{ x: 38, y: 24 }, { x: 70, y: 44 }, { x: 102, y: 64 }];
export const defaults = {
  controller: false, imu: false, reference: false, p: 1, i: 0, d: 1,
  mass: 500, inertia: 1600, thrust: 1500, torque: 600, lag: .15,
  noise: 1, bias: .002, delay: .05, imuRate: 60, referenceRate: 10,
  disturbance: 'push', asteroids: true, seed: 42, dropout: false,
  headingP: 1, headingD: 1,
};
export const presets = {
  balanced: { p: 1, i: 0, d: 1 },
  sluggish: { p: .12, i: 0, d: .8 },
  oscillating: { p: 2.5, i: 0, d: .08 },
  integral: { p: .7, i: 3, d: .3 },
};
export const lessons = [
  { id: 'coast', name: '01 / Motion needs braking', text: 'Start with no controller. A short thrust pulse launches the craft. It keeps coasting because there is no drag in this space model.', config: { controller: false, imu: false, reference: false, disturbance: 'none' } },
  { id: 'open', name: '02 / Commands cannot observe', text: 'The controller plays a timed maneuver without sensors. A sideways push arrives at 8 seconds. Compare this with the next lesson using the same route and push.', config: { controller: true, imu: false, reference: false, disturbance: 'push' } },
  { id: 'sense', name: '03 / Sensors cannot steer', text: 'Sensors describe the motion, but there is no controller to use their readings. The launch pulse is the same as in the first lesson.', config: { controller: false, imu: true, reference: true, disturbance: 'none' } },
  { id: 'feedback', name: '04 / Close the loop', text: 'Both sensors feed a balanced PID. Watch corrective thrust after the same push at 8 seconds. The solid trail shows actual motion; the dashed trail shows the estimate.', config: { controller: true, imu: true, reference: true, disturbance: 'push' } },
  { id: 'tune', name: '05 / Find the damping', text: 'This controller has strong P and very little D. Increase D toward 1 while it runs, or choose Balanced, then reset for a fair comparison.', config: { controller: true, imu: true, reference: true, disturbance: 'push', ...presets.oscillating } },
  { id: 'offset', name: '06 / Correct a lasting offset', text: 'A constant force starts at 6 seconds. Try a little I, then compare final position error. Too much integral can make recovery slower or oscillatory.', config: { controller: true, imu: true, reference: true, disturbance: 'constant' } },
  { id: 'drift', name: '07 / What the craft believes', text: 'The IMU has a deliberately stronger bias of 0.03 m/s². Watch the estimate drift from reality. Add the navigation reference and reset to correct that drift.', config: { controller: true, imu: true, reference: false, disturbance: 'none', bias: .03 } },
  { id: 'mass', name: '08 / Carry more mass', text: 'The craft is twice as heavy, with the original controller and thrust. Its inertia also doubles. Compare braking and tracking with the balanced 500 kg craft.', config: { controller: true, imu: true, reference: true, mass: 1000, inertia: 3200, disturbance: 'push' } },
  { id: 'route', name: '09 / Tracking is not planning', text: 'Use Add path to place a waypoint beyond an asteroid. A good controller follows an unsafe route too. An IMU cannot see obstacles.', config: { controller: true, imu: true, reference: true, disturbance: 'none' } },
];
export function hazards(time) {
  return [
    { x: 22, y: 52, r: 4.5, moving: false }, { x: 50, y: 12, r: 4, moving: false },
    { x: 92, y: 25, r: 5, moving: false }, { x: 68, y: 70, r: 4, moving: false },
    { x: 47 + 7 * Math.sin(time * .12), y: 64, vx: .84 * Math.cos(time * .12), vy: 0, r: 3.2, moving: true },
    { x: 109, y: 34 + 7 * Math.sin(time * .16), vx: 0, vy: 1.12 * Math.cos(time * .16), r: 3.5, moving: true },
  ];
}
export function disturbance(time, type) {
  if (type === 'push' && time >= 8 && time < 8.8) return { x: 0, y: 800, torque: 0 };
  if (type === 'constant' && time >= 6) return { x: 0, y: 150, torque: 0 };
  return { x: 0, y: 0, torque: 0 };
}
