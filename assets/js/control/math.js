export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function rotate(x, y, angle) {
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}
export function random(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
export function segmentDistance(point, a, b) {
  const length2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const u = length2 ? clamp(((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length2, 0, 1) : 0;
  return distance(point, { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) });
}
export function sweptCollision(a0, a1, b0, b1, radius) {
  return segmentDistance({ x: 0, y: 0 }, { x: a0.x - b0.x, y: a0.y - b0.y }, { x: a1.x - b1.x, y: a1.y - b1.y }) <= radius;
}
export function projection(width, height) {
  const scale = Math.max(.1, Math.min((width - 48) / 137.6, (height - 72) / 57.6));
  return { scale, x: (width - 137.6 * scale) / 2, y: (height + 57.6 * scale) / 2 };
}
export const toScreen = (p, view) => ({ x: view.x + (p.x + .22 * p.y) * view.scale, y: view.y - .72 * p.y * view.scale });
export function toWorld(p, view) {
  const y = (view.y - p.y) / (.72 * view.scale);
  return { x: (p.x - view.x) / view.scale - .22 * y, y };
}
