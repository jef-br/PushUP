'use strict';
// EL2: bench/worker.js rejects bad --sizes / --calls values with a one-line message that names the flag, exits 1,
// and does so before any child process (and so any model) is started: well under 5 s.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'bench', 'worker.js');
const SIZES = '--sizes must be a comma list of integers from 400 to 800';
const CALLS = '--calls must be an integer >= 1';

for (const [args, flag, text] of [
  [['--sizes', '399'], '--sizes', SIZES],
  [['--sizes', '801'], '--sizes', SIZES],
  [['--sizes', '400,abc'], '--sizes', SIZES],
  [['--sizes', '400,'], '--sizes', SIZES],
  [['--calls', '0'], '--calls', CALLS],
  [['--calls', 'x'], '--calls', CALLS],
  [['--calls', '1.5'], '--calls', CALLS],
  [['--isolation', 'bogus'], '--isolation', '--isolation must be worker or process'],
  [['--isolation', ''], '--isolation', '--isolation must be worker or process'],
  [['--isolation', 'process', '--workers', '2'], '--isolation', '--isolation process cannot be combined with --workers'],
  // Valid --sizes passes its check: this run fails on --calls (checked after --sizes), not on --sizes.
  [['--sizes', '400,800', '--calls', '0'], '--calls', CALLS],
]) {
  test(`worker.js ${args.join(' ')} exits 1 with a one-line message naming ${flag}`, () => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });
    const elapsed = Date.now() - t0;
    assert.strictEqual(r.status, 1, `exit status (stderr: ${r.stderr})`);
    assert.strictEqual(r.stderr.split('\n')[0], text, 'first stderr line');
    assert.ok(r.stderr.split('\n')[0].includes(flag));
    assert.ok(elapsed < 15000, `took ${elapsed} ms: no child may start`);
  });
}

// BU2: an unknown or `--name=value` flag is rejected by bench/flags.js before any model loads.
for (const [args, line] of [
  [['--bogus', '1'], `unknown flag --bogus; allowed: --sizes, --calls, --quality, --workers, --isolation`],
  [['--sizes=400'], `unknown flag --sizes=400; use "--sizes value"; allowed: --sizes, --calls, --quality, --workers, --isolation`],
]) {
  test(`worker.js ${args.join(' ')} is rejected as an unknown flag`, () => {
      const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });
      assert.strictEqual(r.status, 1, `exit status (stderr: ${r.stderr})`);
      assert.strictEqual(r.stderr.split('\n')[0], line, 'first stderr line');
      assert.strictEqual(r.stdout, '', 'no output: no model or child started');
  });
}

// BL120: --quality fast|high. A bad value is rejected before any child (and so any model) starts; a valid value passes this check
// (the run then fails on --calls, which is checked after --quality). No `high` run here: it is measured in docs/PERF.md (BL120).
for (const args of [['--quality', 'ultra'], ['--quality', ''], ['--quality', 'High'], ['--quality', 'auto']]) {
  test(`worker.js ${args.join(' ')} exits 1 with the --quality message before any child starts`, () => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });
    const elapsed = Date.now() - t0;
    assert.strictEqual(r.status, 1, `exit status (stderr: ${r.stderr})`);
    assert.strictEqual(r.stderr.split('\n')[0], '--quality must be fast or high', 'first stderr line');
    assert.strictEqual(r.stdout, '');
    assert.ok(elapsed < 15000, `took ${elapsed} ms: no child may start`);
  });
}

for (const q of ['fast', 'high']) {
  test(`worker.js --quality ${q} is accepted: the run goes on to the --calls check`, () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--quality', q, '--calls', '0'], { encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(r.status, 1);
    assert.strictEqual(r.stderr.split('\n')[0], '--calls must be an integer >= 1');
  });
}

test('worker.js --quality is documented in the usage line', () => {
  const head = require('node:fs').readFileSync(SCRIPT, 'utf8').split('\n').slice(0, 14).join('\n');
  assert.match(head, /\[--quality fast\|high\]/);
});

// BL133: --workers N (1-4). A bad value is rejected before any child (and so any model) starts; a valid value passes this
// check (the run then fails on --calls, which is checked before --workers). No batch run here: it is measured in docs/PERF.md (BL133).
for (const args of [['--workers', '0'], ['--workers', '5'], ['--workers', 'x'], ['--workers', '1.5'], ['--workers', ''], ['--workers']]) {
  test(`worker.js ${args.join(' ') || '(none)'} exits 1 with the --workers message before any child starts`, () => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });
    const elapsed = Date.now() - t0;
    assert.strictEqual(r.status, 1, `exit status (stderr: ${r.stderr})`);
    assert.strictEqual(r.stderr.split('\n')[0], '--workers must be an integer from 1 to 4', 'first stderr line');
    assert.strictEqual(r.stdout, '');
    assert.ok(elapsed < 15000, `took ${elapsed} ms: no child may start`);
  });
}

for (const n of ['1', '2', '4']) {
  test(`worker.js --workers ${n} is accepted: the run goes on to the --calls check`, () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--workers', n, '--calls', '0'], { encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(r.status, 1);
    assert.strictEqual(r.stderr.split('\n')[0], '--calls must be an integer >= 1');
  });
}

test('worker.js --workers is documented in the usage line', () => {
  const head = require('node:fs').readFileSync(SCRIPT, 'utf8').split('\n').slice(0, 14).join('\n');
  assert.match(head, /\[--workers N\]/);
});
