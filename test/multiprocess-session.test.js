'use strict';
// BL168 (OD6b, D33): a multiProcess worker creates its onnxruntime session lazily. A model path that cannot be loaded
// (not an ONNX file, or missing) must reject the call with the load error, leave the counters at zero, and leave the
// worker usable for the real model.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _reset, _MODES } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 40;
const modelPath = _MODES.fast.modelPath;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mps-'));
const notOnnx = path.join(dir, 'not-a-model.onnx');
fs.writeFileSync(notOnnx, 'this is not an ONNX model\n');
const missing = path.join(dir, 'missing.onnx');

const job = (mp) => {
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 7 + (i >> 5) * 3) & 255;
  return pool.run({ modelPath: mp, rgb, w: W, h: H, tile: Infinity, pad: 16 });
};

test.after(() => {
  _reset();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a model that cannot be loaded rejects with the cause; the same worker then serves the real model', async () => {
  _reset();
  const expected = await job(modelPath); // solo reference; also starts the worker
  const spawned = pool.stats.spawned;
  const ids = [...pool.stats.byWorker.keys()];
  assert.strictEqual(ids.length, 1, 'one worker so far');

  for (const [what, bad] of [['not an ONNX file', notOnnx], ['missing file', missing]]) {
    const err = await job(bad).then(() => null, (e) => e);
    assert.ok(err instanceof Error, `${what}: the call rejects with an Error`);
    assert.ok(err.message && err.message.length > 0, `${what}: the message is not empty`);
    assert.ok(!/worker stopped|pool closed/.test(err.message), `${what}: the cause is the load error, not "${err.message}"`);
    assert.strictEqual(pool.stats.inFlight, 0, `${what}: inFlight is 0`);
  }

  const again = await job(modelPath);
  assert.strictEqual(again.width, expected.width);
  assert.strictEqual(again.height, expected.height);
  assert.ok(Buffer.from(again.data).equals(Buffer.from(expected.data)), 'the real model still gives the same bytes');
  assert.strictEqual(pool.stats.spawned, spawned, 'no new worker was needed');
  assert.deepStrictEqual([...pool.stats.byWorker.keys()], ids, 'every job ran on the same worker');
  assert.strictEqual(pool.stats.inFlight, 0);
});
