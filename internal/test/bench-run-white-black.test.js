'use strict';
// BL105: the --backdrop black option of bench/white.js (docs/COLOR.md "Black backdrops (BL105)"). The default white output is
// pinned by test/bench-run-white.test.js, which is unchanged. The real set has no black-backdrop image, so the run case uses a
// generated folder (black page with a coloured block). Timeout 60 s.
const cfg = require('../../test/helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sharp = require('sharp');
const { borderRegion, newAcc, addMasked, summary } = require('../bench/white.js');

const SCRIPT = path.join(__dirname, '..', 'bench', 'white.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-white-black-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60000, env: cfg.childEnv({ device: 'cpu' }) });

function image(w, h, f) {
  const d = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 3);
  return d;
}

test('a bad --backdrop value exits 1 with one stderr line before any model loads; the usage line names the flag', () => {
  for (const args of [['--backdrop', 'grey'], ['--backdrop', ''], ['--backdrop', 'Black']]) {
    const r = run(args);
    assert.strictEqual(r.status, 1, `${args}: status ${r.status}`);
    assert.strictEqual(r.stderr.trim(), '--backdrop must be white or black');
    assert.strictEqual(r.stdout, '');
  }
  assert.match(fs.readFileSync(SCRIPT, 'utf8').split('\n').slice(0, 15).join('\n'), /\[--backdrop white\|black\]/);
});

test('borderRegion with black: near-black pixels connected to the border, not enclosed ones, all channels <= threshold', () => {
  const w = 9, h = 9;
  const d = image(w, h, (x, y) => (Math.max(Math.abs(x - 4), Math.abs(y - 4)) === 2 ? [200, 200, 200] : [5, 5, 5]));
  const m = borderRegion(d, w, h, 10, true);
  assert.strictEqual(m[0], 1);
  assert.strictEqual(m[4 * w + 4], 0, 'the enclosed island is not connected to the border');
  assert.strictEqual(m[2 * w + 2], 0);
  let n = 0;
  for (const v of m) n += v;
  assert.strictEqual(n, 81 - 16 - 9);
  const e = image(3, 1, (x) => [[10, 10, 10], [10, 11, 0], [0, 0, 0]][x]);
  assert.deepStrictEqual([...borderRegion(e, 3, 1, 10, true)], [1, 0, 1]); // 11 in one channel is not near-black
  assert.deepStrictEqual([...borderRegion(e, 3, 1)], [0, 0, 0], 'the default stays white: nothing here is near-white');
});

test('addMasked with black takes the statistics on 255 - value', () => {
  const mask = Uint8Array.from([1, 0, 1, 0]); // 2 x 2 input, left column; 4 x 4 output
  const out = Buffer.alloc(4 * 4 * 3, 0);
  const set = (x, y, v) => out.set(v, (y * 4 + x) * 3);
  set(0, 0, [5, 0, 0]); // not exactly 0 (R is 5), within 3? no
  set(1, 0, [2, 2, 2]); // <= 3, not 0
  const a = newAcc();
  addMasked(a, out, 4, 4, mask, 2, 2, true);
  assert.strictEqual(a.n, 8);
  const s = summary(a);
  assert.strictEqual(s.share255, (100 * 6) / 8); // six pixels are exactly (0, 0, 0)
  assert.strictEqual(s.share252, (100 * 7) / 8);
  assert.deepStrictEqual(s.ch255, [(100 * 6) / 8, (100 * 7) / 8, (100 * 7) / 8]);
  assert.strictEqual(255 - s.min, 5); // highest channel value seen
  assert.ok(Math.abs(s.deficit - ((0.299 * 5) + (0.299 * 2 + 0.587 * 2 + 0.114 * 2)) / 8) < 1e-9); // mean luma excess
});

test('a run on generated images: a black-page image is used, an image without a black border is skipped; the black labels are printed', async () => {
  const dir = path.join(tmp, 'imgs');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  const png = (name, d) => sharp(d, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, name));
  await png('a.png', image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 140, 40] : [0, 0, 0])));
  await png('b.png', image(w, h, (x) => [60 + ((x * 100 / w) | 0), 90, 90])); // no black border: skipped
  const r = run(['--dir', dir, '--backdrop', 'black']);
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.match(lines[0], /^images: 2; used: 1; skipped \(black region under 20% of the frame\): 1; largest black region \d+\.\d% of a frame; input 400 px, output 1000 px$/);
  assert.match(lines[1], /^\| method \| pixels \| share exactly 0 \(%\) \| share 0 in R \/ G \/ B \(%\) \| share <= 3 \(%\) \| highest channel value \| mean luma excess \|$/);
  assert.match(lines[3], /^\| `fast` \| [1-9]\d* \| \d+\.\d\d \| \d+\.\d\d \/ \d+\.\d\d \/ \d+\.\d\d \| \d+\.\d\d \| \d+ \| \d+\.\d\d\d \|$/);
  assert.match(lines[4], /^\| Lanczos \| [1-9]\d* \| 100\.00 \| 100\.00 \/ 100\.00 \/ 100\.00 \| 100\.00 \| 0 \| 0\.000 \|$/); // Lanczos keeps a flat 0 exactly
  assert.match(lines[5], /^share exactly 0, Lanczos minus fast: -?\d+\.\d\d percentage points; fast more than 1 point below Lanczos: (yes|no)$/);
});
