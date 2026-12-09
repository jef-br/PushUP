'use strict';
// BL117: scripts/test-times.js rejects bad use with exit 1 and a message before it runs any test file (the default run,
// which takes minutes, is not started here), and its helpers parse arguments, pick files and format the table.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs, pickFiles, counts, formatTable } = require('../scripts/test-times.js');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'test-times.js');
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });

test('an unknown flag exits 1 with a message and a usage line', () => {
  const r = run(['--bogus']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /unknown argument: --bogus/);
  assert.match(r.stderr, /Usage: node scripts\/test-times\.js/);
  assert.strictEqual(r.stdout, '');
});

test('--only with no value, or followed by another flag, exits 1', () => {
  for (const args of [['--only'], ['--only', '--only'], ['--only', '']]) {
    const r = run(args);
    assert.strictEqual(r.status, 1, args.join(' '));
    assert.match(r.stderr, /--only needs a value/);
  }
});

test('--only that matches no test file exits 1 and runs nothing', () => {
  const r = run(['--only', 'no-such-test-file-name']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /no test file name contains "no-such-test-file-name"/);
  assert.strictEqual(r.stdout, '');
});

test('parseArgs and pickFiles', () => {
  assert.deepStrictEqual(parseArgs([]), { only: null });
  assert.deepStrictEqual(parseArgs(['--only', 'mix']), { only: 'mix' });
  assert.ok(parseArgs(['x']).error);
  assert.deepStrictEqual(pickFiles(['a.test.js', 'mix.test.js'], null), ['a.test.js', 'mix.test.js']);
  assert.deepStrictEqual(pickFiles(['a.test.js', 'mix.test.js'], 'mix'), ['mix.test.js']);
});

test('counts reads the TAP summary', () => {
  assert.deepStrictEqual(counts('# tests 12\n# pass 10\n# fail 1\n# skipped 1\n'), { tests: 12, skipped: 1, failed: 1 });
  assert.deepStrictEqual(counts(''), { tests: 0, skipped: 0, failed: 0 });
});

test('formatTable sorts slowest first and gives shares and a Total row in the PERF.md format', () => {
  const t = formatTable([{ file: 'b.test.js', seconds: 1 }, { file: 'a.test.js', seconds: 3 }]);
  assert.strictEqual(t, ['| Test file | Seconds | Share |', '| --- | ---: | ---: |', '| `a.test.js` | 3.0 | 75.0% |', '| `b.test.js` | 1.0 | 25.0% |', '| **Total** | **4.0** | |'].join('\n'));
});
