'use strict';
// BL155: one queue, in call order, and a failed inference does not poison later calls, in `high` mode (tiled Remacri).
// test/queue.test.js (Q1) pins this in `fast` mode only. A 400x4 image is three tiles wide in `high` (192 px tiles), so
// each call runs three inferences. Sessions are wrapped (no change to src/) so the test can see and fail single runs.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');

cfg.set('device', 'cpu');
cfg.set('quality', 'high');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

const W = 400, H = 4, TILES = 3;

// The red channel is the call's tag in every pixel, so any tile's first value tells which call it belongs to.
function image(tag) {
  const arr = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    arr[i] = tag; arr[i + 1] = (x * 2 + y) & 255; arr[i + 2] = (x + y * 5) & 255;
  }
  return arr;
}

const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const created = [];
const realCreate = ort.InferenceSession.create;

// Wrap every session created while `fn` runs. `onRun(feeds, real)` runs in place of session.run.
async function withSessionHook(onRun, fn) {
  _reset();
  ort.InferenceSession.create = async (modelPath, ...rest) => {
    created.push(modelPath);
    const real = await realCreate.call(ort.InferenceSession, modelPath, ...rest);
    return { inputNames: real.inputNames, outputNames: real.outputNames, run: (feeds) => onRun(feeds, () => real.run(feeds)) };
  };
  try { await fn(); } finally { ort.InferenceSession.create = realCreate; _reset(); }
}

test('high: an inference that fails inside the queue does not poison later calls', { timeout: 300000 }, async () => {
  let runs = 0;
  await withSessionHook(
    (feeds, real) => { if (++runs === 1) throw new Error('boom'); return real(); },
    async () => {
      const a = upscale(image(1), W * 3, 1);
      const b = upscale(image(2), W * 3, 1); // queued behind the failing call
      await assert.rejects(a, /boom/);
      const [out, stride] = await b;
      assert.strictEqual(stride, W * 3);
      assert.strictEqual(out.length, W * H * 3);
      const [out2] = await upscale(image(3), W * 3, 1); // started after the failure has settled
      assert.strictEqual(out2.length, W * H * 3);
      // Call a stopped at its first tile; b and the later call ran all their tiles.
      assert.strictEqual(runs, 1 + 2 * TILES);
    },
  );
});

test('high: calls run one at a time, in the order they were made', { timeout: 300000 }, async () => {
  let active = 0, maxActive = 0;
  const order = [];
  await withSessionHook(
    async (feeds, real) => {
      active++; maxActive = Math.max(maxActive, active);
      order.push(Math.round(Object.values(feeds)[0].data[0] * 255)); // red of the tile's first pixel = call tag
      try { return await real(); } finally { active--; }
    },
    async () => {
      const tags = [21, 22, 23];
      const results = await Promise.all(tags.map((t) => upscale(image(t), W * 3, 1)));
      assert.strictEqual(results.length, 3);
      assert.strictEqual(maxActive, 1, 'inferences must not overlap');
      // Every tile of a call runs before the next call starts: 3 tiles of each tag, in call order.
      assert.deepStrictEqual(order, tags.flatMap((t) => Array(TILES).fill(t)));
    },
  );
});

test('high: good / failing / good calls started together: a failure on the second tile of the middle call stays there, outputs are unchanged', { timeout: 300000 }, async () => {
  let runs = 0;
  let outs;
  await withSessionHook(
    (feeds, real) => { if (++runs === TILES + 2) throw new Error('mid-queue boom'); return real(); }, // 2nd tile of call 2
    async () => {
      const settled = await Promise.allSettled([1, 2, 3].map((t) => upscale(image(t), W * 3, 1)));
      assert.strictEqual(settled[0].status, 'fulfilled');
      assert.strictEqual(settled[1].status, 'rejected');
      assert.match(settled[1].reason.message, /mid-queue boom/);
      assert.strictEqual(settled[2].status, 'fulfilled');
      assert.strictEqual(runs, TILES + 2 + TILES, 'the failing call stops at its failing tile; the others run all tiles');
      outs = [settled[0].value, settled[2].value];
    },
  );
  // The same inputs, alone and without a failing call, give the same bytes.
  await withSessionHook(
    (feeds, real) => real(),
    async () => {
      for (const [k, tag] of [[0, 1], [1, 3]]) {
        const [ref, refStride] = await upscale(image(tag), W * 3, 1);
        assert.strictEqual(outs[k][1], refStride);
        assert.ok(same(outs[k][0], ref), `call with image(${tag}) differs from its solo run`);
      }
    },
  );
});

test('high: these calls used the high model and never the fast one', () => {
  assert.ok(created.includes(_MODES.high.modelPath), 'a session was created for the high model');
  assert.ok(!created.includes(_MODES.fast.modelPath), 'no session was created for the fast model');
});
