'use strict';
// BL166 (OD6b, D33): src/worker.js keeps one session per model path. The config file is read on every call, so the
// mode can change between calls; with `multiProcess: true` one worker must serve `fast`, then `high`, then `fast`
// again and give each mode's own bytes, equal to the default engine's.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const W = 400;
const H = 40;
const image = () => {
  const arr = new Uint8Array(W * H * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 31 + ((i / 3 / W) | 0) * 13) & 255;
  return arr;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpm-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (quality, multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality, device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = async (quality, multiProcess, arr) => {
  write(quality, multiProcess);
  const input = arr.slice();
  const [out, stride] = await upscale(input, W * 3, 1.0);
  assert.ok(same(input, arr), 'input untouched');
  return { out, stride };
};

test('one worker serves fast, high, fast and each call equals the default engine for its mode', { timeout: 120000 }, async () => {
  const arr = image();
  const order = ['fast', 'high', 'fast'];
  // Baselines first: a call that does not use workers closes the pool (src/index.js), so they must not sit between
  // the worker calls.
  _reset();
  const base = [];
  for (const q of order) base.push(await call(q, false, arr));

  _reset();
  const spawnedBefore = pool.stats.spawned;
  const got = [];
  for (const q of order) got.push(await call(q, true, arr));

  order.forEach((q, i) => {
    assert.strictEqual(got[i].stride, base[i].stride, `call ${i} (${q}) stride`);
    assert.strictEqual(got[i].out.length, base[i].out.length, `call ${i} (${q}) length`);
    assert.ok(same(got[i].out, base[i].out), `call ${i} (${q}) equals the multiProcess: false output`);
  });
  assert.ok(!same(got[0].out, got[1].out), 'fast and high outputs differ, so one result was not returned twice');
  assert.ok(same(got[0].out, got[2].out), 'the second fast call gives the first fast call\'s bytes');
  const delta = pool.stats.spawned - spawnedBefore;
  // One worker serves all three calls as an idle worker is reused. The pool closes itself 1 s after a call, so on a
  // slow runner a new worker can start between calls; no sleeps here, hence the bound.
  assert.ok(delta >= 1 && delta <= 3, `spawned ${delta} workers for three calls`);
  assert.strictEqual(pool.stats.inFlight, 0);
});
