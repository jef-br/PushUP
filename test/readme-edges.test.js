'use strict';
// BL85: the README "Hard edges" bullet quotes figures from docs/EDGES.md. This test looks each quoted figure up in
// the EDGES.md section that holds it (by heading text and table row text, not by line number) and checks that the
// README's number is that value rounded to the README's own number of decimals. A re-run that changes a table
// without the README (or the reverse) fails here, naming the README bullet and the EDGES.md section.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const edges = fs.readFileSync(path.join(root, 'docs', 'EDGES.md'), 'utf8');

// The bullet that starts with the bold text "Hard edges", up to the next top-level bullet.
function bullet(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`- **${name}**`));
  if (start < 0) throw new Error(`README has no "- **${name}**" bullet`);
  let end = start + 1;
  while (end < lines.length && !/^- \*\*/.test(lines[end]) && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start, end).join('\n');
}

// Text of the section with this heading, up to the next heading of any level (so a "##" section does not
// swallow its "###" subsections, which hold other tables with the same row labels).
function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`docs/EDGES.md has no heading "${heading}"`);
  let end = start + 1;
  while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start + 1, end).join('\n');
}

// Cells of the first table row whose first cells are `lead` (e.g. ['2.5', '`fast`']).
function tableRow(sectionText, lead) {
  for (const l of sectionText.split(/\r?\n/)) {
    if (!l.startsWith('|')) continue;
    const cells = l.split('|').slice(1, -1).map((c) => c.trim());
    if (lead.every((v, i) => cells[i] === v)) return cells;
  }
  throw new Error(`no table row starting with ${lead.join(' | ')}`);
}

// The leading number of a table cell: "5.80 % (12650)" is 5.8, "31" is 31.
const num = (s) => Number(/^\**\s*(\d+(?:\.\d+)?)/.exec(String(s).trim())[1]);
const decimals = (s) => (String(s).split('.')[1] || '').length;

// The figures. `readme` has one capture group (the number as written); `doc(sectionText)` returns the EDGES.md value.
// `where` names the EDGES.md section the value must come from (not anywhere in the file).
const SYNTH = 'Results';
const THIN = 'Thin real features (BL78)';
const HIGH = 'High mode (BL81)';
const CV2 = 'Real photos (CV2)';
const CV3 = 'Beside the edge, with a positive control (CV3)';
// BL86: figures derived from several table rows are computed here, not typed in.
const rows = (s, feature, method) => s.split(/\r?\n/).filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim())).filter((c) => c[0] === feature && c[2] === method);
const widths = (method) => (s) => rows(s, 'step', method).map((c) => num(c[6]));
const overshootGaps = (s) => ['step', 'line', 'disc'].flatMap((f) => rows(s, f, 'fast').map((c, i) => num(c[5]) - num(rows(s, f, 'lanczos')[i][5])));
const photoRow = (method, col) => (s) => num(tableRow(s, ['real photos', 'beside the edge', method])[col]);
const pct = (lead, col) => (s) => num(tableRow(s, lead)[col]);
const FIGURES = [
  { name: '1 px line worst case at factor 2.5 (bytes below the dark level)', readme: /([\d.]+) bytes below the dark level/, where: SYNTH, doc: (s) => num(tableRow(s, ['line', '2.5', 'fast'])[3]) },
  { name: '`fast` share > 8 levels, factor 2.5, 400 px', readme: /`fast` goes more than 8 levels below the reference's dark level for ([\d.]+) % of the feature pixels/, where: THIN, doc: pct(['2.5', '`fast`'], 3) },
  { name: 'Lanczos share > 8 levels, factor 2.5, 400 px', readme: /from a 400 px input \(Lanczos ([\d.]+) %\)/, where: THIN, doc: pct(['2.5', 'Lanczos'], 3) },
  { name: '`fast` share > 24 levels, factor 2.5, 400 px', readme: /more than 24 levels for ([\d.]+) % \(Lanczos/, where: THIN, doc: pct(['2.5', '`fast`'], 5) },
  { name: 'Lanczos share > 24 levels, factor 2.5, 400 px', readme: /more than 24 levels for [\d.]+ % \(Lanczos ([\d.]+) %\)/, where: THIN, doc: pct(['2.5', 'Lanczos'], 5) },
  { name: 'positive control of `fast` at factor 2.5 (levels)', readme: /\(a pasted 1 px line\) reads ([\d.]+) levels/, where: THIN, doc: (s) => num(/\*\*([\d.]+)\*\*/.exec(s)[1]) },
  { name: '`high` share > 8 levels, factor 2.5, first 10 images', readme: /is worse: ([\d.]+) % of the feature pixels more than 8 levels below/, where: HIGH, doc: pct(['2.5', '`high`'], 3) },
  { name: '`high` share > 24 levels', readme: /more than 8 levels below, ([\d.]+) % more than 24/, where: HIGH, doc: pct(['2.5', '`high`'], 5) },
  { name: '`fast` share > 8 levels on the same 10 images', readme: /against ([\d.]+) % and [\d.]+ % for `fast`/, where: HIGH, doc: pct(['2.5', '`fast`'], 3) },
  { name: '`fast` share > 24 levels on the same 10 images', readme: /against [\d.]+ % and ([\d.]+) % for `fast`/, where: HIGH, doc: pct(['2.5', '`fast`'], 5) },
  { name: 'positive control of `high` (lower bound, levels)', readme: /so its ([\d.]+) is a lower bound/, where: HIGH, doc: (s) => num(/`high` \*\*([\d.]+)\*\*/.exec(s)[1]) },
  // BL86: the rest of the bullet.
  { name: 'smallest `fast` minus Lanczos overshoot over the six step / line / disc pairs (bytes)', readme: /by (\d+) to \d+ bytes on a/, where: SYNTH, doc: (s) => Math.min(...overshootGaps(s)) },
  { name: 'largest `fast` minus Lanczos overshoot over the six pairs (bytes)', readme: /by \d+ to (\d+) bytes on a/, where: SYNTH, doc: (s) => Math.max(...overshootGaps(s)) },
  { name: 'contrast of the synthetic features (light minus dark, bytes)', readme: /on a (\d+)-byte contrast/, where: CV3, doc: (s) => { const m = /dark (\d+) \| light (\d+)/.exec(s); return Number(m[2]) - Number(m[1]); } },
  { name: 'narrowest `fast` step edge (output px)', readme: /\(a step edge ([\d.]+) to [\d.]+ px wide/, where: SYNTH, doc: (s) => Math.min(...widths('fast')(s)) },
  { name: 'widest `fast` step edge (output px)', readme: /\(a step edge [\d.]+ to ([\d.]+) px wide/, where: SYNTH, doc: (s) => Math.max(...widths('fast')(s)) },
  { name: 'narrowest Lanczos step edge (output px)', readme: /against ([\d.]+) to [\d.]+\)/, where: SYNTH, doc: (s) => Math.min(...widths('lanczos')(s)) },
  { name: 'widest Lanczos step edge (output px)', readme: /against [\d.]+ to ([\d.]+)\)/, where: SYNTH, doc: (s) => Math.max(...widths('lanczos')(s)) },
  { name: 'real photos checked', readme: /A check on (\d+) real photos/, where: CV2, doc: (s) => Number(/Images used: (\d+) of/.exec(s)[1]) },
  { name: 'largest overshoot beside the edge, `fast` (levels)', readme: /at most (\d+) levels for `fast`/, where: CV3, doc: photoRow('`fast`', 6) },
  { name: 'largest overshoot beside the edge, Lanczos (levels)', readme: /, (\d+) for Lanczos, in under/, where: CV3, doc: photoRow('Lanczos', 6) },
  // "under 1 %": both shares of samples above 4 levels must be below the README's bound (a bound, not a rounded value).
  { name: 'share of samples above 4 levels beside the edge, both methods (bound)', readme: /in under (\d+) % of the samples/, where: CV3, bound: true, doc: (s) => Math.max(photoRow('`fast`', 4)(s), photoRow('Lanczos', 4)(s)) },
  { name: 'positive control of the real-photo edge check (levels)', readme: /read only (\d+) levels/, where: CV3, doc: (s) => num(tableRow(s, ['control', 'beside the edge', '`fast`'])[3]) },
];

// Returns a list of problems (empty = every README figure is the EDGES.md value rounded the README's way).
function figureProblems(readmeText, edgesText, figures) {
  const b = bullet(readmeText, 'Hard edges');
  const problems = [];
  for (const f of figures) {
    const m = f.readme.exec(b);
    if (!m) { problems.push(`README "Hard edges" bullet: figure "${f.name}" not found (pattern ${f.readme})`); continue; }
    let value;
    try { value = f.doc(section(edgesText, f.where)); } catch (e) { problems.push(`docs/EDGES.md "${f.where}": no value for "${f.name}" (${e.message})`); continue; }
    const shown = Number(m[1]);
    if (f.bound) {
      if (!(value < shown)) problems.push(`README "Hard edges" bullet says under ${m[1]} for "${f.name}" but docs/EDGES.md "${f.where}" has ${value}`);
      continue;
    }
    const rounded = Number(value.toFixed(decimals(m[1])));
    if (rounded !== shown) problems.push(`README "Hard edges" bullet says ${m[1]} for "${f.name}" but docs/EDGES.md "${f.where}" has ${value} (rounds to ${rounded})`);
  }
  return problems;
}

test('every figure of the README "Hard edges" bullet agrees with the EDGES.md section that holds it', () => {
  assert.deepStrictEqual(figureProblems(readme, edges, FIGURES), []);
});

// GitHub's anchor for a heading: lower case, punctuation other than hyphens removed, spaces to hyphens.
const slug = (h) => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

test('the EDGES.md anchors the bullet links to exist as headings', () => {
  const b = bullet(readme, 'Hard edges');
  const anchors = [...b.matchAll(/docs\/EDGES\.md#([\w-]+)/g)].map((m) => m[1]);
  assert.ok(anchors.includes('real-photos-cv2') && anchors.includes('thin-real-features-bl78'), `anchors found: ${anchors}`);
  const slugs = edges.split(/\r?\n/).filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+\s*/, '')));
  for (const a of anchors) assert.ok(slugs.includes(a), `README "Hard edges" links docs/EDGES.md#${a}, which is not a heading there`);
});

test('the check reports a changed figure, a missing figure and a missing section, and accepts a match', () => {
  const md = '- **Hard edges** here `fast` goes more than 8 levels below the reference\'s dark level for 5.8 % of the feature pixels, 31 bytes below the dark level.\n- **Next** bullet 99 bytes below the dark level.';
  const doc = (v, extra = '') => `## Thin real features (BL78)\n\n| factor | method | n | > 8 | > 16 | > 24 |\n| --- | --- | --- | --- | --- | --- |\n| 2.5 | \`fast\` | 10 | ${v} % (5) | 1 % (1) | 1 % (1) |\n${extra}\n## Results\n\n| feature | factor | method | below 40 |\n|---|---|---|---|\n| line | 2.5 | fast | 31 |\n`;
  const figs = [
    { name: 'share', readme: /`fast` goes more than 8 levels below the reference's dark level for ([\d.]+) %/, where: 'Thin real features (BL78)', doc: pct(['2.5', '`fast`'], 3) },
    { name: 'line', readme: /([\d.]+) bytes below the dark level/, where: 'Results', doc: (s) => num(tableRow(s, ['line', '2.5', 'fast'])[3]) },
  ];
  assert.deepStrictEqual(figureProblems(md, doc('5.84'), figs), []);
  assert.deepStrictEqual(figureProblems(md, doc('6.20'), figs), ['README "Hard edges" bullet says 5.8 for "share" but docs/EDGES.md "Thin real features (BL78)" has 6.2 (rounds to 6.2)']);
  assert.deepStrictEqual(figureProblems(md.replace('5.8 %', 'five %'), doc('5.80'), figs).length, 1);
  assert.match(figureProblems(md, doc('5.80').replace('## Results', '## Other'), figs)[0], /docs\/EDGES\.md "Results": no value for "line"/);
  // A figure is looked up in the section named: the same row text in another section does not count.
  const wrongSection = doc('5.80').replace('| line | 2.5 | fast | 31 |', '| line | 2.5 | fast | 40 |');
  assert.match(figureProblems(md, wrongSection, figs)[0], /says 31 for "line" but docs\/EDGES\.md "Results" has 40/);
  // A derived figure (computed from several rows) is reported when a row changes.
  const tbl = (w) => `## Results\n\n| feature | factor | method | b | a | overshoot | width |\n|---|---|---|---|---|---|---|\n| step | 1.5 | fast | 1 | 1 | 12 | ${w} |\n| step | 1.5 | lanczos | 1 | 1 | 10 | 1.44 |\n| step | 2.5 | fast | 1 | 1 | 17 | 0.97 |\n| step | 2.5 | lanczos | 1 | 1 | 13 | 1.81 |\n`;
  const dmd = '- **Hard edges** a step edge 0.97 to 0.99 px wide against 1.44 to 1.81)';
  const dfigs = [{ name: 'narrowest', readme: /\(?a step edge ([\d.]+) to [\d.]+ px wide/, where: 'Results', doc: (s) => Math.min(...widths('fast')(s)) }];
  assert.deepStrictEqual(figureProblems(dmd, tbl('0.99'), dfigs), []);
  assert.match(figureProblems(dmd, tbl('0.90').replace('| 0.97 |\n', '| 0.95 |\n'), dfigs)[0], /says 0\.97 for "narrowest" but docs\/EDGES\.md "Results" has 0\.9/);
  // A bound is violated when the doc value reaches it.
  const bfigs = [{ name: 'share', readme: /under (\d+) %/, where: 'Results', bound: true, doc: () => 1.2 }];
  assert.match(figureProblems('- **Hard edges** in under 1 % of', tbl('0.99'), bfigs)[0], /says under 1 for "share" but docs\/EDGES\.md "Results" has 1\.2/);
});
