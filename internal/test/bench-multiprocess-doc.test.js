'use strict';
// BL175: docs/PERF.md "Bench scripts and `multiProcess`" names every bench script that calls `_run(`, so a new bench
// script has to be added there (whether it runs on the multiProcess workers depends on `modelPath` and on whether it
// writes its own config with bench/settings.js). The test checks the names, not which group a script is in.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8');
const start = perf.indexOf('\n## Bench scripts and `multiProcess`');
const rest = start < 0 ? '' : perf.slice(start + 1);
const end = rest.indexOf('\n## ', 3);
const section = end < 0 ? rest : rest.slice(0, end);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}
const missingFrom = (files, text) => files.filter((f) => !text.includes('`' + f + '`'));
const callers = walk(path.join(root, 'bench'))
  .filter((p) => /\.(js|mjs|cjs)$/.test(p) && /\b_run\(/.test(fs.readFileSync(p, 'utf8')))
  .map((p) => path.relative(root, p).split(path.sep).join('/'))
  .sort();

test('the PERF.md section exists and the search finds the bench scripts that call _run(', () => {
  assert.ok(start >= 0, 'docs/PERF.md has no "## Bench scripts and `multiProcess`" section');
  assert.ok(callers.length >= 10, `only ${callers.length} scripts found: ${callers.join(', ')}`);
  assert.ok(callers.includes('bench/bench.js') && callers.includes('bench/seams.js'));
});

test('every bench script that calls _run( is named in the section', () => {
  const missing = missingFrom(callers, section);
  assert.deepStrictEqual(missing, [], 'add these to docs/PERF.md "Bench scripts and `multiProcess`": ' + missing.join(', '));
});

test('the section does not name a script that does not exist', () => {
  const named = [...section.matchAll(/`(bench\/[\w./-]+\.js)`/g)].map((m) => m[1]);
  const gone = [...new Set(named)].filter((f) => !fs.existsSync(path.join(root, f)));
  assert.deepStrictEqual(gone, []);
});

test('the check reports a script that is missing from a section and accepts a complete one', () => {
  assert.deepStrictEqual(missingFrom(['bench/a.js', 'bench/b.js'], '- `bench/a.js`'), ['bench/b.js']);
  assert.deepStrictEqual(missingFrom(['bench/a.js'], '- `bench/a.js`'), []);
  assert.deepStrictEqual(missingFrom(['bench/a.js'], 'bench/a.js without backticks'), ['bench/a.js']);
});
