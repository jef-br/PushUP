'use strict';
// BL102: a caller may reuse its input buffer (a frame pool, a streaming loop) as soon as upscale() has been called.
// Before this test the library read the caller's array again after the model had run (the Lanczos mix) and used it
// directly as the model input when the rows are tightly packed, so overwriting the array right after the call changed
// the result. The test starts a call, overwrites the array synchronously, awaits, and compares the output with a solo
// call on the original bytes, for tightly packed input and for input with 1 and 2 padding bytes per row.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'fast');
const { upscale } = require('../src');

const W = 400, H = 300;

function make(pad) {
  const stride = W * 3 + pad, arr = new Uint8Array(stride * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * stride + x * 3;
      arr[i] = (x * 5 + y) % 256; arr[i + 1] = (y * 3) % 256; arr[i + 2] = (x + 2 * y) % 256;
    }
    for (let p = 0; p < pad; p++) arr[y * stride + W * 3 + p] = 77;
  }
  return { arr, stride };
}

// Compares two outputs; returns a problem text or null.
function sameOutput(a, b) {
  if (a[1] !== b[1] || a[0].length !== b[0].length) return `shape differs: stride ${a[1]} vs ${b[1]}`;
  let diff = 0;
  for (let i = 0; i < a[0].length; i++) if (a[0][i] !== b[0][i]) diff++;
  return diff === 0 ? null : `${diff} of ${a[0].length} bytes differ`;
}

for (const pad of [0, 1, 2]) {
  test(`overwriting the input right after the call does not change the result (${pad} padding byte(s) per row)`, async () => {
    const { arr, stride } = make(pad);
    const solo = await upscale(Uint8Array.from(arr), stride, 1.0);
    const p = upscale(arr, stride, 1.0);
    arr.fill(0); // the caller reuses its buffer at once, before the promise settles
    assert.strictEqual(sameOutput(await p, solo), null);
  });
}

test('sameOutput reports a different shape and different bytes, and accepts equal output', () => {
  const a = [Buffer.from([1, 2, 3]), 3];
  assert.strictEqual(sameOutput(a, [Buffer.from([1, 2, 3]), 3]), null);
  assert.match(sameOutput(a, [Buffer.from([1, 2, 4]), 3]), /1 of 3 bytes differ/);
  assert.match(sameOutput(a, [Buffer.from([1, 2]), 3]), /shape differs/);
});
