'use strict';
// BL89: the README "Known limits" bullet "Memory" quotes RSS figures (GB) from docs/PERF.md. This test looks each figure up
// in the PERF.md table row that holds it (by section heading and row text, not by line number) and checks that the README's
// number is the table's MB value / 1000 rounded to the README's own number of decimals. Ranges and ratios that no single
// table cell holds are looked up as text in the PERF.md section that states them. A re-measurement of PERF.md that
// changes a figure without the README (or the reverse) fails here, naming the README bullet and the PERF.md section.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8');

const BULLET = 'Memory';
const norm = (s) => s.replace(/\s+/g, ' ');

function bullet(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`- **${name}:**`) || l.startsWith(`- **${name}**`));
  if (start < 0) throw new Error(`README has no "- **${name}" bullet`);
  let end = start + 1;
  while (end < lines.length && !/^- \*\*/.test(lines[end]) && !/^#{1,6} /.test(lines[end])) end++;
  return norm(lines.slice(start, end).join('\n'));
}

// Text under a heading up to the next heading of the same or a higher level (so a section includes its subsections).
function sectionTree(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`docs/PERF.md has no heading "${heading}"`);
  const level = /^#+/.exec(lines[start])[0].length;
  let end = start + 1;
  while (end < lines.length && !(/^#{1,6} /.test(lines[end]) && /^#+/.exec(lines[end])[0].length <= level)) end++;
  return lines.slice(start + 1, end).join('\n');
}
// Text under a heading up to the next heading of any level.
function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`docs/PERF.md has no heading "${heading}"`);
  let end = start + 1;
  while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start + 1, end).join('\n');
}

function tableRow(sectionText, lead) {
  for (const l of sectionText.split(/\r?\n/)) {
    if (!l.startsWith('|')) continue;
    const cells = l.split('|').slice(1, -1).map((c) => c.trim());
    if (lead.every((v, i) => cells[i] === v)) return cells;
  }
  throw new Error(`no table row starting with ${lead.join(' | ')}`);
}

const decimals = (s) => (String(s).split('.')[1] || '').length;

const SUMMARY = 'Summary: settled RSS';
const M5 = 'Does `fast` mode creep over repeated calls? (M5, 2026-11-14)';
// Summary table columns: Mode | Input | Arena | First call | Settled | Max RSS | Source.
const sum = (mode, input, arena, col) => (s) => Number(tableRow(s, [mode, input, arena])[col]);
// M1 single-call table columns: Mode | Input | Factor | RSS after `require` | RSS after call | Peak sampled | Max RSS.
const m1 = (mode, input, factor, col) => (s) => Number(tableRow(s, [mode, input, factor])[col]);
const FAST = '`fast`', HIGH = '`high`';
// Rows of the 400 px multi-call table: [run, call 1, 2, 5, 10, 20, 100, max RSS] as numbers (call 1 between 190 and 210 MB).
function runs400(text) {
  const rows = [];
  for (const l of text.split(/\r?\n/)) {
    const c = l.split('|').slice(1, -1).map((x) => x.trim());
    if (c.length >= 9 && c.slice(0, 8).every((x) => /^\d+$/.test(x)) && Number(c[1]) >= 190 && Number(c[1]) <= 210) rows.push(c.slice(0, 8).map(Number));
  }
  if (rows.length < 3) throw new Error(`found ${rows.length} rows of the 400 px multi-call table, expected at least 3`);
  return rows;
}

// `readme` has one capture group (the GB figure as written). `doc(sectionText)` returns MB. `where` is the PERF.md
// section the row must come from; `tree` reads that section with its subsections.
const FIGURES = [
  { name: '`fast` one call, 400 px (RSS after the call)', readme: /about ([\d.]+) GB \(400 px\) to [\d.]+ GB \(800 px\); `high`/, where: SUMMARY, doc: m1(FAST, '400×300', '1.0', 4) },
  { name: '`fast` one call, 800 px (factor 1.5, RSS after the call)', readme: /about [\d.]+ GB \(400 px\) to ([\d.]+) GB \(800 px\); `high`/, where: SUMMARY, doc: m1(FAST, '800×600', '1.5', 4) },
  { name: '`high` 400 px (max RSS)', readme: /`high` about ([\d.]+) GB \(400 px\) to [\d.]+ GB \(800 px\)/, where: SUMMARY, doc: m1(HIGH, '400×300', '1.0', 6) },
  { name: '`high` 800 px (max RSS)', readme: /`high` about [\d.]+ GB \(400 px\) to ([\d.]+) GB \(800 px\)/, where: SUMMARY, doc: m1(HIGH, '800×600', '1.0', 6) },
  { name: '`fast` settled, 400 px, lower end', readme: /settles at about ([\d.]+)–[\d.]+ GB \(400 px\)/, where: SUMMARY, doc: sum(FAST, '400×300', 'on', 4) },
  // The 400 px run table of the M5 section (rows `| run | after call 1 | 2 | 5 | 10 | 20 | 100 | max RSS | ... |`, after call 1 between 190 and 210 MB):
  // the range is from the smallest RSS after call 100 to the largest max RSS of its runs.
  { name: '`fast` settled, 400 px, lower end (smallest RSS after call 100 of the 400 px runs)', readme: /settles at about ([\d.]+)–[\d.]+ GB \(400 px\)/, where: M5, tree: true, doc: (s) => Math.min(...runs400(s).map((r) => r[6])) },
  { name: '`fast` settled, 400 px, upper end (largest max RSS of the 400 px runs)', readme: /settles at about [\d.]+–([\d.]+) GB \(400 px\)/, where: M5, tree: true, doc: (s) => Math.max(...runs400(s).map((r) => r[7])) },
  { name: '`fast` settled, 600 px', readme: /GB \(400 px\),\s*([\d.]+) GB \(600 px\)/, where: SUMMARY, doc: sum(FAST, '600×450', 'on', 4) },
  { name: '`fast` settled, 800 px', readme: /([\d.]+) GB \(800 px, about/, where: SUMMARY, doc: sum(FAST, '800×600', 'on', 4) },
  { name: '`fast` peak while settled, 800 px (max RSS)', readme: /about (\d+) GB peak\)/, where: SUMMARY, doc: sum(FAST, '800×600', 'on', 5), decimals: 1 },
  { name: '`fast` settled, 800 px, arena off', readme: /at 800 px \(about ([\d.]+) GB settled instead of [\d.]+ GB\)/, where: SUMMARY, doc: sum(FAST, '800×600', 'off', 4) },
  { name: '`fast` settled, 800 px, arena on (in the arena-off comparison)', readme: /at 800 px \(about [\d.]+ GB settled instead of ([\d.]+) GB\)/, where: SUMMARY, doc: sum(FAST, '800×600', 'on', 4) },
  { name: '`fast` settled, 600 px, arena off', readme: /at 600 px \(about ([\d.]+) GB instead of [\d.]+ GB\)/, where: SUMMARY, doc: sum(FAST, '600×450', 'off', 4) },
  { name: '`fast` settled, 600 px, arena on (in the arena-off comparison)', readme: /at 600 px \(about [\d.]+ GB instead of ([\d.]+) GB\)/, where: SUMMARY, doc: sum(FAST, '600×450', 'on', 4) },
];

// Statements that no single table cell holds: the README text must appear, as numbers, in the PERF.md section named.
// `readme` has the captured text; `doc` is a pattern built from it that the (whitespace-normalised) PERF.md section must contain.
const TEXTS = [
  { name: '400 px arena-off settled values (0.20 and 0.39 GB)', readme: /between ([\d.]+) and ([\d.]+) GB over four runs/, where: SUMMARY, doc: (a, b) => `${a} to ${b} GB` },
  { name: 'calls slower with the arena off, 400 px (1.2–1.6×)', readme: /about ([\d.]+–[\d.]+)× \(400 px\)/, where: M5, tree: true, doc: (m) => `about ${m}×` },
  { name: 'calls slower with the arena off, 600 px', readme: /([\d.]+)× \(600 px\)/, where: M5, tree: true, doc: (m) => `about ${m}×` },
  { name: 'calls slower with the arena off, 800 px', readme: /([\d.]+)× \(800 px\) slower/, where: M5, tree: true, doc: (m) => `about ${m}×` },
];

function problemsFor(readmeText, perfText, figures, texts) {
  const b = bullet(readmeText, BULLET);
  const problems = [];
  for (const f of figures) {
    const m = f.readme.exec(b);
    if (!m) { problems.push(`README "${BULLET}" bullet: figure "${f.name}" not found (pattern ${f.readme})`); continue; }
    const shownText = m[1];
    let mb;
    try { mb = f.doc((f.tree ? sectionTree : section)(perfText, f.where)); } catch (e) { problems.push(`docs/PERF.md "${f.where}": no value for "${f.name}" (${e.message})`); continue; }
    if (!Number.isFinite(mb)) { problems.push(`docs/PERF.md "${f.where}": value for "${f.name}" is not a number`); continue; }
    // `decimals: n` compares at n decimals even when the README writes fewer ("about 1 GB" must be 1.0 to one decimal).
    const rounded = Number((mb / 1000).toFixed(f.decimals !== undefined ? f.decimals : decimals(shownText)));
    if (rounded !== Number(shownText)) problems.push(`README "${BULLET}" bullet says ${shownText} GB for "${f.name}" but docs/PERF.md "${f.where}" has ${mb} MB (rounds to ${rounded} GB)`);
  }
  for (const t of texts) {
    const m = t.readme.exec(b);
    if (!m) { problems.push(`README "${BULLET}" bullet: statement "${t.name}" not found (pattern ${t.readme})`); continue; }
    let body;
    try { body = norm((t.tree ? sectionTree : section)(perfText, t.where)); } catch (e) { problems.push(`docs/PERF.md "${t.where}": ${e.message}`); continue; }
    const want = t.doc(...m.slice(1));
    if (!body.includes(want)) problems.push(`README "${BULLET}" bullet says "${m.slice(1).join(' / ')}" for "${t.name}" but docs/PERF.md "${t.where}" does not contain "${want}"`);
  }
  return problems;
}

test('every figure of the README "Memory" bullet agrees with the PERF.md table row or section that holds it', () => {
  assert.deepStrictEqual(problemsFor(readme, perf, FIGURES, TEXTS), []);
});

// GitHub's anchor for a heading: lower case, punctuation other than hyphens removed, spaces to hyphens.
const slug = (h) => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

test('the PERF.md anchors the Memory bullet links to exist as headings', () => {
  const b = bullet(readme, BULLET);
  const anchors = [...b.matchAll(/docs\/PERF\.md#([\w-]+)/g)].map((m) => m[1]);
  for (const a of ['memory-m1-2026-11-12', 'high-memory-breakdown-m4-2026-11-13', 'does-fast-mode-creep-over-repeated-calls-m5-2026-11-14']) assert.ok(anchors.includes(a), `README "${BULLET}" bullet no longer links docs/PERF.md#${a}`);
  const slugs = perf.split(/\r?\n/).filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+\s*/, '')));
  for (const a of anchors) assert.ok(slugs.includes(a), `README "${BULLET}" bullet links docs/PERF.md#${a}, which is not a heading there`);
});

test('the check reports a changed figure, a missing figure, a missing section, a changed statement and a value from the wrong row', () => {
  const md = '- **Memory:** one `fast` call peaks at about 0.2 GB (400 px) to 0.57 GB (800 px); `high` about 0.9 GB. It settles at about 0.37–0.39 GB (400 px).\n- **Next:** bullet 9 GB.';
  const doc = (mb, extra = '') => `## Memory (M1, 2026-11-12)\n\n| Mode | Input | Factor | after require | after call | peak | max |\n|---|---|---|---|---|---|---|\n| \`fast\` | 400×300 | 1.0 | 68 | 202 | 222 | 222 |\n| \`fast\` | 800×600 | 1.5 | 68 | ${mb} | ${mb} | ${mb} |\n\n## Other\n\nsettles at 0.37–0.39 GB with the arena on\n${extra}\n`;
  const figs = [
    { name: 'small', readme: /about ([\d.]+) GB \(400 px\) to/, where: 'Memory (M1, 2026-11-12)', doc: m1(FAST, '400×300', '1.0', 4) },
    { name: 'large', readme: /to ([\d.]+) GB \(800 px\)/, where: 'Memory (M1, 2026-11-12)', doc: m1(FAST, '800×600', '1.5', 4) },
  ];
  const texts = [{ name: 'range', readme: /settles at about ([\d.]+–[\d.]+) GB/, where: 'Other', doc: (r) => `${r} GB` }];
  assert.deepStrictEqual(problemsFor(md, doc(566), figs, texts), []);
  assert.deepStrictEqual(problemsFor(md, doc(640), figs, texts), [`README "Memory" bullet says 0.57 GB for "large" but docs/PERF.md "Memory (M1, 2026-11-12)" has 640 MB (rounds to 0.64 GB)`]);
  assert.strictEqual(problemsFor(md.replace('0.57 GB (800 px)', 'much (800 px)'), doc(566), figs, texts).length, 1);
  assert.match(problemsFor(md, doc(566).replace('## Memory (M1, 2026-11-12)', '## Memory'), figs, texts)[0], /docs\/PERF\.md "Memory \(M1, 2026-11-12\)": no value for "small"/);
  assert.match(problemsFor(md, doc(566).replace('0.37–0.39', '0.37–0.45'), figs, texts)[0], /does not contain "0\.37–0\.39 GB"/);
  // A value is looked up in the section named: the same row text in another section does not count.
  const wrong = doc(566).replace('| `fast` | 800×600 | 1.5 | 68 | 566 | 566 | 566 |', '') + '\n| `fast` | 800×600 | 1.5 | 68 | 566 | 566 | 566 |\n';
  assert.match(problemsFor(md, wrong, figs, texts).join('\n'), /no value for "large"/);
});
