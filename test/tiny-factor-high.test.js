'use strict';
// BL152: a tiny upscale_factor in `high` mode (tiled Remacri path). test/tiny-factor.test.js (R14) pins that a factor
// which rounds the largest side to 0 or 1 gives a 1x1 image with a consistent stride, in `fast` mode only. Same
// factors and expectations here; the model still runs on the full input and sharp shrinks the 4x result to 1x1.
const test = require('node:test');
const assert = require('node:assert');

process.env.PUSHUP_DEVICE = 'cpu';
process.env.PUSHUP_QUALITY = 'high';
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

const W = 400, H = 12, STRIDE = W * 3;

function image() {
  const arr = new Uint8Array(STRIDE * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * STRIDE + x * 3;
    arr[i] = (x * 5 + y) & 255;
    arr[i + 1] = (128 + 90 * Math.sin(x / 7) * Math.cos(y / 11)) | 0;
    arr[i + 2] = (x ^ (y * 3)) & 255;
  }
  return arr;
}

// round(400 * f): 0.4 -> 0, 0.496 -> 0, ~0 -> 0, 1.0 -> 1 (same list as test/tiny-factor.test.js)
for (const factor of [0.001, 0.00124, Number.MIN_VALUE, 0.0025]) {
  test(`high: factor ${factor} gives a 1x1 image with a consistent stride`, { timeout: 300000 }, async () => {
    const [out, strideOut] = await upscale(image(), STRIDE, factor);
    assert.strictEqual(strideOut, 1 * 3, `factor ${factor}: stride_out = out_width * 3 with out_width 1`);
    assert.strictEqual(out.length, strideOut * 1, `factor ${factor}: length = stride_out * out_height with out_height 1`);
  });
}

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
