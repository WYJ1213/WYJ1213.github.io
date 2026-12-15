// In-page text checks shared by T14, T15, T24 (plan v2-6 section 4.4), T16 (2) and T2.
// `rootTextReport` is passed to page.evaluate and needs BROWSER_HELPERS (window.__norm, __visible, __path).
// Rules (as v1 "T2 matching rules" 2-4 and 6, restricted to one root element):
// - each expected line matches the innermost element whose normalized textContent equals it, one-to-one, in order;
// - the matched element is visible (T2 rule 4) in the current viewport;
// - every visible non-empty text node under the root lies inside a matched element or an allowed decoration;
// - decorations (plan 4.4 whitelist) are given by selector and exact texts (in document order) or by a pattern;
// - `exclude` (nav[data-nav]) is left out of everything (plan 4.4).
export function rootTextReport({ root, lines, decorations = [], exclude = 'nav[data-nav]' }) {
  const norm = window.__norm;
  const rootEl = document.querySelector(root);
  if (!rootEl) return { rootFound: false, lines: [], extra: [], decoProblems: [] };
  const excluded = (el) => !!(exclude && el.closest(exclude));
  const all = [rootEl, ...rootEl.querySelectorAll('*')].filter((el) => !excluded(el));
  const used = new Set();
  let prev = null;
  const results = [];
  for (const line of lines) {
    const cands = all.filter((el) => norm(el.textContent) === line && ![...el.children].some((c) => norm(c.textContent) === line));
    const pick = cands.find((el) => !used.has(el) && (!prev || (prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const entry = { line, found: !!pick, candidates: cands.length };
    if (pick) {
      used.add(pick);
      prev = pick;
      entry.visible = window.__visible(pick);
      entry.path = window.__path(pick);
      entry.tag = pick.tagName.toLowerCase();
    }
    results.push(entry);
  }
  const allowed = new Set();
  const decoProblems = [];
  for (const d of decorations) {
    const els = [...rootEl.querySelectorAll(d.selector)].filter((el) => !excluded(el));
    const texts = els.map((e) => norm(e.textContent));
    if (d.texts) {
      if (JSON.stringify(texts) === JSON.stringify(d.texts)) els.forEach((e) => allowed.add(e));
      else decoProblems.push(`${d.selector}: expected texts ${JSON.stringify(d.texts)}, got ${JSON.stringify(texts)}`);
    }
    if (d.pattern) {
      const re = new RegExp(d.pattern, 'u');
      if (d.count != null && els.length !== d.count) decoProblems.push(`${d.selector}: expected ${d.count} element(s), got ${els.length}`);
      els.forEach((e, i) => {
        if (re.test(texts[i])) allowed.add(e);
        else decoProblems.push(`${d.selector} ${window.__path(e)}: text ${JSON.stringify(texts[i])} does not match ${d.pattern}`);
      });
    }
  }
  const extra = [];
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = norm(n.data);
    if (!t) continue;
    const parent = n.parentElement;
    if (!parent || parent.closest('script,style,noscript,template') || excluded(parent)) continue;
    if (!window.__visible(parent)) continue;
    let ok = false;
    for (let e = parent; !ok && e; e = e === rootEl ? null : e.parentElement) if (used.has(e) || allowed.has(e)) ok = true;
    if (!ok) extra.push({ text: t.slice(0, 100), path: window.__path(parent) });
  }
  return { rootFound: true, lines: results, extra, decoProblems };
}

// Turn a rootTextReport into a list of problem strings (empty = pass).
export function textProblems(r, label) {
  if (!r.rootFound) return [`${label}: root element not found`];
  const p = [];
  for (const e of r.lines) {
    if (!e.found) p.push(`${label}: NOT MATCHED (${e.candidates} innermost candidates): ${JSON.stringify(e.line)}`);
    else if (!e.visible) p.push(`${label}: NOT VISIBLE (${e.path}): ${JSON.stringify(e.line)}`);
  }
  for (const d of r.decoProblems) p.push(`${label}: decoration ${d}`);
  for (const x of r.extra) p.push(`${label}: extra visible text at ${x.path}: ${JSON.stringify(x.text)}`);
  return p;
}

// Morse code line (plan v2-6 4.4): only U+2022, U+2014 and spaces (possibly empty).
export const MORSE_CODE_PATTERN = '^[\\u2022\\u2014 ]*$';
