// T9 (A9): build outputs and the deploy workflow (plan v6 T9 and D8). Text assertions only;
// YAML nesting and the needs relation are checked by hand (M4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, OUT, requireOut } from './helpers/site.mjs';

const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'deploy.yml');

// Plan v2-6 4.2: the three new pages are exported as out/<name>/index.html (trailingSlash: true).
for (const f of ['index.html', '404.html', '.nojekyll', 'resume/index.html', 'contact/index.html', 'harbour/index.html']) {
  test(`T9 out/${f} exists`, () => {
    requireOut();
    assert.ok(fs.existsSync(path.join(OUT, f)), `out/${f} missing`);
  });
}

test('T9 (plan v2-6 4.2) next.config.ts sets trailingSlash: true', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(cfg, /\btrailingSlash\s*:\s*true\b/, 'next.config.ts has no "trailingSlash: true"');
});

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A YAML line "key: value" (optionally a list item "- key: value", optional trailing comment).
const kv = (key, value) => new RegExp(`^[ \\t]*(?:-[ \\t]+)?${esc(key)}:[ \\t]*${esc(value)}[ \\t]*(?:#.*)?$`);
const keyOnly = (key) => new RegExp(`^[ \\t]*(?:-[ \\t]+)?${esc(key)}:[ \\t]*(?:#.*)?$`);

function readWorkflow() {
  assert.ok(fs.existsSync(WORKFLOW), '.github/workflows/deploy.yml missing');
  return fs.readFileSync(WORKFLOW, 'utf8').replace(/\r\n?/g, '\n').split('\n');
}
// Lines of a top-level block "key:" up to the next column-0 key.
function topBlock(lines, key) {
  const start = lines.findIndex((l) => new RegExp(`^${esc(key)}:[ \\t]*(?:#.*)?$`).test(l));
  assert.notEqual(start, -1, `top-level "${key}:" not found`);
  let end = start + 1;
  while (end < lines.length && !/^[^\s#]/.test(lines[end])) end++;
  return lines.slice(start + 1, end);
}
// Job blocks inside "jobs:", keyed by job id (job headers are the least-indented keys in the block).
function jobBlocks(lines) {
  const block = topBlock(lines, 'jobs');
  const content = block.filter((l) => l.trim() && !l.trim().startsWith('#'));
  assert.ok(content.length, 'jobs: is empty');
  const indent = Math.min(...content.map((l) => l.match(/^ */)[0].length));
  const jobs = {};
  let cur = null;
  for (const l of block) {
    const m = l.match(/^( *)([\w-]+):[ \t]*(?:#.*)?$/);
    if (m && m[1].length === indent) { cur = m[2]; jobs[cur] = []; continue; }
    if (cur) jobs[cur].push(l);
  }
  return jobs;
}
const indexOf = (lines, re, from = 0) => {
  for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return i;
  return -1;
};
const has = (lines, re) => indexOf(lines, re) !== -1;

test('T9 deploy.yml: name: Deploy to GitHub Pages', () => {
  const lines = readWorkflow();
  assert.ok(lines.some((l) => /^name:[ \t]*Deploy to GitHub Pages[ \t]*(?:#.*)?$/.test(l)), 'top-level name line');
});

test('T9 deploy.yml: on: has push (branches: [main]) and workflow_dispatch', () => {
  const on = topBlock(readWorkflow(), 'on');
  assert.ok(has(on, keyOnly('push')), 'push:');
  assert.ok(has(on, kv('branches', '[main]')), 'branches: [main]');
  assert.ok(has(on, /^[ \t]*workflow_dispatch:[ \t]*(?:\{\})?[ \t]*(?:#.*)?$/), 'workflow_dispatch:');
});

test('T9 deploy.yml: top-level permissions contents: read, pages: write, id-token: write', () => {
  const b = topBlock(readWorkflow(), 'permissions');
  for (const [k, v] of [['contents', 'read'], ['pages', 'write'], ['id-token', 'write']]) assert.ok(has(b, kv(k, v)), `${k}: ${v}`);
});

test('T9 deploy.yml: top-level concurrency group: pages, cancel-in-progress: false', () => {
  const b = topBlock(readWorkflow(), 'concurrency');
  assert.ok(has(b, kv('group', 'pages')), 'group: pages');
  assert.ok(has(b, kv('cancel-in-progress', 'false')), 'cancel-in-progress: false');
});

test('T9 deploy.yml: job build runs-on ubuntu-latest with the D8 steps in order', () => {
  const jobs = jobBlocks(readWorkflow());
  const b = jobs.build;
  assert.ok(b, `job "build" not found (jobs: ${Object.keys(jobs).join(', ')})`);
  assert.ok(has(b, kv('runs-on', 'ubuntu-latest')), 'runs-on: ubuntu-latest');
  const pos = {};
  const seq = [
    ['checkout', kv('uses', 'actions/checkout@v7')],
    ['setup-node', kv('uses', 'actions/setup-node@v7')],
    ['configure-pages', kv('uses', 'actions/configure-pages@v6')],
    ['npm ci', kv('run', 'npm ci')],
    ['npm run build', kv('run', 'npm run build')],
    ['upload-pages-artifact', kv('uses', 'actions/upload-pages-artifact@v5')],
  ];
  let from = 0;
  for (const [name, re] of seq) {
    const i = indexOf(b, re, from);
    assert.notEqual(i, -1, `step "${name}" missing or out of order (expected order: ${seq.map((s) => s[0]).join(' -> ')})`);
    pos[name] = i;
    from = i + 1;
  }
  for (const [k, v] of [['node-version', '26'], ['cache', 'npm']]) {
    const i = indexOf(b, kv(k, v), pos['setup-node'] + 1);
    assert.ok(i !== -1 && i < pos['configure-pages'], `setup-node needs "${k}: ${v}" (between setup-node and configure-pages)`);
  }
  assert.notEqual(indexOf(b, kv('path', './out'), pos['upload-pages-artifact'] + 1), -1, 'upload-pages-artifact needs "path: ./out"');
});

test('T9 deploy.yml: job deploy needs build, runs-on ubuntu-latest, environment github-pages with page_url, deploy-pages@v5 id deployment', () => {
  const jobs = jobBlocks(readWorkflow());
  const d = jobs.deploy;
  assert.ok(d, `job "deploy" not found (jobs: ${Object.keys(jobs).join(', ')})`);
  assert.ok(has(d, kv('needs', 'build')), 'needs: build');
  assert.ok(has(d, kv('runs-on', 'ubuntu-latest')), 'runs-on: ubuntu-latest');
  const env = indexOf(d, keyOnly('environment'));
  assert.notEqual(env, -1, 'environment:');
  assert.notEqual(indexOf(d, kv('name', 'github-pages'), env + 1), -1, 'environment name: github-pages');
  assert.notEqual(indexOf(d, kv('url', '${{ steps.deployment.outputs.page_url }}'), env + 1), -1, 'environment url');
  assert.ok(has(d, kv('uses', 'actions/deploy-pages@v5')), 'uses: actions/deploy-pages@v5');
  assert.ok(has(d, kv('id', 'deployment')), 'id: deployment');
});

// ---------- plan v6 additions ----------
// No "if:" key anywhere (block or flow style); a key is "if" preceded by start/space/"{"/","/"-".
export function hasIfKey(text) {
  return /(^|[\s{,-])if\s*:/m.test(text);
}
// Lines/flow entries that declare a "permissions" key, with their indentation.
export function permissionsKeys(text) {
  const out = [];
  text.replace(/\r\n?/g, '\n').split('\n').forEach((l, i) => {
    if (/^\s*#/.test(l)) return;
    for (const m of l.matchAll(/(^|[\s{,-])permissions\s*:/g)) out.push({ line: i + 1, topLevel: /^permissions\s*:/.test(l) && m.index === 0 });
  });
  return out;
}
// Child keys of the top-level "on:" block (least-indented keys inside it).
export function onKeys(lines) {
  const start = lines.findIndex((l) => /^on:[ \t]*(?:#.*)?$/.test(l));
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^[^\s#]/.test(lines[end])) end++;
  const block = lines.slice(start + 1, end).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (!block.length) return [];
  const indent = Math.min(...block.map((l) => l.match(/^ */)[0].length));
  return block.filter((l) => l.match(/^ */)[0].length === indent).map((l) => (l.trim().match(/^-?\s*([^:\s]+)\s*:?/) || [])[1] || l.trim());
}

test('T9 (plan v6) deploy.yml contains no "if:"', () => {
  const text = readWorkflow().join('\n');
  assert.ok(!hasIfKey(text), 'deploy.yml contains an "if:" key');
});

test('T9 (plan v6) deploy.yml has "permissions:" exactly once, at the top level', () => {
  const keys = permissionsKeys(readWorkflow().join('\n'));
  assert.equal(keys.length, 1, `permissions: occurs ${keys.length} times (lines ${keys.map((k) => k.line).join(', ')})`);
  assert.ok(keys[0].topLevel, `permissions: on line ${keys[0].line} is not at the top level`);
});

test('T9 (plan v6) on: has exactly the keys push and workflow_dispatch', () => {
  const keys = onKeys(readWorkflow());
  assert.notEqual(keys, null, 'top-level "on:" block not found');
  assert.deepEqual([...keys].sort(), ['push', 'workflow_dispatch']);
});

test('T9 helper: v6 workflow text rules on examples', () => {
  assert.ok(hasIfKey('jobs:\n  deploy:\n    if: false\n'));
  assert.ok(hasIfKey('steps:\n  - if: always()\n    run: x\n'));
  assert.ok(hasIfKey('x: { if: false }'));
  assert.ok(!hasIfKey('name: verify\nrun: echo notif: ok\n'), 'a word ending in "if:" is not the if key');
  assert.ok(!hasIfKey('# no conditions here\nrun: npm ci\n'));
  assert.deepEqual(permissionsKeys('permissions:\n  contents: read\njobs:\n  b:\n    permissions:\n      pages: write\n').map((k) => k.topLevel), [true, false]);
  assert.deepEqual(permissionsKeys('permissions:\n  contents: read\n# permissions: comment\n').length, 1);
  const L = (s) => s.split('\n');
  assert.deepEqual(onKeys(L('on:\n  push:\n    branches: [main]\n  workflow_dispatch:\npermissions:\n')), ['push', 'workflow_dispatch']);
  assert.deepEqual(onKeys(L('on:\n  push:\n    branches: [main]\n  pull_request:\n  workflow_dispatch:\njobs:\n')), ['push', 'pull_request', 'workflow_dispatch']);
  assert.equal(onKeys(L('on: [push]\n')), null);
});
