// Small TypeScript/TSX lexer for plan v6 T8 (checks on src/ files other than src/content/site.ts).
// Only Node built-ins are allowed in tests, so this is a hand-written scanner, not the TypeScript compiler.
// It returns:
//   strings   - cooked values of '...' and "..." literals, including JSX attribute strings
//   templates - cooked static chunks of template literals (each chunk between ${...} separately)
//   jsxTexts  - JSX text between tags, with HTML entities decoded
// Known limits (documented in TEST_RECORD.md): a "<" is treated as the start of JSX only in .tsx/.jsx files
// and only after an operator, an opening bracket, "=>", or the keywords return/yield/await/case/default/else/do;
// a "/" is treated as a regular expression after an operator or opening bracket.
import { unescape } from './tsliterals.mjs';
import { decodeEntities } from './scan.mjs';

const JSX_KEYWORDS = new Set(['return', 'yield', 'await', 'case', 'default', 'else', 'do', 'typeof', 'void', 'in', 'of', 'new', 'delete', 'throw']);
const isIdStart = (c) => /[A-Za-z_$]/.test(c);
const isId = (c) => /[A-Za-z0-9_$]/.test(c);

export function lexSource(src, { jsx = false } = {}) {
  const strings = [];
  const templates = [];
  const jsxTexts = [];
  const n = src.length;
  let i = 0;
  // prev: last significant token: { kind: 'ident'|'num'|'str'|'punct'|'close'|'jsx', value }
  let prev = null;

  const exprAllowed = () => {
    if (!prev) return true;
    if (prev.kind === 'punct') return true;
    if (prev.kind === 'ident') return JSX_KEYWORDS.has(prev.value);
    return false; // num, str, close ) ] }, jsx
  };

  function skipWs() {
    while (i < n && /\s/.test(src[i])) i++;
  }

  function skipComment() {
    if (src[i] === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? n : e; return true; }
    if (src[i] === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? n : e + 2; return true; }
    return false;
  }

  function readQuoted(q) {
    let j = i + 1;
    while (j < n && src[j] !== q && src[j] !== '\n') {
      if (src[j] === '\\') j += 2;
      else j++;
    }
    strings.push(unescape(src.slice(i + 1, j)));
    i = j + 1;
    prev = { kind: 'str' };
  }

  function readTemplate() {
    let j = i + 1;
    let raw = '';
    while (j < n && src[j] !== '`') {
      if (src[j] === '\\') { raw += src.slice(j, j + 2); j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        templates.push(unescape(raw.replace(/\r\n?/g, '\n')));
        raw = '';
        i = j + 2;
        prev = { kind: 'punct', value: '{' };
        scanCode(true);
        j = i;
        continue;
      }
      raw += src[j];
      j++;
    }
    templates.push(unescape(raw.replace(/\r\n?/g, '\n')));
    i = j + 1;
    prev = { kind: 'str' };
  }

  function readRegex() {
    let j = i + 1;
    let inClass = false;
    while (j < n && src[j] !== '\n') {
      const c = src[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
      j++;
    }
    j++;
    while (j < n && /[a-z]/i.test(src[j])) j++;
    i = j;
    prev = { kind: 'str' };
  }

  // JSX element starting at src[i] === '<'.
  function readJsxElement() {
    i++; // after '<'
    skipWs();
    if (src[i] === '>') { i++; readJsxChildren(); prev = { kind: 'jsx' }; return; } // fragment
    while (i < n && /[A-Za-z0-9_.:\-$]/.test(src[i])) i++; // tag name
    // attributes
    for (;;) {
      skipWs();
      if (i >= n) return;
      if (skipComment()) continue;
      if (src[i] === '/' && src[i + 1] === '>') { i += 2; prev = { kind: 'jsx' }; return; }
      if (src[i] === '>') { i++; readJsxChildren(); prev = { kind: 'jsx' }; return; }
      if (src[i] === '{') { i++; prev = { kind: 'punct', value: '{' }; scanCode(true); continue; }
      // attribute name
      const start = i;
      while (i < n && !/[\s=/>{]/.test(src[i])) i++;
      if (i === start) { i++; continue; }
      skipWs();
      if (src[i] === '=') {
        i++;
        skipWs();
        if (src[i] === '"' || src[i] === "'") {
          const q = src[i];
          const e = src.indexOf(q, i + 1);
          const end = e === -1 ? n : e;
          strings.push(decodeEntities(src.slice(i + 1, end)));
          i = end + 1;
        } else if (src[i] === '{') {
          i++;
          prev = { kind: 'punct', value: '{' };
          scanCode(true);
        } else if (src[i] === '<') {
          readJsxElement();
        }
      }
    }
  }

  function readJsxChildren() {
    let text = '';
    const flush = () => { if (text) jsxTexts.push(decodeEntities(text)); text = ''; };
    while (i < n) {
      const c = src[i];
      if (c === '{') { flush(); i++; prev = { kind: 'punct', value: '{' }; scanCode(true); continue; }
      if (c === '<') {
        flush();
        if (src[i + 1] === '/') { const e = src.indexOf('>', i); i = e === -1 ? n : e + 1; return; }
        readJsxElement();
        continue;
      }
      text += c;
      i++;
    }
    flush();
  }

  // Scan code; when `nested` is true, return after the matching '}'.
  function scanCode(nested) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (skipComment()) continue;
      if (c === '"' || c === "'") { readQuoted(c); continue; }
      if (c === '`') { readTemplate(); continue; }
      if (isIdStart(c)) {
        let j = i;
        while (j < n && isId(src[j])) j++;
        prev = { kind: 'ident', value: src.slice(i, j) };
        i = j;
        continue;
      }
      if (/[0-9]/.test(c)) {
        let j = i;
        while (j < n && /[0-9A-Za-z_.]/.test(src[j])) j++;
        prev = { kind: 'num' };
        i = j;
        continue;
      }
      if (c === '/' && exprAllowed()) { readRegex(); continue; }
      if (c === '<' && jsx && exprAllowed() && /[A-Za-z>]/.test(src[i + 1] || '')) { readJsxElement(); continue; }
      if (c === '{' || c === '(' || c === '[') {
        if (c === '{') depth++;
        prev = { kind: 'punct', value: c };
        i++;
        continue;
      }
      if (c === '}') {
        if (nested && depth === 0) { i++; prev = { kind: 'close' }; return; }
        depth--;
        prev = { kind: 'close' };
        i++;
        continue;
      }
      if (c === ')' || c === ']') { prev = { kind: 'close' }; i++; continue; }
      prev = { kind: 'punct', value: c };
      i++;
    }
  }

  scanCode(false);
  return { strings, templates, jsxTexts };
}

export function isJsxFile(name) {
  return /\.(tsx|jsx)$/i.test(name);
}

export function isScriptFile(name) {
  return /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/i.test(name);
}

// Plan v7 T8 (2): a literal (after unescaping) violates the rule when
//   (a) after trimming it equals one of the protected texts (any length), or
//   (b) it contains a fragment of a protected text made of >= 2 consecutive whole words (words = split on
//       spaces, punctuation stays inside the word) with total length >= 10, and the characters right before and
//       right after the fragment inside the literal are not letters or digits.
// Returns { kind: 'equal' | 'fragment', fragment, text } for the first violation, or null.
const ALNUM = /[\p{L}\p{N}]/u;

export function fragmentsOf(text, minWords = 2, minLen = 10) {
  const words = String(text).split(' ').filter(Boolean);
  const out = [];
  for (let a = 0; a < words.length; a++) {
    for (let b = a + minWords; b <= words.length; b++) {
      const f = words.slice(a, b).join(' ');
      if (f.length >= minLen) out.push(f);
    }
  }
  return out;
}

export function makeLiteralChecker(protectedTexts) {
  const exact = new Set(protectedTexts);
  const frags = [];
  for (const t of protectedTexts) for (const f of fragmentsOf(t)) frags.push({ f, t });
  return (literal) => {
    const s = String(literal);
    if (exact.has(s.trim())) return { kind: 'equal', fragment: s.trim(), text: s.trim() };
    if (s.length < 10) return null;
    for (const { f, t } of frags) {
      for (let p = s.indexOf(f); p !== -1; p = s.indexOf(f, p + 1)) {
        const before = p > 0 ? s[p - 1] : '';
        const after = p + f.length < s.length ? s[p + f.length] : '';
        if (!(before && ALNUM.test(before)) && !(after && ALNUM.test(after))) return { kind: 'fragment', fragment: f, text: t };
      }
    }
    return null;
  };
}
