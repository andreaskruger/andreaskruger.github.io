import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseProjectMarkdown, validateConfig, httpsUrl } from './project-metadata.mjs';
import { parseProjectContent } from './project-content.mjs';
import { importProjectMedia } from './project-media.mjs';
import { validateSnapshot } from '../assets/js/project-data.js';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function collectProjects(input, { fetchImpl = fetch, token = process.env.PROJECTS_READ_TOKEN || process.env.GITHUB_TOKEN, now = new Date(), snapshots = {}, warn = console.warn, storeMedia } = {}) {
  const config = validateConfig(input);
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'project-space-sync' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const budget = { bytes: 0 };
  async function get(path, accept = headers.Accept) {
    const response = await fetchImpl(`https://api.github.com/repos/${path}`, { headers: { ...headers, Accept: accept }, signal: AbortSignal.timeout(20_000), redirect: 'error' });
    if (!response.ok) {
      const guidance = {
        401: 'Check that PROJECTS_READ_TOKEN is valid and has not expired or been revoked.',
        403: 'Check PROJECTS_READ_TOKEN repository access, Contents read permission, any required organization approval, and GitHub API limits.',
        404: 'The repository, Markdown path, or ref was not found or is inaccessible. Check PROJECTS_READ_TOKEN access to this repository and its Contents read permission.',
        429: 'GitHub API rate limit reached. Retry the refresh after the rate limit resets.',
      }[response.status] || 'Check the GitHub service status and retry the refresh.';
      const error = new Error(`GitHub returned ${response.status} for ${path}. ${guidance}`);
      error.status = response.status;
      throw error;
    }
    const text = await response.text();
    if (text.length > 1_500_000) throw new Error(`Project metadata is too large: ${path}`);
    if (accept === 'application/vnd.github.sha') return text.trim();
    return JSON.parse(text);
  }
  const projects = [];
  function localSnapshot(entry, error) {
    const snapshot = snapshots[entry.id];
    if (!entry.allowSnapshotFallback || !snapshot || ![404, 409].includes(error.status)) throw error;
    const markdown = `---\n${['title', 'status', 'git', 'description', 'updated'].filter(key => snapshot[key] !== undefined).map(key => `${key}: ${JSON.stringify(snapshot[key])}`).join('\n')}\ntags: ${JSON.stringify(snapshot.tags)}\n---\n`;
    const metadata = parseProjectMarkdown(markdown, `https://github.com/${entry.repo}`);
    warn(`Using the local snapshot for ${entry.repo}; its repository or ${entry.markdown} is not available yet.`);
    return { id: entry.id, ...metadata, source: null, sourceStatus: 'snapshot' };
  }
  // Sequential requests keep small portfolios comfortably within API limits.
  for (const entry of config.projects) {
    let content;
    let repository;
    try { repository = await get(entry.repo); }
    catch (error) {
      // An authenticated repository 404 can mean the token lacks repository access.
      if (token) throw error;
      projects.push(localSnapshot(entry, error));
      continue;
    }
    if (typeof repository.private !== 'boolean') throw new Error(`Could not determine repository visibility for ${entry.repo}`);
    if (repository.private && !token) throw new Error(`Private repository ${entry.repo} requires PROJECTS_READ_TOKEN with Contents read access.`);
    const ref = entry.ref || repository.default_branch;
    if (!ref) throw new Error(`No default branch found for ${entry.repo}`);
    try {
      content = await get(`${entry.repo}/contents/${entry.markdown.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`);
    } catch (error) {
      if (token && error.status === 404 && entry.allowSnapshotFallback && snapshots[entry.id]) {
        // Verify read access before treating an authenticated file 404 as unpublished notes.
        try {
          const listing = await get(`${entry.repo}/contents?ref=${encodeURIComponent(ref)}`);
          if (!Array.isArray(listing)) throw new Error(`Could not verify Contents read access for ${entry.repo}`);
        } catch (accessError) {
          if (accessError.status !== 409) throw accessError; // An accessible empty repository may use its snapshot.
        }
      }
      projects.push(localSnapshot(entry, error));
      continue;
    }
    if (content.type !== 'file' || content.encoding !== 'base64' || typeof content.content !== 'string') {
      throw new Error(`Expected a small Markdown file at ${entry.repo}/${entry.markdown}`);
    }
    let markdown = Buffer.from(content.content, 'base64').toString('utf8');
    let metadata;
    let article;
    let revision;
    try {
      article = parseProjectContent(markdown, { ...entry, ref });
      if (article) {
        // Pin both the notes and referenced assets to one commit, even if the
        // branch changes during a refresh. Legacy summary imports stay unchanged.
        revision = await get(`${entry.repo}/commits/${encodeURIComponent(ref)}`, 'application/vnd.github.sha');
        if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Could not resolve the project content commit');
        content = await get(`${entry.repo}/contents/${entry.markdown.split('/').map(encodeURIComponent).join('/')}?ref=${revision}`);
        if (content.type !== 'file' || content.encoding !== 'base64' || typeof content.content !== 'string') throw new Error('Expected a small Markdown file at the selected commit');
        markdown = Buffer.from(content.content, 'base64').toString('utf8');
        article = parseProjectContent(markdown, { ...entry, ref: revision });
        if (article) await importProjectMedia(article, { ...entry, ref: revision }, { get, fetchImpl, headers, storeMedia, budget });
      }
      metadata = parseProjectMarkdown(markdown, `https://github.com/${entry.repo}`);
    }
    catch (error) { throw new Error(`${entry.repo}/${entry.markdown}: ${error.message}`); }
    projects.push({ id: entry.id, ...metadata, source: httpsUrl(content.html_url, 'source'), sourceSha: content.sha, sourceStatus: 'repository', ...(article ? { content: article, sourceRevision: revision } : {}) });
  }
  return validateSnapshot({ schemaVersion: 1, generatedAt: now.toISOString(), ignoredTags: config.ignoredTags, projects });
}

export async function syncProjects() {
  const config = JSON.parse(await readFile(resolve(root, 'config/projects.json'), 'utf8'));
  const snapshots = JSON.parse(await readFile(resolve(root, 'config/snapshots.json'), 'utf8'));
  const assets = new Map();
  const result = await collectProjects(config, { snapshots, storeMedia: (path, bytes) => assets.set(path, bytes) });
  const output = resolve(root, 'data/projects.json');
  await mkdir(dirname(output), { recursive: true });
  // Leave the previous snapshot intact if any source fails validation or fetching.
  for (const [path, bytes] of assets) {
    const destination = resolve(root, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
  }
  await writeFile(`${output}.tmp`, `${JSON.stringify(result, null, 2)}\n`);
  await rename(`${output}.tmp`, output);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncProjects().then(result => console.log(`Updated ${result.projects.length} projects.`)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
