import { rotate, wrap } from './math.js';
import { LAUNCH } from './scenarios.js';

export function createEstimate() {
  return { ...LAUNCH, valid: false, imuValid: false, referenceValid: false, imu: null, reference: null, fixVx: 0, fixVy: 0, fixOmega: 0 };
}
export function updateEstimate(estimate, packets, time, dt, config) {
  const references = [];
  for (const packet of packets) {
    if (!packet.valid) continue;
    if (packet.type === 'imu') estimate.imu = packet;
    else references.push(packet);
  }
  estimate.imuValid = !!(config.imu && estimate.imu && time - estimate.imu.sampled <= config.delay + Math.max(.1, 3 / config.imuRate));
  if (estimate.imuValid) {
    estimate.omega = estimate.imu.omega;
    const acceleration = rotate(estimate.imu.ax, estimate.imu.ay, estimate.theta);
    estimate.vx += acceleration.x * dt;
    estimate.vy += acceleration.y * dt;
  }
  estimate.theta = wrap(estimate.theta + estimate.omega * dt);
  estimate.x += estimate.vx * dt;
  estimate.y += estimate.vy * dt;
  for (const packet of references) {
    const previous = estimate.reference;
    if (previous && packet.sampled > previous.sampled) {
      const interval = packet.sampled - previous.sampled;
      estimate.fixVx += .35 * ((packet.x - previous.x) / interval - estimate.fixVx);
      estimate.fixVy += .35 * ((packet.y - previous.y) / interval - estimate.fixVy);
      estimate.fixOmega += .35 * (wrap(packet.theta - previous.theta) / interval - estimate.fixOmega);
    }
    // Extrapolate delayed fixes to now using only measured rates.
    const age = Math.max(0, time - packet.sampled);
    const positionWeight = estimate.imuValid ? .4 : .8;
    const rateWeight = estimate.imuValid ? .08 : .65;
    estimate.x += positionWeight * (packet.x + estimate.fixVx * age - estimate.x);
    estimate.y += positionWeight * (packet.y + estimate.fixVy * age - estimate.y);
    estimate.theta = wrap(estimate.theta + positionWeight * wrap(packet.theta + estimate.fixOmega * age - estimate.theta));
    estimate.vx += rateWeight * (estimate.fixVx - estimate.vx);
    estimate.vy += rateWeight * (estimate.fixVy - estimate.vy);
    estimate.omega += rateWeight * (estimate.fixOmega - estimate.omega);
    estimate.reference = packet;
  }
  estimate.referenceValid = !!(config.reference && estimate.reference && time - estimate.reference.sampled <= config.delay + 3 / config.referenceRate);
  estimate.valid = estimate.imuValid || estimate.referenceValid;
  return estimate;
}
