'use strict';
// OD8 / D23: Linux is build-and-test only, so `auto` there is the CPU `fast` path and writes
// nothing to stderr (before, the CUDA attempt printed a red onnxruntime error line, GP1). No stub:
// a real child process with the settings unset, on Linux only.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');

const CHILD = `
const { upscale } = require('./src');
const w = 400, h = 16, a = new Uint8Array(w * h * 3).map((_, i) => (i * 7) & 255);
upscale(a, w * 3, 1.5).then(([o, s]) => { console.log(o.length, s); });
`;

test('auto on Linux: no GPU attempt, nothing on stderr', { skip: process.platform !== 'linux' }, () => {
  const env = { ...process.env };
  delete env.PUSHUP_QUALITY; delete env.PUSHUP_DEVICE; delete env.PUSHUP_CONFIG;
  const r = spawnSync(process.execPath, ['-e', CHILD], { cwd: require('node:path').join(__dirname, '..'), env, encoding: 'utf8', timeout: 120000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stderr, '');
  assert.strictEqual(r.stdout.trim(), `${600 * 24 * 3} ${600 * 3}`); // 400x16 at 1.5 -> 600x24
});
