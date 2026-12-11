'use strict';
// BL145: the output size rule (README "Contract": largest side = min(round(input largest * factor), 1000), other side
// scaled by the same ratio and rounded, stride_out = out_width * 3) holds in `high` mode (tiled Remacri path).
// Thin images keep the cost low; 800 px cases are left out (about 45 s per call).
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const { upscale } = require('../src');

function image(w, h) {
  const stride = w * 3, arr = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * stride + x * 3;
    arr[i] = (x * 7) % 256; arr[i + 1] = (y * 40 + x) % 256; arr[i + 2] = (x + y * 13) % 256;
  }
  return { arr, stride };
}

// [input width, height, factor, expected output width, height]
const cases = [
  [400, 4, 1.0, 400, 4],
  [400, 4, 2.5, 1000, 10], // 400 * 2.5 = 1000: at the cap
  [400, 4, 3.0, 1000, 10], // 1200 would be the uncapped size: the cap applies
  [401, 3, 1.5, 602, 5],   // round(601.5) = 602; height round(3 * 602 / 401) = round(4.504) = 5
];

for (const [w, h, f, ow, oh] of cases) {
  test(`high: ${w}x${h} at factor ${f} gives ${ow}x${oh}`, { timeout: 300000 }, async () => {
    const { arr, stride } = image(w, h);
    const [out, strideOut] = await upscale(arr, stride, f);
    assert.strictEqual(strideOut, ow * 3, 'stride_out');
    assert.strictEqual(out.length, ow * oh * 3, `output length (width ${ow}, height ${oh})`);
  });
}
