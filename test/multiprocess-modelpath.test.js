'use strict';
// BL171 (OD6b, D33): an explicit `modelPath` option (the entry point bench scripts use, `_run`) never uses the
// multiProcess workers, even when the config file says `multiProcess: true`. A plain upscale() in the same file does.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _run, _MODES, _reset } = require('../src');
const pool = require('../src/pool');

const image = (w, h, tag) => {
  const arr = new Uint8Array(w * h * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + tag * 31 + ((i / 3 / w) | 0) * 13) & 255;
  return arr;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpm-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

const fast = _MODES.fast;
const opts = { modelPath: fast.modelPath, tile: fast.tile, lanczosMix: fast.lanczosMix };

test('_run with an explicit modelPath stays on the main thread; a plain upscale uses a worker', async () => {
  const img = image(400, 40, 1);

  _reset();
  write(false);
  const base = await _run(img, 400 * 3, 1.0, opts);

  _reset();
  write(true);
  const spawned0 = pool.stats.spawned;
  const ids0 = pool.stats.byWorker.size;
  const out = await _run(img, 400 * 3, 1.0, opts);
  assert.strictEqual(pool.stats.spawned, spawned0, 'an explicit modelPath spawned a worker');
  assert.strictEqual(pool.stats.byWorker.size, ids0, 'an explicit modelPath ran on a worker');
  assert.strictEqual(out[1], base[1], 'stride');
  assert.ok(same(out[0], base[0]), 'bytes differ from the multiProcess:false result');

  // The check above must not pass because the pool is broken.
  const plain = await upscale(img, 400 * 3, 1.0);
  assert.ok(pool.stats.spawned > spawned0, 'a plain upscale did not use a worker');
  assert.ok(pool.stats.byWorker.size > ids0, 'a plain upscale did not run on a worker');
  assert.strictEqual(plain[1], base[1], 'plain stride');
  assert.ok(same(plain[0], base[0]), 'plain bytes differ');
});
