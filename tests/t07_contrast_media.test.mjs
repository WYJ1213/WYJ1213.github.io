// T7 (plan v2-6 T7 row and section 4.5, which replaces the v1 "T7 contrast rules" and voids v1 D2 "light only").
// Pages: the four pages and the 404 page. Every check runs with reducedMotion 'reduce' at 1280x800 and 375x812,
// before any click. Replaces the v1 file t07_light_contrast_photo.test.mjs (see TEST_RECORD for the mapping).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeSite, OUT, listFiles, requireOut, PAGES, FIVE_PAGES, waitForJsReady, loadChibiSha, loadCopy, pollUntil, sleep } from './helpers/site.mjs';
import { composite, contrastRatio, effectiveBackgroundFromHtml, requiredRatio, backgroundImageProblem, splitTopLevel } from './helpers/color.mjs';

const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
const HTML_BG = [11, 23, 38, 1]; // #0B1726
// Plan 4.5: text colour must not be one of these (red/green and crew colours).
const FORBIDDEN_TEXT_COLOURS = { '#FF6B6B': [255, 107, 107], '#6BFFA8': [107, 255, 168], '#FFB27A': [255, 178, 122], '#B48CFF': [180, 140, 255], '#8FB0FF': [143, 176, 255] };

// Plan v2-6 T7: images per page. `base` = expected data-base / file suffix of each chibi role on that page (D13).
const IMAGES = {
  home: { photo: 1, preview: 0, chibi: { captain: 2, radar: 2, intel: 2, navigator: 1, signals: 1, engineer: 1, cardinal: 1, whale: 1, carrier: 1 } },
  resume: { photo: 0, preview: 1, chibi: { engineer: 1, carrier: 1 } },
  contact: { photo: 0, preview: 0, chibi: { signals: 1, carrier: 1 } },
  harbour: { photo: 0, preview: 0, chibi: { captain: 1, cardinal: 1, carrier: 1 } },
  notFound: { photo: 0, preview: 0, chibi: { captain: 1, carrier: 1 } },
};
// [R18, user-approved 2026-12-15 09:06] below 1024 px the carrier is not rendered, so it has no image there.
export const imagesFor = (key, vw) => {
  const w = IMAGES[key];
  if (vw >= 1024) return w;
  const chibi = { ...w.chibi };
  delete chibi.carrier;
  return { ...w, chibi };
};
export const expectedBase = (pageKey, role) => (role === 'captain' && pageKey === 'harbour' ? 'helm' : role === 'captain' && pageKey === 'notFound' ? 'binoculars' : 'base');

// `only` (review row R13): when set, only text inside elements matching this selector is checked.
function collect(only) {
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const toRGBA = (css) => {
    if (!CSS.supports('color', css)) return { error: `unparseable colour ${css}` };
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const cs = (el) => getComputedStyle(el);
  const html = document.documentElement;
  const body = document.body;
  const all = [...document.querySelectorAll('*')];

  // Checked elements: directly contain a visible, non-empty text node (nav included, plan 4.5), except text inside
  // svg[data-crest] <text> (planner answer Q6).
  const textEls = new Set();
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!window.__norm(n.data) || !p || p.closest('script,style,noscript,template')) continue;
    // Plan v2-6 4.5 (planner answer Q6): the <text> inside svg[data-crest] is part of the crest graphic, not checked.
    if (p.closest('svg[data-crest] text')) continue;
    if (only && !p.closest(only)) continue;
    if (window.__visible(p)) textEls.add(p);
  }
  const checked = [...textEls];

  const styles = all.map((el) => {
    const s = cs(el);
    return {
      path: window.__path(el),
      bgImage: s.backgroundImage,
      blend: s.mixBlendMode,
      filter: s.filter,
      backdrop: s.backdropFilter || s.webkitBackdropFilter || 'none',
      bgAlpha: (() => { const c = toRGBA(s.backgroundColor); return Array.isArray(c) ? c[3] : -1; })(),
      filterAllowed: !!(el.matches('[data-porthole] img') || el.closest('svg[data-crest]') || el.closest('[aria-hidden="true"]') || el.matches('button[data-chibi] img')),
      isNav: el.matches('nav[data-nav]'),
      isChecked: textEls.has(el),
      hasCheckedDescendant: checked.some((t) => t !== el && el.contains(t)),
    };
  });

  const items = checked.map((el) => {
    const chain = [];
    for (let e = el; e && e !== html; e = e.parentElement) chain.unshift(e);
    const opac = [];
    for (let e = el; e; e = e.parentElement) if (cs(e).opacity !== '1') opac.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} opacity ${cs(e).opacity}`);
    const s = cs(el);
    const fillCss = s.webkitTextFillColor || s.getPropertyValue('-webkit-text-fill-color');
    return {
      path: window.__path(el),
      text: window.__norm(el.textContent).slice(0, 60),
      color: toRGBA(s.color),
      colorCss: s.color,
      fill: toRGBA(fillCss),
      fillCss,
      layers: chain.map((e) => toRGBA(cs(e).backgroundColor)),
      fontSize: parseFloat(s.fontSize),
      fontWeight: parseFloat(s.fontWeight),
      opacity: opac,
    };
  });

  const svgs = [...document.querySelectorAll('svg')].map((s) => ({
    path: window.__path(s),
    hidden: s.getAttribute('aria-hidden'),
    role: s.getAttribute('role'),
    label: s.getAttribute('aria-label'),
  }));
  const radars = [...document.querySelectorAll('canvas[data-radar]')].map((c) => c.getAttribute('aria-hidden'));
  const imgs = [...document.querySelectorAll('img')].map((i) => {
    const btn = i.closest('button[data-chibi]');
    let displayNone = false; // R18: the image or an ancestor has computed display none
    for (let e = i; e && !displayNone; e = e.parentElement) if (getComputedStyle(e).display === 'none') displayNone = true;
    return {
      src: i.getAttribute('src'),
      abs: i.src,
      alt: i.getAttribute('alt'),
      role: btn ? btn.getAttribute('data-chibi') : null,
      visible: window.__visible(i),
      complete: i.complete,
      displayNone,
      naturalWidth: i.naturalWidth,
    };
  });
  return {
    htmlBg: toRGBA(cs(html).backgroundColor),
    htmlBgCss: cs(html).backgroundColor,
    bodyBg: toRGBA(cs(body).backgroundColor),
    bodyBgCss: cs(body).backgroundColor,
    styles,
    items,
    svgs,
    radars,
    forbiddenMedia: [...document.querySelectorAll('video, iframe, object, embed')].map((e) => window.__path(e)),
    imgs,
    origin: location.origin,
  };
}

const cache = new Map();
function report(key, vp) {
  const id = `${key} ${vp.width}x${vp.height}`;
  if (!cache.has(id)) {
    cache.set(id, (async () => {
      const { page, context } = await site.open({ viewport: vp, path: PAGES[key].path, contextOptions: { reducedMotion: 'reduce' } });
      try {
        await waitForJsReady(page, 5000).catch(() => {});
        // R18: scroll to the bottom in steps (lazy images), then back to the top before collecting.
        for (let k = 0; k < 60; k++) {
          const done = await page.evaluate(() => { window.scrollBy(0, innerHeight * 0.8); return innerHeight + scrollY >= document.documentElement.scrollHeight - 1; });
          await new Promise((res) => setTimeout(res, 150));
          if (done) break;
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForFunction(() => [...document.images].every((i) => i.complete || !i.getClientRects().length), null, { timeout: 5000 }).catch(() => {});
        return await page.evaluate(collect);
      } finally {
        await context.close();
      }
    })());
  }
  return cache.get(id);
}

const isErr = (c) => c && !Array.isArray(c);
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
const sameRGB = (a, b) => Array.isArray(a) && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

for (const key of FIVE_PAGES) {
  for (const vp of VIEWPORTS) {
    const tag = `[${PAGES[key].path} ${vp.width}x${vp.height} reduce]`;

    test(`T7 ${tag} <html> background-color is exactly opaque rgb(11, 23, 38); <body> background is transparent or the same (plan 4.5)`, async () => {
      const r = await report(key, vp);
      assert.ok(!isErr(r.htmlBg), r.htmlBg.error);
      assert.ok(sameColour(r.htmlBg, HTML_BG), `html background-color ${r.htmlBgCss}`);
      assert.ok(!isErr(r.bodyBg), r.bodyBg.error);
      assert.ok(r.bodyBg[3] === 0 || sameColour(r.bodyBg, HTML_BG), `body background-color ${r.bodyBgCss}`);
    });

    test(`T7 ${tag} every visible text element (nav included) meets contrast (normal >= 4.5, large >= 3) on its effective background from the html base (plan 4.5)`, async () => {
      const r = await report(key, vp);
      assert.ok(r.items.length > 0, 'no visible text elements found');
      const bad = [];
      for (const it of r.items) {
        const errs = [it.color, r.htmlBg, ...it.layers].filter(isErr);
        if (errs.length) { bad.push(`${it.path}: ${errs.map((e) => e.error).join('; ')}`); continue; }
        const bg = effectiveBackgroundFromHtml(r.htmlBg, it.layers);
        const fg = composite(it.color, bg);
        const ratio = contrastRatio(fg, bg);
        const need = requiredRatio(it.fontSize, it.fontWeight);
        if (ratio < need) bad.push(`${it.path} ${JSON.stringify(it.text)}: ratio ${ratio.toFixed(2)} < ${need} (fg ${fg.slice(0, 3).map(Math.round)}, bg ${bg.slice(0, 3).map(Math.round)}, ${it.fontSize}px/${it.fontWeight})`);
      }
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} every checked text element has -webkit-text-fill-color equal to color (plan 4.5)`, async () => {
      const r = await report(key, vp);
      assert.ok(r.items.length > 0, 'no visible text elements found');
      const bad = r.items.filter((it) => isErr(it.fill) || isErr(it.color) || !sameColour(it.fill, it.color))
        .map((it) => `${it.path} ${JSON.stringify(it.text)}: color ${it.colorCss}, -webkit-text-fill-color ${it.fillCss}`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} every checked text element has font-size >= 12px (plan 4.5)`, async () => {
      const r = await report(key, vp);
      assert.ok(r.items.length > 0, 'no visible text elements found');
      const bad = r.items.filter((it) => !(it.fontSize >= 12)).map((it) => `${it.path} ${JSON.stringify(it.text)}: ${it.fontSize}px`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} no checked text element has color #FF6B6B, #6BFFA8, #FFB27A, #B48CFF or #8FB0FF (plan 4.5)`, async () => {
      const r = await report(key, vp);
      const bad = [];
      for (const it of r.items) for (const [hex, rgb] of Object.entries(FORBIDDEN_TEXT_COLOURS)) if (sameRGB(it.color, rgb)) bad.push(`${it.path} ${JSON.stringify(it.text)}: color ${it.colorCss} = ${hex}`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} every checked text element and all its ancestors have computed opacity 1 (plan 4.5)`, async () => {
      const r = await report(key, vp);
      assert.ok(r.items.length > 0, 'no visible text elements found');
      const bad = r.items.filter((it) => it.opacity.length).map((it) => `${it.path}: ${it.opacity.join(', ')}`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} no element has mix-blend-mode other than normal (plan 4.5)`, async () => {
      const r = await report(key, vp);
      const bad = r.styles.filter((s) => s.blend !== 'normal').map((s) => `${s.path}: mix-blend-mode ${s.blend}`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} every background-image is none or only (repeating-)linear/radial/conic gradients, no image references (plan 4.5)`, async () => {
      const r = await report(key, vp);
      const bad = [];
      for (const s of r.styles) { const p = backgroundImageProblem(s.bgImage); if (p) bad.push(`${s.path}: ${p}: ${s.bgImage.slice(0, 100)}`); }
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} checked text elements have no background-image; an element with a background-image and checked descendants has background-color alpha >= 0.85 (plan 4.5)`, async () => {
      const r = await report(key, vp);
      const bad = [];
      for (const s of r.styles) {
        if (s.bgImage === 'none') continue;
        if (s.isChecked) bad.push(`${s.path}: checked text element has background-image ${s.bgImage.slice(0, 60)}`);
        if (s.hasCheckedDescendant && !(s.bgAlpha >= 0.85)) bad.push(`${s.path}: background-image with checked descendants, background-color alpha ${s.bgAlpha} < 0.85`);
      }
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} filter only on [data-porthole] img, svg[data-crest] subtrees, aria-hidden="true" subtrees and button[data-chibi] img; backdrop-filter only on nav[data-nav] (plan 4.5)`, async () => {
      const r = await report(key, vp);
      const bad = [];
      for (const s of r.styles) {
        if (s.filter !== 'none' && !s.filterAllowed) bad.push(`${s.path}: filter ${s.filter.slice(0, 60)}`);
        if (s.backdrop !== 'none' && !s.isNav) bad.push(`${s.path}: backdrop-filter ${s.backdrop.slice(0, 60)}`);
      }
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} media: exactly one canvas[data-radar] with aria-hidden="true"; no video, iframe, object, embed; every svg has aria-hidden="true" or role="img" with a non-empty aria-label (plan v2-6 T7)`, async () => {
      const r = await report(key, vp);
      assert.deepEqual(r.radars, ['true'], `canvas[data-radar] aria-hidden values: ${JSON.stringify(r.radars)}`);
      assert.deepEqual(r.forbiddenMedia, [], r.forbiddenMedia.join('\n'));
      const bad = r.svgs.filter((s) => !(s.hidden === 'true' || (s.role === 'img' && s.label && s.label.trim()))).map((s) => `${s.path}: aria-hidden=${s.hidden} role=${s.role} aria-label=${JSON.stringify(s.label)}`);
      assert.deepEqual(bad, [], bad.join('\n'));
    });

    test(`T7 ${tag} images (after scrolling to the bottom in steps, R18): exactly the plan's photo/preview/chibi set (no carrier below 1024 px, R18); same origin; complete, naturalWidth > 0 unless display none (R18); chibi alt="" with the right base file; photo and preview alt non-empty and visible (plan v2-6 T7)`, async () => {
      const r = await report(key, vp);
      const want = imagesFor(key, vp.width); // R18
      const got = { photo: 0, preview: 0, chibi: {} };
      const bad = [];
      for (const i of r.imgs) {
        let u;
        try { u = new URL(i.abs); } catch { bad.push(`img with unparseable src ${JSON.stringify(i.src)}`); continue; }
        if (u.origin !== r.origin) bad.push(`img ${i.src} is not same-origin`);
        if (!i.displayNone && !(i.complete && i.naturalWidth > 0)) bad.push(`img ${i.src} not loaded: complete=${i.complete}, naturalWidth=${i.naturalWidth}`);
        if (i.role) {
          got.chibi[i.role] = (got.chibi[i.role] || 0) + 1;
          if (i.alt !== '') bad.push(`chibi img ${i.src} (data-chibi=${i.role}) alt must be "", got ${JSON.stringify(i.alt)}`);
          const file = `/chibi/${i.role}-${expectedBase(key, i.role)}.png`;
          if (u.pathname !== file) bad.push(`chibi img (data-chibi=${i.role}) src ${i.src}, expected ${file}`);
        } else if (u.pathname === '/headshot_800.jpg' || u.pathname === '/resume-preview.png') {
          const kind = u.pathname === '/headshot_800.jpg' ? 'photo' : 'preview';
          got[kind]++;
          if (!(i.alt && i.alt.trim())) bad.push(`${kind} alt is empty`);
          if (!i.visible) bad.push(`${kind} not visible (T2 rule 4)`);
        } else {
          bad.push(`unexpected img ${i.src} (not the photo, the preview or inside button[data-chibi])`);
        }
      }
      assert.deepEqual({ photo: got.photo, preview: got.preview }, { photo: want.photo, preview: want.preview }, 'photo / preview counts');
      assert.deepEqual(Object.fromEntries(Object.entries(got.chibi).sort()), Object.fromEntries(Object.entries(want.chibi).sort()), 'chibi images per data-chibi role');
      assert.deepEqual(bad, [], bad.join('\n'));
    });
  }
}

// ---------- out/ image file list (plan v2-6 T7) ----------
const FAVICON_COPY_RE = /^_next\/static\/media\/favicon\.[A-Za-z0-9_-]+\.ico$/;
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico']);

export function checkImageList(imgs, chibiNames) {
  const sorted = [...imgs].sort();
  const copies = sorted.filter((f) => FAVICON_COPY_RE.test(f));
  const rest = sorted.filter((f) => !FAVICON_COPY_RE.test(f));
  const want = ['favicon.ico', 'headshot_800.jpg', 'resume-preview.png', ...chibiNames.map((n) => `chibi/${n}`)].sort();
  const problems = [];
  const missing = want.filter((f) => !rest.includes(f));
  const extra = rest.filter((f) => !want.includes(f));
  if (missing.length) problems.push(`missing image files: ${JSON.stringify(missing)}`);
  if (extra.length) problems.push(`image files not allowed: ${JSON.stringify(extra)}`);
  if (copies.length > 1) problems.push(`at most 1 Next favicon copy allowed, got ${JSON.stringify(copies)}`);
  return problems;
}

test('T7 image files under out/ (.png .jpg .jpeg .gif .webp .avif .svg .ico) are exactly headshot_800.jpg, favicon.ico (+ at most one Next favicon copy), resume-preview.png and chibi/<files listed in CHIBI_SHA_FILE> (plan v2-6 T7)', () => {
  requireOut();
  const names = loadChibiSha().map((e) => e.name);
  const imgs = listFiles(OUT).filter((f) => IMG_EXT.has(path.extname(f).toLowerCase()));
  const problems = checkImageList(imgs, names);
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('T7 image-list rule (plan v2-6) on example lists', () => {
  const chibi = ['radar-base.png', 'captain-helm.png'];
  const ok = ['favicon.ico', 'headshot_800.jpg', 'resume-preview.png', 'chibi/radar-base.png', 'chibi/captain-helm.png'];
  assert.deepEqual(checkImageList(ok, chibi), []);
  assert.deepEqual(checkImageList([...ok, '_next/static/media/favicon.117ezoe8m31dk.ico'], chibi), []);
  assert.equal(checkImageList([...ok, '_next/static/media/favicon.a.ico', '_next/static/media/favicon.b.ico'], chibi).length, 1, 'two favicon copies');
  assert.equal(checkImageList(ok.filter((f) => f !== 'resume-preview.png'), chibi).length, 1, 'preview missing');
  assert.equal(checkImageList(ok.filter((f) => f !== 'chibi/captain-helm.png'), chibi).length, 1, 'listed chibi missing');
  assert.equal(checkImageList([...ok, 'chibi/whale-base.png'], chibi).length, 1, 'chibi file not in the list');
  assert.equal(checkImageList([...ok, 'radar-base.png'], chibi).length, 1, 'chibi file outside chibi/');
  assert.equal(checkImageList([...ok, 'next.svg'], chibi).length, 1, 'other image');
  assert.equal(checkImageList([...ok, 'fonts/x.png'], chibi).length, 1, 'other image in a sub-directory');
});

test('T7 helper: background-image rule (plan 4.5) on examples', () => {
  for (const ok of ['none', 'linear-gradient(rgb(1, 2, 3), rgba(0, 0, 0, 0))', 'radial-gradient(at 20% 0%, rgba(63, 184, 255, 0.1), rgba(0, 0, 0, 0) 60%), linear-gradient(red, blue)',
    'repeating-conic-gradient(from 0deg, rgb(127, 211, 255) 0deg 1deg, rgba(0, 0, 0, 0) 1deg 6deg)', 'conic-gradient(red, blue)', 'repeating-linear-gradient(90deg, red 0px, blue 4px)', 'repeating-radial-gradient(red, blue 10%)']) {
    assert.equal(backgroundImageProblem(ok), null, ok);
  }
  for (const bad of ['url("a.png")', 'linear-gradient(red, blue), url("x.png")', 'image-set("a.png" 1x)', '-webkit-image-set(url("a.png") 1x)', 'cross-fade(url(a.png), url(b.png), 50%)', 'element(#x)', 'paint(foo)']) {
    assert.notEqual(backgroundImageProblem(bad), null, bad);
  }
  assert.deepEqual(splitTopLevel('a(b, c), d("e,f")'), ['a(b, c)', 'd("e,f")']);
});

// ---------- review row R13 (plan v2-6): text that only appears after a click, same 4.5 text rules ----------
// Contact: [data-copy-status] once after a successful copy and once after a failed one (writeText rejects).
// Home: [data-chibi-bubble] after the radar operator plays talk and after it plays salute (forced through
// Math.random as in T20). Reduced motion, both T7 viewports.
const COPY = loadCopy();
export function textRuleProblems(r) {
  const bad = [];
  for (const it of r.items) {
    const errs = [it.color, r.htmlBg, ...it.layers].filter(isErr);
    if (errs.length) { bad.push(`${it.path}: ${errs.map((e) => e.error).join('; ')}`); continue; }
    const bg = effectiveBackgroundFromHtml(r.htmlBg, it.layers);
    const fg = composite(it.color, bg);
    const ratio = contrastRatio(fg, bg);
    const need = requiredRatio(it.fontSize, it.fontWeight);
    const t = `${it.path} ${JSON.stringify(it.text)}`;
    if (ratio < need) bad.push(`${t}: ratio ${ratio.toFixed(2)} < ${need} (fg ${fg.slice(0, 3).map(Math.round)}, bg ${bg.slice(0, 3).map(Math.round)}, ${it.fontSize}px/${it.fontWeight})`);
    if (isErr(it.fill) || !sameColour(it.fill, it.color)) bad.push(`${t}: color ${it.colorCss}, -webkit-text-fill-color ${it.fillCss}`);
    if (!(it.fontSize >= 12)) bad.push(`${t}: ${it.fontSize}px`);
    for (const [hex, rgb] of Object.entries(FORBIDDEN_TEXT_COLOURS)) if (sameRGB(it.color, rgb)) bad.push(`${t}: color ${it.colorCss} = ${hex}`);
    if (it.opacity.length) bad.push(`${t}: ${it.opacity.join(', ')}`);
  }
  for (const st of r.styles) if (st.isChecked && st.bgImage !== 'none') bad.push(`${st.path}: checked text element has background-image ${st.bgImage.slice(0, 60)}`);
  return bad;
}

const R13_REJECT = () => {
  const f = function writeText() { return Promise.reject(new DOMException('denied by test', 'NotAllowedError')); };
  try { Object.defineProperty(Clipboard.prototype, 'writeText', { value: f, configurable: true, writable: true }); } catch (e) { /* ignore */ }
  try { if (navigator.clipboard) Object.defineProperty(navigator.clipboard, 'writeText', { value: f, configurable: true, writable: true }); } catch (e) { /* ignore */ }
};

const R13_ACTIONS = COPY.chibi.actions;
const r13R = (prev, action) => { const c = R13_ACTIONS.filter((a) => a !== prev); return (c.indexOf(action) + 0.5) / c.length; };

for (const vp of VIEWPORTS) {
  const tag = `${vp.width}x${vp.height} reduce`;
  for (const [name, wantText, contextOptions, initScript] of [
    ['success', COPY.contactPage.copySuccess, { reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] }, null],
    ['failure (writeText rejects)', COPY.contactPage.copyFailure, { reducedMotion: 'reduce' }, R13_REJECT],
  ]) {
    test(`T7 (R13) [/contact/ ${tag}] after copy ${name}: the [data-copy-status] text follows the 4.5 text rules (contrast, fill colour, >= 12px, no forbidden colour, opacity 1, no background-image)`, async () => {
      const { page, context } = await site.open({ viewport: vp, path: '/contact/', contextOptions, beforeGoto: async (p) => { if (initScript) await p.addInitScript(initScript); } });
      try {
        const ready = await pollUntil(page, () => document.documentElement.getAttribute('data-copy-ready') === 'true', null, { timeout: 10000 });
        assert.ok(ready, 'html[data-copy-ready="true"] did not appear within 10 s');
        await page.click('[data-copy-email]');
        const shown = await pollUntil(page, (t) => window.__norm((document.querySelector('[data-copy-status]') || {}).textContent || '') === t, wantText, { timeout: 1000, interval: 20 });
        assert.ok(shown, `status ${JSON.stringify(wantText)} not shown within 1 s`);
        const r = await page.evaluate(collect, '[data-copy-status]');
        assert.ok(r.items.length > 0, 'no visible text inside [data-copy-status]');
        const bad = textRuleProblems(r);
        assert.deepEqual(bad, [], bad.join('\n'));
      } finally {
        await context.close();
      }
    });
  }

  test(`T7 (R13) [/ ${tag}] first button[data-chibi="radar"] forced talk, then salute: the [data-chibi-bubble] text follows the 4.5 text rules each time`, async () => {
    const { page, context } = await site.open({ viewport: vp, path: '/', contextOptions: { reducedMotion: 'reduce' } });
    try {
      await waitForJsReady(page);
      const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') === 'radar'));
      assert.ok(i >= 0, 'no button[data-chibi="radar"] on /');
      await page.evaluate((k) => document.querySelectorAll('button[data-chibi]')[k].scrollIntoView({ block: 'center', behavior: 'instant' }), i);
      const bad = [];
      let prev = null;
      for (const action of ['talk', 'salute']) {
        if (prev) {
          const idle = await pollUntil(page, (k) => !document.querySelectorAll('button[data-chibi]')[k].hasAttribute('data-action'), i, { timeout: 3000, interval: 50 });
          assert.ok(idle, `data-action still present 3 s after ${prev}`);
        }
        await page.evaluate(({ k, r }) => {
          const orig = Math.random;
          Math.random = () => r;
          try { document.querySelectorAll('button[data-chibi]')[k].click(); } finally { Math.random = orig; }
        }, { k: i, r: r13R(prev, action) });
        const got = await pollUntil(page, ({ k, a }) => document.querySelectorAll('button[data-chibi]')[k].getAttribute('data-action') === a && document.querySelector('[data-chibi-bubble]') ? true : null, { k: i, a: action }, { timeout: 1000, interval: 20 });
        assert.ok(got, `${action}: data-action and a [data-chibi-bubble] did not both appear within 1 s`);
        await sleep(100);
        const r = await page.evaluate(collect, '[data-chibi-bubble]');
        if (!(r.items.length > 0)) bad.push(`${action}: no visible text inside [data-chibi-bubble]`);
        for (const b of textRuleProblems(r)) bad.push(`${action}: ${b}`);
        prev = action;
      }
      assert.deepEqual(bad, [], bad.join('\n'));
    } finally {
      await context.close();
    }
  });
}

// Review round 2 row V7, changed by review round 3 row W1: images in the first screen are not lazy-loaded in the
// served HTML. (a) JavaScript off, 1280x800, scroll 0: every img whose box intersects the initial viewport has no
// loading="lazy" (all five pages; first-screen chibi on /resume/ engineer, /contact/ signals, /harbour/ cardinal, and
// the porthole captain on /). (b) JavaScript on, only for the client-rendered carrier: its img is not lazy.
const firstScreenLazy = () => {
  const out = { scrollY, inView: [] };
  for (const i of document.images) {
    const b = i.getBoundingClientRect();
    if (b.width > 0 && b.height > 0 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight) {
      out.inView.push({ src: i.getAttribute('src'), loading: (i.getAttribute('loading') || '').toLowerCase(), carrier: !!i.closest('button[data-chibi="carrier"]') });
    }
  }
  return out;
};
// Guard (I38) so that the check above is not vacuous: the first-screen characters named by plan rows V7 and W1 have an
// img inside the initial viewport of the served HTML (JavaScript off, 1280x800).
// /harbour/ is left out (plan correction after W2: its captain and cardinal are below the 1280x800 first screen).
const FIRST_SCREEN_ROLES = { home: ['captain'], resume: ['engineer'], contact: ['signals'], notFound: ['captain'] };
for (const key of Object.keys(FIRST_SCREEN_ROLES)) {
  test(`T7 (V7, W1) [${PAGES[key].path} 1280x800 JavaScript off] the first-screen characters named by V7/W1 (${FIRST_SCREEN_ROLES[key].join(', ')}) have an img inside the initial viewport of the served HTML (I38)`, async () => {
    const { page, context } = await site.open({ viewport: { width: 1280, height: 800 }, path: PAGES[key].path, javaScriptEnabled: false });
    try {
      const seen = await page.evaluate((roles) => roles.map((role) => [...document.querySelectorAll(`button[data-chibi="${role}"] img`)].some((i) => {
        const b = i.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
      })), FIRST_SCREEN_ROLES[key]);
      const missing = FIRST_SCREEN_ROLES[key].filter((r, i) => !seen[i]);
      assert.deepEqual(missing, [], `no img of button[data-chibi=...] inside the initial viewport for: ${missing.join(', ')}`);
    } finally {
      await context.close();
    }
  });
}
for (const key of FIVE_PAGES) {
  test(`T7 (V7, W1) [${PAGES[key].path} 1280x800 JavaScript off] every img inside the initial viewport of the served HTML is not loading="lazy"`, async () => {
    const { page, context } = await site.open({ viewport: { width: 1280, height: 800 }, path: PAGES[key].path, javaScriptEnabled: false });
    try {
      const r = await page.evaluate(firstScreenLazy);
      assert.equal(r.scrollY, 0, 'scrollY');
      const bad = r.inView.filter((i) => i.loading === 'lazy').map((i) => `${i.src}: loading="lazy" in the served HTML`);
      assert.deepEqual(bad, [], bad.join('\n'));
    } finally {
      await context.close();
    }
  });
  test(`T7 (V7, W1) [${PAGES[key].path} 1280x800 JavaScript on] the client-rendered carrier img is not loading="lazy"`, async () => {
    const { page, context } = await site.open({ viewport: { width: 1280, height: 800 }, path: PAGES[key].path });
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const r = await page.evaluate(firstScreenLazy);
      const carriers = r.inView.filter((i) => i.carrier);
      assert.equal(carriers.length, 1, `carrier img in the initial viewport: ${carriers.length}`);
      assert.notEqual(carriers[0].loading, 'lazy', `${carriers[0].src}: loading="lazy"`);
    } finally {
      await context.close();
    }
  });
}
