'use strict';
// BL154 (EX1 in `high` mode): a script that awaits `upscale()` must end on its own. If a session, timer or the queue
// kept the event loop alive, a batch job would hang after its last image.
// The child never calls process.exit; it must simply run out of work.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SRC = path.join(__dirname, '..', 'src', 'index.js');
// `high` loads Remacri (67 MB) and runs 192 px tiles on CPU. Measured 2026-12-08 (4 vCPU container): about 2.7 s for 1 call and 1.9 s for 2 calls (cold, incl. Node start); the 20 s limit, the same as exit.test.js, is about 7x that, so a slow runner passes and only a hang fails.
const LIMIT_MS = 20000;

// 400x4 RGB image: largest side 400 (valid).
const CHILD = `
const { upscale } = require(${JSON.stringify(SRC)});
const arr = new Uint8Array(400 * 4 * 3).map((_, i) => (i * 7) & 255);
const n = Number(process.argv[1]);
Promise.all(Array.from({ length: n }, () => upscale(arr, 400 * 3))).then((rs) => {
  console.log('sizes ' + rs.map(([a, s]) => a.length + '/' + s).join(','));
});
`;

function runChild(calls) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['-e', CHILD, String(calls)], {
      env: cfg.childEnv({ quality: 'high', device: 'cpu' }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const t0 = Date.now();
    const timer = setTimeout(() => child.kill('SIGKILL'), LIMIT_MS);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, out, err, ms: Date.now() - t0 });
    });
  });
}

// 400x4 at factor 1.0 -> 400x4, tightly packed: 4800 bytes, stride 1200.
const EXPECT = '4800/1200';

for (const calls of [1, 2]) {
  test(`high: a process that made ${calls} upscale call(s) exits by itself`, { timeout: 120000 }, async () => {
    const r = await runChild(calls);
    assert.notStrictEqual(r.signal, 'SIGKILL',
      `child still running after ${LIMIT_MS} ms: something keeps the event loop alive\n${r.out}${r.err}`);
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(r.err, '', 'child wrote to stderr');
    assert.strictEqual(r.out.trim(), 'sizes ' + Array(calls).fill(EXPECT).join(','));
  });
}
