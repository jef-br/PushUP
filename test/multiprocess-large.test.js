'use strict';
// BL172 (OD6b, D33): the multiProcess tests use small images; here the largest contract size (800 px side, the
// 1000 px output cap) goes through a worker and must give the default engine's bytes.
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpl-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

const W = 800, H = 600;

async function pair(calls) {
  _reset();
  write(false);
  const off = [];
  for (const c of calls) off.push(await c());
  _reset();
  write(true);
  const spawned = pool.stats.spawned;
  const on = await Promise.all(calls.map((c) => c()));
  assert.ok(pool.stats.spawned > spawned, 'the calls ran on workers');
  return { on, off };
}

test('800x600 at factor 1.25 (the 1000 px cap) and 1.0 equal the default engine', async () => {
  const img = image(W, H, 1);
  const { on, off } = await pair([() => upscale(img, W * 3, 1.25), () => upscale(img, W * 3, 1.0)]);
  const outW = [1000, 800];
  on.forEach(([out, stride], i) => {
    assert.strictEqual(stride, outW[i] * 3, `call ${i} stride_out`);
    assert.strictEqual(stride, off[i][1], `call ${i} stride equals the default engine`);
    assert.strictEqual(out.length, off[i][0].length, `call ${i} length`);
    assert.ok(same(out, off[i][0]), `call ${i} bytes differ from the default engine`);
  });
});

test('two 800x600 calls at once each equal their own solo result', async () => {
  const a = image(W, H, 2);
  const b = image(W, H, 3);
  const { on, off } = await pair([() => upscale(a, W * 3, 1.0), () => upscale(b, W * 3, 1.0)]);
  assert.ok(!same(off[0][0], off[1][0]), 'the two inputs must give different outputs');
  on.forEach(([out, stride], i) => {
    assert.strictEqual(stride, off[i][1], `call ${i} stride`);
    assert.ok(same(out, off[i][0]), `call ${i} bytes differ from its solo result`);
  });
});
