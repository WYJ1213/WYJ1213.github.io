// T18 chibi files (plan v2-6 T18 row and section 1). The list lives outside the repo; CHIBI_SHA_FILE points to it
// (missing variable or file -> the tests fail with a clear message, they do not skip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, OUT, listFiles, requireOut, loadChibiSha, CHIBI_BASE_FILES } from './helpers/site.mjs';

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const PUB = path.join(ROOT, 'public', 'chibi');

test('T18 CHIBI_SHA_FILE is set, readable and in shasum -a 256 format', () => {
  const entries = loadChibiSha();
  assert.ok(entries.length > 0);
});

test('T18 CHIBI_SHA_FILE lists the 11 base images of plan section 1, and only .png files', () => {
  const names = loadChibiSha().map((e) => e.name);
  const missing = CHIBI_BASE_FILES.filter((f) => !names.includes(f));
  assert.deepEqual(missing, [], `base images missing from the list: ${JSON.stringify(missing)}`);
  const notPng = names.filter((n) => !n.endsWith('.png'));
  assert.deepEqual(notPng, [], 'non-PNG entries');
});

test('T18 the PNG files in public/chibi/ are exactly the files listed in CHIBI_SHA_FILE, with the same sha256', () => {
  const entries = loadChibiSha();
  const pngs = listFiles(PUB).filter((f) => f.toLowerCase().endsWith('.png'));
  const want = entries.map((e) => e.name).sort();
  assert.deepEqual(pngs, want, 'public/chibi/*.png file list');
  const bad = entries.filter((e) => sha(path.join(PUB, e.name)) !== e.sha).map((e) => e.name);
  assert.deepEqual(bad, [], 'sha256 mismatch');
});

test('T18 out/chibi/ has the same listed PNG files with the same sha256 (static export copy of public/chibi/)', () => {
  requireOut();
  const entries = loadChibiSha();
  const dir = path.join(OUT, 'chibi');
  const pngs = listFiles(dir).filter((f) => f.toLowerCase().endsWith('.png'));
  assert.deepEqual(pngs, entries.map((e) => e.name).sort(), 'out/chibi/*.png file list');
  const bad = entries.filter((e) => sha(path.join(dir, e.name)) !== e.sha).map((e) => e.name);
  assert.deepEqual(bad, [], 'sha256 mismatch');
});
