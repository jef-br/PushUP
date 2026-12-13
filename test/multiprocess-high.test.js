'use strict';
// BL161 (OD6b, D33): `high` tiles the image (192 px tiles, 16 px pad) inside the worker and uses the 67 MB model.
// With `multiProcess: true` the bytes must equal the default engine's, as test/multiprocess.test.js pins for `fast`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const image = (w, h, tag) => {
  const arr = new Uint8Array(w * h * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + tag * 31 + ((i / 3 / w) | 0) * 13) & 255;
  return arr;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mph-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'high', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

async function solo(multiProcess, arr, w, factor) {
  _reset();
  write(multiProcess);
  const spawned = pool.stats.spawned;
  const out = await upscale(arr, w * 3, factor);
  if (multiProcess) assert.ok(pool.stats.spawned > spawned, 'the call ran on a worker');
  else assert.strictEqual(pool.stats.spawned, spawned, 'the default engine started no worker');
  return out;
}

test('high with multiProcess true gives the default engine bytes (400x40, factor 1.5)', async () => {
  const arr = image(400, 40, 1);
  const off = await solo(false, arr, 400, 1.5);
  const on = await solo(true, arr, 400, 1.5);
  assert.strictEqual(on[1], off[1], 'stride_out');
  assert.strictEqual(on[0].length, off[0].length, 'length');
  assert.strictEqual(on[1], 600 * 3);
  assert.ok(same(on[0], off[0]), 'bytes differ from the default engine');
});

test('two calls at once each return the bytes of their own solo run', async () => {
  const a = image(400, 40, 2);
  const b = image(420, 48, 3);
  const soloA = await solo(false, a, 400, 1.0);
  const soloB = await solo(false, b, 420, 1.0);
  _reset();
  write(true);
  const [ra, rb] = await Promise.all([upscale(a, 400 * 3, 1.0), upscale(b, 420 * 3, 1.0)]);
  assert.strictEqual(ra[1], soloA[1]);
  assert.strictEqual(rb[1], soloB[1]);
  assert.ok(same(ra[0], soloA[0]), 'call A differs from its solo run');
  assert.ok(same(rb[0], soloB[0]), 'call B differs from its solo run');
});
