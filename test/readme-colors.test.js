'use strict';
// BL87: the README "Flat saturated colours" bullet quotes figures from docs/COLOR.md. This test looks each figure up in
// the COLOR.md section that holds it (by heading text and table row text, not by line number) and checks that the
// README's number is that value rounded to the README's own number of decimals. A re-run that changes a table without
// the README (or the reverse) fails here, naming the README bullet and the COLOR.md section.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const color = fs.readFileSync(path.join(root, 'docs', 'COLOR.md'), 'utf8');

const BULLET = 'Flat saturated colours';

// The bullet that starts with the bold text, up to the next top-level bullet or heading.
function bullet(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`- **${name}**`));
  if (start < 0) throw new Error(`README has no "- **${name}**" bullet`);
  let end = start + 1;
  while (end < lines.length && !/^- \*\*/.test(lines[end]) && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start, end).join('\n').replace(/\s*\n\s*/g, ' ');
}

// Text of the section with this heading, up to the next heading of any level.
function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`docs/COLOR.md has no heading "${heading}"`);
  let end = start + 1;
  while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start + 1, end).join('\n');
}

const tableRows = (s) => s.split(/\r?\n/).filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
function tableRow(sectionText, lead) {
  const r = tableRows(sectionText).find((cells) => lead.every((v, i) => cells[i] === v));
  if (!r) throw new Error(`no table row starting with ${lead.join(' | ')}`);
  return r;
}

// Numbers of a cell such as "5/5/29" or "-1.09" (the doc uses U+2212 for minus).
const nums = (s) => String(s).replace(/−/g, '-').match(/-?\d+(?:\.\d+)?/g).map(Number);
const decimals = (s) => (String(s).replace(/−/g, '-').split('.')[1] || '').length;
const readmeNum = (s) => Number(String(s).replace(/−/g, '-'));

const RES = 'Results';
const REAL = 'Real photos (BL13)';
const shipped = (s, colour) => nums(tableRow(s, [colour])[1]);      // shipped max dev R/G/B
const awayFromBorder = (s, colour) => nums(tableRow(s, [colour])[4]);
const interior = (s, colour) => nums(tableRow(s, [colour])[3]).map(Math.abs); // model-only |mean shift|
const real = (region, method, ch, col) => (s) => nums(tableRow(s, [region, method, ch])[col])[0];

// `readme` has one capture group (the number as written); `doc(sectionText)` returns the COLOR.md value; `where` is the
// COLOR.md section it must come from. `bound`: the README number is an upper bound on the doc value, not a rounding of it.
const FIGURES = [
  { name: 'number of uniform test colours', readme: /on (\d+) uniform test colours/, where: RES, doc: (s) => tableRows(s).filter((c) => /^\d+,\d+,\d+$/.test(c[0])).length },
  { name: 'largest single-channel shift of the shipped pipeline (bytes)', readme: /colours is (\d+) bytes/, where: RES, doc: (s) => Math.max(...tableRows(s).filter((c) => /^\d+,\d+,\d+$/.test(c[0])).flatMap((c) => nums(c[1]))) },
  { name: 'blue channel of magenta 255,0,255 (bytes)', readme: /\(the blue channel of magenta,\s+255,0,255\)/, where: RES, doc: (s) => shipped(s, '255,0,255')[2], fixed: 29 },
  { name: 'saturated green 0,255,0 largest shift (bytes)', readme: /, (\d+) on saturated green/, where: RES, doc: (s) => Math.max(...shipped(s, '0,255,0')) },
  { name: 'magenta more than 16 px from the border, model alone (bytes)', readme: /magenta (\d+) bytes\)/, where: RES, doc: (s) => Math.max(...awayFromBorder(s, '255,0,255')) },
  { name: 'saturated green interior shift, smallest (bytes)', readme: /also shifts by\s+(\d+) to \d+ bytes in the interior/, where: RES, doc: (s) => Math.min(...awayFromBorder(s, '0,255,0')) },
  { name: 'saturated green interior shift, largest (bytes)', readme: /also shifts by\s+\d+ to (\d+) bytes in the interior/, where: RES, doc: (s) => Math.max(...awayFromBorder(s, '0,255,0')) },
  { name: 'real photos: `fast` bias in red (bytes)', readme: /mean bias of about (\S+) byte in red/, where: REAL, doc: real('whole image', '`fast`', 'R', 3) },
  { name: 'real photos: `fast` bias in green (bytes)', readme: /about (\S+) byte in red and green/, where: REAL, doc: real('whole image', '`fast`', 'G', 3) },
  { name: 'real photos: Lanczos bias in red (bytes)', readme: /\(Lanczos (\S+)\), none in blue/, where: REAL, doc: real('whole image', 'Lanczos', 'R', 3) },
  { name: 'real photos: `fast` bias in blue (bound, bytes)', readme: /none in blue/, where: REAL, doc: () => 0, bound: true, skipRead: true },
  { name: 'real photos: images used', readme: /On (\d+) real photos/, where: REAL, doc: (s) => Number(/the (\d+) real\s+product photos/.exec(s)[1]) },
  { name: 'real photos: images used (end of bullet)', readme: /; (\d+) images\./, where: REAL, doc: (s) => Number(/the (\d+) real\s+product photos/.exec(s)[1]) },
];

// Figures given as "about −1": the README number is the doc value rounded to the README's decimals. `fixed`: a figure the
// regex does not capture; the doc value must equal this number.
function figureProblems(readmeText, colorText, figures) {
  const b = bullet(readmeText, BULLET);
  const problems = [];
  for (const f of figures) {
    const m = f.readme.exec(b);
    if (!m) { problems.push(`README "${BULLET}" bullet: figure "${f.name}" not found (pattern ${f.readme})`); continue; }
    let value;
    try { value = f.doc(section(colorText, f.where)); } catch (e) { problems.push(`docs/COLOR.md "${f.where}": no value for "${f.name}" (${e.message})`); continue; }
    if (f.bound) {
      // "none in blue": the doc's blue bias is below 0.1 byte in size.
      const blue = (() => { try { return real('whole image', '`fast`', 'B', 3)(section(colorText, f.where)); } catch (e) { return NaN; } })();
      if (!(Math.abs(blue) < 0.1)) problems.push(`README "${BULLET}" bullet says "${f.name}" is none but docs/COLOR.md "${f.where}" has ${blue}`);
      continue;
    }
    if (f.fixed !== undefined) {
      if (value !== f.fixed) problems.push(`README "${BULLET}" bullet says ${f.fixed} for "${f.name}" but docs/COLOR.md "${f.where}" has ${value}`);
      continue;
    }
    const shown = readmeNum(m[1]);
    const rounded = Number(value.toFixed(decimals(m[1])));
    if (rounded !== shown) problems.push(`README "${BULLET}" bullet says ${m[1]} for "${f.name}" but docs/COLOR.md "${f.where}" has ${value} (rounds to ${rounded})`);
  }
  return problems;
}

test('every figure of the README "Flat saturated colours" bullet agrees with the COLOR.md section that holds it', () => {
  assert.deepStrictEqual(figureProblems(readme, color, FIGURES), []);
});

test('the bullet\'s claims about the model, Lanczos, and the real-photo error agree with COLOR.md', () => {
  const res = section(color, RES);
  // "plain Lanczos returns every colour exactly": the Lanczos column is 0 in every row.
  const rows = tableRows(res).filter((c) => /^\d+,\d+,\d+$/.test(c[0]));
  assert.ok(rows.every((c) => c[5] === '0'), 'COLOR.md "Results": Lanczos max dev is not 0 in every row, but the README says plain Lanczos returns every colour exactly');
  // "the 20 % mix only scales it by about 0.8": the shipped / model-only column of the saturated rows is 0.75 to 0.86.
  const ratios = rows.filter((c) => Math.max(...nums(c[2])) >= 5).map((c) => Number(c[6]));
  assert.ok(ratios.every((r) => r >= 0.7 && r <= 0.9), `COLOR.md "Results": shipped / model-only ratios ${ratios} are not about 0.8`);
  // "about the same mean error as Lanczos (lower in blue)".
  const real = section(color, REAL);
  const mad = (m, ch) => nums(tableRow(real, ['whole image', m, ch])[4])[0];
  assert.ok(mad('`fast`', 'B') < mad('Lanczos', 'B'), 'COLOR.md "Real photos (BL13)": `fast` mean abs diff in blue is not lower than Lanczos');
  for (const ch of ['R', 'G']) assert.ok(Math.abs(mad('`fast`', ch) - mad('Lanczos', ch)) < 0.5, `COLOR.md "Real photos (BL13)": ${ch} mean abs diff differs from Lanczos by 0.5 or more`);
});

// GitHub's anchor for a heading: lower case, punctuation other than hyphens removed, spaces to hyphens.
const slug = (h) => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

test('the COLOR.md anchors the bullet links to exist as headings, and the sizes it names are in the doc', () => {
  const b = bullet(readme, BULLET);
  assert.ok(/\(docs\/COLOR\.md\)/.test(b), 'bullet links docs/COLOR.md');
  const anchors = [...b.matchAll(/docs\/COLOR\.md#([\w-]+)/g)].map((m) => m[1]);
  assert.ok(anchors.includes('real-photos-bl13'), `anchors found: ${anchors}`);
  const slugs = color.split(/\r?\n/).filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+\s*/, '')));
  for (const a of anchors) assert.ok(slugs.includes(a), `README "${BULLET}" links docs/COLOR.md#${a}, which is not a heading there`);
  // "input sizes of 400, 600 and 800 px": 400 px in the BL13 section, 600 and 800 px in the BL17 subsection.
  assert.match(b, /input sizes of 400, 600 and 800 px/);
  assert.match(section(color, REAL), /400 px/, 'COLOR.md "Real photos (BL13)" does not mention 400 px');
  assert.match(section(color, '800 px and 600 px input (BL17)'), /800 px/);
  assert.match(section(color, '800 px and 600 px input (BL17)'), /600 px/);
});

test('the check reports a changed figure, a missing figure and a missing section, and rejects a value from the wrong section', () => {
  const md = `- **${BULLET}** move: on 27 uniform colours is 29 bytes (the blue channel of magenta,\n  255,0,255), 26 on saturated green.\n- **Next** bullet 99 bytes.`;
  const doc = (blue, extra = '') => `## Results\n\n| colour | shipped | model | mean | away | lanczos | ratio |\n|---|---|---|---|---|---|---|\n| 255,0,255 | 5/5/${blue} | 6/6/36 | 0/0/-6 | 0/0/6 | 0 | 0.81 |\n| 0,255,0 | 22/16/26 | 28/20/33 | 1/1/1 | 10/11/14 | 0 | 0.79 |\n\n## Other\n\n${extra}\n`;
  const figs = [
    { name: 'blue of magenta', readme: /\(the blue channel of magenta,\s+255,0,255\)/, where: 'Results', doc: (s) => shipped(s, '255,0,255')[2], fixed: 29 },
    { name: 'green', readme: /, (\d+) on saturated green/, where: 'Results', doc: (s) => Math.max(...shipped(s, '0,255,0')) },
  ];
  assert.deepStrictEqual(figureProblems(md, doc(29), figs), []);
  assert.deepStrictEqual(figureProblems(md, doc(31), figs), [`README "${BULLET}" bullet says 29 for "blue of magenta" but docs/COLOR.md "Results" has 31`]);
  assert.strictEqual(figureProblems(md.replace('26 on', 'many on'), doc(29), figs).length, 1);
  assert.match(figureProblems(md, doc(29).replace('## Results', '## Other2'), figs)[0], /docs\/COLOR\.md "Results": no value for "blue of magenta"/);
  // A value is looked up in the section named: the same row text in another section does not count.
  const wrong = doc(29).replace('| 0,255,0 | 22/16/26', '| 0,255,0 | 22/16/20') + '\n| 0,255,0 | 22/16/26 | 28/20/33 | 1/1/1 | 10/11/14 | 0 | 0.79 |\n';
  assert.match(figureProblems(md, wrong, figs)[0], /says 26 for "green" but docs\/COLOR\.md "Results" has 22/);
});
