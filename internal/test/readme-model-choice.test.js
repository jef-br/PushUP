'use strict';
// BL98: the README "Model choice" table (PSNR / GMSD / time per model at 400 and 600 px) and the sentence below it (800 px)
// against the docs that hold the same 20-image (`bench/out/sub20`, JPEG q85) results.
// Which source holds which figure (each looked up by row text, in the section named; numbers compared at the README's own
// precision):
//   default, 400 px      PSNR, GMSD, time: docs/TEXTURE.md "Results" table, row "PushUP `fast`" (columns PSNR, SSIM, GMSD, ms).
//   Remacri, 400 px      PSNR, GMSD, time: docs/TEXTURE.md "Results" table, row "Remacri (`high`)".
//   default, 600 px      PSNR, GMSD, time: docs/COLOR.md, row "| 600 px | sr-full |" (columns Input, Method, PSNR, SSIM, GMSD, ms).
//   default, 800 px      PSNR, GMSD:       docs/DECISIONS.md D8 table, row "no sharpen", 800 px column (PSNR / SSIM / GMSD).
// Time: the README rounds more coarsely than the docs ("0.55 s" for 526 ms, "16 s" for 15 426 ms), so a time agrees when
// it is within 10% of the doc value. PSNR and GMSD must agree after rounding to the README's decimals.
// Figures with no source in the docs (the previous default at every size, Remacri at 600 px, the default's 800 px time) are
// not compared with a doc; they are checked for internal consistency only: the default is the only bold row, and has the
// highest PSNR, the lowest GMSD and the lowest time at 400 and 600 px; at 800 px it beats the previous default on all three.
// A change to a figure on one side without the other fails here, naming the README table and the source.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const NAME = 'README "Model choice" table';
const norm = (s) => s.replace(/\s+/g, ' ');

function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`no heading "${heading}"`);
  let end = start + 1;
  while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start + 1, end).join('\n');
}
const cellsOf = (l) => l.split('|').slice(1, -1).map((c) => c.trim().replace(/\*\*/g, ''));
// First table row of `text` whose first cells equal `lead` and that has at least `min` cells.
function row(text, lead, min) {
  for (const l of text.split(/\r?\n/)) {
    const t = l.trim();
    if (!t.startsWith('|')) continue;
    const c = cellsOf(t);
    if (c.length >= min && lead.every((v, i) => c[i] === v)) return c;
  }
  throw new Error(`no table row starting with ${lead.join(' | ')}`);
}
const num = (s) => Number(String(s).replace(/[^\d.]/g, ''));

// README table: header row `| Model (design, license) | 400 px: ... | 600 px: ... |`.
function readmeTable(text) {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex((l) => /^\| Model \(design, license\) \| 400 px: PSNR \/ GMSD \/ time \| 600 px: PSNR \/ GMSD \/ time \|$/.test(l));
  if (h < 0) throw new Error('no table with the header "| Model (design, license) | 400 px: PSNR / GMSD / time | 600 px: PSNR / GMSD / time |"');
  const rows = [];
  for (let i = h + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const raw = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    const fig = (cell) => { const m = /^(?:\*\*)?([\d.]+) \/ ([\d.]+) \/ ([\d.]+) s(?:\*\*)?$/.exec(cell); if (!m) throw new Error(`cannot read "${cell}"`); return { psnr: m[1], gmsd: m[2], time: m[3] }; };
    rows.push({ name: raw[0].replace(/\*\*/g, ''), bold: raw.map((c) => c.startsWith('**')), at: { 400: fig(raw[1]), 600: fig(raw[2]) } });
  }
  if (rows.length < 3) throw new Error(`only ${rows.length} rows in the table`);
  return rows;
}
// The sentence under the table: "At 800 px, X scores PSNR a and GMSD b in c s; the previous default scored d and e in f s."
function readmeSentence(text) {
  const m = /At 800 px, (.+?) scores PSNR ([\d.]+) and GMSD ([\d.]+) in ([\d.]+) s;\s*the previous default scored ([\d.]+) and ([\d.]+) in ([\d.]+) s/.exec(norm(text));
  if (!m) throw new Error('no sentence "At 800 px, ... scores PSNR ... and GMSD ... in ... s; the previous default scored ... and ... in ... s"');
  return { default: { psnr: m[2], gmsd: m[3], time: m[4] }, previous: { psnr: m[5], gmsd: m[6], time: m[7] } };
}

const decimals = (s) => (String(s).split('.')[1] || '').length;
const sameRounded = (shown, value) => Number(value.toFixed(decimals(shown))) === Number(shown);
const timeOk = (shown, seconds) => Math.abs(Number(shown) - seconds) <= 0.1 * seconds;

// Each source: where the figure is in the README (row name, size) and how to get PSNR, GMSD and time (s or null) from the docs.
function sources(docs) {
  const tex = (lead) => { const c = row(section(docs.texture, 'Results'), lead, 5); return { psnr: num(c[1]), gmsd: num(c[3]), time: num(c[4]) / 1000 }; };
  return [
    { label: 'the default', where: 'docs/TEXTURE.md "Results"', model: /\(default\)/, size: 400, get: () => tex(['PushUP `fast`']) },
    { label: 'Remacri', where: 'docs/TEXTURE.md "Results"', model: /Remacri/, size: 400, get: () => tex(['Remacri (`high`)']) },
    { label: 'the default', where: 'docs/COLOR.md row "| 600 px | sr-full |"', model: /\(default\)/, size: 600, get: () => { const c = row(docs.color, ['600 px', 'sr-full'], 6); return { psnr: num(c[2]), gmsd: num(c[4]), time: num(c[5]) / 1000 }; } },
    { label: 'the default', where: 'docs/DECISIONS.md D8 row "no sharpen"', model: /\(default\)/, size: 800, get: () => { const c = row(section(docs.decisions, 'D8 — No post-sharpening'), ['no sharpen'], 3)[2].split('/').map((x) => Number(x)); return { psnr: c[0], gmsd: c[2], time: null }; } },
  ];
}

function problemsFor(readmeText, docs) {
  const problems = [];
  let rows, sentence;
  try { rows = readmeTable(readmeText); sentence = readmeSentence(readmeText); } catch (e) { return [`${NAME}: ${e.message}`]; }
  const defRow = rows.find((r) => /\(default\)/.test(r.name)), prevRow = rows.find((r) => /previous default/.test(r.name));
  if (!defRow || !prevRow) return [`${NAME}: no "(default)" row or no "previous default" row`];
  const figureOf = (model, size) => {
    if (size === 800) return model.test('(default)') ? sentence.default : null;
    const r = rows.find((x) => model.test(x.name)); return r ? r.at[size] : null;
  };
  for (const s of sources(docs)) {
    const shown = figureOf(s.model, s.size);
    if (!shown) { problems.push(`${NAME}: no figure for ${s.label} at ${s.size} px`); continue; }
    let d;
    try { d = s.get(); } catch (e) { problems.push(`${s.where}: ${e.message}`); continue; }
    if (!sameRounded(shown.psnr, d.psnr)) problems.push(`${NAME}: PSNR ${shown.psnr} for ${s.label} at ${s.size} px but ${s.where} has ${d.psnr}`);
    if (!sameRounded(shown.gmsd, d.gmsd)) problems.push(`${NAME}: GMSD ${shown.gmsd} for ${s.label} at ${s.size} px but ${s.where} has ${d.gmsd}`);
    if (d.time !== null && !timeOk(shown.time, d.time)) problems.push(`${NAME}: time ${shown.time} s for ${s.label} at ${s.size} px is not within 10% of ${s.where} (${d.time} s)`);
  }
  // Internal consistency.
  const boldRows = rows.filter((r) => r.bold.some(Boolean));
  if (boldRows.length !== 1 || boldRows[0] !== defRow) problems.push(`${NAME}: the "(default)" row must be the only bold row, bold rows: ${boldRows.map((r) => r.name).join('; ') || 'none'}`);
  for (const size of [400, 600]) {
    for (const r of rows) {
      if (r === defRow) continue;
      const a = defRow.at[size], b = r.at[size];
      if (!(Number(a.psnr) > Number(b.psnr))) problems.push(`${NAME}: at ${size} px the default's PSNR ${a.psnr} is not above "${r.name}" (${b.psnr})`);
      if (!(Number(a.time) < Number(b.time))) problems.push(`${NAME}: at ${size} px the default's time ${a.time} s is not below "${r.name}" (${b.time} s)`);
    }
    // GMSD: lower is better; the README's wording compares the default with the previous default only (Remacri has the lowest GMSD).
    if (!(Number(defRow.at[size].gmsd) < Number(prevRow.at[size].gmsd))) problems.push(`${NAME}: at ${size} px the default's GMSD is not below the previous default's`);
  }
  const d8 = sentence;
  if (!(Number(d8.default.psnr) > Number(d8.previous.psnr) && Number(d8.default.gmsd) < Number(d8.previous.gmsd) && Number(d8.default.time) < Number(d8.previous.time))) problems.push(`${NAME}: at 800 px the default does not beat the previous default on PSNR, GMSD and time`);
  return problems;
}

const real = { texture: read('docs', 'TEXTURE.md'), color: read('docs', 'COLOR.md'), decisions: read('docs', 'DECISIONS.md') };

test('the README "Model choice" figures agree with docs/TEXTURE.md, docs/COLOR.md and docs/DECISIONS.md, and with each other', () => {
  assert.deepStrictEqual(problemsFor(read('../README.md'), real), []);
});

test('the check reports a changed figure, a wrong bold row and a missing table, naming the README table and the source', () => {
  const md = [
    '| Model (design, license) | 400 px: PSNR / GMSD / time | 600 px: PSNR / GMSD / time |', '|---|---|---|',
    '| old (previous default) | 30.00 / 0.120 / 1.0 s | 32.00 / 0.090 / 2.0 s |',
    '| **new (default)** | **31.51 / 0.108 / 0.55 s** | **34.05 / 0.075 / 1.3 s** |',
    '| Remacri | 31.12 / 0.102 / 16 s | 33.00 / 0.070 / 36 s |', '',
    'At 800 px, new scores PSNR 36.28 and GMSD 0.049 in 2.3 s;', 'the previous default scored 35.00 and 0.059 in 3.9 s.',
  ].join('\n');
  const docs = {
    texture: '## Results\n\n| Method | PSNR | SSIM | GMSD | ms |\n|---|---|---|---|---|\n| PushUP `fast` | **31.51** | 0.8941 | 0.1076 | 526 |\n| Remacri (`high`) | 31.12 | 0.8994 | 0.1018 | 15 426 |\n',
    color: '## X\n\n| Input | Method | PSNR | SSIM | GMSD | ms |\n|---|---|---|---|---|---|\n| 600 px | sr-full | 34.05 | 0.9298 | 0.0750 | 1354 |\n',
    decisions: '## D8 — No post-sharpening\n\n  | Setting | 400 px | 800 px |\n  |---|---|---|\n  | no sharpen | 31.51 / 0.894 / 0.108 | 36.28 / 0.954 / 0.049 |\n',
  };
  assert.deepStrictEqual(problemsFor(md, docs), []);
  assert.match(problemsFor(md.replace('34.05 / 0.075', '34.50 / 0.075'), docs).join('\n'), /README "Model choice" table: PSNR 34\.50 for the default at 600 px but docs\/COLOR\.md row "\| 600 px \| sr-full \|" has 34\.05/);
  assert.match(problemsFor(md.replace('31.12 / 0.102 / 16 s', '31.12 / 0.102 / 30 s'), docs).join('\n'), /time 30 s for Remacri at 400 px is not within 10% of docs\/TEXTURE\.md "Results"/);
  assert.match(problemsFor(md.replace('| Remacri | 31.12 / 0.102 / 16 s', '| **Remacri** | 31.12 / 0.102 / 16 s'), docs).join('\n'), /README "Model choice" table: the "\(default\)" row must be the only bold row, bold rows: new \(default\); Remacri/);
  assert.match(problemsFor(md.replace('36.28 and GMSD 0.049', '36.90 and GMSD 0.049'), docs).join('\n'), /PSNR 36\.90 for the default at 800 px but docs\/DECISIONS\.md D8 row "no sharpen" has 36\.28/);
  assert.match(problemsFor(md.replace('| Model (design', '| Models (design'), docs)[0], /^README "Model choice" table: no table with the header/);
  assert.match(problemsFor(md, { ...docs, color: docs.color.replace('| 600 px | sr-full', '| 650 px | sr-full') })[0], /docs\/COLOR\.md row "\| 600 px \| sr-full \|": no table row starting with 600 px \| sr-full/);
});
