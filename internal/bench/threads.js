'use strict';
// Task P3: ONNX Runtime intra-op thread count vs inference latency, `fast` model (BL139: or `high`), CPU.
// Usage: node bench/threads.js [--runs 5] [--sizes 400,800] [--threads 1,2,4] [--quality fast|high]   (--runs: integer >= 1; --sizes: integers 400-800; --threads: integers >= 1)
// BL139: with `--quality high` the model is the Remacri model of src/index.js and the timed unit is ONE interior tile
// (tile 192 + 16 px padding on each side = a 224x224 crop from the top-left of the synthetic image), because a whole
// `high` image is many tiles of that size; --sizes then only sets the image the crop is cut from.
// Default thread counts: {1, 2, N/2, N} with N = os.availableParallelism(), duplicates removed.
// For each count it creates one CPU session and times session.run on a deterministic synthetic
// whole-image input (4:3, gradient + noise; latency depends on size, not content): median of
// --runs runs after 1 warm-up. It also converts each output to bytes with the function
// src/index.js ships and compares them with the bytes at N threads.
const os = require('node:os');
const { checkFlags } = require('./flags');
const ort = require('onnxruntime-node');
const { _toTensor, _copyFromTensor, _MODES, _sessionOptions } = require('../../src/index.js');

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 ? process.argv[i + 1] : d;
};
const N = os.availableParallelism();
// A rejected flag prints one line naming it and exits 1, before any model is loaded (test/threads-profile-args.test.js).
const fail = (msg) => { console.error(msg); process.exit(1); };
const flagError = checkFlags(process.argv.slice(2), { values: ['--runs', '--sizes', '--threads', '--quality'] });
if (flagError) fail(flagError);
const qualityArg = arg('quality', 'fast');
if (qualityArg !== 'fast' && qualityArg !== 'high') fail('--quality must be fast or high');
const runsArg = String(arg('runs', '5'));
const sizesArg = String(arg('sizes', '400,800'));
const threadsArg = arg('threads', null) === null ? null : String(arg('threads'));
if (!/^\d+$/.test(runsArg) || Number(runsArg) < 1) fail('--runs must be an integer >= 1');
if (sizesArg.split(',').some((v) => !/^\d+$/.test(v) || Number(v) < 400 || Number(v) > 800)) fail('--sizes must be a comma list of integers from 400 to 800');
if (threadsArg !== null && threadsArg.split(',').some((v) => !/^\d+$/.test(v) || Number(v) < 1)) fail('--threads must be a comma list of integers >= 1');
const runs = Number(runsArg);
const sizes = sizesArg.split(',').map(Number);
const threads = threadsArg !== null
  ? threadsArg.split(',').map(Number)
  : [...new Set([1, 2, Math.max(1, Math.floor(N / 2)), N])].sort((a, b) => a - b);
if (!threads.includes(N)) threads.push(N); // N is the reference for the byte comparison

// `high` times one interior tile: tile 192 + 2 x 16 px padding (DEFAULT_TILE_PAD in src/index.js).
const CROP = 192 + 2 * 16;
const now = () => Number(process.hrtime.bigint()) / 1e6;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

function synth(longest) {
  const w = longest, h = Math.round(longest * 0.75);
  const b = Buffer.alloc(w * h * 3);
  let s = 12345;
  for (let i = 0; i < b.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    b[i] = ((i / 3) % w) * 255 / w + (s >> 16) % 16;
  }
  return { b, w, h };
}

// The CPU session options src/index.js ships (_sessionOptions); only intraOpNumThreads varies here.
const options = (n) => ({ ..._sessionOptions(['cpu']), intraOpNumThreads: n });

function toBytes(t) {
  const [, , oh, ow] = t.dims;
  const buf = Buffer.allocUnsafe(ow * oh * 3);
  _copyFromTensor(t, 0, 0, ow, oh, buf, ow, 0, 0);
  return buf;
}

(async () => {
  const ver = require('onnxruntime-node/package.json').version;
  console.log(`cpu="${os.cpus()[0].model}" N=${N} node=${process.version} onnxruntime-node=${ver} ` +
    `runs=${runs} model=${require('node:path').basename(_MODES[qualityArg].modelPath)}` +
    (qualityArg === 'high' ? ` unit=one ${CROP}x${CROP} tile` : ''));
  console.log('input     threads  median_ms  vs_N   bytes_equal_N  max_abs_diff');
  for (const L of sizes) {
    const { b, w, h: fullH } = synth(L);
    const cw = qualityArg === 'high' ? CROP : w;
    const h = qualityArg === 'high' ? CROP : fullH;
    const rows = [];
    for (const n of threads) {
      const session = await ort.InferenceSession.create(_MODES[qualityArg].modelPath, options(n));
      const feed = () => ({ [session.inputNames[0]]: _toTensor(b, w, 0, 0, cw, h) });
      const first = await session.run(feed()); // warm-up
      const bytes = toBytes(first[session.outputNames[0]]);
      const times = [];
      for (let r = 0; r < runs; r++) {
        const f = feed();
        const t0 = now();
        await session.run(f);
        times.push(now() - t0);
      }
      await session.release();
      rows.push({ n, ms: median(times), bytes });
    }
    const ref = rows.find((r) => r.n === N);
    for (const r of rows) {
      let maxd = 0;
      for (let i = 0; i < r.bytes.length; i++) {
        const d = Math.abs(r.bytes[i] - ref.bytes[i]);
        if (d > maxd) maxd = d;
      }
      console.log(`${(cw + 'x' + h).padEnd(9)} ${String(r.n).padStart(7)}  ${r.ms.toFixed(0).padStart(9)}  ` +
        `${(r.ms / ref.ms).toFixed(2).padStart(4)}x  ${String(r.bytes.equals(ref.bytes)).padStart(13)}  ${String(maxd).padStart(12)}`);
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
