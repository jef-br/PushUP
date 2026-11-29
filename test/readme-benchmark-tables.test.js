'use strict';
// BL91: the README "Benchmark" section has two result tables (header `| Input | Method | PSNR | SSIM | GMSD | Time |`): the current
// default (`fast` + 20 % Lanczos) and the earlier realesr-general models. The README says their Lanczos metrics match exactly, that the
// default beats Lanczos, and (earlier table) that the 20 % mix raises PSNR. Nothing else read the tables, so this test parses them and checks
// those claims. Rows are read by their Method cell, because the Input cell is empty on every row but the first of a size.
// A failure names the README table (1 = current default, 2 = earlier) and the row.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const HEADER = '| Input | Method | PSNR | SSIM | GMSD | Time |';
const NAMES = ['1 (current default)', '2 (earlier models)'];
const SIZES = ['400 px', '600 px', '800 px'];

const bold = (s) => /^\*\*.*\*\*$/.test(s.trim());
const num = (s) => parseFloat(s.replace(/\*/g, ''));

// Returns tables as arrays of {size, method, bold, psnr, ssim, gmsd, time}; the size of a row with an empty Input cell is the one above.
function parseTables(text) {
  const lines = text.split(/\r?\n/);
  const tables = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== HEADER) continue;
    const rows = [];
    let size = null;
    for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
      const c = lines[j].split('|').slice(1, -1).map((x) => x.trim());
      if (c[0]) size = c[0];
      rows.push({ size, method: c[1].replace(/\*\*/g, ''), bold: bold(c[1]), psnr: num(c[2]), ssim: num(c[3]), gmsd: num(c[4]), time: num(c[5]) });
    }
    tables.push(rows);
  }
  return tables;
}

function problemsFor(text) {
  const p = [];
  const tables = parseTables(text);
  if (tables.length !== 2) return [`README "Benchmark" section: expected 2 result tables with the header ${HEADER}, found ${tables.length}`];
  const [t1, t2] = tables;
  tables.forEach((t, k) => {
    const order = [...new Set(t.map((r) => r.size))];
    if (JSON.stringify(order) !== JSON.stringify(SIZES)) p.push(`README table ${NAMES[k]}: sizes are ${order.join(', ')}, expected ${SIZES.join(', ')} in that order`);
    for (const r of t) if (![r.psnr, r.ssim, r.gmsd, r.time].every(Number.isFinite)) p.push(`README table ${NAMES[k]}, row ${r.size} ${r.method}: a figure is not a number`);
  });
  if (p.length) return p;
  const find = (t, size, pred) => t.find((r) => r.size === size && pred(r.method));
  let prevTime = 0;
  for (const size of SIZES) {
    const l1 = find(t1, size, (m) => m === 'Lanczos'), l2 = find(t2, size, (m) => m === 'Lanczos');
    const def = find(t1, size, (m) => /\(default\)/.test(m));
    if (!l1 || !l2 || !def) { p.push(`README tables: ${size} has no Lanczos row in table 1 or 2, or no "(default)" row in table 1`); continue; }
    for (const k of ['psnr', 'ssim', 'gmsd']) if (l1[k] !== l2[k]) p.push(`README tables: ${size} Lanczos ${k.toUpperCase()} is ${l1[k]} in table 1 but ${l2[k]} in table 2 (the README says they match exactly)`);
    if (!(def.psnr > l1.psnr)) p.push(`README table 1, row ${size} ${def.method}: PSNR ${def.psnr} is not above Lanczos ${l1.psnr}`);
    if (!(def.ssim > l1.ssim)) p.push(`README table 1, row ${size} ${def.method}: SSIM ${def.ssim} is not above Lanczos ${l1.ssim}`);
    if (!(def.gmsd < l1.gmsd)) p.push(`README table 1, row ${size} ${def.method}: GMSD ${def.gmsd} is not below Lanczos ${l1.gmsd}`);
    const bolds = t1.filter((r) => r.size === size && r.bold).map((r) => r.method);
    if (bolds.length !== 1 || bolds[0] !== def.method) p.push(`README table 1, size ${size}: the only bold row must be the default row, found ${bolds.length ? bolds.join(', ') : 'none'}`);
    if (!(def.time > l1.time)) p.push(`README table 1, row ${size} ${def.method}: time ${def.time} is not above Lanczos ${l1.time}`);
    if (!(def.time > prevTime)) p.push(`README table 1, row ${size} ${def.method}: time ${def.time} does not increase with the size (previous ${prevTime})`);
    prevTime = def.time;
    for (const r of t2.filter((x) => x.size === size && / \+ 20% Lanczos/.test(x.method))) {
      const base = r.method.replace(/ \+ 20% Lanczos.*$/, '');
      const without = find(t2, size, (m) => m === base);
      if (!without) p.push(`README table 2, row ${size} ${r.method}: no row "${base}" to compare with`);
      else if (!(r.psnr > without.psnr)) p.push(`README table 2, row ${size} ${r.method}: PSNR ${r.psnr} is not above ${base} ${without.psnr}`);
    }
  }
  return p;
}

test('the README Benchmark tables are consistent with each other and with the claims made about them', () => {
  assert.deepStrictEqual(problemsFor(readme), []);
});

test('the real tables have the rows the checks rely on', () => {
  const [t1, t2] = parseTables(readme);
  assert.strictEqual(t1.length, 6);
  assert.strictEqual(t2.length, 12);
  assert.strictEqual(t2.filter((r) => / \+ 20% Lanczos/.test(r.method)).length, 3);
});

const good = (() => {
  const t = (rows) => `${HEADER}\n|---|---|---|---|---|---|\n${rows.join('\n')}\n`;
  return `${t([
    '| 400 px | Lanczos | 28.71 | 0.883 | 0.132 | 0.02 s |', '| | **A + 20% Lanczos (default)** | **31.02** | **0.901** | **0.111** | **0.42 s** |',
    '| 600 px | Lanczos | 30.30 | 0.917 | 0.098 | 0.02 s |', '| | **A + 20% Lanczos (default)** | **33.41** | **0.936** | **0.076** | **0.90 s** |',
    '| 800 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.02 s |', '| | **A + 20% Lanczos (default)** | **36.53** | **0.962** | **0.046** | **1.6 s** |',
  ])}\ntext\n\n${t([
    '| 400 px | Lanczos | 28.71 | 0.883 | 0.132 | 0.03 s |', '| | B | 29.92 | 0.892 | 0.119 | 1.0 s |', '| | B + 20% Lanczos (previous default) | 30.61 | 0.897 | 0.117 | 1.0 s |',
    '| 600 px | Lanczos | 30.30 | 0.917 | 0.098 | 0.03 s |', '| | B | 31.61 | 0.922 | 0.093 | 2.2 s |', '| | B + 20% Lanczos (previous default) | 32.64 | 0.928 | 0.086 | 2.2 s |',
    '| 800 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.03 s |', '| | B | 34.68 | 0.953 | 0.060 | 4.0 s |', '| | B + 20% Lanczos (previous default) | 35.87 | 0.957 | 0.054 | 3.9 s |',
  ])}`;
})();

test('the check reports each kind of inconsistency, naming the table and the row', () => {
  assert.deepStrictEqual(problemsFor(good), []);
  const one = (from, to) => problemsFor(good.replace(from, to));
  assert.match(one('| 600 px | Lanczos | 30.30 | 0.917 | 0.098 | 0.03 s |', '| 600 px | Lanczos | 30.31 | 0.917 | 0.098 | 0.03 s |').join('\n'), /600 px Lanczos PSNR is 30\.3 in table 1 but 30\.31 in table 2/);
  assert.match(one('**31.02**', '**28.00**').join('\n'), /table 1, row 400 px A \+ 20% Lanczos \(default\): PSNR 28 is not above Lanczos 28\.71/);
  assert.match(one('**0.111**', '**0.140**').join('\n'), /table 1, row 400 px .*GMSD 0\.14 is not below/);
  assert.match(one('| | **A + 20% Lanczos (default)** | **33.41**', '| | A + 20% Lanczos (default) | **33.41**').join('\n'), /table 1, size 600 px: the only bold row must be the default row, found none/);
  assert.match(one('| 400 px | Lanczos | 28.71 | 0.883 | 0.132 | 0.02 s |', '| 400 px | **Lanczos** | 28.71 | 0.883 | 0.132 | 0.02 s |').join('\n'), /size 400 px: the only bold row .*found \*?.*Lanczos/);
  assert.match(one('**0.90 s**', '**0.30 s**').join('\n'), /row 600 px .*time 0\.3 does not increase/);
  assert.match(one('**1.6 s**', '**0.01 s**').join('\n'), /row 800 px .*time 0\.01 is not above Lanczos 0\.02/);
  assert.match(one('| | B + 20% Lanczos (previous default) | 32.64', '| | B + 20% Lanczos (previous default) | 31.00').join('\n'), /table 2, row 600 px B \+ 20% Lanczos \(previous default\): PSNR 31 is not above B 31\.61/);
  assert.match(one('| 800 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.03 s |', '| 700 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.03 s |').join('\n'), /table 2 \(earlier models\): sizes are 400 px, 600 px, 700 px/);
  assert.match(problemsFor('no tables')[0], /expected 2 result tables/);
});
