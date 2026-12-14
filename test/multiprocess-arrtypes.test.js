'use strict';
// BL174 (OD6b, D33): `upscale` copies the caller's array, then sends the pixels to a worker. test/arr-types.test.js pins
// the accepted and rejected `arr` types for the default engine; here the same must hold with `multiProcess: true`,
// above all for a view with a non-zero byteOffset (a thread-boundary copy could pick up the wrong bytes).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');
const pool = require('../src/pool');

const W = 400, H = 40, STRIDE = W * 3, N = W * H * 3;
const pixels = () => {
  const a = new Uint8Array(N);
  for (let i = 0; i < N; i++) a[i] = (i * 7 + (((i / STRIDE) | 0) * 13)) & 255;
  return a;
};
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const saved = process.env.PUSHUP_CONFIG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpa-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (multiProcess) => fs.writeFileSync(cfgPath, JSON.stringify({ quality: 'fast', device: 'cpu', multiProcess }));
test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  _reset();
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  fs.rmSync(dir, { recursive: true, force: true });
});

// The default-engine result of the plain Uint8Array: the reference for every accepted type.
async function reference() {
  _reset();
  write(false);
  return upscale(pixels(), STRIDE, 1.0);
}

test('every accepted arr type gives the default engine\'s bytes and stride on the workers', async () => {
  const [ref, refStride] = await reference();
  assert.strictEqual(refStride, STRIDE);

  // A view at byteOffset 5 of a larger ArrayBuffer: length unchanged, bytes around it are a marker.
  const big = new ArrayBuffer(N + 17);
  new Uint8Array(big).fill(0xA5);
  const view = new Uint8Array(big, 5, N);
  view.set(pixels());
  const bigBefore = Buffer.from(big);
  assert.strictEqual(view.byteOffset, 5);
  assert.strictEqual(view.length, N);

  const cases = {
    Uint8Array: () => pixels(),
    Array: () => Array.from(pixels()),
    Buffer: () => Buffer.from(pixels()),
    'Uint8Array view at byteOffset 5': () => view,
  };
  write(true);
  const spawnedBefore = pool.stats.spawned;
  for (const [name, make] of Object.entries(cases)) {
    const arr = make();
    const [out, stride] = await upscale(arr, STRIDE, 1.0);
    assert.strictEqual(stride, refStride, `${name}: stride`);
    assert.strictEqual(out.length, ref.length, `${name}: length`);
    assert.ok(same(out, ref), `${name}: bytes differ from the default engine's Uint8Array result`);
  }
  assert.ok(pool.stats.spawned > spawnedBefore, 'the calls ran on workers');
  assert.ok(Buffer.from(big).equals(bigBefore), 'the view\'s underlying buffer is unchanged');
});

test('a Buffer slice with a non-zero byteOffset (pool allocation) gives the default engine\'s bytes', async () => {
  const [ref] = await reference();
  const padded = Buffer.concat([Buffer.alloc(11, 0x5A), Buffer.from(pixels()), Buffer.alloc(9, 0x5A)]);
  const slice = padded.subarray(11, 11 + N);
  assert.strictEqual(slice.length, N);
  write(true);
  const before = pool.stats.spawned;
  const [out] = await upscale(slice, STRIDE, 1.0);
  assert.ok(same(out, ref), 'Buffer slice bytes differ from the default engine');
  assert.ok(pool.stats.spawned > before, 'the call ran on a worker');
  assert.ok(padded.subarray(0, 11).every((b) => b === 0x5A) && padded.subarray(11 + N).every((b) => b === 0x5A));
});

test('the types the default engine rejects are rejected the same way with multiProcess', async () => {
  const px = pixels();
  const mk = () => ({
    Uint8ClampedArray: new Uint8ClampedArray(px),
    Int8Array: new Int8Array(px.buffer.slice(0)),
    Uint16Array: new Uint16Array(px),
    Float32Array: new Float32Array(px),
    DataView: new DataView(px.buffer.slice(0)),
    ArrayBuffer: px.buffer.slice(0),
    string: 'x'.repeat(N),
  });
  const run = async (multiProcess) => {
    _reset();
    write(multiProcess);
    const out = {};
    for (const [name, arr] of Object.entries(mk())) {
      out[name] = await upscale(arr, STRIDE, 1.0).then(() => null, (e) => ({ ctor: e.constructor, message: e.message }));
    }
    return out;
  };
  const off = await run(false);
  const on = await run(true);
  for (const name of Object.keys(off)) {
    assert.ok(off[name], `${name}: the default engine rejects`);
    assert.ok(on[name], `${name}: rejected under multiProcess`);
    assert.strictEqual(on[name].ctor, TypeError, name);
    assert.strictEqual(on[name].ctor, off[name].ctor, `${name}: class`);
    assert.strictEqual(on[name].message, off[name].message, `${name}: message`);
    assert.match(on[name].message, /arr must be a byte array/, name);
  }
});
