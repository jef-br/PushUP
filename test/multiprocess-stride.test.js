'use strict';
// BL162 (OD6b, D33): the contract allows stride = width * 3 + 0..2 (width = floor(stride / 3)). The default engine is
// pinned for that by test/upscale.test.js and test/padding-high.test.js; with `multiProcess: true` arr and stride cross a
// thread boundary, so the same rules are checked there: bytes equal the default engine's for padded strides and odd sizes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

// Pixels follow (x, y); padding bytes are filled by `padFill(i)` so a read of them would show.
function make(w, h, pad, padFill) {
  const stride = w * 3 + pad, arr = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * stride + x * 3;
      arr[i] = (x * 7 + y) & 255; arr[i + 1] = (y * 40 + x) & 255; arr[i + 2] = (x + y * 13) & 255;
    }
    for (let p = 0; p < pad; p++) arr[y * stride + w * 3 + p] = padFill(y * 3 + p);
  }
  return { arr, stride };
}
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mps-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

async function run(multiProcess, { arr, stride }, factor) {
  _reset();
  write(multiProcess);
  const spawned = pool.stats.spawned;
  const out = await upscale(arr, stride, factor);
  if (multiProcess) assert.ok(pool.stats.spawned > spawned, 'the call ran on a worker');
  return out;
}

const CASES = [[400, 40, 0], [400, 40, 1], [400, 40, 2], [401, 40, 0], [403, 40, 2], [400, 41, 1]];

for (const [w, h, pad] of CASES) {
  test(`${w}x${h}, padding ${pad}: multiProcess true equals the default engine and stride_out is width * 3`, async () => {
    const img = make(w, h, pad, () => 255);
    assert.strictEqual(Math.floor(img.stride / 3), w);
    const off = await run(false, img, 1.5);
    const on = await run(true, img, 1.5);
    const outW = Math.round(w * 1.5);
    assert.strictEqual(on[1], outW * 3, 'stride_out');
    assert.strictEqual(on[1], off[1], 'stride_out equals the default engine');
    assert.strictEqual(on[0].length, off[0].length, 'length');
    assert.ok(same(on[0], off[0]), 'bytes differ from the default engine');
  });
}

test('random padding bytes give the same output as zero padding under multiProcess', async () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) & 255; };
  const zero = await run(true, make(400, 40, 2, () => 0), 1.5);
  const noisy = await run(true, make(400, 40, 2, rnd), 1.5);
  assert.strictEqual(noisy[1], zero[1]);
  assert.ok(same(noisy[0], zero[0]), 'padding bytes changed the output');
});
