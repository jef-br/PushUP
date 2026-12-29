'use strict';
// BL104: bench/white-snap.js (docs/COLOR.md "White-snap (BL104)"). The real run needs bench/out/sub20, which CI lacks, so the run
// case uses a generated folder of two small images. Timeout 60 s.
const cfg = require('../../test/helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sharp = require('sharp');
const { snap, changedSplit, outsideStats, bucketStats, kindStats } = require('../bench/white-snap.js');

const SCRIPT = path.join(__dirname, '..', 'bench', 'white-snap.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-white-snap-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60000, env: cfg.childEnv({ device: 'cpu' }) });

function image(w, h, f) {
  const d = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 3);
  return d;
}

test('snap sets pixels to 255 only when the whole 5 x 5 neighbourhood is >= 252 in every channel', () => {
  const w = 12, h = 12;
  const d = image(w, h, (x, y) => (x === 9 && y === 6 ? [251, 255, 255] : [253, 254, 253]));
  const changed = snap(d, w, h);
  const px = (x, y) => [...d.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)];
  assert.deepStrictEqual(px(2, 2), [255, 255, 255]); // 5 x 5 around it lies inside the image and is >= 252
  assert.deepStrictEqual(px(1, 1), [253, 254, 253]); // the neighbourhood leaves the image: not snapped
  assert.deepStrictEqual(px(0, 5), [253, 254, 253]); // on the frame edge
  assert.deepStrictEqual(px(9, 6), [251, 255, 255]); // below 252 in one channel: untouched
  assert.deepStrictEqual(px(7, 6), [253, 254, 253]); // 2 px from the 251 pixel: its neighbourhood holds it
  assert.deepStrictEqual(px(6, 6), [255, 255, 255]); // 3 px away: clear
  let n = 0;
  for (let i = 0; i < w * h; i++) if (d[i * 3] === 255) n++;
  assert.strictEqual(n, changed);
});

test('snap takes a threshold and a window (BL112)', () => {
  const w = 12, h = 12;
  const mk = () => image(w, h, (x, y) => (x === 9 && y === 6 ? [249, 255, 255] : [250, 250, 250]));
  const px = (d, x, y) => [...d.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)];
  const a = mk(); // defaults: 250 is below 252, nothing changes
  assert.strictEqual(snap(a, w, h), 0);
  assert.deepStrictEqual(px(a, 5, 5), [250, 250, 250]);
  const b = mk(); // threshold 248, window 3: 249 counts as white too, so every pixel with a full 3 x 3 neighbourhood in the image snaps
  assert.ok(snap(b, w, h, 248, 3) > 0);
  assert.deepStrictEqual(px(b, 1, 1), [255, 255, 255]); // 3 x 3 fits in the image
  assert.deepStrictEqual(px(b, 0, 1), [250, 250, 250]); // frame edge
  const c = mk(); // threshold 250, window 3: the 249 pixel and its 3 x 3 neighbourhood stay, a pixel 2 px away snaps
  snap(c, w, h, 250, 3);
  assert.deepStrictEqual(px(c, 9, 6), [249, 255, 255]);
  assert.deepStrictEqual(px(c, 8, 6), [250, 250, 250]);
  assert.deepStrictEqual(px(c, 7, 6), [255, 255, 255]);
  const d = mk(); // window 7 (radius 3) needs 3 px of margin: pixel (2,2) stays, (3,3) snaps unless the 249 pixel is within 3 px
  snap(d, w, h, 250, 7);
  assert.deepStrictEqual(px(d, 2, 2), [250, 250, 250]);
  assert.deepStrictEqual(px(d, 3, 3), [255, 255, 255]);
  assert.deepStrictEqual(px(d, 6, 6), [250, 250, 250]); // 3 px from the 249 pixel: its window holds it
});

test('--threshold and --window: bad values exit 1 with one stderr line before any model loads (BL112)', () => {
  for (const args of [['--threshold', '199'], ['--threshold', '255'], ['--threshold', 'x'], ['--threshold', '2.5'], ['--window', '4'], ['--window', '2'], ['--window', '11'], ['--window', 'x'], ['--window']]) {
    const r = run(args);
    assert.strictEqual(r.status, 1, `${args}: status ${r.status}`);
    assert.strictEqual(r.stderr.trim().split('\n').length, 1, `${args}: ${r.stderr}`);
    assert.strictEqual(r.stdout, '');
  }
});

test('a run with --threshold and --window names the variant; the defaults print the old output (BL112)', async () => {
  const dir = path.join(tmp, 'imgs-variant');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  await sharp(image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 40, 40] : [255, 255, 255])), { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, 'a.png'));
  const plain = run(['--dir', dir]);
  const same = run(['--dir', dir, '--threshold', '252', '--window', '5']);
  assert.strictEqual(same.status, 0, same.stderr);
  assert.strictEqual(same.stdout, plain.stdout);
  const v = run(['--dir', dir, '--threshold', '248', '--window', '3']);
  assert.strictEqual(v.status, 0, v.stderr);
  const lines = v.stdout.trim().split('\n');
  assert.strictEqual(lines[0], 'variant: threshold 248, window 3 x 3');
  assert.match(lines[1], /^images: 1; used: 1;/);
});

test('changedSplit counts changed pixels inside and outside the mask', () => {
  const before = Buffer.alloc(4 * 2 * 3, 250), after = Buffer.from(before);
  after.fill(255, 0, 3); // output pixel (0,0) changed
  after.fill(255, 3 * 3, 3 * 3 + 3); // output pixel (3,0) changed
  const mask = Uint8Array.from([1, 0]); // 2 x 1 input: left half in the mask
  const r = changedSplit(before, after, 4, 2, mask, 2, 1);
  assert.deepStrictEqual(r, { inside: 1, outside: 1 });
});

test('outsideStats judges only changed pixels outside the mask against the reference (BL109)', () => {
  // 4 x 1 output, 2 x 1 input; mask covers the left input pixel (output pixels 0 and 1).
  const before = Buffer.from([250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250]);
  const after = Buffer.from([255, 255, 255, 250, 250, 250, 255, 255, 255, 255, 255, 255]);
  // reference: pixel 0 white (inside the mask, not counted), pixel 2 white (255), pixel 3 dark (100): the step moves it away from the reference.
  const ref = Buffer.from([255, 255, 255, 255, 255, 255, 255, 255, 255, 100, 100, 100]);
  const r = outsideStats(before, after, ref, 4, 1, 4, 1, Uint8Array.from([1, 0]), 2, 1);
  assert.deepStrictEqual(r, { count: 2, errBefore: 5 + 150, errAfter: 0 + 155, worse: 1, realWhite: 1 });
});

test('--changed with a stray word exits 1 with one stderr line before any model loads (BL109)', () => {
  const r = run(['--changed', 'yes']);
  assert.strictEqual(r.status, 1);
  assert.strictEqual(r.stderr.trim().split('\n').length, 1);
  assert.strictEqual(r.stdout, '');
});

test('bad flags exit 1 with one stderr line before any model loads', () => {
  for (const args of [['--size', '500'], ['--size', 'x'], ['--limit', '0'], ['--bogus', '1']]) {
    const r = run(args);
    assert.strictEqual(r.status, 1, `${args}: status ${r.status}`);
    assert.strictEqual(r.stderr.trim().split('\n').length, 1, `${args}: ${r.stderr}`);
    assert.strictEqual(r.stdout, '');
  }
});

test('a missing folder exits 1 with the fetch hint', () => {
  const r = run(['--dir', path.join(tmp, 'nope')]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /does not exist; run bash bench\/fetch_testset\.sh/);
});

test('a run on generated images prints the tables and the verdict lines', async () => {
  const dir = path.join(tmp, 'imgs');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  const png = (name, d) => sharp(d, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, name));
  await png('a.png', image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 40, 40] : [255, 255, 255])));
  await png('b.png', image(w, h, (x) => [(x * 255 / w) | 0, 90, 90])); // no white border: skipped
  const r = run(['--dir', dir]);
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.match(lines[0], /^images: 2; used: 1; skipped \(white region under 20% of the frame\): 1; input 400 px, output 1000 px$/);
  assert.match(lines[1], /^\| output \| pixels \| share exactly 255 \(%\) \| share 255 in R \/ G \/ B \(%\) \| mean luma deficit \|$/);
  assert.match(lines[3], /^\| `fast` \| \d+ \| \d+\.\d\d \| \d+\.\d\d \/ \d+\.\d\d \/ \d+\.\d\d \| \d+\.\d\d\d \|$/);
  assert.match(lines[4], /^\| `fast` \+ step \| \d+ \| \d+\.\d\d \| \d+\.\d\d \/ \d+\.\d\d \/ \d+\.\d\d \| \d+\.\d\d\d \|$/);
  assert.match(lines[5], /^\| output \| PSNR \(dB\) \| SSIM \| GMSD \|$/);
  assert.match(lines[9], /^\| difference \(limit\) \| -?\d+\.\d{4} \(>= -0\.02\) \| -?\d+\.\d{5} \(>= -0\.001\) \| -?\d+\.\d{5} \(<= 0\.001\) \|$/);
  assert.match(lines[10], /^step makes the backdrop exactly 255 \(share above 99%\): (yes|no) \(\d+\.\d\d% -> \d+\.\d\d%\); passes the quality gate at 400 px: (yes|no)$/);
  assert.match(lines[11], /^pixels changed by the step: \d+; inside the eroded backdrop region \d+; outside it \d+ \(\d+\.\d\d% of all changed\)$/);
  const pct = lines[10].match(/\((\d+\.\d\d)% -> (\d+\.\d\d)%\)/);
  assert.ok(Number(pct[2]) >= Number(pct[1]), 'the step never lowers the share of exactly 255');
});

test('a run with --changed adds the table of the pixels changed outside the backdrop (BL109)', async () => {
  const dir = path.join(tmp, 'imgs-changed');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  await sharp(image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 40, 40] : [255, 255, 255])), { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, 'a.png'));
  const plain = run(['--dir', dir]);
  const r = run(['--dir', dir, '--changed']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(plain.stdout), 'the default output is unchanged, the new lines come after it');
  const extra = r.stdout.slice(plain.stdout.length).trim().split('\n');
  assert.strictEqual(extra.length, 4);
  assert.match(extra[0], /^\| changed pixels outside the eroded region \| count \|/);
  assert.match(extra[2], /^\| 400 px \| \d+ \| \d+\.\d{3} \| \d+\.\d{3} \| \d+\.\d\d \| \d+\.\d\d \|$/);
  assert.match(extra[3], /^the step moves those pixels closer to the reference on average: (yes|no) \(\d+\.\d{3} -> \d+\.\d{3}\)$/);
});

test('bucketStats splits worse and better pixels by distance to the mask (BL111)', () => {
  // 12 x 1 output = 12 x 1 input; the mask is pixel 0, so pixel x lies x steps away (steps beyond 9 count as "over 8 px").
  const n = 12;
  const before = Buffer.alloc(n * 3, 250), after = Buffer.from(before), ref = Buffer.alloc(n * 3, 250);
  for (const x of [0, 1, 5, 11]) after.fill(255, x * 3, x * 3 + 3); // pixel 0 is inside the mask: not counted
  ref.fill(100, 1 * 3, 1 * 3 + 3); // pixel 1: 150 -> 155, worse by 5, bucket 1-2 px
  ref.fill(255, 5 * 3, 5 * 3 + 3); // pixel 5: 5 -> 0, better by 5, bucket 3-8 px
  ref.fill(100, 11 * 3, 11 * 3 + 3); // pixel 11: worse by 5, bucket over 8 px
  const mask = new Uint8Array(n); mask[0] = 1;
  const r = bucketStats(before, after, ref, n, 1, n, 1, mask, n, 1);
  assert.deepStrictEqual(r, { worse: [1, 0, 1], better: [0, 1, 0], worseSum: [5, 0, 5], betterSum: [0, 5, 0] });
});

test('--worse with a stray word exits 1 with one stderr line before any model loads (BL111)', () => {
  const r = run(['--worse', 'yes']);
  assert.strictEqual(r.status, 1);
  assert.strictEqual(r.stderr.trim().split('\n').length, 1);
});

test('a run with --worse adds the distance table after the default output (BL111)', async () => {
  const dir = path.join(tmp, 'imgs-worse');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  await sharp(image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 40, 40] : [255, 255, 255])), { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, 'a.png'));
  const plain = run(['--dir', dir]);
  const r = run(['--dir', dir, '--worse']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(plain.stdout), 'the default output is unchanged, the new lines come after it');
  const extra = r.stdout.slice(plain.stdout.length).trim().split('\n');
  assert.strictEqual(extra.length, 6);
  assert.match(extra[0], /^\| distance to the eroded region \| worse pixels \|/);
  assert.match(extra[2], /^\| 1-2 px \| \d+ \| \d+\.\d\d \| \d+\.\d{3} \| \d+ \| \d+\.\d\d \| \d+\.\d{3} \|$/);
  assert.match(extra[5], /^worse pixels are concentrated within 2 px of the backdrop region more than better ones: (yes|no) \(\d+\.\d\d% against \d+\.\d\d% at 400 px\)$/);
});

test('kindStats splits the changed pixels over 8 px by the kind of reference pixel (BL113)', () => {
  // 24 x 3 grid = 24 x 3 input; the mask is column 0 (pixel x lies x steps away; 9 and beyond count as over 8 px).
  // Reference: dark (100) everywhere except a white island at x 10..13 in the middle row (touches no other white pixel, so it is a product white)
  // and one white pixel at (16, 0) on the top edge (connected to the frame border: missed backdrop).
  const w = 24, h = 3, n = w * h;
  const ref = Buffer.alloc(n * 3, 100);
  const setPx = (b, x, y, v) => b.fill(v, (y * w + x) * 3, (y * w + x) * 3 + 3);
  for (let x = 10; x <= 13; x++) setPx(ref, x, 1, 255);
  setPx(ref, 16, 0, 255);
  const before = Buffer.alloc(n * 3, 250), after = Buffer.from(before);
  for (const [x, y] of [[10, 1], [11, 1], [16, 0], [20, 1], [21, 1], [5, 1]]) setPx(after, x, y, 255); // (5,1) is within 8 px: not counted
  const mask = new Uint8Array(n); mask[0] = 1;
  const r = kindStats(before, after, ref, w, h, w, h, mask, w, h);
  // (16,0): white edge pixel, error 5 -> 0: better, kind 0. (10,1), (11,1): island, 5 -> 0: better, kind 1.
  // (20,1), (21,1): reference 100, error 150 -> 155: worse, kind 2.
  assert.deepStrictEqual(r, { worse: [0, 0, 2], better: [1, 2, 0], worseSum: [0, 0, 10], betterSum: [5, 10, 0] });
});

test('--worse-kind without --worse exits 1 with one stderr line before any model loads (BL113)', () => {
  const r = run(['--worse-kind']);
  assert.strictEqual(r.status, 1);
  assert.strictEqual(r.stderr.trim().split('\n').length, 1);
  assert.strictEqual(r.stdout, '');
  const r2 = run(['--worse', '--worse-kind', 'yes']);
  assert.strictEqual(r2.status, 1);
  assert.strictEqual(r2.stderr.trim().split('\n').length, 1);
});

test('a run with --worse --worse-kind adds the kind table after the --worse output (BL113)', async () => {
  const dir = path.join(tmp, 'imgs-kind');
  fs.mkdirSync(dir);
  const w = 500, h = 400;
  await sharp(image(w, h, (x, y) => (x > 150 && x < 350 && y > 120 && y < 280 ? [200, 40, 40] : [255, 255, 255])), { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(dir, 'a.png'));
  const worse = run(['--dir', dir, '--worse']);
  const r = run(['--dir', dir, '--worse', '--worse-kind']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(worse.stdout), 'the --worse output is unchanged, the new lines come after it');
  const extra = r.stdout.slice(worse.stdout.length).trim().split('\n');
  assert.strictEqual(extra.length, 6);
  assert.match(extra[0], /^\| kind of reference pixel \(over 8 px from the eroded region\) \| worse pixels \|/);
  assert.match(extra[2], /^\| missed backdrop \| \d+ \| \d+\.\d\d \| \d+\.\d{3} \| \d+ \| \d+\.\d\d \| \d+\.\d{3} \|$/);
  assert.match(extra[5], /^most worse pixels over 8 px are: (missed backdrop|product white|not a white reference) \(\d+\.\d\d% of \d+ at 400 px\)$/);
});
