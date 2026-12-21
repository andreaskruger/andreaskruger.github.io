const fields = new Set(['title', 'status', 'tags', 'git', 'description', 'updated']);

function scalar(value) {
  const text = value.trim();
  if (!text || text === 'null' || text === '~') return '';
  if (text.startsWith('"')) {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'string') throw new Error('Quoted metadata must be text');
    return parsed;
  }
  if (text.startsWith("'")) {
    if (!text.endsWith("'")) throw new Error('Unclosed quote in metadata');
    return text.slice(1, -1).replaceAll("''", "'");
  }
  return text.replace(/\s+#.*$/, '').trim();
}

export function normalizeTag(tag) {
  return tag.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function httpsUrl(value, field) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${field} must be a complete HTTPS URL`); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${field} must be an HTTPS URL without credentials`);
  return url.href;
}

// Deliberately read only the documented metadata subset. Do not publish local fields.
export function parseProjectMarkdown(markdown, repositoryUrl) {
  const source = markdown.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
  const match = source.match(/^---\s*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!match) throw new Error('Project Markdown needs a --- front matter block');
  const metadata = {};
  const lines = match[1].split('\n');
  for (let index = 0; index < lines.length; index++) {
    const entry = lines[index].match(/^([A-Za-z][\w-]*):[ \t]*(.*)$/);
    if (!entry || !fields.has(entry[1])) continue;
    const [, key, value] = entry;
    if (Object.hasOwn(metadata, key)) throw new Error(`Duplicate metadata field: ${key}`);
    if (key === 'tags') {
      if (value.trim().startsWith('[')) {
        metadata.tags = JSON.parse(value);
      } else if (!value.trim()) {
        metadata.tags = [];
        while (index + 1 < lines.length && /^\s+-\s+/.test(lines[index + 1])) {
          metadata.tags.push(scalar(lines[++index].replace(/^\s+-\s+/, '')));
        }
      } else throw new Error('tags must be an indented list or a JSON array of strings');
    } else if (key === 'description' && /^[>|][-+]?$/.test(value.trim())) {
      const paragraphs = [];
      while (index + 1 < lines.length && (/^\s/.test(lines[index + 1]) || !lines[index + 1].trim())) {
        paragraphs.push(lines[++index].trim());
      }
      metadata.description = paragraphs.join(value.startsWith('>') ? ' ' : '\n').trim();
    } else metadata[key] = scalar(value);
  }
  if (!metadata.description) {
    const body = source.slice(match[0].length);
    const section = body.match(/^##\s+Short description[ \t]*\n([\s\S]*?)(?=^#{1,2}\s|^---[ \t]*$|^<!-- project-space:content|(?![\s\S]))/im);
    metadata.description = section?.[1].trim() || '';
  }
  for (const key of ['title', 'status', 'description']) {
    if (typeof metadata[key] !== 'string' || !metadata[key].trim()) throw new Error(`Missing project ${key}`);
  }
  if (!Array.isArray(metadata.tags) || metadata.tags.some(tag => typeof tag !== 'string' || !tag.trim())) {
    throw new Error('tags must be a list of non-empty strings (an empty list is allowed)');
  }
  const tags = [...new Map(metadata.tags.map(tag => [normalizeTag(tag), tag.trim()])).values()];
  return {
    title: metadata.title.trim(),
    status: metadata.status.trim(),
    tags,
    git: httpsUrl(metadata.git || repositoryUrl, 'git'),
    description: metadata.description.trim()
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/`([^`]+)`/g, '$1'),
    ...(metadata.updated ? { updated: metadata.updated } : {}),
  };
}

export function validateConfig(config) {
  if (!config || !Array.isArray(config.projects)) throw new Error('config/projects.json needs a projects array');
  if (config.projects.length > 100) throw new Error('This constellation supports up to 100 projects');
  const ids = new Set();
  const repos = new Set();
  const projects = config.projects.map(entry => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(entry.repo || '') || entry.repo.split('/').some(part => /^\.+$/.test(part))) {
      throw new Error('Each repo must have the form owner/repository');
    }
    const id = entry.id || entry.repo.toLowerCase().replace(/[_.]+/g, '-').replace('/', '--');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('Project id must use lowercase letters, digits, and hyphens');
    if (ids.has(id) || repos.has(entry.repo.toLowerCase())) throw new Error(`Duplicate project: ${id}`);
    ids.add(id);
    repos.add(entry.repo.toLowerCase());
    const markdown = entry.markdown || `${entry.repo.split('/')[1]}.md`;
    if (typeof markdown !== 'string' || !/\.md$/i.test(markdown) || markdown.includes('\\') || markdown.split('/').some(part => !part || part === '..' || part === '.')) {
      throw new Error(`Invalid Markdown path for ${id}`);
    }
    if (entry.ref !== undefined && (typeof entry.ref !== 'string' || !entry.ref.trim())) throw new Error(`Invalid ref for ${id}`);
    if (entry.allowSnapshotFallback !== undefined && typeof entry.allowSnapshotFallback !== 'boolean') throw new Error(`Invalid snapshot option for ${id}`);
    return { id, repo: entry.repo, markdown, allowSnapshotFallback: entry.allowSnapshotFallback === true, ...(entry.ref ? { ref: entry.ref } : {}) };
  });
  const ignoredTags = config.ignoredTags ?? ['project'];
  if (!Array.isArray(ignoredTags) || ignoredTags.some(tag => typeof tag !== 'string' || !tag.trim())) throw new Error('ignoredTags must be a list of tag names');
  return { projects, ignoredTags: [...new Set(ignoredTags.map(normalizeTag))] };
}
