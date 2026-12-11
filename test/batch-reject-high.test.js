'use strict';
// BL148: a call rejected before the queue (RangeError for a too-small largest side) in the middle of a `high` batch
// does not disturb the calls around it, and the queue keeps working afterwards. test/batch-reject.test.js pins this
// in `fast` mode only. Thin images keep the `high` model cheap.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

// Record which model files get a session, so the test shows the `high` path ran and not `fast`.
const created = [];
const realCreate = ort.InferenceSession.create;
_reset();
ort.InferenceSession.create = function (modelPath, ...rest) {
  created.push(modelPath);
  return realCreate.call(ort.InferenceSession, modelPath, ...rest);
};

function image(w, h) {
  const arr = new Uint8Array(w * h * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + ((i / 3 / w) | 0) * 13) & 255;
  return arr;
}

const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

test('high: a RangeError call in the middle of a batch rejects alone; the neighbours and a later call give equal bytes', { timeout: 300000 }, async () => {
  const input = image(400, 4);
  // Started together, not awaited one by one.
  const settled = await Promise.allSettled([
    upscale(input, 400 * 3, 1.0),
    upscale(image(399, 4), 399 * 3, 1.0),
    upscale(input, 400 * 3, 1.0),
  ]);
  assert.strictEqual(settled[0].status, 'fulfilled', 'first call');
  assert.strictEqual(settled[1].status, 'rejected', 'the 399 px call');
  assert.ok(settled[1].reason instanceof RangeError, `expected RangeError, got ${settled[1].reason}`);
  assert.strictEqual(settled[2].status, 'fulfilled', 'last call');

  const [out1, stride1] = settled[0].value, [out3, stride3] = settled[2].value;
  assert.strictEqual(stride1, 400 * 3, 'stride_out of the first call');
  assert.strictEqual(out1.length, stride1 * 4, 'output length of the first call');
  assert.strictEqual(stride3, stride1, 'stride_out of the last call');
  assert.ok(same(out1, out3), 'the calls around the rejected one give equal bytes');

  const [out4, stride4] = await upscale(input, 400 * 3, 1.0);
  assert.strictEqual(stride4, stride1, 'stride_out of a later call');
  assert.ok(same(out4, out1), 'a call after the rejection gives the same bytes');
});

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
