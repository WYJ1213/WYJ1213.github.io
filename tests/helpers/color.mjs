// WCAG 2 colour math for plan v6 T7 (contrast rules). Colours are [r, g, b, a] with r,g,b in 0..255, a in 0..1.

export function composite(top, bottom) {
  // Source-over of `top` on an opaque `bottom`; result is opaque.
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
}

export function relativeLuminance([r, g, b]) {
  const ch = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export const WHITE = [255, 255, 255, 1];

// Plan v6: the base is the <html> background composited on white, then the body background,
// then every layer from body's child down to the element itself, in order.
export function effectiveBodyBackground(htmlBg, bodyBg) {
  return composite(bodyBg, composite(htmlBg, WHITE));
}

export function effectiveBackground(htmlBg, bodyBg, layers) {
  let bg = effectiveBodyBackground(htmlBg, bodyBg);
  for (const l of layers) bg = composite(l, bg);
  return bg;
}

// Large text per plan: font-size >= 24px, or >= 18.66px and font-weight >= 700.
export function isLargeText(fontSizePx, fontWeight) {
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
}

export function requiredRatio(fontSizePx, fontWeight) {
  return isLargeText(fontSizePx, fontWeight) ? 3 : 4.5;
}

// Plan v2-6 section 4.5: the base is the <html> background (required to be exactly opaque rgb(11, 23, 38); if it is
// not opaque it is composited on black here, and the separate html-background test fails), then every layer from
// <body> down to the element, in order.
export const BLACK = [0, 0, 0, 1];
export function effectiveBackgroundFromHtml(htmlBg, layers) {
  let bg = composite(htmlBg, BLACK);
  for (const l of layers) bg = composite(l, bg);
  return bg;
}

// Plan v2-6 4.5: background-image may only be `none` or a list of these gradient functions (no image references).
export const GRADIENT_FUNCS = ['linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient'];

// Split a computed CSS value at top-level commas (commas inside parentheses or quotes do not split).
export function splitTopLevel(value) {
  const out = [];
  let depth = 0;
  let quote = null;
  let cur = '';
  for (const ch of String(value)) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Returns null when allowed, otherwise a reason string.
export function backgroundImageProblem(value) {
  const v = String(value).trim();
  if (v === 'none') return null;
  if (/(url|image-set|-webkit-image-set|cross-fade|-webkit-cross-fade|element|-moz-element|paint|image)\(/i.test(v.replace(/(repeating-)?(linear|radial|conic)-gradient\(/gi, 'G('))) {
    return 'references an image (url(), image-set(), cross-fade(), element(), paint() or image())';
  }
  for (const layer of splitTopLevel(v)) {
    const m = /^([a-z-]+)\(/i.exec(layer);
    if (!m || !GRADIENT_FUNCS.includes(m[1].toLowerCase()) || !layer.endsWith(')')) return `layer ${JSON.stringify(layer.slice(0, 60))} is not one of ${GRADIENT_FUNCS.join(', ')}`;
  }
  return null;
}
