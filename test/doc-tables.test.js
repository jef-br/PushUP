'use strict';
// BL10: every markdown table in README.md, PROGRESS.md, TASKS.md and docs/*.md has as many cells in each
// row as in its header. A missing or unescaped `|` breaks the rendering on GitHub without any error.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { checkTables } = require('./helpers/tables');

const root = path.join(__dirname, '..');
const files = ['README.md', 'PROGRESS.md', 'TASKS.md', ...fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)];

// Known broken rows that need an owner decision: `file:line`. Empty today.
const EXCLUDED = new Set([]);

test('every markdown table row has the same number of cells as its header', () => {
  let tables = 0, rows = 0;
  const bad = [];
  for (const rel of files) {
    const r = checkTables(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
    tables += r.tables;
    rows += r.rows;
    bad.push(...r.bad.filter((b) => !EXCLUDED.has(b.split(' ')[0])));
  }
  assert.ok(tables >= 30 && rows >= 200, `expected many tables, found ${tables} tables and ${rows} rows`);
  assert.deepStrictEqual(bad, []);
});

test('the checker accepts good tables and reports short rows, long rows and skips code fences', () => {
  const good = ['| a | b |', '| --- | :-: |', '| 1 | 2 |', '| `x\\|y` | 3 |', '', 'text | with a pipe', ''].join('\n');
  assert.deepStrictEqual(checkTables('f.md', good), { tables: 1, rows: 2, bad: [] });
  const broken = ['| a | b |', '|---|---|', '| 1 |', '| 1 | 2 | 3 |'].join('\n');
  const r = checkTables('f.md', broken);
  assert.deepStrictEqual(r.bad, ['f.md:3 row has 1 cells, expected 2', 'f.md:4 row has 3 cells, expected 2']);
  // GitHub splits on an unescaped pipe even inside a code span: that row has three cells.
  assert.deepStrictEqual(checkTables('f.md', '| a | b |\n|---|---|\n| `x|y` | 2 |').bad, ['f.md:3 row has 3 cells, expected 2']);
  const fenced = ['```', '| a | b |', '|---|---|', '| 1 |', '```'].join('\n');
  assert.deepStrictEqual(checkTables('f.md', fenced), { tables: 0, rows: 0, bad: [] });
  assert.match(checkTables('f.md', '| a | b |\n|---|\n').bad[0], /f\.md:2 separator has 1 cells, header has 2/);
});

// BL126: the M4 section of docs/PERF.md once said the arena's effect on latency, output bytes and `fast` mode
// was "not measured"; P6 and M7 measured all three. Guard against that stale sentence coming back (whitespace
// collapsed: the sentence wraps over two lines in the file).
test('docs/PERF.md M4 no longer says the arena effects are not measured', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('## Arena (P6'), 'P6 section missing: update this test');
  assert.ok(!perf.includes('Not measured: whether turning the arena off'), 'docs/PERF.md has the stale "Not measured: whether turning the arena off ..." sentence again; P6 and M7 measured it');
});

// BL128: the EL1 section of docs/PERF.md once said `high` mode was not measured; EL3 measured it on CPU
// (400 and 800 px). Guard against that stale sentence coming back (whitespace collapsed: it wraps in the file).
test('docs/PERF.md EL1 no longer says high mode was not measured', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('## Event loop (EL1'), 'EL1 section missing: update this test');
  assert.ok(perf.includes('### `high` mode (EL3'), 'EL3 section missing: update this test');
  assert.ok(!perf.includes('`high` mode and a GPU were not measured'), 'docs/PERF.md has the stale "`high` mode and a GPU were not measured" sentence again; EL3 measured `high` on CPU');
});

// BL129: the M5 section of docs/PERF.md once said the cause of the `fast` memory step after call 2 "was not
// investigated"; M7, M9 and P6 measured it (the ONNX Runtime arena). Guard against that sentence coming back
// (whitespace collapsed: it wraps in the file).
test('docs/PERF.md M5 no longer says the cause of the memory step was not investigated', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('### Does `fast` mode creep over repeated calls? (M5'), 'M5 section missing: update this test');
  assert.ok(perf.includes('**Is the call-2 step the ONNX Runtime arena? (M7'), 'M7 paragraph missing: update this test');
  assert.ok(!perf.includes('after call 2 was not investigated'), 'docs/PERF.md has the stale "after call 2 was not investigated" sentence again; M7 and M9 measured it');
});

// BL139: the EL3 "Not measured" line of docs/PERF.md once said thread counts were measured for `fast` only; BL139
// measured `high` per tile (P3). Guard against the old wording coming back (whitespace collapsed).
test('docs/PERF.md EL3 no longer says thread counts were measured for `fast` only', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('**`high` mode (BL139'), 'P3 `high` paragraph missing: update this test');
  assert.ok(!perf.includes('Thread counts were measured for `fast` only'), 'docs/PERF.md has the stale "Thread counts were measured for `fast` only" sentence again; BL139 measured `high`');
});

// BL140: the P3 `high` paragraph once said throughput with several processes was not measured for `high`; BL140 measured it.
test('docs/PERF.md P3 no longer says throughput with several processes was not measured for `high`', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('### `high` process layouts (P4, BL140'), 'P4 `high` section missing: update this test');
  assert.ok(!perf.includes('throughput with several processes and the event-loop probe were not measured for `high`'), 'docs/PERF.md has the stale P3 "throughput with several processes ... not measured for `high`" sentence again; BL140 measured it');
});

// BL142: the EL3 "Not measured" line of docs/PERF.md once named thread counts for the event-loop probe as unmeasured
// for `high`; BL142 measured the bare tile run at 1, 2 and 4 threads. Guard against the old wording coming back.
test('docs/PERF.md EL3 no longer says the probe at other thread counts was not measured for `high`', () => {
  const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(perf.includes('**Thread counts with the probe (BL142'), 'BL142 paragraph missing: update this test');
  assert.ok(!perf.includes('and thread counts other than the default for `upscale()` with the event-loop probe'), 'docs/PERF.md has the stale EL3 "thread counts other than the default ... with the event-loop probe" line again; BL142 measured it');
  assert.ok(!perf.includes('latency per tile (P3, BL139) and throughput per tile for process layouts ([P4 `high`](#high-process-layouts-p4-bl140-2026-12-06), BL140), not the probe.'), 'docs/PERF.md has the stale "not the probe" wording again');
});
