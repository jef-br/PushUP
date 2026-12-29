'use strict';
// BL106: the --quality option of bench/white.js (docs/COLOR.md "White backdrops through `high` (BL106)"). The default `fast`
// output is pinned by test/bench-run-white.test.js, which is unchanged. The run case uses one generated 400 px image through `high`
// on CPU (about 10 s), so its child timeout is 180 s.
const cfg = require('../../test/helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sharp = require('sharp');

const SCRIPT = path.join(__dirname, '..', 'bench', 'white.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-white-quality-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 180000, env: cfg.childEnv({ device: 'cpu' }) });

test('a bad --quality value exits 1 with one stderr line before any model loads; the usage line names the flag', () => {
  for (const args of [['--quality', 'ultra'], ['--quality', ''], ['--quality', 'High']]) {
    const r = run(args);
    assert.strictEqual(r.status, 1, `${args}: status ${r.status}`);
    assert.strictEqual(r.stderr.trim(), '--quality must be fast or high');
    assert.strictEqual(r.stdout, '');
  }
  assert.match(fs.readFileSync(SCRIPT, 'utf8').split('\n').slice(0, 15).join('\n'), /\[--quality fast\|high\]/);
});

test('a run with --quality high labels the row and the last line with `high` and lists the images used', async () => {
  const dir = path.join(tmp, 'imgs');
  fs.mkdirSync(dir);
  const w = 400, h = 320;
  const d = Buffer.alloc(w * h * 3, 255);
  for (let y = 100; y < 220; y++) for (let x = 120; x < 280; x++) d.set([200, 40, 40], (y * w + x) * 3);
  await sharp(d, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, 'a.png'));
  const r = run(['--dir', dir, '--quality', 'high']);
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.match(lines[0], /^images: 1; used: 1; skipped \(white region under 20% of the frame\): 0; input 400 px, output 1000 px$/);
  assert.match(lines[3], /^\| `high` \| [1-9]\d* \| \d+\.\d\d \| \d+\.\d\d \/ \d+\.\d\d \/ \d+\.\d\d \| \d+\.\d\d \| \d+ \| \d+\.\d\d\d \|$/);
  assert.match(lines[4], /^\| Lanczos \| /);
  assert.match(lines[5], /^share exactly 255, Lanczos minus high: -?\d+\.\d\d percentage points; high more than 1 point below Lanczos: (yes|no)$/);
  assert.strictEqual(lines[6], 'mode: high; images used: a.png');
});
