import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { parseProjectMarkdown, validateConfig } from './project-metadata.mjs';
import { parseProjectContent } from './project-content.mjs';
import { mediaLimits, validateMediaBytes } from './project-media.mjs';

async function check() {
  const [directory, markdown, repo = 'example/project'] = process.argv.slice(2);
  if (!directory || !markdown) throw new Error('Usage: npm run check:project -- <repository-directory> <Markdown-path> [owner/repository]');
  const entry = validateConfig({ projects: [{ repo, markdown }] }).projects[0];
  const root = await realpath(directory);
  async function localFile(path) {
    const file = await realpath(resolve(root, path));
    if (!file.startsWith(root + sep)) throw new Error('Referenced files must stay inside the repository');
    return file;
  }
  const source = await readFile(await localFile(entry.markdown), 'utf8');
  parseProjectMarkdown(source, `https://github.com/${repo}`);
  const content = parseProjectContent(source, { ...entry, ref: 'main' });
  const media = new Set();
  let total = 0;
  for (const block of content?.blocks || []) {
    if (!['image', 'video'].includes(block.type) || typeof block.src === 'string' || media.has(block.src.repositoryPath)) continue;
    const path = block.src.repositoryPath;
    const file = await localFile(path);
    const info = await stat(file);
    if (!info.isFile() || info.size > mediaLimits[block.type]) throw new Error(`Missing or oversized media: ${path}`);
    total += info.size;
    if (total > mediaLimits.total) throw new Error('Referenced media exceeds 100 MiB');
    validateMediaBytes(await readFile(file), path.split('.').pop().toLowerCase());
    media.add(path);
  }
  console.log(`Valid ${entry.markdown}: ${content?.blocks.length || 0} public content blocks, ${media.size} repository media files. External URLs and video codecs were not checked.`);
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
