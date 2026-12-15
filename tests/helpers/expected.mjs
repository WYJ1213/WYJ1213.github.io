// Expected visible lines per page (plan v2-6 sections 4.1, 4.4 and the T2, T14, T15, T24 rows), shared by several test
// files (test files must not import each other: node:test would register their tests twice).
import { loadCopy } from './site.mjs';
import { MORSE_CODE_PATTERN } from './text.mjs';

const copy = loadCopy();
const { resumePage: R, contactPage: C, harbourPage: H } = copy;

// Plan row A2: a dated copy line "<detail> · <date>" is shown as a date row (the pill, before the h3) and a detail row
// (the org line, without the trailing "·"). The split is at the last " · " of the fixture line; the copy is unchanged.
export const DATE_SEP = ' \u00b7 ';
export function splitDated(line) {
  const i = line.lastIndexOf(DATE_SEP);
  if (i < 0) return null;
  return { detail: line.slice(0, i), date: line.slice(i + DATE_SEP.length) };
}
// Timeline lines in page order (A2): every [title, dated line] pair becomes [date, title, detail]; other lines stay.
// A dated line must follow a title and its date part must contain a 4-digit year (fixture shape check).
export function timelineLines(lines) {
  const out = [];
  for (const [k, l] of lines.entries()) {
    const d = splitDated(l);
    if (!d) { out.push(l); continue; }
    if (k === 0 || splitDated(lines[k - 1])) throw new Error(`dated line without a title before it: ${JSON.stringify(l)}`);
    if (!/\b(19|20)\d\d\b/.test(d.date)) throw new Error(`no year in the date part of ${JSON.stringify(l)}`);
    const title = out.pop();
    out.push(d.date, title, d.detail);
  }
  return out;
}
export const EXPERIENCE_LINES = timelineLines(copy.experience.lines);
export const EDUCATION_LINES = timelineLines(copy.education.lines);

// T14: h1, subtitle, Download PDF, Open in a new tab, then the three cards (title, content). The contents reuse the
// hero degree line, the hero looking-for sentence and the list after the colon of the Skills "Software" line
// (planner answer Q4, plan 4.1).
export const RESUME_LINES = [R.heading, R.subtitle, R.download, R.openPdf, R.cards[0].title, copy.hero.lines[1],
  R.cards[1].title, copy.hero.lines[3], R.cards[2].title, R.cards[2].content];
export const RESUME_DECORATIONS = [{ selector: '[data-badge]', texts: [R.badge] }];

// T15: the 4.1 Contact texts in 4.1/4.2 order, status texts excluded (status empty before copying).
export const CONTACT_LINES = [C.heading, C.subtitle, C.kicker, C.email, C.copyButton, C.mailtoButton, C.lighthouseCaption,
  ...C.links.flatMap((l) => [l.title, l.text]), C.crewCaption];
export const CONTACT_DECORATIONS = [
  { selector: '[data-badge]', texts: [C.badge] },
  { selector: '[data-morse-letter]', texts: C.morseLetters },
  { selector: '[data-morse-code]', pattern: MORSE_CODE_PATTERN, count: 1 },
];

// T24: the 4.1 Harbour texts in order (naval game B plan 4.10 item 2: new status sentence, "coming soon" removed).
export const HARBOUR_LINES = [H.heading, H.subtitle, H.kicker, H.gameTitle, H.gameText, H.launch, H.crewCaption];
export const HARBOUR_DECORATIONS = [{ selector: '[data-badge]', texts: [H.badge] }];

// Home page: every T2 expected line in document order (used by T16 (2)).
export const HOME_LINES = [
  copy.quote.text, copy.quote.attribution, ...copy.hero.lines,
  copy.subtitles.projects, ...copy.projects.flatMap((p) => p.lines),
  copy.subtitles.moreProjects, ...copy.moreProjects.flatMap((p) => p.lines),
  copy.subtitles.experience, ...EXPERIENCE_LINES, // A2 order: date -> title -> detail
  copy.subtitles.education, ...EDUCATION_LINES,
  copy.subtitles.skills, ...copy.skills.lines,
  copy.offDuty.heading, copy.subtitles.offDuty, ...copy.offDuty.captions,
  copy.offDuty.console.kicker, copy.offDuty.console.title, copy.offDuty.console.text, copy.offDuty.console.launch,
  ...copy.footer.lines,
];
