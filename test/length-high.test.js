'use strict';
// BL153: how upscale() reads the image height from arr.length (R4, readDims) in `high` mode (tiled Remacri path).
// Same cases and expectations as test/length.test.js, which pins them in the default mode only. Added: a rejecting
// call must come before any model session is created (a bad call must not pay for loading the 67 MB model).
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

// Record which model files get a session. Sessions are cached per process, so the rejecting test runs first
// (node:test runs a file's tests in order) and `_reset()` empties the cache before it.
const created = [];
const realCreate = ort.InferenceSession.create;
_reset();
ort.InferenceSession.create = function (modelPath, ...rest) {
  created.push(modelPath);
  return realCreate.call(ort.InferenceSession, modelPath, ...rest);
};

const W = 400, H = 12;
const ROW = W * 3;
const T = { timeout: 300000 };

function padded(pad, w = W, h = H) {
  const stride = w * 3 + pad;
  const arr = new Uint8Array(stride * h).fill(0xab);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * stride + x * 3;
    arr[i] = (x * 7 + y * 13) & 255;
    arr[i + 1] = (x ^ (y * 29)) & 255;
    arr[i + 2] = (128 + 100 * Math.sin(x / 11) * Math.cos(y / 3)) | 0;
  }
  return { arr, stride };
}

const same = (a, b, msg) => assert.ok(Buffer.from(a).equals(Buffer.from(b)), msg);

test('high: arr shorter than one row rejects with RangeError before any session is created', T, async () => {
  for (const pad of [0, 2]) {
    const stride = ROW + pad;
    await assert.rejects(upscale(new Uint8Array(ROW - 1), stride), RangeError);
    await assert.rejects(upscale(new Uint8Array(0), stride), RangeError);
  }
  assert.deepStrictEqual(created, [], 'a rejected call created a model session');
});

for (const pad of [1, 2]) {
  test(`high: last row without its padding gives the same output (padding ${pad})`, T, async () => {
    const { arr, stride } = padded(pad);
    const [ref, refStride] = await upscale(arr, stride, 1.5);
    const short = arr.subarray(0, (H - 1) * stride + ROW);
    assert.strictEqual(short.length, arr.length - pad);
    const [out, outStride] = await upscale(short, stride, 1.5);
    assert.strictEqual(outStride, refStride);
    assert.strictEqual(out.length, ref.length, 'height must be read as the full H rows');
    same(out, ref, 'output differs when the last row skips its padding');
  });
}

for (const pad of [0, 2]) {
  test(`high: trailing bytes shorter than one row are ignored (padding ${pad})`, T, async () => {
    const { arr, stride } = padded(pad);
    const [ref] = await upscale(arr, stride, 1.5);
    for (const k of [1, ROW - 1]) {
      const longer = new Uint8Array(arr.length + k).fill(0xcd);
      longer.set(arr);
      const [out] = await upscale(longer, stride, 1.5);
      assert.strictEqual(out.length, ref.length, `k=${k}: height changed`);
      same(out, ref, `k=${k}: trailing bytes changed the output`);
    }
  });
}

test('high: exactly width * 3 bytes is one row (400x1 output)', T, async () => {
  for (const pad of [0, 2]) {
    const [out, outStride] = await upscale(new Uint8Array(ROW).fill(90), ROW + pad, 1);
    assert.strictEqual(outStride, ROW);
    assert.strictEqual(out.length, ROW, `padding ${pad}: expected a 400x1 output`);
  }
});

test('high: a plain number[] gives the same output as a Uint8Array of the same pixels', T, async () => {
  const { arr, stride } = padded(0);
  const [ref, refStride] = await upscale(arr, stride, 1.5);
  const [out, outStride] = await upscale(Array.from(arr), stride, 1.5);
  assert.strictEqual(outStride, refStride);
  same(out, ref, 'number[] input changed the output');
});

test('high: the accepted calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
