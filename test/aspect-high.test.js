'use strict';
// BL147: thin and tall inputs give the shape the size rule gives in `high` mode (tiled Remacri path).
// test/aspect.test.js pins this in the default mode only; `high` tiles with a context pad, so a side far smaller
// than the 192 px tile (4 px, 1 px) and a single column or row of tiles are a separate code path.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

// Record which model files get a session, so the test shows the `high` (Remacri) path ran and not `fast`.
const created = [];
const realCreate = ort.InferenceSession.create;
_reset();
ort.InferenceSession.create = function (modelPath, ...rest) {
  created.push(modelPath);
  return realCreate.call(ort.InferenceSession, modelPath, ...rest);
};

function image(w, h) {
  const arr = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    arr[i] = (x * 3 + y * 7) & 255;
    arr[i + 1] = (x ^ (y * 5)) & 255;
    arr[i + 2] = (128 + 100 * Math.sin(x / 11 + y)) | 0;
  }
  return arr;
}

// Same rule as test/aspect.test.js: target = min(round(longest * factor), 1000); each side = max(1, round(side * target / longest)).
function expected(w, h, factor) {
  const longest = Math.max(w, h);
  const target = Math.max(1, Math.min(Math.round(longest * factor), 1000));
  return [Math.max(1, Math.round((w * target) / longest)), Math.max(1, Math.round((h * target) / longest))];
}

for (const [w, h, factor] of [[4, 800, 1], [800, 4, 1], [1, 400, 1.5]]) {
  test(`high: ${w}x${h} at factor ${factor} has the shape the size rule gives`, { timeout: 300000 }, async () => {
    const [ow, oh] = expected(w, h, factor);
    const [out, stride] = await upscale(image(w, h), w * 3, factor);
    assert.strictEqual(stride, ow * 3, 'stride_out = out_width * 3');
    assert.strictEqual(out.length, stride * oh, 'length = stride_out * out_height');
    assert.strictEqual(out.length / stride, oh, 'output height');
    assert.ok(out.some((v) => v !== out[0]), 'output is not one constant value');
  });
}

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
