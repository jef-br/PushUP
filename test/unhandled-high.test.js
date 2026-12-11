'use strict';
// BL156: BL122 in `high` mode (tiled Remacri; 400x4 is three tiles wide). test/unhandled.test.js covers the default mode only.
// The failing session creation is for the high model, and the failing run is on the second tile of its call.
// BL122: a caller that awaits and catches every call must never see Node's `unhandledRejection` or
// `uncaughtException`, whether the call fails validation (RangeError), fails at session creation, fails inside the queue (a model run that rejects), or is
// followed by another call. The chain is `queue` in src/index.js (`serialize`). Runs in a child so that the
// process-level handlers see only what the library does.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SRC = path.join(__dirname, '..', 'src', 'index.js');
const LIMIT_MS = 60000;

const CHILD = `
const events = [];
process.on('unhandledRejection', (e) => { events.push('unhandledRejection: ' + (e && e.message)); process.stderr.write(events.at(-1) + '\\n'); process.exit(1); });
process.on('uncaughtException', (e) => { events.push('uncaughtException: ' + (e && e.message)); process.stderr.write(events.at(-1) + '\\n'); process.exit(1); });
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require(${JSON.stringify(SRC)});
const img = (w) => new Uint8Array(w * 4 * 3).map((_, i) => (i * 7) & 255);
const fail = (code, msg) => { process.stderr.write(msg + '\\n'); process.exit(code); };
(async () => {
  _reset();
  // 1. bad size: caught
  await upscale(img(399), 399 * 3, 1).then(() => fail(3, 'bad size did not reject'), (e) => { if (!(e instanceof RangeError)) fail(4, 'not a RangeError'); });
  // 2. failing session creation: caught (the first create fails, later ones are real)
  const realCreate = ort.InferenceSession.create;
  let creates = 0;
  let runs = 0;
  ort.InferenceSession.create = async (p, o) => {
    if (p !== _MODES.high.modelPath) fail(11, 'session for a model other than high: ' + p);
    if (++creates === 1) throw new Error('simulated session creation failure');
    const sess = await realCreate.call(ort.InferenceSession, p, o);
    const realRun = sess.run.bind(sess);
    // the second run (second tile of the call) fails: this rejection happens inside the queue (serialize), not before it
    sess.run = (...a) => (++runs === 2 ? Promise.reject(new Error('simulated run failure')) : realRun(...a));
    return sess;
  };
  await upscale(img(400), 400 * 3, 1).then(() => fail(5, 'failing session did not reject'), (e) => { if (!/simulated/.test(e.message)) fail(6, 'wrong error: ' + e.message); });
  // 3. failing model run on the second tile, inside the queue: caught
  await upscale(img(400), 400 * 3, 1).then(() => fail(9, 'failing run did not reject'), (e) => { if (!/simulated run failure/.test(e.message)) fail(10, 'wrong error: ' + e.message); });
  // 4. a good call after the failures
  const [out] = await upscale(img(400), 400 * 3, 1);
  if (out.length !== 400 * 4 * 3) fail(7, 'wrong output length ' + out.length);
  // let any late rejection surface before exiting
  await new Promise((r) => setTimeout(r, 200));
})().catch((e) => fail(8, 'unexpected: ' + (e && e.stack)));
`;

test('high: caught failures (bad size, failing session, failing tile) and a following good call raise no unhandledRejection or uncaughtException', { timeout: 300000 }, async () => {
  const r = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['-e', CHILD], {
      env: cfg.childEnv({ quality: 'high', device: 'cpu' }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), LIMIT_MS);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, err }); });
  });
  assert.strictEqual(r.signal, null, 'child was killed (timeout)');
  assert.strictEqual(r.code, 0, `child exit ${r.code}: ${r.err}`);
  assert.strictEqual(r.err, '', 'stderr must be empty');
  assert.strictEqual(r.out, '', 'stdout must be empty');
});
