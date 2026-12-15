// Stage B1, GT10 additions and 2.1 / D16 file rules (no browser). ASCII-only.
// B plan section 4.3 (13:17 UTC): the site's own tests T8 (protected texts only in src/content/site.ts) and T4
// (>= 10-digit runs) must pass, so:
// - GAME_COPY has no `title`, `resume` is 'Continue', and no GAME_COPY text equals site.harbourPage.gameTitle or
//   site.harbourPage.launch (both read by importing src/content/site.ts, never hard-coded here);
// - launchCopy.ts is optional; if it exists it holds neither text and imports nothing;
// - D16: NavalGameLauncher.tsx does not statically import NavalGame, engine or copy (type-only imports aside);
//   no useSearchParams;
// - v20 (B plan 4.10): src/app/naval-dev/ is deleted; the Harbour page imports site content and renders
//   <NavalGameLauncher title=... launchLabel=...> without testMode and reads no URL parameters itself;
// - src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts contain no run of >= 10 digits.
// The 2.1 files exist, so the GT10 scans in gt10_copy_scan.test.mjs are not vacuous.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLaunchCopyModule, loadGameCopy, loadSiteGameTexts, stringLeaves } from './helpers/copy_expected.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`${rel} does not exist (2.1 file list; B1 deliverable)`);
  return fs.readFileSync(abs, 'utf8');
};

// Static import specifiers: `import ... from 'x'`, `import 'x'`, `export ... from 'x'` (not import()).
function staticImports(src) {
  const out = [];
  for (const m of src.matchAll(/^\s*import\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) out.push(m[1]);
  for (const m of src.matchAll(/^\s*export\s[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)) out.push(m[1]);
  return out;
}
// Static imports that bring a module's code in (`import type ...` is erased by TypeScript, so it is not counted).
function staticValueImports(src) {
  const out = [];
  for (const m of src.matchAll(/^\s*import\s+(?!type\s)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) out.push(m[1]);
  for (const m of src.matchAll(/^\s*export\s+(?!type\s)[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)) out.push(m[1]);
  return out;
}

function listFiles(dir, rel = '') {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = `${dir}/${ent.name}`;
    if (ent.isDirectory()) out.push(...listFiles(r));
    else if (ent.isFile()) out.push(r);
  }
  return out.sort();
}

// Quoted string literals ('...', "...", `...` chunks) with simple escapes undone.
function stringLiterals(src) {
  const out = [];
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) out.push(m[2].replace(/\\(.)/g, '$1'));
  return out;
}

test('B1 GT10 (4.3) GAME_COPY has no title key; resume is "Continue"; no GAME_COPY text equals site.harbourPage.gameTitle or site.harbourPage.launch', async () => {
  const C = await loadGameCopy();
  const site = await loadSiteGameTexts();
  assert.ok(!Object.prototype.hasOwnProperty.call(C, 'title'), 'GAME_COPY.title must be removed (B plan 4.3)');
  assert.ok(!Object.prototype.hasOwnProperty.call(C, 'launch'), 'GAME_COPY must not have a launch key');
  assert.equal(C.resume, 'Continue', 'GAME_COPY.resume (B plan 4.3)');
  const leaves = stringLeaves(C);
  for (const [k, v] of Object.entries(site)) assert.ok(!leaves.includes(v), `GAME_COPY holds site.harbourPage.${k} (${JSON.stringify(v)}); it must come from src/content/site.ts`);
});

test('B1 GT10 (4.3) launchCopy.ts is optional; if present it holds neither site.harbourPage.launch nor gameTitle and imports nothing', async () => {
  const rel = 'src/game/launchCopy.ts';
  if (!fs.existsSync(path.join(ROOT, rel))) return; // deleted when empty: allowed by B plan 4.3
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const site = await loadSiteGameTexts();
  const bad = [];
  if (/^\s*import[\s{*'"]/m.test(src)) bad.push('import statement');
  if (/\bimport\s*\(/.test(src)) bad.push('dynamic import()');
  if (/\brequire\s*\(/.test(src)) bad.push('require()');
  if (/^\s*export\s[^;]*?\bfrom\s*['"]/m.test(src)) bad.push('re-export from another module');
  const lits = stringLiterals(src).map((x) => x.trim());
  const mod = await loadLaunchCopyModule();
  const leaves = stringLeaves(Object.fromEntries(Object.entries(mod || {})));
  for (const [k, v] of Object.entries(site)) {
    if (lits.includes(v) || leaves.includes(v)) bad.push(`holds site.harbourPage.${k}`);
  }
  assert.deepEqual(bad, []);
});

test('B1 2.1 / 4.10 files exist: NavalGame.tsx, NavalGameLauncher.tsx, icons.ts, src/app/harbour/page.tsx, src/lib/shipShapes.ts; src/app/naval-dev/ is gone (GT10 scans are not vacuous; launchCopy.ts optional since 4.3)', () => {
  const want = ['src/game/NavalGame.tsx', 'src/game/NavalGameLauncher.tsx', 'src/game/icons.ts', 'src/app/harbour/page.tsx', 'src/lib/shipShapes.ts'];
  const missing = want.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  assert.deepEqual(missing, [], `missing: ${missing.join(', ')}`);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/app/naval-dev')), false, 'src/app/naval-dev/ still exists (B plan 4.10 item 6: delete it, prod/ included)');
});

test('B1 D16 (4.3) NavalGameLauncher.tsx: no static (non-type) import of NavalGame, engine or copy; no useSearchParams; takes title and launchLabel', () => {
  const src = read('src/game/NavalGameLauncher.tsx');
  const bad = staticValueImports(src).filter((s) => /(^|\/)(NavalGame|engine|copy)(\.tsx?)?$/.test(s));
  assert.deepEqual(bad, [], `static imports that pull the game in before Launch: ${bad.join(', ')}`);
  assert.ok(!/\buseSearchParams\b/.test(src), 'NavalGameLauncher must not use useSearchParams (2.1)');
  for (const prop of ['title', 'launchLabel']) assert.ok(new RegExp(`\\b${prop}\\b`).test(src), `NavalGameLauncher.tsx never mentions the ${prop} prop (B plan 4.3)`);
});

// Opening tag of the first <Name ...> element: up to the first '>' outside {...} (JSX attribute values may hold '>').
function openingTag(src, name) {
  const i = src.search(new RegExp(`<${name}\\b`));
  if (i < 0) return '';
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return src.slice(i, j + 1);
  }
  return src.slice(i);
}

test('B1 4.3 / 4.10 Harbour page renders <NavalGameLauncher> without testMode, imports site content, passes title= and launchLabel=, reads no URL parameters (v20; was the dev and prod pages)', () => {
  const src = read('src/app/harbour/page.tsx');
  const tag = openingTag(src, 'NavalGameLauncher');
  assert.ok(tag, 'Harbour page: no <NavalGameLauncher> (B plan 4.10 item 1)');
  assert.ok(!/\btestMode\b/.test(src), 'Harbour page must not pass testMode (main plan: the production Harbour page does not pass testMode)');
  assert.ok(!/\bsearchParams\b|\buseSearchParams\b|location\.search/.test(src), 'Harbour page must not read URL parameters itself');
  assert.ok(staticImports(src).some((s) => /(^@\/|\/)content\/site(\.ts)?$/.test(s)), 'Harbour page must import from @/content/site (B plan 4.3)');
  for (const prop of ['title', 'launchLabel']) assert.match(tag, new RegExp(`\\b${prop}\\s*=`), `Harbour page: <NavalGameLauncher ${prop}=...> (B plan 4.3)`);
});

test('B1 4.3 / 4.10 src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts contain no run of >= 10 digits (site test T4 reads them as phone numbers)', () => {
  const files = [...listFiles('src/game'), ...['src/app/harbour/page.tsx', 'src/lib/shipShapes.ts'].filter((f) => fs.existsSync(path.join(ROOT, f)))];
  assert.ok(files.includes('src/game/engine.ts'), 'scan is vacuous: src/game/engine.ts not found');
  assert.ok(files.includes('src/lib/shipShapes.ts'), 'src/lib/shipShapes.ts not found (B plan 4.10 item 4)');
  const hits = [];
  for (const f of files) {
    const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
    lines.forEach((l, i) => { for (const m of l.matchAll(/\d{10,}/g)) hits.push(`${f}:${i + 1}: ${m[0].length}-digit run ${m[0]}`); });
  }
  assert.deepEqual(hits, []);
});
