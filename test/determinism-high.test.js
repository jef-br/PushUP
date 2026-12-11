'use strict';
// BL144: `high` mode (tiled Remacri path, ONNX arena reused after the first call) gives equal bytes on every call.
// test/determinism.test.js pins `fast` only. 400x200 needs more than one 192 px tile.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const { upscale } = require('../src');

const W = 400, H = 200;

function synth() {
  const stride = W * 3, b = Buffer.alloc(stride * H);
  let s = 2024;
  for (let y = 0; y < H; y++) for (let x = 0; x < stride; x++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    b[y * stride + x] = ((x / 3) * 255 / W + y / 4 + ((s >> 16) % 24)) & 255;
  }
  return { b, stride };
}

// Returns a problem text, or null when the two outputs are equal.
function compare(a, b) {
  if (a[1] !== b[1] || a[0].length !== b[0].length) return `shape differs: stride ${a[1]} vs ${b[1]}`;
  let diff = 0, max = 0;
  for (let i = 0; i < a[0].length; i++) {
    const d = Math.abs(a[0][i] - b[0][i]);
    if (d) { diff++; if (d > max) max = d; }
  }
  return diff === 0 ? null : `${diff} of ${a[0].length} bytes differ, largest difference ${max}`;
}

test('high, 400x200: three calls in a row give equal bytes', { timeout: 300000 }, async () => {
  const { b, stride } = synth();
  const first = await upscale(b, stride, 1.0);
  for (const n of [2, 3]) assert.strictEqual(compare(first, await upscale(b, stride, 1.0)), null, `call ${n} differs from call 1`);
});

test('compare reports a different shape and different bytes, and accepts equal output', () => {
  const a = [Buffer.from([1, 2, 3]), 3];
  assert.strictEqual(compare(a, [Buffer.from([1, 2, 3]), 3]), null);
  assert.match(compare(a, [Buffer.from([1, 2, 6]), 3]), /1 of 3 bytes differ, largest difference 3/);
  assert.match(compare(a, [Buffer.from([1, 2]), 3]), /shape differs/);
});
