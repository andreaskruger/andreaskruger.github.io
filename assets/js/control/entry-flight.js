const clamp = value => Math.max(0, Math.min(1, value));

export function approachPose(progress, origin, width, height) {
  const u = clamp(progress), t = .3 * u + .7 * u * u, s = 1 - t;
  const focal = Math.min(width * .55, height * .7), cx = width / 2, cy = height / 2;
  const start = { x: (origin.x - cx) * 24 / focal, y: (origin.y - cy) * 24 / focal };
  // A cubic route in camera space. Perspective turns decreasing depth into
  // increasing apparent size while the craft sweeps across the observer's view.
  const x = s ** 3 * start.x + 3 * s * s * t * -5 + 3 * s * t * t * 2.5;
  const y = s ** 3 * start.y + 3 * s * s * t * -2 + 3 * s * t * t * 1.6;
  const depth = s ** 3 * 24 + 3 * s * s * t * 5 + 3 * s * t * t * 1.8 + t ** 3 * .22;
  return { x: cx + focal * x / depth, y: cy + focal * y / depth, depth, scale: 2.4 / depth, bank: .72 + .28 * t };
}

export function approachFrames(origin, width, height) {
  let heading;
  return Array.from({ length: 121 }, (_, index) => {
    const u = index / 120, pose = approachPose(u, origin, width, height);
    const before = approachPose(Math.max(0, u - .001), origin, width, height);
    const after = approachPose(Math.min(1, u + .001), origin, width, height);
    const angle = Math.atan2(after.y - before.y, after.x - before.x);
    heading = heading === undefined ? angle : heading + Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading));
    return { offset: u,
      transform: `translate3d(${pose.x - origin.x}px, ${pose.y - origin.y}px, 0) rotate(${heading}rad) scale(${pose.scale}, ${pose.scale * pose.bank})`,
      opacity: clamp(u / .12) * (1 - clamp((u - .92) / .08)) };
  });
}
