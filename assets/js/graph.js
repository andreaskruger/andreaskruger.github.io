export const normalizeTag = tag => tag.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function connectProjects(projects, ignoredTags = []) {
  const ignored = new Set(ignoredTags.map(normalizeTag));
  const sets = projects.map(project => new Set(project.tags.map(normalizeTag).filter(tag => !ignored.has(tag))));
  const edges = [];
  for (let a = 0; a < projects.length; a++) {
    for (let b = a + 1; b < projects.length; b++) {
      const tags = [...sets[a]].filter(tag => sets[b].has(tag));
      if (tags.length) edges.push({ source: projects[a].id, target: projects[b].id, tags });
    }
  }
  return edges;
}

export function hash(value) {
  let number = 2166136261;
  for (const char of value) number = Math.imul(number ^ char.codePointAt(0), 16777619);
  return number >>> 0;
}

// Settle a small force layout once, then use gentle drift instead of a restless simulation.
export function layoutProjects(projects, edges) {
  const count = projects.length;
  const nodes = projects.map((project, index) => {
    const angle = index / Math.max(count, 1) * Math.PI * 2 - Math.PI / 5;
    return { ...project, x: count === 1 ? 600 : 600 + Math.cos(angle) * 280, y: count === 1 ? 400 : 400 + Math.sin(angle) * 230, vx: 0, vy: 0, phase: hash(project.id) / 4294967296 * Math.PI * 2 };
  });
  const byId = new Map(nodes.map(node => [node.id, node]));
  for (let iteration = 0; iteration < 180; iteration++) {
    for (let a = 0; a < count; a++) {
      for (let b = a + 1; b < count; b++) {
        const dx = nodes[a].x - nodes[b].x || .01;
        const dy = nodes[a].y - nodes[b].y || .01;
        const distance = Math.max(20, Math.hypot(dx, dy));
        const strength = Math.min(7, 6200 / (distance * distance));
        nodes[a].vx += dx / distance * strength;
        nodes[a].vy += dy / distance * strength;
        nodes[b].vx -= dx / distance * strength;
        nodes[b].vy -= dy / distance * strength;
      }
    }
    for (const edge of edges) {
      const a = byId.get(edge.source), b = byId.get(edge.target);
      const dx = b.x - a.x, dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = (distance - 220) * .006 * Math.min(edge.tags.length, 3);
      a.vx += dx / distance * force; a.vy += dy / distance * force;
      b.vx -= dx / distance * force; b.vy -= dy / distance * force;
    }
    for (const node of nodes) {
      node.vx = (node.vx + (600 - node.x) * .001) * .82;
      node.vy = (node.vy + (400 - node.y) * .001) * .82;
      node.x += node.vx; node.y += node.vy;
    }
  }
  return nodes;
}
