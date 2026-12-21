import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProjectMarkdown, validateConfig } from '../scripts/project-metadata.mjs';
import { collectProjects } from '../scripts/sync-projects.mjs';
import { connectProjects, layoutProjects } from '../assets/js/graph.js';

const markdown = String.raw`---
title: Example machine
status: active
tags:
  - project
  - Control
  - " control "
folder: "C:\work\machine"
git:
updated: 2026-10-08
---

# Project

## Short description
**A machine** with an adjustable controller.

## Private notes
This section must not be published.
`;
const repository = 'https://github.com/example/machine';
const source = { repo: 'example/machine', markdown: 'Machine.md', id: 'machine' };

test('reads existing project notes, deduplicates tags, and excludes local-only fields and other sections', () => {
  const result = parseProjectMarkdown(markdown.replaceAll('\n', '\r\n'), repository);
  assert.equal(result.title, 'Example machine');
  assert.equal(result.git, repository);
  assert.deepEqual(result.tags, ['project', 'control']);
  assert.equal(result.description, 'A machine with an adjustable controller.');
  assert.equal('folder' in result, false);
  assert.equal(JSON.stringify(result).includes('Private notes'), false);
});

test('supports quoted values, JSON tag arrays, and folded descriptions', () => {
  const result = parseProjectMarkdown('---\ntitle: "A: B"\nstatus: \'in progress\'\ntags: ["Robotics", "C++"]\ndescription: >\n  A controller\n  and a sensor.\n---\n', repository);
  assert.equal(result.description, 'A controller and a sensor.');
  assert.equal(result.title, 'A: B');
  assert.deepEqual(result.tags, ['Robotics', 'C++']);
});

test('rejects missing required content, duplicate metadata, malformed lists, and unsafe links', () => {
  assert.throws(() => parseProjectMarkdown(markdown.replace('status: active', ''), repository), /status/);
  assert.throws(() => parseProjectMarkdown(markdown.replace('status: active', 'status: active\nstatus: done'), repository), /Duplicate/);
  assert.throws(() => parseProjectMarkdown(markdown.replace('git:', 'git: javascript:alert(1)'), repository), /HTTPS/);
  assert.throws(() => parseProjectMarkdown('---\ntitle: A\nstatus: active\ntags: [1]\ndescription: Test\n---', repository), /tags/);
  assert.throws(() => parseProjectMarkdown('# No metadata', repository), /front matter/);
});

test('validates repository identity, stable ids, refs, and safe Markdown paths', () => {
  assert.equal(validateConfig({ projects: [{ repo: 'example/Machine' }] }).projects[0].markdown, 'Machine.md');
  assert.throws(() => validateConfig({ projects: [source, source] }), /Duplicate/);
  assert.throws(() => validateConfig({ projects: [{ ...source, markdown: '../secret.md' }] }), /path/);
  assert.throws(() => validateConfig({ projects: [{ ...source, repo: 'https://github.com/example/machine' }] }), /owner/);
  assert.throws(() => validateConfig({ projects: [{ ...source, ref: '' }] }), /ref/);
});

function response(data, status = 200) { return { ok: status < 400, status, text: async () => JSON.stringify(data) }; }
function content(body = markdown) { return { type: 'file', encoding: 'base64', content: Buffer.from(body).toString('base64'), html_url: `${repository}/blob/main/Machine.md`, sha: 'abc123' }; }
function api(fileResponse = response(content()), isPrivate = false) {
  return async url => url.includes('/contents/') ? fileResponse : response({ private: isPrivate, default_branch: 'main' });
}

test('fetches default-branch metadata and produces only safe public data', async () => {
  const result = await collectProjects({ projects: [source] }, { token: null, fetchImpl: api() });
  assert.equal(result.projects[0].sourceSha, 'abc123');
  assert.equal(result.projects[0].sourceStatus, 'repository');
  assert.equal(result.projects[0].description.includes('Private'), false);
  assert.equal(JSON.stringify(result).includes('folder'), false);
});

test('supports refs with slashes without changing request paths', async () => {
  const urls = [];
  await collectProjects({ projects: [{ ...source, ref: 'release/docs' }] }, { token: null, fetchImpl: async url => { urls.push(url); return api()(url); } });
  assert.match(urls[1], /ref=release%2Fdocs$/);
});

test('requires authentication for private sources and stops on unavailable or invalid metadata', async () => {
  await assert.rejects(collectProjects({ projects: [source] }, { token: null, fetchImpl: api(response(content()), true) }), /requires PROJECTS_READ_TOKEN/);
  await assert.rejects(collectProjects({ projects: [source] }, { token: null, fetchImpl: api(response({}, 404)) }), /404/);
  await assert.rejects(collectProjects({ projects: [source] }, { token: null, fetchImpl: api(response(content('# Invalid'))) }), /front matter/);
});

test('uses an explicitly permitted local snapshot only while remote notes are missing', async () => {
  const config = { projects: [{ ...source, allowSnapshotFallback: true }] };
  const options = { token: null, fetchImpl: api(response({}, 404)), snapshots: { machine: parseProjectMarkdown(markdown, repository) }, warn: () => {} };
  const result = await collectProjects(config, options);
  assert.equal(result.projects[0].sourceStatus, 'snapshot');
  assert.equal(result.projects[0].source, null);
  const unavailable = await collectProjects(config, { ...options, fetchImpl: async () => response({}, 404) });
  assert.equal(unavailable.projects[0].sourceStatus, 'snapshot');
  await assert.rejects(collectProjects(config, { ...options, fetchImpl: api(response(content()), true) }), /requires PROJECTS_READ_TOKEN/);
  const live = await collectProjects(config, { ...options, fetchImpl: api() });
  assert.equal(live.projects[0].sourceStatus, 'repository');
  await assert.rejects(collectProjects(config, { ...options, fetchImpl: api(response({}, 429)) }), /429/);
  await assert.rejects(collectProjects(config, { ...options, fetchImpl: api(response(content('# Broken'))) }), /front matter/);
});

test('a later source edit changes the next snapshot', async () => {
  const first = await collectProjects({ projects: [source] }, { token: null, fetchImpl: api() });
  const second = await collectProjects({ projects: [source] }, { token: null, fetchImpl: api(response(content(markdown.replace('Example machine', 'Updated machine')))) });
  assert.notEqual(first.projects[0].title, second.projects[0].title);
});

test('reads configured private repositories with authentication without exporting credentials or other sections', async () => {
  const token = 'test-project-read-credential';
  const urls = [];
  const result = await collectProjects({ projects: [source] }, {
    token,
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.redirect, 'error');
      assert.equal(new URL(url).origin, 'https://api.github.com');
      urls.push(url);
      return api(response(content()), true)(url);
    },
  });
  assert.deepEqual(urls, [
    'https://api.github.com/repos/example/machine',
    'https://api.github.com/repos/example/machine/contents/Machine.md?ref=main',
  ]);
  assert.equal(result.projects[0].sourceStatus, 'repository');
  assert.equal(result.projects[0].title, 'Example machine');
  assert.equal(result.projects[0].git, repository);
  assert.equal(JSON.stringify(result).includes(token), false);
  assert.equal(JSON.stringify(result).includes('Private notes'), false);
  assert.equal(JSON.stringify(result).includes('folder'), false);
});

test('prefers PROJECTS_READ_TOKEN and preserves optional GITHUB_TOKEN and anonymous local reads', async () => {
  const savedProjects = process.env.PROJECTS_READ_TOKEN;
  const savedGithub = process.env.GITHUB_TOKEN;
  try {
    process.env.PROJECTS_READ_TOKEN = 'test-selected-projects-token';
    process.env.GITHUB_TOKEN = 'test-legacy-token';
    async function check(expected) {
      await collectProjects({ projects: [source] }, {
        fetchImpl: async (url, options) => {
          assert.equal(options.headers.Authorization, expected);
          return api()(url);
        },
      });
    }
    await check('Bearer test-selected-projects-token');
    delete process.env.PROJECTS_READ_TOKEN;
    await check('Bearer test-legacy-token');
    delete process.env.GITHUB_TOKEN;
    await check(undefined);
  } finally {
    if (savedProjects === undefined) delete process.env.PROJECTS_READ_TOKEN; else process.env.PROJECTS_READ_TOKEN = savedProjects;
    if (savedGithub === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = savedGithub;
  }
});

test('authenticated repository access failures never silently use snapshots or log credentials', async () => {
  const token = 'test-project-read-credential';
  for (const status of [401, 403, 404, 429]) {
    await assert.rejects(collectProjects({ projects: [{ ...source, allowSnapshotFallback: true }] }, {
      token,
      snapshots: { machine: parseProjectMarkdown(markdown, repository) },
      fetchImpl: async () => response({}, status),
      warn: () => assert.fail('Access failure must not use a snapshot'),
    }), error => {
      assert.equal(error.status, status);
      assert.equal(error.message.includes(token), false);
      assert.match(error.message, status === 429 ? /rate limit/i : /PROJECTS_READ_TOKEN/);
      return true;
    });
  }
});

test('checks Contents read access before using a snapshot for a missing private Markdown file', async () => {
  const config = { projects: [{ ...source, allowSnapshotFallback: true }] };
  for (const rootStatus of [200, 409, 401, 403, 404, 429]) {
    const calls = [];
    const task = collectProjects(config, {
      token: 'test-project-read-credential',
      snapshots: { machine: parseProjectMarkdown(markdown, repository) },
      warn: () => {},
      fetchImpl: async url => {
        calls.push(url);
        if (url.includes('/contents/')) return response({}, 404);
        if (url.includes('/contents?')) return response([], rootStatus);
        return response({ private: true, default_branch: 'main' });
      },
    });
    if ([200, 409].includes(rootStatus)) assert.equal((await task).projects[0].sourceStatus, 'snapshot');
    else await assert.rejects(task, error => error.status === rootStatus);
    assert.equal(calls.length, 3);
    assert.equal(calls[2], 'https://api.github.com/repos/example/machine/contents?ref=main');
  }
});

test('an accessible empty private repository can use an explicitly configured snapshot', async () => {
  const result = await collectProjects({ projects: [{ ...source, allowSnapshotFallback: true }] }, {
    token: 'test-project-read-credential',
    fetchImpl: api(response({}, 409), true),
    snapshots: { machine: parseProjectMarkdown(markdown, repository) },
    warn: () => {},
  });
  assert.equal(result.projects[0].sourceStatus, 'snapshot');
});

test('connections use normalized shared tags, excluding configured generic tags', () => {
  const projects = [
    { id: 'a', tags: ['project', 'Control', 'control'] },
    { id: 'b', tags: ['Project', ' control ', 'vision'] },
    { id: 'c', tags: ['project', 'design'] },
  ];
  assert.deepEqual(connectProjects(projects, ['project']), [{ source: 'a', target: 'b', tags: ['control'] }]);
  assert.equal(connectProjects(projects, []).length, 3);
});

test('empty, isolated, and larger constellations have finite, deterministic layouts', () => {
  assert.deepEqual(layoutProjects([], []), []);
  for (const count of [1, 2, 30, 100]) {
    const projects = Array.from({ length: count }, (_, i) => ({ id: `p-${i}`, tags: [`t-${i % 5}`] }));
    const edges = connectProjects(projects);
    const nodes = layoutProjects(projects, edges);
    assert.ok(nodes.every(node => Number.isFinite(node.x) && Number.isFinite(node.y)));
    assert.deepEqual(nodes, layoutProjects(projects, edges));
  }
});
