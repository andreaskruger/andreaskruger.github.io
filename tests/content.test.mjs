import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp, mkdir, writeFile, rm, cp, stat, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseProjectContent, repositoryPath } from '../scripts/project-content.mjs';
import { parseProjectMarkdown } from '../scripts/project-metadata.mjs';
import { collectProjects } from '../scripts/sync-projects.mjs';
import { validateMediaBytes, mediaLimits, importProjectMedia } from '../scripts/project-media.mjs';
import { validateContent, validateSnapshot } from '../assets/js/project-data.js';
import { createPreviewServer } from '../scripts/serve.mjs';

const exec = promisify(execFile);
const context = { repo: 'example/machine', markdown: 'docs/Project.md', ref: 'feature/article' };
const commit = 'a'.repeat(40);
const blob = 'b'.repeat(40);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0c0AAAAASUVORK5CYII=', 'base64');
const pngPath = `data/media/${createHash('sha256').update(png).digest('hex')}.png`;
const wrap = text => `<!-- project-space:content v1 -->\n${text}\n<!-- /project-space:content -->`;
const notes = body => `---\ntitle: Machine\nstatus: active\ntags: ["control"]\nfolder: "private-folder"\n---\n\n## Short description\n\nA machine.\n\n${wrap(body)}\n\n## Private notes\nDo not publish this text.\n`;
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
const file = (text, ref = 'main') => ({ type: 'file', encoding: 'base64', content: Buffer.from(text).toString('base64'), html_url: `https://github.com/example/machine/blob/${ref}/docs/Project.md`, sha: blob });

async function removeScratch(directory) {
  const actual = await realpath(directory);
  if (dirname(actual) !== await realpath(tmpdir()) || !basename(actual).startsWith('project-')) throw new Error('Unexpected temporary test directory');
  await rm(actual, { recursive: true, force: true });
}

function github(markdown, { media = { type: 'file', sha: blob, size: png.length, encoding: 'base64', content: png.toString('base64') }, raw = png, afterPin = markdown, onCall = () => {} } = {}) {
  return async (url, options) => {
    onCall(url, options);
    assert.equal(new URL(url).origin, 'https://api.github.com');
    assert.equal(options.redirect, 'error');
    if (url.includes('/commits/')) {
      assert.equal(options.headers.Accept, 'application/vnd.github.sha');
      return new Response(commit);
    }
    if (url.includes('/git/blobs/')) return new Response(raw);
    if (url.includes('/contents/docs/Project.md')) return json(file(url.endsWith(commit) ? afterPin : markdown, url.endsWith(commit) ? commit : 'main'));
    if (url.includes('/contents/')) {
      assert.equal(options.headers.Accept, 'application/vnd.github.object+json');
      assert.ok(url.endsWith(commit), 'media is read at the same commit');
      return typeof media === 'number' ? json({}, media) : json(media);
    }
    return json({ private: true, default_branch: 'main' });
  };
}
const config = { projects: [{ ...context, id: 'machine' }] };
const collect = (markdown, options = {}) => collectProjects(config, { token: 'test-private-token', fetchImpl: github(markdown), storeMedia: () => {}, ...options });

test('publication is opt-in and excludes notes before and after the content block', () => {
  assert.equal(parseProjectContent('## Private notes\nDo not publish.', context), undefined);
  const parsed = parseProjectContent(notes('## Overview\n\nPublic text.'), context);
  assert.equal(parsed.blocks.length, 2);
  assert.equal(JSON.stringify(parsed).includes('Do not publish'), false);
  assert.equal(JSON.stringify(parsed).includes('private-folder'), false);
  assert.equal(parseProjectMarkdown(notes('Public text without an initial heading.'), 'https://github.com/example/machine').description, 'A machine.');
});

test('marker examples inside code are inert and invalid boundaries fail closed', () => {
  assert.equal(parseProjectContent('```markdown\n' + wrap('Example only') + '\n```', context), undefined);
  assert.equal(parseProjectContent('````markdown\n```python\n' + wrap('Still an example') + '\n````', context), undefined);
  for (const invalid of [wrap('Hello') + '\n' + wrap('Again'), '<!-- /project-space:content -->', '<!-- project-space:content v1 -->\nMissing end', wrap('Hello').replace('v1', 'v2')]) {
    assert.throws(() => parseProjectContent(invalid, context), /marker|version|block/i);
  }
});

test('parses headings, inline text, links, lists, quotes, code, tables, and dividers', () => {
  const content = parseProjectContent(wrap('## Overview\n\nUse **bold**, *emphasis* and `code`.\n\n[Docs](design.md)\n\n- One\n- Two\n\n1. First\n2. Next\n\n> Observation\n\n```js\nconst x = "<script>";\n```\n\n| Part | Role |\n| --- | --- |\n| Motor | **Actuation** |\n\n---\n\n## Overview\n\n[Jump](#overview)'), context);
  assert.deepEqual(content.blocks.map(block => block.type), ['heading', 'paragraph', 'paragraph', 'list', 'list', 'quote', 'code', 'table', 'rule', 'heading', 'paragraph']);
  assert.equal(content.blocks[0].id, 'section-overview');
  assert.equal(content.blocks[9].id, 'section-overview-2');
  assert.equal(content.blocks[10].children[0].href, '#section-overview');
  assert.equal(content.blocks[2].children[0].href, 'https://github.com/example/machine/blob/feature%2Farticle/docs/design.md');
  assert.equal(content.blocks[7].rows[0][1][0].type, 'strong');
  assert.equal(validateContent(content), content);
});

test('the published template parses and contains a summary, image, video, and table', async () => {
  const source = await readFile(new URL('../docs/project-template/README.md', import.meta.url), 'utf8');
  const content = parseProjectContent(source, { ...context, markdown: 'page_resources/README.md' });
  assert.ok(parseProjectMarkdown(source, 'https://github.com/example/machine').description);
  for (const type of ['heading', 'image', 'video', 'table', 'list', 'code']) assert.ok(content.blocks.some(block => block.type === type));
  assert.equal(JSON.stringify(content).includes('Working notes'), false);
});

test('resolves repository, root-relative, encoded and spaced media paths', () => {
  assert.equal(repositoryPath('../media/front%20view.png', 'docs/Project.md'), 'media/front view.png');
  assert.equal(repositoryPath('/media/front.png', 'docs/Project.md'), 'media/front.png');
  assert.equal(repositoryPath('./media/front.png', 'docs/Project.md'), 'docs/media/front.png');
  const content = parseProjectContent(wrap('![Front](<../media/front view.png> "Prototype")\n\n[Demo](</media/demo clip.mp4> "In motion")'), context);
  assert.deepEqual(content.blocks[0].src, { repositoryPath: 'media/front view.png' });
  assert.deepEqual(content.blocks[1].src, { repositoryPath: 'media/demo clip.mp4' });
  assert.equal(content.blocks[0].caption, 'Prototype');
});

test('rejects filesystem escapes, unsafe URLs, unsupported media and missing labels', () => {
  for (const path of ['../../outside.png', '/../../outside.png', '%2e%2e/%2e%2e/outside.png', '%252e%252e/file.png', '//server/file.png', 'C:/private.png', 'media\\image.png', 'media/image.png?token=secret']) {
    assert.throws(() => parseProjectContent(wrap(`![Image](${path})`), context));
  }
  for (const target of ['javascript:alert', 'data:image/png;base64,aaaa', 'http://example.com/image.png', 'https://user:pass@example.com/image.png']) {
    assert.throws(() => parseProjectContent(wrap(`[Link](${target})`), context));
  }
  assert.throws(() => parseProjectContent(wrap('![Diagram](media/diagram.svg)'), context), /Images need/);
  assert.throws(() => parseProjectContent(wrap('![](media/image.png)'), context), /descriptive labels/);
  assert.throws(() => parseProjectContent(wrap('[](media/demo.mp4)'), context), /descriptive labels/);
});

test('text containing HTML remains text, while external media never becomes a local file request', async () => {
  const markdown = notes('## Overview\n\n<script>alert(1)</script>\n\n![Photo](https://images.example.com/photo.png)\n\n[Demo](https://media.example.com/demo.mp4)');
  const calls = [];
  const result = await collect(markdown, { fetchImpl: github(markdown, { onCall: url => calls.push(url) }), storeMedia: () => assert.fail('External media must not be copied') });
  assert.equal(result.projects[0].content.blocks[1].children[0].text, '<script>alert(1)</script>');
  assert.equal(calls.length, 4);
  assert.equal(result.projects[0].content.blocks[2].src, 'https://images.example.com/photo.png');
});

test('private media is pinned, copied once, and exported without credentials or temporary URLs', async () => {
  const markdown = notes('## Design\n\n![Front](../media/front.png)\n\n![Again](../media/front.png)');
  const calls = [], saved = [];
  const result = await collect(markdown, {
    fetchImpl: github(markdown, { onCall: (url, options) => { calls.push(url); assert.equal(options.headers.Authorization, 'Bearer test-private-token'); } }),
    storeMedia: (path, bytes) => saved.push({ path, bytes }),
  });
  assert.equal(calls.length, 5);
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], { path: pngPath, bytes: png });
  assert.equal(result.projects[0].sourceRevision, commit);
  assert.ok(result.projects[0].source.includes(commit));
  assert.equal(result.projects[0].content.blocks[1].src, pngPath);
  assert.equal(result.projects[0].content.blocks[2].src, pngPath);
  for (const excluded of ['test-private-token', 'Do not publish', 'private-folder', 'download_url']) assert.equal(JSON.stringify(result).includes(excluded), false);
});

test('re-reads final text at the pinned revision and uses raw Git blobs for larger media', async () => {
  const initial = notes('## Old title');
  const final = notes('## New title\n\n![Front](../media/front.png)');
  const calls = [];
  const result = await collect(initial, { fetchImpl: github(initial, { afterPin: final, media: { type: 'file', sha: blob, size: png.length, encoding: 'none', content: '', download_url: 'https://untrusted.example/?token=do-not-use' }, onCall: (url, options) => { calls.push(url); if (url.includes('/git/blobs/')) assert.equal(options.headers.Accept, 'application/vnd.github.raw+json'); } }) });
  assert.equal(result.projects[0].content.blocks[0].text, 'New title');
  assert.ok(calls.some(url => url.endsWith(`/git/blobs/${blob}`)));
  assert.ok(calls.every(url => !url.includes('untrusted')));
});

test('missing, oversized, truncated and mislabeled media fail the refresh', async () => {
  const markdown = notes('![Front](../media/front.png)');
  await assert.rejects(collect(markdown, { fetchImpl: github(markdown, { media: 404 }) }), /404/);
  await assert.rejects(collect(markdown, { fetchImpl: github(markdown, { media: { type: 'file', sha: blob, size: mediaLimits.image + 1 } }) }), /8 MiB/);
  await assert.rejects(collect(markdown, { fetchImpl: github(markdown, { media: { type: 'file', sha: blob, size: png.length + 1, encoding: 'none' } }) }), /Incomplete/);
  const html = Buffer.from('<script>alert(1)</script>');
  await assert.rejects(collect(markdown, { fetchImpl: github(markdown, { media: { type: 'file', sha: blob, size: html.length, encoding: 'base64', content: html.toString('base64') } }) }), /does not match/);
  assert.throws(() => validateMediaBytes(Buffer.from('version https://git-lfs.github.com/spec/v1\noid sha256:abc'), 'mp4'), /Git LFS/);
});

test('content size limits and malformed tables or headings fail with useful errors', () => {
  assert.throws(() => parseProjectContent(wrap('# Duplicate title'), context), /level 2 to 4/);
  assert.throws(() => parseProjectContent(wrap('a'.repeat(100_001)), context), /100,000/);
  assert.throws(() => parseProjectContent(wrap(Array(201).fill('Text').join('\n\n')), context), /200 blocks/);
  assert.throws(() => parseProjectContent(wrap(Array(31).fill('![Image](photo.png)').join('\n\n')), context), /30 media/);
  assert.throws(() => parseProjectContent(wrap('| A | B |\n| --- | --- |\n| A | B | C |'), context), /same number/);
  assert.throws(() => parseProjectContent(wrap('```js\nUnclosed'), context), /closing marker|fence/);
});

test('download budget is enforced before another file is read and oversized streams are stopped', async () => {
  const content = parseProjectContent(wrap('![Front](../media/front.png)'), context);
  await assert.rejects(importProjectMedia(content, context, {
    get: async () => ({ type: 'file', sha: blob, size: png.length }),
    fetchImpl: () => assert.fail('Over-budget media must not be downloaded'),
    storeMedia: () => assert.fail('Over-budget media must not be stored'),
    headers: {}, budget: { bytes: mediaLimits.total },
  }), /100 MiB/);
  const markdown = notes('![Front](../media/front.png)');
  await assert.rejects(collect(markdown, { fetchImpl: github(markdown, {
    media: { type: 'file', sha: blob, size: png.length, encoding: 'none' },
    raw: Buffer.alloc(mediaLimits.image + 1),
  }) }), /size limit/);
});

test('snapshot validation rejects unsafe generated content while retaining legacy snapshots', async () => {
  const original = JSON.parse(await readFile(new URL('../data/projects.json', import.meta.url), 'utf8'));
  assert.equal(validateSnapshot(original), original);
  for (const block of [
    { type: 'paragraph', children: [{ type: 'link', text: 'X', href: 'javascript:alert(1)' }] },
    { type: 'image', text: 'X', caption: '', src: 'data/media/../../secret.png' },
    { type: 'image', text: 'X', caption: '', src: 'https://user:password@example.com/x.png' },
    { type: 'script', text: 'alert(1)' },
  ]) assert.throws(() => validateContent({ version: 1, blocks: [block] }), /Invalid/);
});

test('preview serves media types and byte ranges for video seeking', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'project-media-server-'));
  const server = createPreviewServer(directory);
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await removeScratch(directory); });
  await writeFile(join(directory, 'clip.mp4'), Buffer.from('0123456789'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/clip.mp4`;
  const partial = await fetch(url, { headers: { Range: 'bytes=2-5' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-type'), 'video/mp4');
  assert.equal(partial.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await partial.text(), '2345');
  assert.equal(await (await fetch(url, { headers: { Range: 'bytes=-3' } })).text(), '789');
  assert.equal((await fetch(url, { headers: { Range: 'bytes=50-' } })).status, 416);
  const head = await fetch(url, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '10');
  assert.equal(await head.text(), '');
});

test('offline build includes only referenced media and preserves output on missing or corrupt media', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'project-content-build-'));
  t.after(() => removeScratch(directory));
  const root = fileURLToPath(new URL('../', import.meta.url));
  for (const item of ['scripts', 'assets', 'config', 'about', 'projects', 'learn-control', 'index.html', 'package.json']) await cp(join(root, item), join(directory, item), { recursive: true });
  const snapshot = await collect(notes('![Front](../media/front.png)'));
  await mkdir(join(directory, 'data/media'), { recursive: true });
  await writeFile(join(directory, 'data/projects.json'), JSON.stringify(snapshot));
  await writeFile(join(directory, pngPath), png);
  await writeFile(join(directory, 'data/media/unreferenced.png'), png);
  await exec(process.execPath, ['scripts/build.mjs', '--offline'], { cwd: directory });
  assert.deepEqual(await readFile(join(directory, 'dist', pngPath)), png);
  assert.match(await readFile(join(directory, 'dist/learn-control/index.html'), 'utf8'), /Back into space/);
  assert.match(await readFile(join(directory, 'dist/assets/js/control/simulation.js'), 'utf8'), /stepSimulation/);
  await assert.rejects(stat(join(directory, 'dist/data/media/unreferenced.png')), { code: 'ENOENT' });
  await writeFile(join(directory, pngPath), 'corrupt');
  await assert.rejects(exec(process.execPath, ['scripts/build.mjs', '--offline'], { cwd: directory }), /corrupt/);
  assert.deepEqual(await readFile(join(directory, 'dist', pngPath)), png);
  await rm(join(directory, pngPath));
  await assert.rejects(exec(process.execPath, ['scripts/build.mjs', '--offline'], { cwd: directory }), /ENOENT/);
  assert.deepEqual(await readFile(join(directory, 'dist', pngPath)), png);
});

test('local author check accepts valid media and reports missing paths without writing source files', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'project-author-check-'));
  t.after(() => removeScratch(directory));
  await mkdir(join(directory, 'media'));
  await writeFile(join(directory, 'media/front.png'), png);
  const markdown = notes('![Front](media/front.png)');
  await writeFile(join(directory, 'Project.md'), markdown);
  const script = fileURLToPath(new URL('../scripts/check-project.mjs', import.meta.url));
  const result = await exec(process.execPath, [script, directory, 'Project.md']);
  assert.match(result.stdout, /1 public content blocks, 1 repository media files/);
  assert.equal(await readFile(join(directory, 'Project.md'), 'utf8'), markdown);
  await rm(join(directory, 'media/front.png'));
  await assert.rejects(exec(process.execPath, [script, directory, 'Project.md']), /ENOENT/);
});
