'use strict';
// BL173 (OD6b, D33): close() in src/pool.js swaps the worker list for [] and terminates the old workers; `_reset()` calls
// it forced. A second close, a close with nothing started, and a run after a close must all be harmless.
const test = require('node:test');
const assert = require('node:assert');
const { _reset, _MODES } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 40;
const modelPath = _MODES.fast.modelPath;
const job = () => {
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 7 + (i >> 5) * 3) & 255;
  return pool.run({ modelPath, rgb, w: W, h: H, tile: Infinity, pad: 16 });
};

test.after(() => { _reset(); });

test('close() right after _reset() with nothing started does not throw', () => {
  _reset();
  assert.doesNotThrow(() => pool.close());
  assert.deepStrictEqual(pool._workers(), []);
  assert.strictEqual(pool.stats.inFlight, 0);
});

test('close() twice is harmless and a run afterwards spawns a fresh worker with the same bytes', async () => {
  _reset();
  const before = await job();
  assert.strictEqual(pool.stats.inFlight, 0);
  pool.close();
  assert.doesNotThrow(() => pool.close(), 'second close');
  assert.deepStrictEqual(pool._workers(), [], 'no workers after close');
  assert.strictEqual(pool.stats.inFlight, 0);

  const spawned = pool.stats.spawned;
  const after = await job();
  assert.strictEqual(pool.stats.spawned, spawned + 1, 'one new worker');
  assert.strictEqual(after.width, before.width);
  assert.strictEqual(after.height, before.height);
  assert.ok(Buffer.from(after.data).equals(Buffer.from(before.data)), 'same bytes after the close');
  assert.strictEqual(pool.stats.inFlight, 0);
});
