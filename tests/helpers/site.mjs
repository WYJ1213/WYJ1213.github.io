// Shared helpers for the site v1 acceptance tests (plan v4, section 4).
// Only Node built-ins and the already-installed playwright-core are used.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT = path.join(ROOT, 'out');
export const SRC = path.join(ROOT, 'src');
export const BUILD_HINT = 'out/ does not exist: run `npm run build` first';

// Plan v4 section 4: collapse runs of whitespace (incl. newlines, NBSP) to one space, trim; nothing else.
export function normalize(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

export function loadCopy() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'copy.json'), 'utf8'));
}

// Every expected line (plan 4.1) in fixture order, with its partition name.
export function allExpectedLines(copy = loadCopy()) {
  const out = [];
  for (const l of copy.hero.lines) out.push({ partition: 'hero', line: l });
  for (const p of [...copy.projects, ...copy.moreProjects]) for (const l of p.lines) out.push({ partition: p.slug, line: l });
  for (const k of ['experience', 'education', 'skills', 'footer']) for (const l of copy[k].lines) out.push({ partition: k, line: l });
  return out;
}

export function requireOut() {
  if (!fs.existsSync(OUT) || !fs.statSync(OUT).isDirectory()) throw new Error(BUILD_HINT);
  if (!fs.existsSync(path.join(OUT, 'index.html'))) {
    throw new Error('out/index.html does not exist: run `npm run build` first (the static export must produce out/index.html)');
  }
}

// Recursively list files under dir; returns POSIX-style paths relative to dir. Missing dir -> [].
export function listFiles(dir) {
  const res = [];
  if (!fs.existsSync(dir)) return res;
  const walk = (d, rel) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, ent.name);
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(abs, r);
      else if (ent.isFile()) res.push(r);
    }
  };
  walk(dir, '');
  return res.sort();
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.woff': 'font/woff',
};

// Minimal static server for a directory at root path "/", random port on 127.0.0.1.
// "/" and "/dir/" -> index.html; "/name" falls back to "/name.html"; unknown -> 404.
export function startStaticServer(rootDir) {
  const root = path.resolve(rootDir);
  const resolveFile = (pathname) => {
    let p;
    try { p = decodeURIComponent(pathname); } catch { return null; }
    if (p.includes('\0')) return null;
    let abs = path.resolve(root, '.' + p);
    if (abs !== root && !abs.startsWith(root + path.sep)) return null;
    const isFile = (f) => fs.existsSync(f) && fs.statSync(f).isFile();
    if (p.endsWith('/') || (fs.existsSync(abs) && fs.statSync(abs).isDirectory())) {
      const idx = path.join(abs, 'index.html');
      return isFile(idx) ? idx : null;
    }
    if (isFile(abs)) return abs;
    if (!path.extname(abs) && isFile(abs + '.html')) return abs + '.html';
    return null;
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const file = (req.method === 'GET' || req.method === 'HEAD') ? resolveFile(url.pathname) : null;
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}

export async function httpStatus(url) {
  const res = await fetch(url, { redirect: 'manual' });
  await res.arrayBuffer();
  return res.status;
}

export function launchChrome() {
  return chromium.launch({ channel: 'chrome', headless: true });
}

// Lazily start one static server + one Chrome per test file. Throws the build hint when out/ is missing.
// The start-up is cached as one promise so that concurrent tests (describe concurrency, T27 M3) share one server and
// one Chrome instead of each starting their own (which left extra Chrome processes running after close()).
export function makeSite() {
  let starting = null;
  return {
    async get() {
      requireOut();
      if (!starting) {
        starting = (async () => {
          const server = await startStaticServer(OUT);
          let browser;
          try { browser = await launchChrome(); } catch (e) { await server.close(); throw e; }
          return { server, browser };
        })();
        starting.catch(() => { starting = null; });
      }
      return starting;
    },
    // v2: `contextOptions` is merged into browser.newContext (reducedMotion, hasTouch, isMobile, permissions, ...);
    // `beforeGoto(page, context)` may be async (clock install, addInitScript) and runs before navigation.
    async open({ viewport = { width: 1280, height: 800 }, colorScheme = 'light', javaScriptEnabled = true, path: urlPath = '/', onPage, contextOptions = {}, beforeGoto } = {}) {
      const { server, browser } = await this.get();
      const context = await browser.newContext({ viewport, colorScheme, javaScriptEnabled, ...contextOptions });
      const page = await context.newPage();
      if (onPage) onPage(page);
      try {
        if (beforeGoto) await beforeGoto(page, context, server.url);
        const resp = await page.goto(server.url + urlPath, { waitUntil: 'load' });
        if (!resp || resp.status() !== 200) throw new Error(`GET ${urlPath} returned ${resp ? resp.status() : 'no response'}`);
        await page.evaluate(BROWSER_HELPERS);
      } catch (e) {
        await context.close();
        throw e;
      }
      return { page, context, url: server.url };
    },
    async close() {
      if (!starting) return;
      const p = starting; starting = null;
      let s;
      try { s = await p; } catch { return; }
      await s.browser.close().catch(() => {});
      await s.server.close();
    },
  };
}

// Repository text files for T4 (plan v6): every git-tracked file plus untracked files that are not
// git-ignored (so tests/ and any not-yet-committed file are covered the same way before and after commit),
// excluding package-lock.json, skipping files that contain a NUL byte (binary). Paths are repo-relative.
export function repoTextFiles() {
  let out;
  try {
    out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`git ls-files failed in ${ROOT}; T4 needs a git checkout (${String(e.stderr || e.message).trim()})`);
  }
  const files = [...new Set(out.split('\0').filter(Boolean))].sort();
  return files
    .filter((f) => f !== 'package-lock.json')
    .map((f) => ({ label: f, abs: path.join(ROOT, f) }))
    .filter((f) => fs.existsSync(f.abs) && fs.statSync(f.abs).isFile() && !fs.readFileSync(f.abs).includes(0));
}

// Injected into the page (evaluated as a script, does not modify the DOM).
// __visible implements plan T2 rule 4.
export const BROWSER_HELPERS = `
window.__norm = (s) => String(s == null ? '' : s).replace(/\\s+/g, ' ').trim();
window.__visible = (el) => {
  if (!el || typeof el.checkVisibility !== 'function') return false;
  if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
window.__path = (el) => {
  const parts = [];
  for (let e = el; e && e.nodeType === 1 && parts.length < 6; e = e.parentElement) {
    let s = e.tagName.toLowerCase();
    if (e.id) s += '#' + e.id;
    if (e.dataset && e.dataset.project) s += '[data-project=' + e.dataset.project + ']';
    if (e.dataset && e.dataset.chibi) s += '[data-chibi=' + e.dataset.chibi + ']';
    parts.unshift(s);
  }
  return parts.join(' > ');
};
// Plan v2-6 D12 / T19: radar canvas state. opts.pixels -> FNV-1a hash of toDataURL(); opts.opaque -> any pixel alpha > 0.
window.__radar = async (opts) => {
  const all = [...document.querySelectorAll('canvas[data-radar]')];
  const c = all[0];
  const r = { count: all.length };
  if (!c) return r;
  const num = (a) => (c.hasAttribute(a) && c.getAttribute(a).trim() !== '' && Number.isFinite(Number(c.getAttribute(a))) ? Number(c.getAttribute(a)) : null);
  Object.assign(r, { state: c.getAttribute('data-state'), frames: num('data-frames'), cx: num('data-cx'), cy: num('data-cy'), width: c.width, height: c.height, hidden: c.getAttribute('aria-hidden') });
  if (opts && opts.pixels) {
    let d;
    try { d = c.toDataURL(); } catch (e) { d = 'error:' + e.message; }
    let h = 2166136261;
    for (let i = 0; i < d.length; i++) { h ^= d.charCodeAt(i); h = Math.imul(h, 16777619); }
    r.hash = (h >>> 0).toString(16) + ':' + d.length;
  }
  if (opts && opts.opaque) {
    r.opaque = false;
    if (c.width > 0 && c.height > 0) {
      const t = document.createElement('canvas');
      t.width = c.width; t.height = c.height;
      const x = t.getContext('2d', { willReadFrequently: true });
      x.drawImage(c, 0, 0);
      const data = x.getImageData(0, 0, t.width, t.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) { r.opaque = true; break; }
    }
  }
  return r;
};
true;
`;

// Plan v6 T8: every text that must live in src/content/site.ts as a complete string literal:
// expected lines, description, the 5 section titles, every tag, the 4 button texts, the 2 sentences of the 404 page.
// Plan v2-6 T8 adds every new text of section 4.1 (see v2Texts).
export function protectedTexts(copy = loadCopy()) {
  const list = [
    ...allExpectedLines(copy).map((x) => x.line),
    copy.meta.description,
    ...Object.values(copy.sectionTitles),
    ...copy.projects.flatMap((p) => p.tags),
    ...copy.hero.buttons,
    copy.notFound.heading,
    copy.notFound.link,
    ...v2Texts(copy),
  ];
  return [...new Set(list)];
}

// Plan v2-6 section 4.1: every new text (the chibi aria-labels as complete strings, see TEST_RECORD I22).
export function v2Texts(copy = loadCopy()) {
  const { nav, quote, subtitles, offDuty, chibi, resumePage: r, contactPage: c, harbourPage: h } = copy;
  return [...new Set([
    nav.brand, nav.crestLabel, ...nav.links.map((l) => l.text),
    quote.text, quote.attribution,
    ...Object.entries(subtitles).filter(([k]) => k !== 'source').map(([, v]) => v),
    offDuty.heading, ...offDuty.captions, offDuty.console.kicker, offDuty.console.title, offDuty.console.text, offDuty.console.launch,
    ...chibi.roles.map((x) => x.label), ...chibi.bubbles,
    r.title, r.heading, r.subtitle, r.download, r.openPdf, ...r.cards.map((x) => x.title), r.previewAlt,
    c.title, c.heading, c.subtitle, c.kicker, c.email, c.copyButton, c.mailtoButton, c.copySuccess, c.copyFailure, c.lighthouseCaption,
    ...c.links.flatMap((l) => [l.title, l.text]), c.crewCaption,
    h.title, h.heading, h.subtitle, h.kicker, h.gameTitle, h.gameText, h.launch, h.crewCaption, // B plan 4.10: comingSoon removed
  ])];
}

// ---------- v2 shared helpers ----------
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Plan v2-6 section 4.2: the five pages. `nav` is the data-nav-link value of the current page (404: none).
export const PAGES = {
  home: { path: '/', main: 'home-page', nav: 'home', file: 'index.html' },
  resume: { path: '/resume/', main: 'resume-page', nav: 'resume', file: 'resume/index.html' },
  contact: { path: '/contact/', main: 'contact-page', nav: 'contact', file: 'contact/index.html' },
  harbour: { path: '/harbour/', main: 'harbour-page', nav: 'harbour', file: 'harbour/index.html' },
  notFound: { path: '/404.html', main: 'not-found-page', nav: null, file: '404.html' },
};
export const FOUR_PAGES = ['home', 'resume', 'contact', 'harbour'];
export const FIVE_PAGES = [...FOUR_PAGES, 'notFound'];

// Poll from Node (real time) so that it also works while the page clock is paused (no in-page timers used).
export async function pollUntil(page, fn, arg, { timeout = 5000, interval = 25 } = {}) {
  const t0 = Date.now();
  let last;
  for (;;) {
    try {
      last = await page.evaluate(fn, arg);
    } catch (e) {
      // A full page load during polling destroys the context; keep polling on the new document.
      if (!/Execution context was destroyed|Cannot find context|navigat/i.test(String(e && e.message))) throw e;
      last = null;
    }
    if (last) return last;
    if (Date.now() - t0 > timeout) return last;
    await sleep(interval);
  }
}

// Plan v2-6 section 4.2: scripts set <html data-js-ready="true"> when initialised.
export async function waitForJsReady(page, timeout = 10000) {
  const ok = await pollUntil(page, () => document.documentElement.getAttribute('data-js-ready') === 'true', null, { timeout });
  if (!ok) throw new Error(`html[data-js-ready="true"] did not appear within ${timeout} ms (plan v2-6 section 4.2)`);
}

// Plan v2-6 section 1: CHIBI_SHA_FILE points to a file outside the repo in `shasum -a 256` format:
// one "<64 lowercase hex>  <file name>" per line, file name relative to public/chibi/, no directory part.
export function loadChibiSha(env = process.env) {
  const f = env.CHIBI_SHA_FILE;
  if (!f) throw new Error('CHIBI_SHA_FILE is not set; it must point to the chibi sha256 list (plan v2-6 section 1, T18). Fails instead of skipping.');
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Error(`CHIBI_SHA_FILE points to a file that does not exist: ${f} (plan v2-6 section 1: the planner writes it when the chibi images are in place)`);
  return parseChibiSha(fs.readFileSync(f, 'utf8'));
}

export function parseChibiSha(text) {
  const entries = [];
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const m = /^([0-9a-f]{64}) {2}([^/\\\s][^/\\]*)$/.exec(line);
    if (!m) throw new Error(`CHIBI_SHA_FILE line ${i + 1} is not "<64 lowercase hex>  <file name>" (shasum -a 256 format, no directory)`);
    entries.push({ sha: m[1], name: m[2] });
  });
  if (!entries.length) throw new Error('CHIBI_SHA_FILE has no entries');
  const names = entries.map((e) => e.name);
  if (new Set(names).size !== names.length) throw new Error('CHIBI_SHA_FILE lists a file name twice');
  return entries;
}

// Plan v2-6 section 1: the 11 base images that must be listed.
export const CHIBI_BASE_FILES = ['radar-base', 'intel-base', 'navigator-base', 'signals-base', 'engineer-base', 'cardinal-base',
  'whale-base', 'carrier-base', 'captain-base', 'captain-helm', 'captain-binoculars'].map((n) => `${n}.png`);

// Plan v2-6 D13: pose image suffix per action (actions without a pose image are not listed).
export const POSE_FOR_ACTION = { wave: 'wave', fan: 'fan', salute: 'salute', sleep: 'sleepy', jump: 'cheer', talk: 'cheer' };
