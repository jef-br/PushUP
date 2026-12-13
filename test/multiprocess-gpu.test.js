'use strict';
// BL167 (OD6b, D33): README says a GPU call is never sent to the multiProcess workers
// (`useWorkers = engine.multiProcess && !engine.onGpu` in src/index.js). No real GPU here: the GPU session is a
// stub, as in test/device-fallback.test.js, with `_setPlatform('win32')` so the DirectML branch runs on any OS.
// The stub only exists in this thread; workers have their own onnxruntime, so a call sent to them would not see it.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const ort = require('onnxruntime-node');
const { upscale, _reset, _setPlatform } = require('../src');
const pool = require('../src/pool');

const W = 400;
const H = 40;
const arr = new Uint8Array(W * H * 3);
for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 31 + ((i / 3 / W) | 0) * 13) & 255;
const call = () => upscale(arr.slice(), W * 3, 1.0);

const realCreate = ort.InferenceSession.create;
const restore = () => {
  ort.InferenceSession.create = realCreate;
  cfg.reset();
  cfg.set('multiProcess', undefined);
  _reset();
  _setPlatform(null);
};
test.beforeEach(() => { _reset(); _setPlatform('win32'); });
test.afterEach(restore);
test.after(restore);

// gpu: 'run' = the GPU session loads and every run throws; 'load' = the GPU session fails to load.
function stub(gpu) {
  const log = { gpuCreates: 0, gpuRuns: 0, cpuCreates: 0 };
  ort.InferenceSession.create = (p, o) => {
    if (o.executionProviders[0] === 'cpu') {
      log.cpuCreates++;
      return realCreate.call(ort.InferenceSession, p, o);
    }
    log.gpuCreates++;
    if (gpu === 'load') return Promise.reject(new Error('no GPU'));
    return Promise.resolve({
      inputNames: ['input'], outputNames: ['output'],
      run: async () => { log.gpuRuns++; throw new Error('device lost'); },
    });
  };
  return log;
}

// The default engine's output for the same input, made without a stub and without workers.
async function reference() {
  ort.InferenceSession.create = realCreate;
  _reset();
  cfg.set('quality', 'fast');
  cfg.set('device', 'cpu');
  cfg.set('multiProcess', false);
  const [out, stride] = await call();
  _reset();
  return { out, stride };
}

test('a GPU that loads gets the call; the workers are not used, and the CPU retry stays on the main thread', async () => {
  const ref = await reference();
  _setPlatform('win32');
  cfg.set('quality', 'fast');
  cfg.set('device', 'gpu');
  cfg.set('multiProcess', true);
  const log = stub('run');
  const spawned = pool.stats.spawned;
  const workersUsed = pool.stats.byWorker.size;
  const warnings = [];
  const onWarn = (w) => warnings.push(w.message);
  process.on('warning', onWarn);
  let out;
  let stride;
  try { [out, stride] = await call(); } finally { process.off('warning', onWarn); }
  assert.strictEqual(log.gpuCreates, 1, 'a GPU session was created');
  assert.strictEqual(log.gpuRuns, 1, 'the GPU session ran once');
  assert.strictEqual(pool.stats.spawned, spawned, 'no worker was spawned');
  assert.strictEqual(pool.stats.byWorker.size, workersUsed, 'no worker got a job');
  assert.strictEqual(pool.stats.inFlight, 0);
  assert.ok(warnings.some((m) => /GPU inference failed .*falling back to CPU/.test(m)), 'the failed GPU run warned');
  assert.strictEqual(stride, ref.stride);
  assert.ok(Buffer.from(out).equals(Buffer.from(ref.out)), 'the CPU retry equals the default engine');
});

test('a GPU that fails to load falls back to CPU and then does use the workers', async () => {
  const ref = await reference();
  _setPlatform('win32');
  cfg.set('quality', 'fast');
  cfg.set('device', 'gpu');
  cfg.set('multiProcess', true);
  const log = stub('load');
  const spawned = pool.stats.spawned;
  const [out, stride] = await call();
  assert.strictEqual(log.gpuCreates, 1, 'a GPU session was tried');
  assert.strictEqual(log.gpuRuns, 0);
  assert.strictEqual(log.cpuCreates, 0, 'no CPU session on the main thread: the worker makes its own');
  assert.ok(pool.stats.spawned > spawned, 'the call ran on a worker');
  assert.strictEqual(pool.stats.inFlight, 0);
  assert.strictEqual(stride, ref.stride);
  assert.ok(Buffer.from(out).equals(Buffer.from(ref.out)), 'worker output equals the default engine');
});
