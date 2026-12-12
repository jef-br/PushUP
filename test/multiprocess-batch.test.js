'use strict';
// BL158 (OD6b, D33): with `multiProcess: true` calls overlap on different workers and each result crosses a thread
// boundary. The batch rules that test/batch-reject.test.js, test/output-ownership.test.js and test/input-reuse.test.js
// pin for the default engine must hold there too.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const image = (w, h, tag) => {
  const arr = new Uint8Array(w * h * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + tag * 31 + ((i / 3 / w) | 0) * 13) & 255;
  return arr;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpb-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

const SPECS = [[400, 40, 1], [500, 60, 2], [400, 80, 3], [400, 40, 4], [500, 60, 9]];

// Run `calls` (array of () => promise) with multiProcess on and return the settled results.
async function batch(calls, multiProcess) {
  _reset();
  write(multiProcess);
  const spawned = pool.stats.spawned;
  const settled = await Promise.allSettled(calls.map((c) => c()));
  if (multiProcess) assert.ok(pool.stats.spawned > spawned, 'the batch ran on workers');
  return settled;
}

test('an invalid factor and a wrong arr type in the middle reject alone; the rest equal the default engine', async () => {
  const inputs = SPECS.map(([w, h, t]) => image(w, h, t));
  const mk = () => [
    () => upscale(inputs[0], 400 * 3, 1.0),
    () => upscale(inputs[1], 500 * 3, 0.5),
    () => upscale(inputs[2], 400 * 3, 1.0),
    () => upscale('not an array', 400 * 3, 1.0),
    () => upscale(inputs[3], 400 * 3, 1.5),
    () => upscale(inputs[4], 500 * 3, 1.0),
  ];
  const on = await batch(mk(), true);
  const off = await batch(mk(), false);
  for (const i of [1, 3]) {
    assert.strictEqual(on[i].status, 'rejected', `call ${i}`);
    assert.strictEqual(off[i].status, 'rejected', `call ${i} (default)`);
    assert.strictEqual(on[i].reason.constructor, off[i].reason.constructor, `call ${i} error class`);
    assert.strictEqual(on[i].reason.message, off[i].reason.message, `call ${i} message`);
  }
  for (const i of [0, 2, 4, 5]) {
    assert.strictEqual(on[i].status, 'fulfilled', `call ${i}`);
    assert.strictEqual(on[i].value[1], off[i].value[1], `call ${i} stride`);
    assert.ok(same(on[i].value[0], off[i].value[0]), `call ${i} bytes differ from the default engine`);
  }
});

const SPECS8 = [...SPECS, [500, 60, 5], [400, 80, 6], [400, 40, 7], [500, 60, 8]];
async function eight() {
  const inputs = SPECS8.map(([w, h, t]) => image(w, h, t));
  const copies = inputs.map((a) => Uint8Array.from(a));
  const settled = await batch(SPECS8.map(([w], i) => () => upscale(inputs[i], w * 3, 1.0)), true);
  const outs = settled.map((s, i) => { assert.strictEqual(s.status, 'fulfilled', `call ${i}`); return s.value; });
  return { inputs, copies, outs };
}

test('the returned arrays are independent and own their memory', async () => {
  const { outs } = await eight();
  outs.forEach(([out], i) => {
    assert.strictEqual(out.byteOffset, 0, `call ${i} byteOffset`);
    assert.strictEqual(out.buffer.byteLength, out.length, `call ${i} buffer is exactly the array`);
  });
  assert.strictEqual(new Set(outs.map(([o]) => o.buffer)).size, outs.length, 'no two outputs share a buffer');
  const before = outs.map(([o]) => Uint8Array.from(o));
  outs[0][0].fill(0);
  outs.slice(1).forEach(([o], i) => assert.ok(same(o, before[i + 1]), `writing to output 0 changed output ${i + 1}`));
});

test('the input arrays are byte-identical after the calls', async () => {
  const { inputs, copies } = await eight();
  inputs.forEach((a, i) => assert.ok(same(a, copies[i]), `input ${i} was modified`));
});

test('calls of different sizes each return the dimensions of their own input', async () => {
  const { outs } = await eight();
  outs.forEach(([out, stride], i) => {
    const [w, h] = SPECS8[i];
    assert.strictEqual(stride, w * 3, `call ${i} stride_out`);
    assert.strictEqual(out.length, w * 3 * h, `call ${i} output length`);
  });
});
