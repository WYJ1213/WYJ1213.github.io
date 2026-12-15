// Scanning functions for plan v6 T4 (scan rules), T12 (external references) and T4 href rules.
// Pure functions; the test files decide what to scan. This file is ASCII-only on purpose (plan v6:
// tests/ must not contain CJK characters), so CJK ranges are built from code points at run time.
import fs from 'node:fs';

const cp = (n) => String.fromCodePoint(n);
// CJK class from the plan: U+3400-U+9FFF, U+3000-U+303F, U+FF00-U+FFEF
export const CJK_RE = new RegExp(`[${cp(0x3400)}-${cp(0x9fff)}${cp(0x3000)}-${cp(0x303f)}${cp(0xff00)}-${cp(0xffef)}]`, 'g');
// Han ideographs only (plan v5/v6 exception for framework JS under out/_next/): U+3400-U+9FFF
export const HAN_RE = new RegExp(`[${cp(0x3400)}-${cp(0x9fff)}]`, 'g');

// Phone rules, verbatim from the plan; each is matched independently.
export const PHONE_RES = [
  /(?<![\w+])(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?!\d)/g, // North America
  /(?<![\w+])\+\d{1,3}[ .-]?(?:\d[ .-]?){7,13}\d(?!\d)/g, // with country code
  /(?<![\w.])1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g, // China mobile
  /(?<![\w.])\d{10,15}(?![\w])/g, // bare digit run
];

// Canadian postal code rule, verbatim from the plan; the hex-colour exemption is applied in matchIntervals.
export const POSTAL_RE = /\b[A-Z]\d[A-Z][ -]?\d[A-Z]\d\b/g;
// true when text[index - 1] is "#" and the token starting at index is exactly 6 or 8 hex digits (a CSS/SVG colour).
export function isHexColourAt(text, index) {
  return index > 0 && text[index - 1] === '#' && /^(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})(?![0-9A-Za-z_])/.test(text.slice(index));
}
// Address rules, from the plan.
export const ADDRESS_RES = [
  /\b\d{1,5}\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)*\s+(Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd|Lane|Ln|Way|Court|Ct|Crescent|Cres)\b\.?/g,
  // Canadian postal code. Exemption (user-approved T4 change 2026-12-15 08:40, narrowed by review row R12): a match
  // right after "#" is skipped only when the whole token after "#" is a 6- or 8-digit hex colour (see isHexColourAt).
  POSTAL_RE,
  /\b[A-Z]{2}\s+\d{5}(-\d{4})?\b/g, // US ZIP after a two-letter state
];

function matchIntervals(text, regexes) {
  const iv = [];
  for (const re of regexes) {
    const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (const m of text.matchAll(r)) {
      if (re === POSTAL_RE && isHexColourAt(text, m.index)) continue;
      iv.push([m.index, m.index + m[0].length]);
    }
  }
  return iv;
}

// Merge overlapping intervals (plan: hits of several rules on the same number count once).
export function mergeIntervals(iv) {
  const s = [...iv].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [a, b] of s) {
    if (out.length && a < out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], b);
    else out.push([a, b]);
  }
  return out;
}

// Returns { phones: [{start,end,text}], addresses: [...] }, each list already merged.
export function findPhoneAddress(text) {
  const t = String(text);
  const toHits = (iv) => mergeIntervals(iv).map(([s, e]) => ({ start: s, end: e, text: t.slice(s, e) }));
  return { phones: toHits(matchIntervals(t, PHONE_RES)), addresses: toHits(matchIntervals(t, ADDRESS_RES)) };
}

export function countPhoneAddress(text) {
  const r = findPhoneAddress(text);
  return r.phones.length + r.addresses.length;
}

export function findCJK(text) {
  return [...String(text).matchAll(CJK_RE)].map((m) => m.index);
}

// `label` is the repo-relative POSIX path, e.g. "out/_next/static/chunks/x.js" or "src/app/page.tsx".
export function isFrameworkJs(label) {
  return /^out\/_next\/.*\.js$/i.test(String(label));
}

// Plan v5/v6: framework-generated JS under out/_next/ is checked for Han ideographs only.
export function findCJKForFile(label, text) {
  const re = isFrameworkJs(label) ? HAN_RE : CJK_RE;
  return [...String(text).matchAll(re)].map((m) => m.index);
}

// Forbidden terms come only from the file named by FORBIDDEN_TERMS_FILE (never stored in the repo).
// Missing variable / missing file / empty list -> throw (T4 must fail, not skip).
export function loadForbiddenTerms(env = process.env) {
  const f = env.FORBIDDEN_TERMS_FILE;
  if (!f) throw new Error('FORBIDDEN_TERMS_FILE is not set; T4 requires it (fails instead of skipping)');
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Error('FORBIDDEN_TERMS_FILE points to a file that does not exist');
  const terms = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (terms.length === 0) throw new Error('FORBIDDEN_TERMS_FILE contains no terms');
  return terms;
}

// Case-insensitive substring count per term. Returns [{termIndex, count}] for terms that occur.
// Callers must never print the term text itself, only its 1-based index.
export function findForbidden(text, terms) {
  const hay = String(text).toLowerCase();
  const hits = [];
  terms.forEach((term, i) => {
    const needle = term.toLowerCase();
    let n = 0;
    for (let p = hay.indexOf(needle); p !== -1; p = hay.indexOf(needle, p + needle.length)) n++;
    if (n) hits.push({ termIndex: i + 1, count: n });
  });
  return hits;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: cp(0xa0), copy: cp(0xa9), ndash: cp(0x2013), mdash: cp(0x2014), middot: cp(0xb7) };
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    const v = ENTITIES[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

const TAG_RE = /<[a-zA-Z][^\s/>]*(?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*\s*\/?>/g;
const ATTR_RE = /\s([^\s"'>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

function stripScriptStyle(html) {
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, '');
}

// All start tags with their (entity-decoded) attributes: [{ tag, attrs: { name: value } }].
// Bodies of <script>/<style> are ignored; the <script> start tag itself is kept.
export function parseStartTags(html) {
  const src = String(html)
    .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script\s*>)/gi, '$1$2')
    .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style\s*>)/gi, '$1$2')
    .replace(/<!--[\s\S]*?-->/g, '');
  const tags = [];
  for (const m of src.matchAll(TAG_RE)) {
    const tag = m[0].match(/^<([a-zA-Z][^\s/>]*)/)[1].toLowerCase();
    const attrs = {};
    for (const a of m[0].matchAll(ATTR_RE)) {
      const name = a[1].toLowerCase();
      if (!(name in attrs)) attrs[name] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    }
    tags.push({ tag, attrs });
  }
  return tags;
}

// Plan T4 phone/address source (2): HTML with <script>/<style> blocks and all tags removed,
// plus alt/title/aria-label attribute values and <meta content> values.
export function htmlHumanText(html) {
  const s = stripScriptStyle(html);
  const attrs = [];
  for (const m of s.matchAll(TAG_RE)) {
    const tag = m[0];
    const isMeta = /^<meta\b/i.test(tag);
    for (const a of tag.matchAll(ATTR_RE)) {
      const name = a[1].toLowerCase();
      const val = a[2] ?? a[3] ?? a[4] ?? '';
      if (name === 'alt' || name === 'title' || name === 'aria-label' || (isMeta && name === 'content')) attrs.push(decodeEntities(val));
    }
  }
  const text = decodeEntities(s.replace(TAG_RE, ' ').replace(/<\/[a-zA-Z][^>]*>/g, ' ').replace(/<[^>]*>/g, ' '));
  return [text, ...attrs].join('\n');
}

// Plan v6 T4 phone/address source (6): every href attribute value in the HTML.
export function htmlHrefs(html) {
  return parseStartTags(html).filter((t) => 'href' in t.attrs).map((t) => t.attrs.href);
}

export function hasTelLink(html) {
  return /href\s*=\s*["']?\s*tel:/i.test(String(html));
}

// Plan v6 T4: every href must start with "/", "#", "https://" or "mailto:".
export function hrefProtocolOk(href) {
  return /^(\/|#|https:\/\/|mailto:)/.test(String(href));
}

// Plan v6 T12: a reference "points outside" when it starts with http://, https:// or //.
export function isExternalRef(url) {
  return /^\s*(https?:)?\/\//i.test(String(url));
}

// Plan v6 T12: <script src>, <link href>, <img src>, <source src/srcset>, <iframe src> pointing outside.
export function externalRefs(html) {
  const bad = [];
  for (const { tag, attrs } of parseStartTags(html)) {
    const check = (attr, value) => { if (isExternalRef(value)) bad.push(`<${tag} ${attr}="${value}">`); };
    if (tag === 'script' && 'src' in attrs) check('src', attrs.src);
    if (tag === 'link' && 'href' in attrs) check('href', attrs.href);
    if (tag === 'img' && 'src' in attrs) check('src', attrs.src);
    if (tag === 'iframe' && 'src' in attrs) check('src', attrs.src);
    if (tag === 'source') {
      if ('src' in attrs) check('src', attrs.src);
      if ('srcset' in attrs) for (const part of attrs.srcset.split(',')) check('srcset', part.trim().split(/\s+/)[0] || '');
    }
  }
  return bad;
}
