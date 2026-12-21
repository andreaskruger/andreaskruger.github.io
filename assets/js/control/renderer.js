import { projection, toScreen, toWorld, rotate, random } from './math.js';
import { LAUNCH, WORLD, hazards } from './scenarios.js';
import { createPath, referenceAt, validatePath } from './path.js';

export function createRenderer(canvas, plot) {
  const ctx = canvas.getContext('2d'), chart = plot.getContext('2d');
  if (!ctx || !chart) return null;
  const ship = new Image();
  ship.src = new URL('../../images/control/spacecraft.svg', import.meta.url).href;
  const rng = random(174);
  const stars = Array.from({ length: 130 }, () => ({ x: rng(), y: rng(), r: rng() * 1.1 + .3, a: rng() * .45 + .1 }));
  let width = 0, height = 0, view, previewPoints, previewPath;
  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width; height = bounds.height; view = projection(width, height);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const chartBounds = plot.getBoundingClientRect();
    plot.width = Math.round(chartBounds.width * ratio); plot.height = Math.round(chartBounds.height * ratio);
    chart.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  const screen = point => toScreen(point, view);
  function line(a, b, color, lineWidth = 1) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.stroke();
  }
  function arrow(point, dx, dy, color) {
    const a = screen(point), b = screen({ x: point.x + dx, y: point.y + dy });
    if (Math.hypot(b.x - a.x, b.y - a.y) < 3) return;
    line(a, b, color, 1.6);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    line(b, { x: b.x - 6 * Math.cos(angle - .45), y: b.y - 6 * Math.sin(angle - .45) }, color, 1.6);
    line(b, { x: b.x - 6 * Math.cos(angle + .45), y: b.y - 6 * Math.sin(angle + .45) }, color, 1.6);
  }
  function trail(samples, xKey, yKey, color, dash = []) {
    ctx.beginPath(); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    let started = false;
    for (const sample of samples) {
      if (xKey === 'ex' && !sample.estimated) { started = false; continue; }
      const p = screen({ x: sample[xKey], y: sample[yKey] });
      if (!started) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      started = true;
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function draw(run, previous, options = {}) {
    if (!view) resize();
    ctx.clearRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * .65, height * .32, 0, width * .65, height * .32, width * .85);
    glow.addColorStop(0, '#17262a'); glow.addColorStop(.55, '#10171e'); glow.addColorStop(1, '#090e14');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
    for (const star of stars) { ctx.fillStyle = `rgba(208,228,228,${star.a})`; ctx.beginPath(); ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2); ctx.fill(); }
    const corners = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 80 }, { x: 0, y: 80 }].map(screen);
    ctx.beginPath(); corners.forEach((p, index) => index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.fillStyle = '#709b9810'; ctx.fill(); ctx.strokeStyle = '#719b9940'; ctx.stroke();
    ctx.save(); ctx.clip();
    for (let x = 0; x <= 120; x += 10) line(screen({ x, y: 0 }), screen({ x, y: 80 }), '#779e9911');
    for (let y = 0; y <= 80; y += 10) line(screen({ x: 0, y }), screen({ x: 120, y }), '#779e9911');
    if (options.previous !== false && previous) trail(previous.samples, 'x', 'y', '#8e9ba05c', [2, 5]);
    if (options.actual !== false) trail(run.samples, 'x', 'y', '#c3f98a');
    if (options.estimated !== false) trail(run.samples, 'ex', 'ey', '#baa4f0', [5, 5]);
    const path = options.path || run.path.points;
    if (path !== previewPoints) { previewPoints = path; previewPath = validatePath(path) ? null : createPath(path); }
    if (options.route !== false) {
      ctx.setLineDash([4, 7]);
      ctx.beginPath(); ctx.strokeStyle = '#c3d6d15e'; ctx.lineWidth = 1;
      const route = previewPath?.samples || [LAUNCH, ...path];
      route.forEach((point, index) => { const p = screen(point); if (index) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (run.config.asteroids) for (const [index, rock] of hazards(run.time).entries()) {
      const center = screen(rock), r = rock.r * view.scale;
      ctx.save(); ctx.translate(center.x, center.y);
      ctx.fillStyle = '#04080b70'; ctx.beginPath(); ctx.ellipse(3, 5, r, r * .72, 0, 0, Math.PI * 2); ctx.fill();
      const shade = ctx.createLinearGradient(-r, -r, r, r); shade.addColorStop(0, rock.moving ? '#67717b' : '#55635e'); shade.addColorStop(1, '#243137');
      ctx.fillStyle = shade; ctx.strokeStyle = rock.moving ? '#b5a2de90' : '#849b8d70'; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const angle = k * Math.PI / 5; const radius = r * (.82 + .15 * Math.sin(k * 13 + index)); const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius * .85; if (!k) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#14232a70'; ctx.beginPath(); ctx.ellipse(-r * .2, -r * .15, r * .27, r * .2, -.5, 0, Math.PI * 2); ctx.fill();
      if (options.bodies) { ctx.strokeStyle = '#efa96c'; ctx.beginPath(); ctx.ellipse(0, 0, r, r * .72, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      if (rock.moving) arrow(rock, rock.vx * 4, rock.vy * 4, '#b7a0e470');
    }
    const current = referenceAt(run.path, run.time);
    path.forEach((point, index) => {
      const p = screen(point), active = index === current.index;
      if (index === options.selected) {
        ctx.strokeStyle = options.invalidDrag ? '#efb794' : '#c3f98a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = active ? '#d2f3b1' : '#8fa29b'; ctx.fillStyle = '#10201c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, active ? 12 : 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = active ? '#dcf8c7' : '#b4c5bd'; ctx.font = '11px Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(index + 1), p.x, p.y);
    });
    if (options.route !== false && path.length) { const p = screen(current); ctx.strokeStyle = '#ecf5e29a'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    if (options.estimated !== false && run.estimate.valid) { const p = screen(run.estimate); ctx.strokeStyle = '#baa4f080'; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.stroke(); }
    if (options.velocity !== false) arrow(run.craft, run.craft.vx * 3, run.craft.vy * 3, '#8fcde9');
    if (options.thrust !== false) { const force = rotate(run.craft.fx, run.craft.fy, run.craft.theta); arrow(run.craft, force.x / run.config.thrust * 14, force.y / run.config.thrust * 14, '#f0be82'); }
    ctx.save();
    ctx.transform(view.scale, 0, .22 * view.scale, -.72 * view.scale, view.x, view.y);
    ctx.translate(run.craft.x, run.craft.y); ctx.rotate(run.craft.theta);
    const jets = [[-2.6, 0, -1, 0, run.craft.fx], [2, 0, 1, 0, -run.craft.fx], [0, -1.3, 0, -1, run.craft.fy], [0, 1.3, 0, 1, -run.craft.fy]];
    for (const [x, y, dx, dy, force] of jets) {
      if (force < 8) continue;
      const length = Math.min(5, force / run.config.thrust * 5);
      ctx.fillStyle = '#bdf7acb0'; ctx.beginPath(); ctx.moveTo(x - dy * .4, y + dx * .4); ctx.lineTo(x + dx * length, y + dy * length); ctx.lineTo(x + dy * .4, y - dx * .4); ctx.fill();
    }
    if (Math.abs(run.craft.torque) > 15) { ctx.strokeStyle = '#c9bcff'; ctx.lineWidth = .2; const sign = Math.sign(run.craft.torque); for (const x of [-2, 2]) { ctx.beginPath(); ctx.moveTo(x, sign * x * .5); ctx.lineTo(x, sign * x * (.5 + Math.abs(run.craft.torque) / run.config.torque)); ctx.stroke(); } }
    if (ship.complete && ship.naturalWidth) ctx.drawImage(ship, -2.8, -1.96, 5.6, 3.92);
    else { ctx.fillStyle = '#e0ecd3'; ctx.beginPath(); ctx.moveTo(2.8, 0); ctx.lineTo(-2.2, 1.5); ctx.lineTo(-1.5, 0); ctx.lineTo(-2.2, -1.5); ctx.closePath(); ctx.fill(); }
    if (options.bodies) { ctx.strokeStyle = '#efa96c'; ctx.lineWidth = .15; ctx.beginPath(); ctx.arc(0, 0, WORLD.radius, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    if (options.impact && previous?.impact) { const p = screen(previous.impact); line({ x: p.x - 9, y: p.y - 9 }, { x: p.x + 9, y: p.y + 9 }, '#ffad86', 2); line({ x: p.x - 9, y: p.y + 9 }, { x: p.x + 9, y: p.y - 9 }, '#ffad86', 2); }
    ctx.restore();
    ctx.fillStyle = '#829b9e'; ctx.font = '11px Consolas, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('120 × 80 m / fixed camera', 20, height - 19);
    ctx.textAlign = 'right'; ctx.fillText(`${run.time.toFixed(1)} s`, width - 20, height - 19);
  }
  function drawPlots(run, previous) {
    const w = plot.getBoundingClientRect().width, h = plot.getBoundingClientRect().height;
    chart.clearRect(0, 0, w, h);
    const rows = [['error', 'Position error', 'm', 1], ['speed', 'Speed', 'm/s', 4], ['thrust', 'Thrust', 'N', 1500]];
    const maxTime = Math.max(10, run.time, previous?.metrics.time || 0), left = 103, right = w - 12;
    rows.forEach(([key, label, unit, minimum], index) => {
      const top = 14 + index * 64, bottom = top + 43;
      const max = Math.max(minimum, ...run.samples.map(s => s[key]), ...(previous?.samples || []).map(s => s[key])) * 1.12;
      chart.fillStyle = '#b3c4c0'; chart.font = '11px Helvetica, Arial, sans-serif'; chart.fillText(label, 0, top + 14);
      chart.fillStyle = '#778d8d'; chart.fillText(`${max < 100 ? max.toFixed(1) : Math.round(max)} ${unit}`, 0, top + 30);
      chart.strokeStyle = '#ffffff10'; chart.beginPath(); chart.moveTo(left, bottom); chart.lineTo(right, bottom); chart.stroke();
      for (const [samples, color, dash] of [[previous?.samples || [], '#81918d70', [2, 4]], [run.samples, ['#c3f98a', '#8fcde9', '#f0be82'][index], []]]) {
        chart.strokeStyle = color; chart.setLineDash(dash); chart.beginPath();
        samples.forEach((sample, j) => { const x = left + sample.time / maxTime * (right - left), y = bottom - sample[key] / max * 40; if (!j) chart.moveTo(x, y); else chart.lineTo(x, y); }); chart.stroke();
      }
      chart.setLineDash([]);
      for (const event of run.events) { const x = left + event.time / maxTime * (right - left); chart.strokeStyle = '#baa4f040'; chart.beginPath(); chart.moveTo(x, top); chart.lineTo(x, bottom); chart.stroke(); }
    });
    chart.fillStyle = '#829b9e'; chart.fillText('0 s', left, h - 4); chart.fillText(`${maxTime.toFixed(0)} s`, Math.max(left, right - 29), h - 4);
  }
  function waypointAt(x, y, points, radius = 18) {
    let nearest = -1, closest = radius;
    points.forEach((point, index) => { const p = screen(point), distance = Math.hypot(p.x - x, p.y - y); if (distance <= closest) { nearest = index; closest = distance; } });
    return nearest;
  }
  return { resize, draw, drawPlots, waypointAt, worldPoint: (x, y) => toWorld({ x, y }, view), onLoad: callback => { ship.onload = callback; } };
}
