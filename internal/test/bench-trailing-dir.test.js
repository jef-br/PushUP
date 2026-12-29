'use strict';
// BL83: a bench script run with `--dir` as its last argument exits 1 with exactly one stderr line,
// "--dir needs a value", and nothing on stdout (before any model loads). Before BL83 these scripts read
// the flag through String(opt(...)) and printed "<cwd>/undefined does not exist; run bash
// bench/fetch_testset.sh", which sends the user to the wrong fix. bench/flags.js stays unchanged:
// test/flags.test.js pins that a trailing value flag is the script's own business.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BENCH = path.join(__dirname, '..', 'bench');
const SCRIPTS = ['chroma-real', 'clean', 'colors-real', 'grey-step', 'greyscale-real', 'jpeg', 'neutral-real', 'seams', 'white', 'white-snap'];

for (const name of SCRIPTS) {
  test(`${name}.js --dir as the last argument: exit 1, one line, empty stdout`, () => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [path.join(BENCH, `${name}.js`), '--dir'], { encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(r.status, 1);
    assert.strictEqual(r.stdout, '', 'nothing on stdout: the model was not loaded');
    assert.strictEqual(r.stderr, '--dir needs a value\n');
    assert.ok(Date.now() - t0 < 5000, 'failed fast, before any model loads');
  });
}

test('every bench script that reads --dir through String(opt(\'--dir\' is in the list above', () => {
  // A new script with the same pattern must be added to SCRIPTS (and get the check), not slip through.
  const found = fs.readdirSync(BENCH).filter((f) => f.endsWith('.js'))
    .filter((f) => fs.readFileSync(path.join(BENCH, f), 'utf8').includes("String(opt('--dir'"))
    .map((f) => f.replace(/\.js$/, ''))
    .sort();
  assert.deepStrictEqual(found, [...SCRIPTS].sort());
});
