'use strict';
// BL151: in `high` mode a whole Buffer, a Buffer slice with a non-zero byteOffset and a Uint8Array over a
// SharedArrayBuffer give the same output as a plain Uint8Array, and a Uint8ClampedArray still rejects with TypeError
// before any session is created. test/arr-types.test.js pins the accepted and rejected types in the default mode only.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

// Record which model files get a session. Sessions are cached per process, so the rejected case runs first.
const created = [];
const realCreate = ort.InferenceSession.create;
_reset();
ort.InferenceSession.create = function (modelPath, ...rest) {
  created.push(modelPath);
  return realCreate.call(ort.InferenceSession, modelPath, ...rest);
};

const W = 400, H = 4, STRIDE = W * 3, N = W * H * 3;

function pixels() {
  const a = new Uint8Array(N);
  for (let i = 0; i < N; i++) a[i] = (i * 7 + ((i / STRIDE) | 0) * 13) & 255;
  return a;
}

test('high: a Uint8ClampedArray rejects with TypeError before any session is created', async () => {
  assert.deepStrictEqual(created, [], 'no session exists before the first call');
  await assert.rejects(upscale(new Uint8ClampedArray(pixels()), STRIDE, 1.0), TypeError);
  assert.deepStrictEqual(created, [], 'the rejected call created a session');
});

test('high: Buffer, Buffer slice and SharedArrayBuffer inputs give the same bytes as a Uint8Array', { timeout: 300000 }, async () => {
  const px = pixels();
  const [ref, refStride] = await upscale(Uint8Array.from(px), STRIDE, 1.0);
  assert.strictEqual(refStride, STRIDE);
  assert.strictEqual(ref.length, STRIDE * H);

  const pool = Buffer.alloc(N + 64, 0xAB);
  const slice = pool.subarray(21, 21 + N);
  slice.set(px);
  assert.ok(slice.byteOffset !== 0 || slice.buffer.byteLength !== N, 'the slice is a view into a larger buffer');

  const shared = new Uint8Array(new SharedArrayBuffer(N));
  shared.set(px);

  const inputs = { 'whole Buffer': Buffer.from(px), 'Buffer slice with byteOffset': slice, 'Uint8Array over a SharedArrayBuffer': shared };
  for (const [name, input] of Object.entries(inputs)) {
    const [out, stride] = await upscale(input, STRIDE, 1.0);
    assert.strictEqual(stride, refStride, `${name}: stride_out`);
    assert.ok(Buffer.from(out).equals(Buffer.from(ref)), `${name}: output bytes differ from the Uint8Array call`);
  }
});

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
