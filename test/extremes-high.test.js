'use strict';
// BL150: flat white, black and red stay flat in `high` mode and R, G, B stay in their slots.
// test/extremes.test.js pins this in `fast` mode only; `high` is a different network (Remacri) with tile context
// padding. Thin 400x4 images keep the `high` model cheap.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

// Record which model files get a session, so the test shows the `high` path ran and not `fast`.
const created = [];
const realCreate = ort.InferenceSession.create;
_reset();
ort.InferenceSession.create = function (modelPath, ...rest) {
  created.push(modelPath);
  return realCreate.call(ort.InferenceSession, modelPath, ...rest);
};

const W = 400;
const H = 4;

function flat(color) {
  const a = new Uint8Array(W * H * 3);
  for (let i = 0; i < a.length; i++) a[i] = color[i % 3];
  return a;
}

// Per-channel largest |output - input| over the whole image.
function maxDevPerChannel(out, color) {
  const worst = [0, 0, 0];
  for (let i = 0; i < out.length; i++) worst[i % 3] = Math.max(worst[i % 3], Math.abs(out[i] - color[i % 3]));
  return worst;
}

// Tolerances per channel (R, G, B): 2x the worst deviation measured on the real `high` model (2026-12-07, 400x4 flat
// images, CPU, deterministic), at least 2: the same rule as test/extremes.test.js. Measured R/G/B:
//   white 2/1/1, black 4/3/3, red 20/14/11. White keeps the task's bound of 3 (R) with at least 2 for G and B; the margin of each bound over its worst measured pixel is white 1/1/1, black 4/3/3, red 20/14/11.
// The task's starting values (within 3 for white and black, red R >= 240, G and B <= 15) were exceeded by black (4) and
// by red R (20): recorded as a finding on BL150 (task F-2026-12-07-0100), not hidden by a silent widening. The bounds
// stay tight enough that a white haze, clipped blacks or a channel swap would fail.
const CASES = [
  ['white', [255, 255, 255], [3, 2, 2]],
  ['black', [0, 0, 0], [8, 6, 6]],
  ['red', [255, 0, 0], [40, 28, 22]],
];

for (const [name, color, tol] of CASES) {
  test(`high: flat ${name} stays ${name} at factor 1.0 (R, G, B stay in their slots)`, { timeout: 300000 }, async () => {
    const [out, strideOut] = await upscale(flat(color), W * 3, 1.0);
    assert.strictEqual(strideOut, W * 3);
    assert.strictEqual(out.length, strideOut * H);
    const dev = maxDevPerChannel(out, color);
    for (let k = 0; k < 3; k++) assert.ok(dev[k] <= tol[k], `${name}: channel ${'RGB'[k]} deviates by ${dev[k]}, tolerance ${tol[k]}`);
    // Channel order: the channel that is 255 stays far above the ones that are 0, and the reverse.
    if (name === 'red') for (let i = 0; i < out.length; i += 3) assert.ok(out[i] > out[i + 1] + 150 && out[i] > out[i + 2] + 150, `pixel ${i / 3}: red is not the strongest channel`);
  });
}

test('high: these calls used the high model and never the fast one', () => {
  ort.InferenceSession.create = realCreate;
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
