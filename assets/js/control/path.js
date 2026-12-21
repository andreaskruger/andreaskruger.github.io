import { clamp, distance, wrap, segmentDistance } from './math.js';
import { LAUNCH, WORLD, hazards } from './scenarios.js';

export function validatePath(points) {
  if (!Array.isArray(points) || !points.length) return 'Add at least one waypoint or load the example route.';
  if (points.length > 12) return 'Use at most 12 waypoints.';
  let previous = LAUNCH;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 4 || point.x > 116 || point.y < 4 || point.y > 76) return 'Keep waypoints inside the flight area, between x 4–116 m and y 4–76 m.';
    if (distance(point, previous) < 3) return 'Leave at least 3 m between consecutive waypoints.';
    previous = point;
  }
  return '';
}
export function createPath(points) {
  const error = validatePath(points);
  if (error) throw new Error(error);
  const nodes = [{ ...LAUNCH }, ...points.map(point => ({ ...point }))];
  const lengths = points.map((point, index) => distance(nodes[index], point));
  const durations = lengths.map(length => Math.max(4, length / 3, Math.sqrt(5.774 * length)));
  const velocities = nodes.map((point, index) => {
    if (!index || index === nodes.length - 1) return { x: 0, y: 0 };
    const incoming = { x: (point.x - nodes[index - 1].x) / lengths[index - 1], y: (point.y - nodes[index - 1].y) / lengths[index - 1] };
    const outgoing = { x: (nodes[index + 1].x - point.x) / lengths[index], y: (nodes[index + 1].y - point.y) / lengths[index] };
    let x = incoming.x + outgoing.x, y = incoming.y + outgoing.y;
    // A reversal needs a curved turnaround, not a zero-speed interior knot.
    if (Math.hypot(x, y) < .1) { x = -incoming.y; y = incoming.x; }
    const speed = Math.min(3, lengths[index - 1] / durations[index - 1], lengths[index] / durations[index]);
    const scale = speed / Math.hypot(x, y);
    return { x: x * scale, y: y * scale };
  });
  let heading = LAUNCH.theta, stretch = 1;
  const legs = points.map((point, index) => {
    const from = nodes[index], duration = durations[index], v0 = velocities[index], v1 = velocities[index + 1];
    const angle = index === points.length - 1 ? Math.atan2(point.y - from.y, point.x - from.x) : Math.atan2(v1.y, v1.x);
    const turn = wrap(angle - heading);
    const controls = [from,
      { x: from.x + v0.x * duration / 5, y: from.y + v0.y * duration / 5 },
      { x: from.x + 2 * v0.x * duration / 5, y: from.y + 2 * v0.y * duration / 5 },
      { x: point.x - 2 * v1.x * duration / 5, y: point.y - 2 * v1.y * duration / 5 },
      { x: point.x - v1.x * duration / 5, y: point.y - v1.y * duration / 5 }, point];
    const velocityControls = derivativeControls(controls, duration);
    const accelerationControls = derivativeControls(velocityControls, duration);
    stretch = Math.max(stretch, derivativeBound(velocityControls) / 4, Math.sqrt(derivativeBound(accelerationControls)), Math.sqrt(Math.abs(turn) * 5.774 / (.22 * duration ** 2)));
    const leg = { from, to: point, duration, heading, turn, index,
      x: coefficients(from.x, point.x, v0.x * duration, v1.x * duration),
      y: coefficients(from.y, point.y, v0.y * duration, v1.y * duration) };
    heading += turn;
    return leg;
  });
  // Stretch the whole route equally so shared knot velocities remain continuous.
  let time = 0;
  for (const leg of legs) { leg.start = time; leg.duration *= stretch; time += leg.duration; }
  const samples = [{ x: LAUNCH.x, y: LAUNCH.y }];
  for (const leg of legs) for (let i = 1; i <= 48; i++) samples.push({ x: polynomial(leg.x, i / 48).position, y: polynomial(leg.y, i / 48).position });
  const segments = samples.slice(1).map((b, index) => {
    const a = samples[index], dx = b.x - a.x, dy = b.y - a.y;
    return { a, b, dx, dy, length2: dx * dx + dy * dy };
  });
  return { legs, duration: time, points: points.map(point => ({ ...point })), samples, segments };
}
function coefficients(from, to, m0, m1) {
  const delta = to - from;
  return [from, m0, 10 * delta - 6 * m0 - 4 * m1, -15 * delta + 8 * m0 + 7 * m1, 6 * delta - 3 * m0 - 3 * m1];
}
function polynomial([p, v, a, b, c], u) {
  return { position: p + u * (v + u * u * (a + u * (b + u * c))),
    velocity: v + u * u * (3 * a + u * (4 * b + u * 5 * c)),
    acceleration: u * (6 * a + u * (12 * b + u * 20 * c)) };
}
function derivativeControls(controls, duration) {
  const factor = (controls.length - 1) / duration;
  return controls.slice(1).map((point, index) => ({ x: (point.x - controls[index].x) * factor, y: (point.y - controls[index].y) * factor }));
}
function derivativeBound(controls, depth = 4) {
  // Subdivided Bezier hulls bound derivative magnitude between samples too.
  if (!depth) return Math.max(...controls.map(point => Math.hypot(point.x, point.y)));
  const left = [controls[0]], right = [controls.at(-1)];
  let row = controls;
  while (row.length > 1) {
    row = row.slice(1).map((point, index) => ({ x: (point.x + row[index].x) / 2, y: (point.y + row[index].y) / 2 }));
    left.push(row[0]); right.unshift(row.at(-1));
  }
  return Math.max(derivativeBound(left, depth - 1), derivativeBound(right, depth - 1));
}
function smooth(u) { return 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5; }
function speed(u) { return 30 * u ** 2 - 60 * u ** 3 + 30 * u ** 4; }
function accel(u) { return 60 * u - 180 * u ** 2 + 120 * u ** 3; }
export function referenceAt(path, time) {
  const leg = path.legs.find(item => time < item.start + item.duration) || path.legs.at(-1);
  const u = clamp((time - leg.start) / leg.duration, 0, 1);
  const x = polynomial(leg.x, u), y = polynomial(leg.y, u);
  return {
    x: x.position, y: y.position, vx: x.velocity / leg.duration, vy: y.velocity / leg.duration,
    ax: x.acceleration / leg.duration ** 2, ay: y.acceleration / leg.duration ** 2,
    theta: leg.heading + leg.turn * smooth(u), omega: leg.turn * speed(u) / leg.duration,
    alpha: leg.turn * accel(u) / leg.duration ** 2, index: leg.index, done: time >= path.duration,
  };
}
export function routeWarning(points, asteroids = true) {
  if (validatePath(points)) return '';
  const path = createPath(points), rocks = asteroids ? hazards(0).filter(rock => !rock.moving) : [];
  if (path.segments.some(({ a, b }) => rocks.some(rock => segmentDistance(rock, a, b) < rock.r + WORLD.radius))) return 'This curved route crosses a stationary asteroid. You can run it, or move the waypoints for more clearance.';
  if (path.samples.some(point => point.x < WORLD.radius || point.x > WORLD.width - WORLD.radius || point.y < WORLD.radius || point.y > WORLD.height - WORLD.radius)) return 'This curve passes close to or beyond the flight boundary. Move the waypoints inward or allow a wider turn.';
  return '';
}
export function crossTrack(point, path) {
  let nearest2 = Infinity;
  for (const { a, dx, dy, length2 } of path.segments) {
    const u = length2 ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length2, 0, 1) : 0;
    nearest2 = Math.min(nearest2, (point.x - a.x - u * dx) ** 2 + (point.y - a.y - u * dy) ** 2);
  }
  return Math.sqrt(nearest2);
}
