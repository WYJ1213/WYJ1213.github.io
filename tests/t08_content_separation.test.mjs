// T8 (A8): content separated from code. Plan v7 T8 and D5.
// Protected texts = every expected line, the description, the 5 section titles, every tag, the 4 button texts
// and the 2 sentences of the 404 page. Each must be one complete string literal (after unescaping) in
// src/content/site.ts. Other files under src/: (1) JSX text contains no English letter; (2) no string literal or
// template-literal chunk (after unescaping), trimmed, equals a protected text, and none contains a fragment of
// >= 2 whole words and >= 10 characters of a protected text bounded by non-alphanumerics (plan v7);
// (3) the raw source does not contain any protected text of length >= 12 (plan v7).
// Plan v2-6 T8: the protected texts also include every new text of section 4.1 (helpers/site.mjs v2Texts); the chibi
// aria-labels are protected as complete strings "Play an animation: <role>" (TEST_RECORD I22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC, listFiles, loadCopy, protectedTexts, v2Texts } from './helpers/site.mjs';
import { extractStringLiterals } from './helpers/tsliterals.mjs';
import { lexSource, isJsxFile, isScriptFile, makeLiteralChecker, fragmentsOf } from './helpers/tslex.mjs';

const CONTENT = path.join(SRC, 'content', 'site.ts');
const copy = loadCopy();
const TEXTS = protectedTexts(copy);
const others = () => listFiles(SRC).filter((f) => f !== 'content/site.ts');

test('T8 src/content/site.ts exists', () => {
  assert.ok(fs.existsSync(CONTENT), 'src/content/site.ts not found (plan D5)');
});

test('T8 every protected text (lines, description, titles, tags, buttons, 404 sentences, plan v2-6 4.1 texts) is one complete string literal in src/content/site.ts', () => {
  assert.ok(fs.existsSync(CONTENT), 'src/content/site.ts not found (plan D5)');
  const literals = new Set(extractStringLiterals(fs.readFileSync(CONTENT, 'utf8')));
  const missing = TEXTS.filter((t) => !literals.has(t)).map((t) => JSON.stringify(t));
  assert.deepEqual(missing, [], `${missing.length} of ${TEXTS.length} protected texts are not complete string literals:\n${missing.join('\n')}`);
});

test('T8 (1) JSX text in other src/ files contains no English letter', () => {
  const bad = [];
  for (const f of others().filter(isJsxFile)) {
    const { jsxTexts } = lexSource(fs.readFileSync(path.join(SRC, f), 'utf8'), { jsx: true });
    for (const t of jsxTexts) if (/[A-Za-z]/.test(t)) bad.push(`src/${f}: ${JSON.stringify(t.trim().slice(0, 80))}`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('T8 (2) no string literal or template chunk in other src/ files equals a protected text or contains a >= 2-word, >= 10-character fragment of one (plan v7)', () => {
  const check = makeLiteralChecker(TEXTS);
  const bad = [];
  for (const f of others().filter(isScriptFile)) {
    const { strings, templates } = lexSource(fs.readFileSync(path.join(SRC, f), 'utf8'), { jsx: isJsxFile(f) });
    for (const lit of [...strings, ...templates]) {
      const hit = check(lit);
      if (hit) bad.push(`src/${f}: literal ${JSON.stringify(lit.slice(0, 60))} ${hit.kind === 'equal' ? 'equals' : `contains ${JSON.stringify(hit.fragment)} from`} ${JSON.stringify(hit.text.slice(0, 40))}`);
    }
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('T8 (3) the raw source of other src/ files contains none of the protected texts of length >= 12 (plan v7)', () => {
  const long = TEXTS.filter((t) => t.length >= 12);
  const bad = [];
  for (const f of others()) {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const t of long) if (text.includes(t)) bad.push(`src/${f}: ${JSON.stringify(t)}`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('T8 helper: lexer finds JSX text, attribute strings and template chunks, ignores generics, comparisons, regexes and comments', () => {
  const lx = (s) => lexSource(s, { jsx: true });
  assert.deepEqual(lx('const x = <p className="a">Hello {name} world</p>;'), { strings: ['a'], templates: [], jsxTexts: ['Hello ', ' world'] });
  assert.deepEqual(lx('const [v] = useState<string>("x"); const y = a < b && c > d;'), { strings: ['x'], templates: [], jsxTexts: [] });
  assert.deepEqual(lx('return (<><span>01</span>{items.map((i) => <li key={i}>{i}</li>)}</>);').jsxTexts, ['01']);
  assert.deepEqual(lx("const r = /\"[a-z]'/g; const s = 'ok';").strings, ['ok']);
  assert.deepEqual(lx('const t = `Yanjie ${a + "inner"} (Stephen) Wen`;'), { strings: ['inner'], templates: ['Yanjie ', ' (Stephen) Wen'], jsxTexts: [] });
  assert.deepEqual(lx("const z = <p>Dean's {/* c */}</p>;").jsxTexts, ["Dean's "]);
  assert.deepEqual(lx('const w = cond ? <A/> : <B>x &amp; y</B>;').jsxTexts, ['x & y']);
  assert.deepEqual(lx('export default function L({ c }: LayoutProps<"/">) { return (<html lang="en"><body>{c}</body></html>); }'), { strings: ['/', 'en'], templates: [], jsxTexts: [] });
  assert.deepEqual(lx('<section id="skills"><h2>{t}</h2><p>Software: Python, R</p></section>').jsxTexts, ['Software: Python, R']);
  assert.deepEqual(lx('const e = <a {...ext(h)} href={h} data-cta>{t}</a>;'), { strings: [], templates: [], jsxTexts: [] });
  assert.deepEqual(lexSource('const n: Array<string> = ["Back to home"];', { jsx: false }).strings, ['Back to home']);
});

test('T8 helper: plan v7 literal rule (whole-literal equality, >= 2 whole words, >= 10 chars, alphanumeric boundaries)', () => {
  const T = ['Yanjie (Stephen) Wen', 'Back to home', 'Skills', 'Projects', 'GitHub', 'Python',
    'Led a four-person team to build a discrete-event simulation using daily capacities and transition probabilities derived from 977K hospital task records.'];
  const check = makeLiteralChecker(T);
  // caught
  assert.equal(check('(Stephen) Wen').kind, 'fragment', 'concatenation piece of the name');
  assert.equal(check(' (Stephen) Wen').kind, 'fragment');
  assert.equal(check('Skills').kind, 'equal', 'short text as a whole literal');
  assert.equal(check('  GitHub ').kind, 'equal', 'trimmed equality');
  assert.equal(check('Back to home').kind, 'equal');
  assert.equal(check('go Back to home now').kind, 'fragment');
  assert.equal(check('x: daily capacities.').kind, 'fragment', 'punctuation after the fragment is a boundary');
  // not caught
  assert.equal(check('text-background transition-colors'), null, 'Tailwind class across word boundary (P4)');
  assert.equal(check('flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838]'), null);
  assert.equal(check('Yanjie '), null, 'single word, too short');
  assert.equal(check('moreProjects'), null, 'identifier-like literal is not equal to "Projects"');
  assert.equal(check('Skills section'), null, 'one word only');
  assert.equal(check('xBack to home'), null, 'letter before the fragment');
  assert.equal(check('Back to homes'), null, 'letter after the fragment');
  assert.equal(check('a team to'), null, 'shorter than 10 characters');
  assert.deepEqual(fragmentsOf('Back to home'), ['Back to home']);
  assert.deepEqual(fragmentsOf('Led a four-person team'), ['Led a four-person', 'Led a four-person team', 'a four-person', 'a four-person team', 'four-person team']);
});

test('T8 (plan v2-6) the protected list contains all 4.1 texts (fixture groups nav, quote, subtitles, offDuty, chibi, resumePage, contactPage, harbourPage)', () => {
  const v2 = v2Texts(copy);
  for (const t of [copy.quote.text, copy.contactPage.copyFailure, copy.chibi.roles[0].label, copy.harbourPage.comingSoon, copy.nav.crestLabel, copy.resumePage.previewAlt]) {
    assert.ok(v2.includes(t) && TEXTS.includes(t), `missing ${JSON.stringify(t)}`);
  }
  assert.equal(v2.filter((t) => t.startsWith('Play an animation: ')).length, 9, 'nine chibi aria-labels');
  assert.ok(!TEXTS.includes('captain') && !TEXTS.includes('whale'), 'bare role names (also data-chibi values) are not protected on their own');
});
