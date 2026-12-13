'use strict';
// BL165 (OD6b, D33): src/pool.js starts at most os.availableParallelism() workers and queues the other calls. With
// more calls than cores, a regression that spawned a worker per call (about 1 GB each in `fast`) would still return
// the right bytes, so the limits are checked on the pool's own counters.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 40;
const image = (tag) => {
  const arr = new Uint8Array(W * H * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + tag * 31 + ((i / 3 / W) | 0) * 13) & 255;
  return arr;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpq-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('more calls than cores queue: workers, calls in flight and spawns stay within the core count', async () => {
  const cores = os.availableParallelism();
  const n = cores + 3;
  const inputs = [image(1), image(2)];
  const pick = (i) => inputs[i % 2];

  // Reference bytes from the default engine (one per distinct input).
  _reset();
  write(false);
  const ref = [];
  for (const a of inputs) ref.push(await upscale(a, W * 3, 1.0));

  _reset();
  write(true);
  const spawnedBefore = pool.stats.spawned;
  const maxBefore = pool.stats.maxInFlight;
  let liveMax = 0;
  const watch = setInterval(() => { liveMax = Math.max(liveMax, pool._workers().length); }, 5);
  let outs;
  try {
    outs = await Promise.all(Array.from({ length: n }, (_, i) => upscale(pick(i), W * 3, 1.0)));
  } finally {
    clearInterval(watch);
  }
  liveMax = Math.max(liveMax, pool._workers().length);

  outs.forEach(([out, stride], i) => {
    assert.strictEqual(stride, ref[i % 2][1], `call ${i} stride`);
    assert.ok(same(out, ref[i % 2][0]), `call ${i} bytes differ from the default engine`);
  });
  assert.ok(pool.stats.maxInFlight >= maxBefore && pool.stats.maxInFlight <= cores, `maxInFlight ${pool.stats.maxInFlight} > ${cores} cores`);
  assert.ok(liveMax <= cores, `${liveMax} workers alive at once, more than ${cores} cores`);
  assert.ok(pool.stats.spawned - spawnedBefore <= cores, `${pool.stats.spawned - spawnedBefore} workers spawned for ${n} calls on ${cores} cores`);
  assert.ok(pool.stats.spawned > spawnedBefore, 'the calls ran on workers');
  assert.strictEqual(pool.stats.inFlight, 0);
});
