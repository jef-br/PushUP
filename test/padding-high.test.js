'use strict';
// BL146: in `high` mode (tiled Remacri path) row padding of 1 and 2 bytes gives the same output as no padding
// (README "Contract": width = floor(stride / 3)). test/upscale.test.js pins this in `fast` mode only;
// test/input-high.test.js (BL143) checks only that `high` leaves the input unchanged.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const { upscale } = require('../src');

const W = 401, H = 4; // odd width, thin (several 192 px tiles across, one row of tiles): cheap

function make(pad) {
  const stride = W * 3 + pad, arr = new Uint8Array(stride * H).fill(255); // pad bytes would show if read
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * stride + x * 3;
    arr[i] = (x * 7) % 256; arr[i + 1] = (y * 40 + x) % 256; arr[i + 2] = (x + y * 13) % 256;
  }
  return { arr, stride };
}

test('high: padding of 1 and 2 bytes gives the same bytes and stride_out as no padding', { timeout: 300000 }, async () => {
  const base = make(0);
  const [ref, refStride] = await upscale(base.arr, base.stride, 1.0);
  assert.strictEqual(refStride, W * 3, 'stride_out without padding');
  for (const pad of [1, 2]) {
    const { arr, stride } = make(pad);
    assert.strictEqual(Math.floor(stride / 3), W, `width from stride (padding ${pad})`);
    const [out, strideOut] = await upscale(arr, stride, 1.0);
    assert.strictEqual(strideOut, refStride, `stride_out (padding ${pad})`);
    assert.strictEqual(out.length, ref.length, `output length (padding ${pad})`);
    assert.ok(Buffer.from(out).equals(Buffer.from(ref)), `output bytes equal (padding ${pad})`);
  }
});
