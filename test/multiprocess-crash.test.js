'use strict';
// BL159 (OD6b, D33): src/pool.js must survive a worker that ends in the middle of a job (`dead()`): only that call
// rejects, the other call is untouched, the counters return to zero and the next call gets a fresh worker.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const { _reset, _MODES } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 300;
const modelPath = _MODES.fast.modelPath;
// `_test` ('exit' | 'hold', see src/worker.js) ends or stalls the worker before any inference runs: ending a worker in
// the middle of an onnxruntime run can abort the whole test process (F-20261213-0030).
const job = (seed, _test) => {
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 7 + (i >> 5) * seed) & 255;
  return pool.run({ modelPath, rgb, w: W, h: H, tile: Infinity, pad: 16, _test });
};
const waitFor = async (cond, what) => {
  const end = Date.now() + 30000;
  while (!cond()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setImmediate(r));
  }
};
const inFlightIs = (n) => pool.stats.inFlight === n && pool._workers().filter((r) => r.job).length === n;

test.after(() => _reset());

test('a worker that ends mid-job rejects only its call; the other call and a later call work', { skip: os.availableParallelism() < 2 }, async () => {
  _reset();
  const expected = await job(2); // solo reference, also warms a worker
  pool.close();
  const spawnedBefore = pool.stats.spawned;
  const a = job(1, 'exit'); // its worker ends while the job is in flight
  const b = job(2);
  const settledA = a.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));
  const ra = await settledA;
  assert.strictEqual(ra.ok, false, 'the call on the ended worker rejects');
  assert.ok(ra.e instanceof Error && /worker|pool/i.test(ra.e.message), ra.e && ra.e.message);
  const rb = await b;
  assert.ok(Buffer.from(rb.data).equals(Buffer.from(expected.data)), 'the other call still returns the right bytes');
  await waitFor(() => pool.stats.inFlight === 0, 'inFlight 0');
  assert.strictEqual(pool.stats.inFlight, 0);
  // Two calls at once: the surviving worker takes one, so the second needs a fresh worker in place of the ended one.
  const again = await Promise.all([job(2), job(2)]);
  for (const r of again) assert.ok(Buffer.from(r.data).equals(Buffer.from(expected.data)), 'calls after the crash work');
  assert.ok(pool.stats.spawned > spawnedBefore, 'a new worker was spawned after the crash');
  assert.strictEqual(pool.stats.inFlight, 0);
});

test('close() while a job is in flight rejects it with "pool closed" and leaves inFlight 0', async () => {
  _reset();
  const p = job(3, 'hold');
  const settled = p.then(() => null, (e) => e);
  await waitFor(() => inFlightIs(1), 'one job in flight');
  pool.close();
  const err = await settled;
  assert.ok(err instanceof Error && /pool closed/.test(err.message), String(err));
  assert.strictEqual(pool.stats.inFlight, 0);
});
