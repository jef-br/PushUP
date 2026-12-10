'use strict';
// OD6a (D28): settings come from a JSON file (PUSHUP_CONFIG, else ./pushup.config.json, else defaults), read on every call.
// While OD6 is open the PUSHUP_QUALITY / PUSHUP_DEVICE variables still override the file; these tests clear them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ort = require('onnxruntime-node');
const { upscale, _reset, _MODES } = require('../src');

const W = 400, H = 12, STRIDE = W * 3;
const image = () => {
  const arr = new Uint8Array(STRIDE * H);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + (i >> 5)) & 255;
  return arr;
};

const KEYS = ['PUSHUP_QUALITY', 'PUSHUP_DEVICE', 'PUSHUP_CONFIG'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-cfg-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (text) => fs.writeFileSync(cfgPath, typeof text === 'string' ? text : JSON.stringify(text));

test.beforeEach(() => {
  delete process.env.PUSHUP_QUALITY;
  delete process.env.PUSHUP_DEVICE;
  process.env.PUSHUP_CONFIG = cfgPath;
  write({ device: 'cpu' });
});
test.after(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the file is read per call: quality switches between calls; the high model is never loaded', async () => {
  const realCreate = ort.InferenceSession.create;
  const created = [];
  try {
    _reset();
    ort.InferenceSession.create = (modelPath, options) => {
      created.push(modelPath);
      if (modelPath === _MODES.high.modelPath) return Promise.reject(new Error('high model not loaded in this test'));
      return realCreate.call(ort.InferenceSession, modelPath, options);
    };
    write({ quality: 'fast', device: 'cpu' });
    const [a] = await upscale(image(), STRIDE, 1.0);
    assert.deepStrictEqual(created, [_MODES.fast.modelPath]);
    write({ quality: 'high', device: 'cpu' });
    await assert.rejects(upscale(image(), STRIDE, 1.0), /high model not loaded/);
    assert.deepStrictEqual(created, [_MODES.fast.modelPath, _MODES.high.modelPath]);
    write({ quality: 'fast', device: 'cpu' });
    const [b] = await upscale(image(), STRIDE, 1.0);
    assert.deepStrictEqual(a, b);
  } finally {
    ort.InferenceSession.create = realCreate;
    _reset();
  }
});

test('file settings give the same bytes as the old environment variables', async () => {
  write({ quality: 'fast', device: 'cpu' });
  const [fromFile] = await upscale(image(), STRIDE, 1.5);
  process.env.PUSHUP_CONFIG = path.join(dir, 'missing-but-unused.json');
  process.env.PUSHUP_QUALITY = 'fast';
  process.env.PUSHUP_DEVICE = 'cpu';
  delete process.env.PUSHUP_CONFIG;
  const [fromEnv] = await upscale(image(), STRIDE, 1.5);
  assert.deepStrictEqual(fromFile, fromEnv);
});

test('an empty object and a missing default file both mean the defaults', async () => {
  write({ device: 'cpu' });
  await upscale(image(), STRIDE, 1.0); // device cpu, quality auto = fast on CPU: works
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    fs.rmSync(cfgPath);
    delete process.env.PUSHUP_CONFIG;
    process.env.PUSHUP_DEVICE = 'cpu';
    const [out] = await upscale(image(), STRIDE, 1.0); // no pushup.config.json in cwd
    assert.strictEqual(out.length, STRIDE * H);
    // the default path is used when PUSHUP_CONFIG is unset
    delete process.env.PUSHUP_DEVICE;
    fs.writeFileSync(path.join(dir, 'pushup.config.json'), '{"quality":"turbo"}');
    await assert.rejects(upscale(image(), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes('pushup.config.json') && e.message.includes('"quality"'));
  } finally {
    process.chdir(cwd);
  }
});

for (const [name, text, re] of [
  ['bad JSON', '{nope', /is not valid JSON/],
  ['not an object', '[1]', /must be a JSON object/],
  ['unknown key', '{"qualty":"fast"}', /unknown key "qualty"/],
  ['bad quality', '{"quality":"turbo"}', /"quality" must be one of auto, fast, high; got "turbo"/],
  ['bad device', '{"device":"tpu"}', /"device" must be one of auto, cpu, gpu; got "tpu"/],
  ['non-string value', '{"quality":3}', /"quality" must be one of/],
]) {
  test(`${name}: RangeError naming the file`, async () => {
    write(text);
    await assert.rejects(upscale(image(), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes(cfgPath) && re.test(e.message));
  });
}

test('PUSHUP_CONFIG pointing at a missing file is an error that names the file', async () => {
  process.env.PUSHUP_CONFIG = path.join(dir, 'nope.json');
  await assert.rejects(upscale(image(), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes('nope.json'));
});

test('values are case-insensitive and trimmed, as the env vars were', async () => {
  write({ quality: ' FAST ', device: 'CPU' });
  const [out] = await upscale(image(), STRIDE, 1.0);
  assert.strictEqual(out.length, STRIDE * H);
});

test('while OD6 is open, a non-empty environment variable overrides the file', async () => {
  const realCreate = ort.InferenceSession.create;
  const created = [];
  try {
    _reset();
    ort.InferenceSession.create = (modelPath, options) => { created.push(modelPath); return realCreate.call(ort.InferenceSession, modelPath, options); };
    write({ quality: 'high', device: 'cpu' }); // the file asks for the (slow) high model
    process.env.PUSHUP_QUALITY = 'fast';
    const [out] = await upscale(image(), STRIDE, 1.0);
    assert.strictEqual(out.length, STRIDE * H);
    assert.deepStrictEqual(created, [_MODES.fast.modelPath], 'the variable won: only the fast model loaded');
  } finally {
    ort.InferenceSession.create = realCreate;
    _reset();
  }
});
