// T10 (A10): resume PDF hash, plan v4 T10; expected hash is the v4 resume (plan v2-6 section 1, user decision
// 2026-12-15 08:55; the earlier PDF is void).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, OUT, requireOut } from './helpers/site.mjs';

const SHA = 'c45fe28ee8cb2b0e81e377512e5eb823dc5c6809d9a858ea7278dbca16d9d8f4';
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('T10 public/Yanjie_Wen_Resume.pdf sha256 matches the plan', () => {
  const f = path.join(ROOT, 'public', 'Yanjie_Wen_Resume.pdf');
  assert.ok(fs.existsSync(f), 'public/Yanjie_Wen_Resume.pdf missing');
  assert.equal(sha(f), SHA);
});

test('T10 out/Yanjie_Wen_Resume.pdf sha256 matches the plan', () => {
  requireOut();
  const f = path.join(OUT, 'Yanjie_Wen_Resume.pdf');
  assert.ok(fs.existsSync(f), 'out/Yanjie_Wen_Resume.pdf missing');
  assert.equal(sha(f), SHA);
});
