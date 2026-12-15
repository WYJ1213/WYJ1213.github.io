// T13 (plan v6, D4): the site icon is the "YW" icon chosen by the user.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SRC, OUT, requireOut } from './helpers/site.mjs';

const SHA = '97e2059b1cb834f67d72011fc06ecb09c3873bf50024baf25c0add51bafdd0ca';
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('T13 src/app/favicon.ico sha256 matches the plan (YW icon)', () => {
  const f = path.join(SRC, 'app', 'favicon.ico');
  assert.ok(fs.existsSync(f), 'src/app/favicon.ico missing');
  assert.equal(sha(f), SHA);
});

test('T13 out/favicon.ico sha256 matches the plan (YW icon)', () => {
  requireOut();
  const f = path.join(OUT, 'favicon.ico');
  assert.ok(fs.existsSync(f), 'out/favicon.ico missing');
  assert.equal(sha(f), SHA);
});
