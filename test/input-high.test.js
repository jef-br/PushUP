'use strict';
// BL143: the caller's input is left unchanged, and may be reused at once, in `high` mode (tiled Remacri path), with and
// without row padding. test/input.test.js and test/input-reuse.test.js run in `fast` mode only.
// 400x200 needs more than one tile (192 px tiles), so the tile path reads the input more than once.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const { upscale } = require('../src');

const W = 400, H = 200;

function make(pad) {
  const stride = W * 3 + pad, arr = new Uint8Array(stride * H).fill(77); // padding bytes get a recognisable value
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * stride + x * 3;
    arr[i] = (x * 5 + y) % 256; arr[i + 1] = (y * 3) % 256; arr[i + 2] = (x + 2 * y) % 256;
  }
  return { arr, stride };
}

for (const pad of [0, 2]) {
  test(`high: input is unchanged and reusable at once (padding ${pad})`, { timeout: 300000 }, async () => {
    const { arr, stride } = make(pad);
    const before = Buffer.from(arr);
    const solo = await upscale(arr, stride, 1.0);
    assert.ok(Buffer.from(arr).equals(before), 'input bytes changed by the call');

    const copy = Uint8Array.from(arr);
    const p = upscale(copy, stride, 1.0);
    copy.fill(0); // the caller reuses its buffer at once, before the promise settles
    const out = await p;
    assert.strictEqual(out[1], solo[1]);
    assert.ok(Buffer.from(out[0]).equals(Buffer.from(solo[0])), 'output differs after the input was overwritten');
  });
}
