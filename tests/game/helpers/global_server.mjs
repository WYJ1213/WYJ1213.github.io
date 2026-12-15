// node --test global setup (Node >= 24): one static server per build for every browser test file of the run.
// Use: node --test --test-global-setup=tests/game/helpers/global_server.mjs tests/game/b1_*.test.mjs
// B plan 4.10 (v20): serves the TEST build $NAVAL_TEST_OUT or out-naval-test/ (`npm run build:naval-test`) as
// NAVAL_TEST_URL and the PRODUCTION build $NAVAL_PROD_OUT or out/ (`npm run build`) as NAVAL_PROD_URL; the test
// files then skip starting their own servers. Set NAVAL_BUILD=1 to run both builds once here first
// (build:naval-test, then build). ASCII-only.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startStaticServer, ROOT } from '../../helpers/site.mjs';

const servers = [];

async function serve(dir, envName, hint) {
  if (!fs.existsSync(dir)) {
    // Leave the URL unset: the browser tests that need this build then fail with the build hint from browser.mjs.
    console.error(`[global_server] ${dir} does not exist: run \`${hint}\` first`);
    return;
  }
  const s = await startStaticServer(dir);
  servers.push(s);
  process.env[envName] = s.url;
  console.error(`[global_server] serving ${dir} at ${s.url} (${envName})`);
}

export async function globalSetup() {
  if (process.env.NAVAL_BUILD === '1') {
    execFileSync('npm', ['run', 'build:naval-test'], { cwd: ROOT, stdio: 'inherit' });
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }
  const test = process.env.NAVAL_TEST_OUT ? path.resolve(process.env.NAVAL_TEST_OUT) : path.join(ROOT, 'out-naval-test');
  const prod = process.env.NAVAL_PROD_OUT ? path.resolve(process.env.NAVAL_PROD_OUT) : path.join(ROOT, 'out');
  await serve(test, 'NAVAL_TEST_URL', 'npm run build:naval-test');
  await serve(prod, 'NAVAL_PROD_URL', 'npm run build');
}

export async function globalTeardown() {
  for (const s of servers.splice(0)) await s.close();
}
