import { cp, mkdir, readFile, lstat, realpath, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { syncProjects } from './sync-projects.mjs';
import { validateConfig } from './project-metadata.mjs';
import { validateSnapshot, referencedMedia } from '../assets/js/project-data.js';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const output = resolve(root, 'dist');
validateConfig(JSON.parse(await readFile(resolve(root, 'config/projects.json'), 'utf8')));
if (!process.argv.includes('--offline')) await syncProjects();
const data = validateSnapshot(JSON.parse(await readFile(resolve(root, 'data/projects.json'), 'utf8')));
const media = referencedMedia(data);
// Validate the saved media before clearing an existing successful build.
for (const path of media) {
  const file = resolve(root, path);
  if ((await lstat(file)).isSymbolicLink() || await realpath(file) !== file) throw new Error(`Unsafe media path: ${path}`);
  const digest = createHash('sha256').update(await readFile(file)).digest('hex');
  if (!path.includes(`/${digest}.`)) throw new Error(`Saved media is corrupt: ${path}`);
}
// Only clear this repository's generated dist directory, never a linked directory.
const existing = await lstat(output).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (existing) {
  if (existing.isSymbolicLink() || dirname(await realpath(output)) !== root) throw new Error('Unsafe build output directory');
  await rm(output, { recursive: true });
}
await mkdir(output);
for (const item of ['index.html', 'about', 'projects', 'learn-control', 'assets']) {
  await cp(resolve(root, item), resolve(output, item), { recursive: true });
}
await mkdir(resolve(output, 'data'));
await cp(resolve(root, 'data/projects.json'), resolve(output, 'data/projects.json'));
// Old cached files must not stay public after their references are removed.
for (const path of media) {
  await mkdir(dirname(resolve(output, path)), { recursive: true });
  await cp(resolve(root, path), resolve(output, path));
}
await writeFile(resolve(output, '.nojekyll'), '');
console.log(`Built dist with ${data.projects.length} projects.`);
