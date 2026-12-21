export const revolutionDuration = 240_000;
export const speedChangeDuration = 1000;

// Integrate a smooth velocity ramp so changing its target speed never jumps.
// Time comes from the active animation clock, excluding hidden or paused time.
export function createOrbitClock() {
  let time = 0;
  let distance = 0;
  let from = 1;
  let target = 1;
  let started = 0;

  function integral(at) {
    const elapsed = Math.max(0, at - started);
    const u = Math.min(elapsed / speedChangeDuration, 1);
    return from * Math.min(elapsed, speedChangeDuration)
      + (target - from) * speedChangeDuration * (u ** 3 - u ** 4 / 2)
      + target * Math.max(0, elapsed - speedChangeDuration);
  }

  function sample(at) {
    at = Math.max(time, at);
    distance += integral(at) - integral(time);
    time = at;
    const u = Math.min(Math.max((at - started) / speedChangeDuration, 0), 1);
    const speed = from + (target - from) * u * u * (3 - 2 * u);
    return { phase: (distance % revolutionDuration) / revolutionDuration * Math.PI * 2, speed };
  }

  return {
    sample,
    setMoving(moving, at, immediate = false) {
      const state = sample(at);
      const next = moving ? 1 : 0;
      if (next === target && !immediate) return;
      from = immediate ? next : state.speed;
      target = next;
      started = time;
    },
  };
}

export function systemPosition(radius, phase) {
  const x = radius * Math.cos(phase);
  const y = radius * .58 * Math.sin(phase);
  const tilt = -Math.PI / 9;
  return { x: x * Math.cos(tilt) - y * Math.sin(tilt), y: (x * Math.sin(tilt) + y * Math.cos(tilt)) / .8 };
}
