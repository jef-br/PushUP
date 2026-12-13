'use strict';
// BL163 (OD6b, D33): src/pool.js closes its workers IDLE_MS after the last call, because live ORT worker threads keep
// Node from exiting. Pin the idle close, the restart after it, and that a script making one multiProcess call ends
// by itself. Nothing here relies on exact timing, only on "within the timeout".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const SRC = path.join(__dirname, '..', 'src', 'index.js');
const W = 400, H = 40;
const image = () => {
  const arr = new Uint8Array(W * H * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + ((i / 3 / W) | 0) * 13) & 255;
  return arr;
};

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpi-'));
const cfgPath = path.join(dir, 'pushup.config.json');
fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess: true }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

const waitFor = async (cond, what, ms = 10000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};

test('the pool closes its workers when idle and a later call starts new ones with the same bytes', async () => {
  _reset();
  const arr = image();
  const spawned0 = pool.stats.spawned;
  const first = await upscale(arr, W * 3, 1.0);
  const spawned1 = pool.stats.spawned;
  assert.ok(spawned1 > spawned0, 'the first call ran on a worker');
  assert.ok(pool._workers().length > 0, 'a worker is alive right after the call');
  await waitFor(() => pool.idle() && pool._workers().length === 0, 'the idle close');
  assert.strictEqual(pool.stats.inFlight, 0);
  assert.strictEqual(pool._workers().length, 0);
  const second = await upscale(arr, W * 3, 1.0);
  assert.ok(pool.stats.spawned > spawned1, 'a new worker was spawned after the idle close');
  assert.strictEqual(second[1], first[1]);
  assert.ok(Buffer.from(second[0]).equals(Buffer.from(first[0])), 'same bytes after the restart');
  assert.strictEqual(pool.stats.inFlight, 0);
});

test('a script that makes one multiProcess call and nothing else exits by itself with code 0', async () => {
  const child = `
const { upscale } = require(${JSON.stringify(SRC)});
const arr = new Uint8Array(${W} * ${H} * 3).map((_, i) => (i * 7) & 255);
upscale(arr, ${W} * 3).then(([a, s]) => console.log('done ' + a.length + '/' + s));
`;
  const LIMIT_MS = 15000;
  const r = await new Promise((resolve) => {
    const c = spawn(process.execPath, ['-e', child], { env: { ...process.env, PUSHUP_CONFIG: cfgPath }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => c.kill('SIGKILL'), LIMIT_MS);
    c.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, err }); });
  });
  assert.notStrictEqual(r.signal, 'SIGKILL', `child still running after ${LIMIT_MS} ms: the pool kept the process alive\n${r.out}${r.err}`);
  assert.strictEqual(r.code, 0, r.err);
  assert.strictEqual(r.out.trim(), `done ${W * H * 3}/${W * 3}`);
});
