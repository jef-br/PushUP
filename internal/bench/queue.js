'use strict';
const settings = require('./settings');
// Task BL137: many calls waiting at once. One fresh process, `fast` on CPU, the public upscale() on a synthetic image
// at factor 1.0. One warm-up call, then --calls calls started at once (not awaited one by one), each with its own input.
// Usage: node bench/queue.js [--calls 50] [--size 800] [--quality fast|high]   (--calls: integer >= 1; --size: integer 400-800, the contract range;
// --quality high (BL140/BL141): the Remacri model, CPU, about 30x slower per call, so use few calls and --size 400)
// src/index.js runs calls one at a time and copies each caller's array when upscale() is called (D18), so N waiting calls
// hold N input copies. The N input arrays are made BEFORE the baseline RSS is read, so "added" is what the library holds
// for the waiting calls (copies, queue), not the script's own arrays. Each result is dropped as soon as it settles
// (only its length is checked), so no output is held by the script.
// Prints RSS after the warm-up (baseline), after the last call was started, after all settled, the OS max RSS, the median
// wall time per call (from the end of the previous call to the end of this one: calls run one at a time) and whether
// the results arrived in start order.
settings.set('device', 'cpu');

const { checkFlags } = require('./flags');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const MB = (b) => b / 1048576;
// A rejected flag prints one line naming it and exits 1, before any model loads (test/queue-args.test.js).
const fail = (msg) => { console.error(msg); process.exit(1); };
const flagError = checkFlags(process.argv.slice(2), { values: ['--calls', '--size', '--quality'] });
if (flagError) fail(flagError);
const callsArg = String(arg('calls', '50'));
const sizeArg = String(arg('size', '800'));
if (!/^\d+$/.test(callsArg) || Number(callsArg) < 1) fail('--calls must be an integer >= 1');
if (!/^\d+$/.test(sizeArg) || Number(sizeArg) < 400 || Number(sizeArg) > 800) fail('--size must be an integer from 400 to 800');
const quality = String(arg('quality', 'fast'));
if (quality !== 'fast' && quality !== 'high') fail('--quality must be fast or high');
settings.set('quality', quality);
const calls = Number(callsArg);
const size = Number(sizeArg);

function synth(longest, seed) {
  const w = longest, h = Math.round(longest * 0.75);
  const b = Buffer.alloc(w * h * 3);
  let s = seed;
  for (let i = 0; i < b.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    b[i] = ((i / 3) % w) * 255 / w + (s >> 16) % 16;
  }
  return { b, w, h };
}

(async () => {
  const { upscale } = require('../../src/index.js');
  const inputs = Array.from({ length: calls }, (_, i) => synth(size, 12345 + i));
  const { w, h } = inputs[0];
  await upscale(inputs[0].b, w * 3, 1.0); // warm-up: creates the session
  const base = process.memoryUsage().rss;
  const t0 = Date.now();
  const done = [];
  const order = [];
  const promises = inputs.map(({ b }, i) => upscale(b, w * 3, 1.0).then(([out]) => {
    order.push(i);
    done.push(Date.now());
    if (out.length !== w * 3 * h) throw new Error(`call ${i}: wrong output length ${out.length}`);
  }));
  const waiting = process.memoryUsage().rss; // all calls started, none (or only the first) settled
  await Promise.all(promises);
  const settled = process.memoryUsage().rss;
  const inOrder = order.every((v, i) => v === i);
  const gaps = done.map((t, i) => t - (i === 0 ? t0 : done[i - 1])).sort((a, c) => a - c);
  console.log(`${quality}, CPU, ${w}x${h}, factor 1.0, ${calls} calls started at once (MB)`);
  console.log(`RSS after warm-up      ${MB(base).toFixed(0).padStart(7)}`);
  console.log(`RSS all calls started  ${MB(waiting).toFixed(0).padStart(7)}  (added ${MB(waiting - base).toFixed(0)} MB, ${(MB(waiting - base) / calls).toFixed(2)} MB per call; input ${MB(w * h * 3).toFixed(2)} MB)`);
  console.log(`RSS after all settled  ${MB(settled).toFixed(0).padStart(7)}`);
  console.log(`max RSS ${MB(process.resourceUsage().maxRSS * 1024).toFixed(0)} MB; median call ${gaps[Math.floor(gaps.length / 2)]} ms; total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`results in start order: ${inOrder ? 'yes' : 'no'}`);
})().catch((e) => { console.error(e); process.exit(1); });
