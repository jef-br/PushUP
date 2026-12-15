'use strict';
// BL177: config-file edge cases that test/config-file.test.js does not pin: empty and whitespace-only files, `{}`
// against no file (bytes), CRLF and tabs, odd case and spacing, a path with a space and a non-ASCII letter, a directory.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { upscale, _reset } = require('../src');

const W = 400, H = 40, STRIDE = W * 3;
const image = () => {
  const arr = new Uint8Array(STRIDE * H);
  for (let i = 0; i < arr.length; i++) arr[i] = (i * 5 + (i >> 4)) & 255;
  return arr;
};

const saved = process.env.PUSHUP_CONFIG;
const savedCwd = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-edge-'));
const cfgPath = path.join(dir, 'pushup.config.json');
const write = (text) => fs.writeFileSync(cfgPath, text);
const same = (a, b) => a[1] === b[1] && Buffer.from(a[0]).equals(Buffer.from(b[0]));

test.beforeEach(() => { process.env.PUSHUP_CONFIG = cfgPath; });
test.after(() => {
  process.chdir(savedCwd);
  if (saved === undefined) delete process.env.PUSHUP_CONFIG; else process.env.PUSHUP_CONFIG = saved;
  _reset();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an empty file and a whitespace-only file are a RangeError naming the file', async () => {
  for (const text of ['', ' \r\n\t \n']) {
    write(text);
    await assert.rejects(upscale(image(), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes(cfgPath) && /is not valid JSON/.test(e.message));
  }
});

test('`{}`, a CRLF file with tabs, odd case and spacing all give the bytes of the plain fast CPU file', async () => {
  write('{"quality":"fast","device":"cpu"}');
  const base = await upscale(image(), STRIDE, 1.5);
  write('{}'); // auto + auto: fast on CPU in this sandbox (no GPU, Linux has no provider)
  assert.ok(same(await upscale(image(), STRIDE, 1.5), base), '{} differs from fast/cpu');
  write('{\r\n\t"quality": "fast",\r\n\t"device": "cpu"\r\n}\r\n');
  assert.ok(same(await upscale(image(), STRIDE, 1.5), base), 'CRLF and tabs change the output');
  write('{"quality":"  FAST ","device":"CPU"}');
  assert.ok(same(await upscale(image(), STRIDE, 1.5), base), 'case and spaces change the output');
});

test('`{}` and no config file at all give the same bytes', async () => {
  write('{}');
  const withEmpty = await upscale(image(), STRIDE, 1.5);
  const empty = fs.mkdtempSync(path.join(dir, 'cwd-'));
  delete process.env.PUSHUP_CONFIG; // no PUSHUP_CONFIG and no pushup.config.json in the working directory
  process.chdir(empty);
  try {
    assert.ok(same(await upscale(image(), STRIDE, 1.5), withEmpty), 'no file differs from {}');
  } finally {
    process.chdir(savedCwd);
  }
});

test('a config path with a space and a non-ASCII letter works; a directory is "cannot be read"', async () => {
  write('{"quality":"fast","device":"cpu"}');
  const base = await upscale(image(), STRIDE, 1.5);
  const odd = path.join(dir, 'mäp with space');
  fs.mkdirSync(odd);
  const oddFile = path.join(odd, 'my config.json');
  fs.writeFileSync(oddFile, '{"quality":"fast","device":"cpu"}');
  process.env.PUSHUP_CONFIG = oddFile;
  assert.ok(same(await upscale(image(), STRIDE, 1.5), base), 'the odd path changes the output');
  process.env.PUSHUP_CONFIG = odd; // a directory
  await assert.rejects(upscale(image(), STRIDE, 1.0), (e) => e instanceof RangeError && e.message.includes(odd) && /cannot be read/.test(e.message));
});
