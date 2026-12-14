'use strict';
// BL169 (OD6b, D33): `pool.close()` rejects the jobs that run on a worker; the jobs still waiting in the queue (more
// calls than cores) must not stay pending forever either (`_reset()` reaches `close()` with force).
// `_test: 'hold'` (src/worker.js) never replies and runs before any session exists, so ending those workers is safe.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const { _reset, _MODES } = require('../src');
const pool = require('../src/pool');

const modelPath = _MODES.fast.modelPath;
const hold = () => pool.run({ modelPath, rgb: Buffer.alloc(12), w: 2, h: 2, tile: Infinity, pad: 16, _test: 'hold' });
const waitFor = async (cond, what) => {
  const end = Date.now() + 10000;
  while (!cond()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setImmediate(r));
  }
};

test.after(() => _reset());

test('close() settles every call, the ones on workers and the ones still queued', async () => {
  _reset();
  const cores = os.availableParallelism();
  const spawned = pool.stats.spawned;
  const calls = [];
  for (let i = 0; i < cores + 2; i++) {
    const rec = { state: 'pending', err: null };
    rec.p = hold().then(() => { rec.state = 'resolved'; }, (e) => { rec.state = 'rejected'; rec.err = e; });
    calls.push(rec);
  }
  await waitFor(() => pool.stats.inFlight === cores, `${cores} jobs in flight`);
  assert.ok(pool.stats.spawned - spawned <= cores);
  assert.strictEqual(calls.filter((c) => c.state === 'pending').length, cores + 2, 'nothing has settled yet');
  pool.close();
  const settled = await Promise.race([
    Promise.all(calls.map((c) => c.p)).then(() => true),
    new Promise((r) => setTimeout(() => r(false), 5000)),
  ]);
  const states = calls.map((c) => c.state);
  assert.ok(settled, `every promise settles within 5 s; states: ${states.join(',')}`);
  for (const c of calls) {
    assert.strictEqual(c.state, 'rejected');
    assert.ok(c.err instanceof Error && c.err.message.length > 0);
  }
  assert.strictEqual(pool.stats.inFlight, 0);
});
