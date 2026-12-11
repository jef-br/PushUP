'use strict';
// OD6b (D33): config key `multiProcess` (default false). On: CPU calls run in worker threads with one intra-op thread each.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 40, STRIDE = W * 3;
const image = (seed) => {
  const arr = new Uint8Array(STRIDE * H);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + (i >> 5) * seed) & 255;
  return arr;
};

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mp-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (cfg) => fs.writeFileSync(cfgPath, typeof cfg === 'string' ? cfg : JSON.stringify(cfg));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; write({ quality: 'fast', device: 'cpu' }); });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('default (no key) does not start workers', async () => {
  _reset();
  const before = pool.stats.spawned;
  await upscale(image(3), STRIDE, 1.5);
  assert.strictEqual(pool.stats.spawned, before);
});

test('multiProcess true gives the same bytes as false, for fast mode with padding-free and factor 1.5', async () => {
  _reset();
  write({ quality: 'fast', device: 'cpu', multiProcess: false });
  const [off, offStride] = await upscale(image(5), STRIDE, 1.5);
  write({ quality: 'fast', device: 'cpu', multiProcess: true });
  const spawned = pool.stats.spawned;
  const [on, onStride] = await upscale(image(5), STRIDE, 1.5);
  assert.ok(pool.stats.spawned > spawned, 'a worker did the call');
  assert.strictEqual(onStride, offStride);
  assert.deepStrictEqual(on, off);
});

test('concurrent calls overlap on different workers', { skip: os.availableParallelism() < 2 }, async () => {
  _reset();
  write({ quality: 'fast', device: 'cpu', multiProcess: true });
  const n = Math.min(3, os.availableParallelism());
  pool.stats.maxInFlight = 0;
  pool.stats.byWorker.clear();
  const outs = await Promise.all(Array.from({ length: n }, (_, i) => upscale(image(i + 1), STRIDE, 1.0)));
  assert.strictEqual(outs.length, n);
  assert.ok(pool.stats.maxInFlight >= 2, `max in flight ${pool.stats.maxInFlight}`);
  assert.ok(pool.stats.byWorker.size >= 2, 'more than one worker used');
});

test('switching back to false closes the idle workers and bytes stay equal', async () => {
  _reset();
  write({ quality: 'fast', device: 'cpu', multiProcess: true });
  const [a] = await upscale(image(9), STRIDE, 1.0);
  write({ quality: 'fast', device: 'cpu', multiProcess: false });
  const [b] = await upscale(image(9), STRIDE, 1.0);
  assert.deepStrictEqual(a, b);
});

test('a bad multiProcess value is a RangeError naming the file and key', async () => {
  for (const bad of ['"yes"', '1', 'null']) {
    write(`{"multiProcess": ${bad}}`);
    await assert.rejects(upscale(image(1), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes(cfgPath) && e.message.includes('"multiProcess"'));
  }
});

test('an error in a worker rejects the call', async () => {
  _reset();
  write({ quality: 'fast', device: 'cpu', multiProcess: true });
  await assert.rejects(pool.run({ modelPath: path.join(dir, 'nope.onnx'), rgb: Buffer.alloc(W * 3 * 8), w: W, h: 8, tile: Infinity, pad: 16 }));
});
