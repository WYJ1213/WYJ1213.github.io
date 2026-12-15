// Extract the values of complete string literals from TypeScript source (plan v4 T8).
// Handles '...', "...", and template literals without ${} substitutions; skips comments.
// Template literals with substitutions are not complete string literals and are not returned
// (their nested expressions are still scanned for literals).

export function unescape(body) {
  return body.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (m, e) => {
    if (e[0] === 'u' && e[1] === '{') return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e[0] === 'u' && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'x' && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
    switch (e) {
      case 'n': return '\n';
      case 'r': return '\r';
      case 't': return '\t';
      case 'b': return '\b';
      case 'f': return '\f';
      case 'v': return '\v';
      case '0': return '\0';
      case '\n': case '\r\n': case '\r': case ' ': case ' ': return '';
      default: return e;
    }
  });
}

export function extractStringLiterals(src) {
  const out = [];
  let i = 0;
  const n = src.length;

  function readQuoted(q) {
    // src[i] === q
    let j = i + 1;
    while (j < n && src[j] !== q) {
      if (src[j] === '\\') j += 2;
      else j++;
    }
    out.push(unescape(src.slice(i + 1, j)));
    i = j + 1;
  }

  function readTemplate() {
    // src[i] === '`'
    let j = i + 1;
    let raw = '';
    let hasSubst = false;
    while (j < n && src[j] !== '`') {
      if (src[j] === '\\') { raw += src.slice(j, j + 2); j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        hasSubst = true;
        i = j + 2;
        scan('}');
        j = i; // positioned after the closing brace
        continue;
      }
      raw += src[j];
      j++;
    }
    if (!hasSubst) out.push(unescape(raw.replace(/\r\n?/g, '\n')));
    i = j + 1;
  }

  // Scan code until `stop` at depth 0 (used for ${...}); stop === null scans to the end.
  function scan(stop) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? n : e; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? n : e + 2; continue; }
      if (c === '"' || c === "'") { readQuoted(c); continue; }
      if (c === '`') { readTemplate(); continue; }
      if (stop) {
        if (c === '{') depth++;
        else if (c === '}') {
          if (depth === 0) { i++; return; }
          depth--;
        }
      }
      i++;
    }
  }

  scan(null);
  return out;
}
