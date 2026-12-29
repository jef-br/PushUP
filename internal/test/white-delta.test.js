'use strict';
// BL108: bench/white-delta.js (docs/COLOR.md "How visible is the white shift (BL108)"). Pure computation, no model, no images.
// Reference values: the CIEDE2000 test pairs of Sharma, Wu and Dalal (2005), Table 1 (Lab inputs, expected dE00 to 4 decimals).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { srgbToLab, deltaE76, deltaE2000, table } = require('../bench/white-delta.js');

const SCRIPT = path.join(__dirname, '..', 'bench', 'white-delta.js');
const PAIRS = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
  [[50, 0, 0], [50, -1, 2], 2.3669],
  [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  [[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.263],
  [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
];

test('deltaE2000 matches the Sharma, Wu and Dalal test pairs to 0.0001, in both argument orders', () => {
  for (const [a, b, want] of PAIRS) {
    assert.ok(Math.abs(deltaE2000(a, b) - want) < 0.0001, `${a} vs ${b}: ${deltaE2000(a, b)} expected ${want}`);
    assert.ok(Math.abs(deltaE2000(b, a) - want) < 0.0001, `reversed: ${b} vs ${a}`);
  }
});

test('white against white is 0 and white is L 100, a and b near 0', () => {
  const w = srgbToLab([255, 255, 255]);
  assert.ok(Math.abs(w[0] - 100) < 0.01 && Math.abs(w[1]) < 0.01 && Math.abs(w[2]) < 0.01, `white Lab ${w}`);
  assert.strictEqual(deltaE76(w, w), 0);
  assert.strictEqual(deltaE2000(w, w), 0);
});

test('known sRGB to Lab values (black, mid grey, pure red)', () => {
  const near = (got, want) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 0.05, `${got} vs ${want}`));
  near(srgbToLab([0, 0, 0]), [0, 0, 0]);
  near(srgbToLab([119, 119, 119]), [50, 0, 0]);
  near(srgbToLab([255, 0, 0]), [53.24, 80.09, 67.2]);
});

test('the table lists the six colours, and a bigger lift gives a bigger difference', () => {
  const rows = table();
  assert.strictEqual(rows.length, 6);
  assert.deepStrictEqual(rows[0].rgb, [254, 254, 255]);
  assert.ok(rows[5].de2000 > rows[4].de2000 && rows[4].de2000 > rows[0].de2000);
});

test('a bad flag exits 1 with one stderr line and nothing on stdout; no flags prints the table', () => {
  const bad = spawnSync(process.execPath, [SCRIPT, '--nope'], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(bad.status, 1);
  assert.strictEqual(bad.stdout, '');
  assert.strictEqual(bad.stderr.trim().split('\n').length, 1);
  const ok = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(ok.status, 0);
  assert.strictEqual(ok.stdout.trim().split('\n').length, 8);
});
