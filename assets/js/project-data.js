export const localMediaPattern = /^data\/media\/[a-f0-9]{64}\.(png|jpe?g|webp|gif|avif|mp4|webm)$/;

export function validHttps(value) {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}

export function validateContent(content) {
  const fail = () => { throw new Error('Invalid project content'); };
  const text = value => typeof value === 'string' && value.length <= 100_000;
  const tokens = values => Array.isArray(values) && values.length <= 5000 && values.every(token => token && text(token.text) && (
    ['text', 'strong', 'emphasis', 'code'].includes(token.type) || (token.type === 'link' && (validHttps(token.href) || /^#[a-z0-9][a-z0-9-]*$/.test(token.href)))
  ));
  if (!content || content.version !== 1 || !Array.isArray(content.blocks) || content.blocks.length > 200 || JSON.stringify(content).length > 500_000) fail();
  const ids = new Set();
  let mediaCount = 0;
  for (const block of content.blocks) {
    if (!block || typeof block !== 'object') fail();
    if (block.type === 'heading') {
      if (![2, 3, 4].includes(block.level) || !text(block.text) || !/^[a-z0-9][a-z0-9-]*$/.test(block.id) || ids.has(block.id)) fail();
      ids.add(block.id);
    } else if (['paragraph', 'quote'].includes(block.type)) {
      if (!tokens(block.children)) fail();
    } else if (block.type === 'list') {
      if (typeof block.ordered !== 'boolean' || !Array.isArray(block.items) || block.items.length > 500 || !block.items.every(tokens)) fail();
    } else if (block.type === 'code') {
      if (!text(block.text) || typeof block.language !== 'string' || !/^[\w+-]*$/.test(block.language)) fail();
    } else if (['image', 'video'].includes(block.type)) {
      if (!text(block.text) || !block.text.trim() || !text(block.caption) || typeof block.src !== 'string' || !(validHttps(block.src) || localMediaPattern.test(block.src)) || ++mediaCount > 30) fail();
      const extension = block.src.split(/[?#]/)[0].split('.').pop().toLowerCase();
      if (!(block.type === 'video' ? ['mp4', 'webm'] : ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']).includes(extension)) fail();
    } else if (block.type === 'table') {
      if (!Array.isArray(block.headers) || block.headers.length < 1 || block.headers.length > 10 || !block.headers.every(tokens) || !Array.isArray(block.rows) || block.rows.length > 50 || !block.rows.every(row => Array.isArray(row) && row.length === block.headers.length && row.every(tokens))) fail();
    } else if (block.type !== 'rule') fail();
  }
  return content;
}

export function validateSnapshot(data) {
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.projects) || data.projects.length > 100 || !Array.isArray(data.ignoredTags) || data.ignoredTags.some(tag => typeof tag !== 'string')) throw new Error('Invalid project data');
  const ids = new Set();
  for (const project of data.projects) {
    if (!project || ['id', 'title', 'status', 'description', 'git'].some(key => typeof project[key] !== 'string' || !project[key]) || !Array.isArray(project.tags) || project.tags.some(tag => typeof tag !== 'string') || (project.source !== null && typeof project.source !== 'string')) throw new Error('Invalid project');
    if (ids.has(project.id)) throw new Error('Duplicate project');
    ids.add(project.id);
    if (!validHttps(project.git) || (project.source !== null && !validHttps(project.source))) throw new Error('Invalid project link');
    if (project.content !== undefined) validateContent(project.content);
  }
  return data;
}

export function referencedMedia(data) {
  return [...new Set(data.projects.flatMap(project => (project.content?.blocks || []).filter(block => ['image', 'video'].includes(block.type) && localMediaPattern.test(block.src)).map(block => block.src)))];
}
