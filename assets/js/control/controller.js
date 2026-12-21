import { clamp, rotate, wrap } from './math.js';

export function createController() { return { ix: 0, iy: 0, saturated: false, feedback: false }; }
export function command(controller, reference, estimate, config, dt, time) {
  if (!config.controller) return { x: time < .8 ? 1000 : 0, y: 0, torque: 0 };
  const feedback = estimate.valid && (config.imu || config.reference);
  controller.feedback = feedback;
  const ex = reference.x - estimate.x, ey = reference.y - estimate.y;
  const kp = 400 * config.p, kd = 900 * config.d, ki = 80 * config.i;
  if (!ki) { controller.ix = 0; controller.iy = 0; }
  let x = 500 * reference.ax, y = 500 * reference.ay, torque = 1600 * reference.alpha;
  if (feedback) {
    x += kp * ex + ki * controller.ix + kd * (reference.vx - estimate.vx);
    y += kp * ey + ki * controller.iy + kd * (reference.vy - estimate.vy);
    torque += 1800 * config.headingP * wrap(reference.theta - estimate.theta) + 2400 * config.headingD * (reference.omega - estimate.omega);
  }
  const ratio = Math.min(1, config.thrust / (Math.hypot(x, y) || 1));
  controller.saturated = ratio < 1 || Math.abs(torque) > config.torque;
  if (feedback && ki) {
    // Back-calculation includes feedforward and uses known command limits.
    controller.ix = clamp(controller.ix + dt * (ex + (x * ratio - x) / ki * 2), -20, 20);
    controller.iy = clamp(controller.iy + dt * (ey + (y * ratio - y) / ki * 2), -20, 20);
  }
  const body = rotate(x * ratio, y * ratio, -(feedback ? estimate.theta : reference.theta));
  return { x: body.x, y: body.y, torque: clamp(torque, -config.torque, config.torque) };
}
