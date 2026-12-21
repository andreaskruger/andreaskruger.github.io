import { random, rotate } from './math.js';

export function createSensors(seed) {
  return { nextImu: 0, nextReference: 0, queue: [], imuRandom: random(seed + 101), referenceRandom: random(seed + 202), lastImu: null, lastReference: null };
}
// Only this measurement boundary reads true state. The estimator never does.
export function sampleSensors(sensors, craft, time, config) {
  if (time + 1e-8 >= sensors.nextImu) {
    sensors.nextImu += 1 / config.imuRate;
    if (config.imu) {
      const body = rotate(craft.ax, craft.ay, -craft.theta);
      const noise = () => (sensors.imuRandom() * 2 - 1) * config.noise;
      sensors.queue.push({ type: 'imu', sampled: time, delivered: time + config.delay, valid: true,
        ax: body.x + config.bias + noise() * .012, ay: body.y + config.bias * .6 + noise() * .012,
        omega: craft.omega + config.bias * .015 + noise() * .0008 });
    }
  }
  if (time + 1e-8 >= sensors.nextReference) {
    sensors.nextReference += 1 / config.referenceRate;
    if (config.reference && !(config.dropout && time >= 12)) {
      const noise = () => (sensors.referenceRandom() * 2 - 1) * config.noise;
      sensors.queue.push({ type: 'reference', sampled: time, delivered: time + config.delay, valid: true,
        x: craft.x + noise() * .035, y: craft.y + noise() * .035, theta: craft.theta + noise() * .001 });
    }
  }
  const ready = [], waiting = [];
  for (const packet of sensors.queue) {
    if (packet.delivered <= time + 1e-8) {
      ready.push(packet);
      if (packet.type === 'imu') sensors.lastImu = packet;
      else sensors.lastReference = packet;
    } else waiting.push(packet);
  }
  sensors.queue = waiting;
  return ready;
}
