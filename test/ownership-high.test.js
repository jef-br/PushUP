'use strict';
// BL149: in `high` mode the returned array owns its memory (offset 0, exactly its bytes, no SharedArrayBuffer) and two
// calls return independent buffers. test/output-ownership.test.js pins this in `fast` mode only; the `high` path builds
// its output from tiles. Thin images keep the `high` model cheap.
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

function image(w, h, seed) {
  const arr = new Uint8Array(w * h * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + ((i / 3 / w) | 0) * 13 + seed * 31) & 255;
  return arr;
}

// Copy of ownershipProblems() from test/output-ownership.test.js (not exported there).
function ownershipProblems(out, stride_out, h_expected) {
  const problems = [];
  if (out.byteOffset !== 0) problems.push(`byteOffset is ${out.byteOffset}, not 0`);
  if (out.buffer instanceof SharedArrayBuffer) problems.push('buffer is a SharedArrayBuffer');
  if (out.byteLength !== out.buffer.byteLength) problems.push(`byteLength ${out.byteLength} != buffer.byteLength ${out.buffer.byteLength}`);
  if (out.byteLength !== stride_out * h_expected) problems.push(`byteLength ${out.byteLength} != stride_out * height ${stride_out * h_expected}`);
  return problems;
}

const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

test('high: the result owns its memory (400x4, factor 1.0)', { timeout: 300000 }, async () => {
  const [out, stride_out] = await upscale(image(400, 4, 1), 400 * 3, 1.0);
  assert.strictEqual(stride_out, 400 * 3);
  assert.deepStrictEqual(ownershipProblems(out, stride_out, 4), []);
});

test('high: two calls started together have different ArrayBuffers; zeroing the first leaves the second equal to a solo call', { timeout: 300000 }, async () => {
  const [[a], [b]] = await Promise.all([upscale(image(400, 4, 1), 400 * 3, 1.0), upscale(image(400, 4, 2), 400 * 3, 1.0)]);
  assert.notStrictEqual(a.buffer, b.buffer, 'the two results share an ArrayBuffer');
  a.fill(0);
  const [solo] = await upscale(image(400, 4, 2), 400 * 3, 1.0);
  assert.ok(same(b, solo), 'zeroing the first result changed the second');
});

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
