'use strict';
// BL170 (OD6b, D33): src/index.js calls closePool() (not forced) when a call sees `multiProcess: false`; the pool closes
// only if idle. A call still running on a worker must survive such a call, and the pool must close once idle.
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpt-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

// Poll `cond` until true or the timeout (no fixed sleep).
async function until(cond, what, ms = 10000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

test('a multiProcess:false call does not kill a running worker call; the idle pool then closes', async () => {
  const a = image(400, 40, 1);
  const b = image(400, 40, 2);
  const aCopy = Uint8Array.from(a);
  const bCopy = Uint8Array.from(b);

  // Baselines with the default engine first (a non-worker call closes the pool).
  _reset();
  write(false);
  const baseA = await upscale(aCopy, 400 * 3, 1.0);
  const baseB = await upscale(bCopy, 400 * 3, 1.0);
  _reset();

  write(true);
  const spawned0 = pool.stats.spawned;
  const callA = upscale(a, 400 * 3, 1.0);
  await until(() => pool.stats.inFlight >= 1, 'call A to be in flight on a worker');
  write(false);
  const callB = upscale(b, 400 * 3, 1.0);
  const [outA, outB] = await Promise.all([callA, callB]);
  assert.ok(pool.stats.spawned > spawned0, 'call A ran on a worker');
  assert.strictEqual(outA[1], baseA[1], 'A stride');
  assert.ok(same(outA[0], baseA[0]), 'A bytes differ from its multiProcess:false result');
  assert.strictEqual(outB[1], baseB[1], 'B stride');
  assert.ok(same(outB[0], baseB[0]), 'B bytes differ from its multiProcess:false result');

  // With everything idle, a multiProcess:false call closes the pool.
  await until(() => pool.stats.inFlight === 0, 'inFlight to reach 0');
  await upscale(b, 400 * 3, 1.0);
  await until(() => pool._workers().length === 0 && pool.stats.inFlight === 0, 'the idle pool to close');

  // And multiProcess:true works again with a new worker.
  write(true);
  const spawned1 = pool.stats.spawned;
  const again = await upscale(a, 400 * 3, 1.0);
  assert.ok(pool.stats.spawned > spawned1, 'a new worker was spawned');
  assert.ok(same(again[0], baseA[0]), 'bytes after the restart');
});
