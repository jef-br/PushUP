'use strict';
// BL157: EX3 in `high` mode (Remacri, 192 px tiles; 400x4 is three tiles wide). test/quiet.test.js covers the default mode only.
// No 400x200 image: a `high` call on it takes about 28 s on CPU.
// EX3: a library must be quiet. A normal `upscale` call, and a rejected one, must write nothing to stdout or
// stderr. (src/ never writes to the console; its only `process.emitWarning` calls are the PushupWarning ones for a GPU
// that fails, which cannot fire with PUSHUP_DEVICE=cpu. onnxruntime-node could print warnings in some environments;
// if it does, this test must not filter them: that is a finding for the owner.)
// (BL122's measurement of the default mode, 0 bytes in 10 of 10 runs, does not apply here; the time of this file is in the PR.)
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SRC = path.join(__dirname, '..', 'src', 'index.js');
const LIMIT_MS = 60000; // BL157: the high model is 67 MB; the limit is a hang guard, far above the measured child time

// The child prints nothing itself. 400x4 RGB is valid (largest side 400); 399x4 is too small and rejects.
const CHILD = `
const ort = require('onnxruntime-node');
const { upscale, _MODES } = require(${JSON.stringify(SRC)});
// Record the model files that get a session: the high model must have run, and the fast one never (exit 6 / 7).
const created = [];
const realCreate = ort.InferenceSession.create;
ort.InferenceSession.create = function (p, ...rest) { created.push(p); return realCreate.call(ort.InferenceSession, p, ...rest); };
const img = (w) => new Uint8Array(w * 4 * 3).map((_, i) => (i * 7) & 255);
(async () => {
  if (process.argv[1] === 'reject') {
    await upscale(img(399), 399 * 3, 1).then(() => { process.exitCode = 3; }, (e) => { if (!(e instanceof RangeError)) process.exitCode = 4; });
  }
  const [out] = await upscale(img(400), 400 * 3, 1);
  if (!created.includes(_MODES.high.modelPath)) process.exitCode = 6;
  if (created.includes(_MODES.fast.modelPath)) process.exitCode = 7;
  if (out.length !== 400 * 4 * 3) process.exitCode = 5; // it must really have upscaled (400x4 at factor 1 stays 400x4)
})();
`;

function runChild(mode) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['-e', CHILD, mode], {
      env: cfg.childEnv({ quality: 'high', device: 'cpu' }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), LIMIT_MS);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, err }); });
  });
}

for (const [mode, what] of [['ok', 'a normal upscale call'], ['reject', 'a rejected call (RangeError) followed by a normal one']]) {
  test(`high: ${what} writes nothing to stdout or stderr`, { timeout: 300000 }, async () => {
    const r = await runChild(mode);
    assert.notStrictEqual(r.signal, 'SIGKILL', `child still running after ${LIMIT_MS} ms`);
    assert.strictEqual(r.code, 0, `exit code (stderr: ${r.err})`);
    assert.strictEqual(r.out, '', 'stdout');
    assert.strictEqual(r.err, '', 'stderr');
  });
}
