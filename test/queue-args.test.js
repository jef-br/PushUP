'use strict';
// BL137: bench/queue.js rejects bad --calls / --size values and unknown flags with a one-line message that names the
// flag, exits 1, and does so before any model is loaded (well under 5 s).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'bench', 'queue.js');

for (const [args, text] of [
  [['--calls', '0'], '--calls must be an integer >= 1'],
  [['--calls', 'abc'], '--calls must be an integer >= 1'],
  [['--calls', '1.5'], '--calls must be an integer >= 1'],
  [['--size', '399'], '--size must be an integer from 400 to 800'],
  [['--size', '801'], '--size must be an integer from 400 to 800'],
  [['--size', 'abc'], '--size must be an integer from 400 to 800'],
  [['--quality', 'x'], '--quality must be fast or high'],
  [['--quality', ''], '--quality must be fast or high'],
  [['--quality'], '--quality must be fast or high'],
  [['--bogus', '1'], 'unknown flag --bogus; allowed: --calls, --size, --quality'],
  [['--calls=5'], 'unknown flag --calls=5; use "--calls value"; allowed: --calls, --size, --quality'],
]) {
  test(`queue.js ${args.join(' ')} exits 1 with a one-line message`, () => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20000 });
    const elapsed = Date.now() - t0;
    assert.strictEqual(r.status, 1, `exit status (stderr: ${r.stderr})`);
    assert.strictEqual(r.stderr, text + '\n', 'stderr is the one line');
    assert.ok(elapsed < 5000, `took ${elapsed} ms: the model must not start`);
  });
}
