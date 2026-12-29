'use strict';
// Task EL2: what does it cost to run upscale() in a worker_threads worker instead of on the main thread?
// For each size, `fast` on CPU, factor 1.5, two fresh processes: "direct" (upscale() on the main thread) and
// "worker" (a Worker requires src/index.js; input and output travel as transferred ArrayBuffers). Each prints the
// first call (worker start + session creation, i.e. cold), the median of the next --calls calls as the main thread
// sees them, the main-thread timer probe (EL1: 2 ms setInterval) during each call, and RSS of the process after
// the last call (main thread + worker share one process). The sha256 of the output of the first call must be equal
// in both modes (printed as "bytes equal"; exit status 1 if not).
// Usage: node bench/worker.js [--sizes 400,800] [--calls 5] [--quality fast|high] [--workers N] [--isolation worker|process]   (--sizes: integers 400-800, the contract range;
// --quality: the model, default fast; `high` loads the 67 MB model and takes about 12-15 s per call at 400 px on CPU, so use a small --calls;
// --workers: integer 1-4, BL133: batch mode, the worker row runs the --calls calls on N workers at once and prints calls/s; without it the output is as before;
// --isolation: BL138, default worker; `process` runs the second row's upscale() in a child_process.fork with an IPC channel instead of a worker thread:
// input and output travel by IPC with 'advanced' (structured clone) serialization, a copy each way; the RSS column is the main process only;
// not allowed together with --workers)
// The input copy for each call is made before its timer starts (a transfer detaches the buffer); the output copy
// into a transferable ArrayBuffer is inside the timed call.
const settings = require('./settings');
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
const crypto = require('node:crypto');
const { spawnSync, fork } = require('node:child_process');
const { checkFlags } = require('./flags');

const FACTOR = 1.5;
const TICK_MS = 2;
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const fail = (msg) => { console.error(msg); process.exit(1); };
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const MB = (b) => b / 1048576;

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

// ---- process lane side (BL138): `--lane` child of a `process` row; answers IPC messages with upscale() results.
if (process.argv[2] === '--lane') {
  const { upscale } = require('../../src/index.js');
  process.on('message', async ({ buf, stride, factor }) => {
    const [out, outStride] = await upscale(buf, stride, factor);
    process.send({ out: new Uint8Array(out), outStride });
  });
  return;
}

// ---- worker side: answer {buf, stride, factor} messages with upscale() results.
if (!isMainThread) {
  const { upscale } = require('../../src/index.js');
  parentPort.on('message', async ({ buf, stride, factor }) => {
    const [out, outStride] = await upscale(new Uint8Array(buf), stride, factor);
    const ab = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
    parentPort.postMessage({ ab, outStride }, [ab]);
  });
  return;
}

// One worker with a persistent set of handlers (no listener per call): one call is in flight at a time per worker.
function makeWorker(stride) {
  const worker = new Worker(__filename);
  let pending = null;
  const settle = (fn) => { const p = pending; pending = null; if (p) fn(p); };
  worker.on('message', ({ ab, outStride }) => settle((p) => p.resolve([Buffer.from(ab), outStride])));
  worker.on('error', (e) => settle((p) => p.reject(e)));
  worker.on('exit', (code) => settle((p) => p.reject(new Error(`worker exited with code ${code}`))));
  const call = (copy) => new Promise((resolve, reject) => {
    pending = { resolve, reject };
    worker.postMessage({ buf: copy.buffer, stride, factor: FACTOR }, [copy.buffer]);
  });
  return { worker, call };
}

// BL138: one separate process (child_process.fork of this file with --lane) with the same call() interface as makeWorker.
function makeProcess(stride) {
  const proc = fork(__filename, ['--lane'], { serialization: 'advanced' });
  let pending = null;
  const settle = (fn) => { const p = pending; pending = null; if (p) fn(p); };
  proc.on('message', ({ out, outStride }) => settle((p) => p.resolve([Buffer.from(out.buffer, out.byteOffset, out.byteLength), outStride])));
  proc.on('error', (e) => settle((p) => p.reject(e)));
  proc.on('exit', (code) => settle((p) => p.reject(new Error(`lane process exited with code ${code}`))));
  const call = (copy) => new Promise((resolve, reject) => {
    pending = { resolve, reject };
    proc.send({ buf: copy, stride, factor: FACTOR });
  });
  return { worker: { terminate: async () => { proc.kill(); } }, call };
}

// ---- child side: one mode, one size, one fresh process; prints one JSON line.
async function child(mode, size, calls, quality) {
  settings.set('quality', quality);
  settings.set('device', 'cpu');
  const { b, w } = synth(size);
  const stride = w * 3;
  let call;
  let worker;
  if (mode === 'worker') {
    ({ worker, call } = makeWorker(stride));
  } else if (mode === 'process') {
    ({ worker, call } = makeProcess(stride));
  } else {
    const { upscale } = require('../../src/index.js');
    call = (copy) => upscale(copy, stride, FACTOR);
  }
  const probed = async () => {
    const copy = new Uint8Array(b); // fresh copy, made before the timer starts
    const ticks = [];
    const t0 = performance.now();
    const timer = setInterval(() => ticks.push(performance.now() - t0), TICK_MS);
    let result;
    try { result = await call(copy); } finally { clearInterval(timer); }
    const total = performance.now() - t0;
    const marks = [0, ...ticks, total];
    let maxGap = 0;
    for (let i = 1; i < marks.length; i++) maxGap = Math.max(maxGap, marks[i] - marks[i - 1]);
    return { ms: total, ticks: ticks.length, maxGap, result };
  };
  const first = await probed();
  const [out, outStride] = first.result;
  const digest = `${out.length}/${outStride}/${crypto.createHash('sha256').update(out).digest('hex')}`;
  const rest = [];
  for (let i = 0; i < calls; i++) rest.push(await probed());
  const rssMB = MB(process.memoryUsage().rss);
  const maxRssMB = MB(process.resourceUsage().maxRSS * 1024);
  console.log(JSON.stringify({
    mode, size, digest, rssMB, maxRssMB,
    firstMs: first.ms, firstTicks: first.ticks, firstMaxGap: first.maxGap,
    medMs: median(rest.map((r) => r.ms)), medTicks: median(rest.map((r) => r.ticks)), medMaxGap: median(rest.map((r) => r.maxGap)),
  }));
  if (worker) await worker.terminate();
}

// BL133: batch mode. "direct" has one lane (upscale() on the main thread), "worker" has `workers` lanes (one worker each,
// each with its own session). Every lane first makes one cold call on the same input (all lanes at once); then the `calls`
// calls are shared out: a lane takes the next call as soon as it is free, so up to `workers` calls run at once. One probe
// runs across the whole batch. Prints one JSON line.
async function childBatch(mode, size, calls, quality, workers) {
  settings.set('quality', quality);
  settings.set('device', 'cpu');
  const { b, w } = synth(size);
  const stride = w * 3;
  const lanes = [];
  if (mode === 'worker') for (let i = 0; i < workers; i++) lanes.push(makeWorker(stride));
  else { const { upscale } = require('../../src/index.js'); lanes.push({ call: (copy) => upscale(copy, stride, FACTOR) }); }
  const digestOf = ([out, outStride]) => `${out.length}/${outStride}/${crypto.createHash('sha256').update(out).digest('hex')}`;
  const t0 = performance.now();
  const firsts = await Promise.all(lanes.map((l) => l.call(new Uint8Array(b))));
  const firstMs = performance.now() - t0;
  const digests = new Set(firsts.map(digestOf));
  if (digests.size !== 1) throw new Error('lanes returned different bytes for the same input');
  const ticks = [];
  const b0 = performance.now();
  const timer = setInterval(() => ticks.push(performance.now() - b0), TICK_MS);
  const lat = [];
  let next = 0;
  try {
    await Promise.all(lanes.map(async (l) => {
      while (next < calls) {
        next++;
        const copy = new Uint8Array(b);
        const t = performance.now();
        await l.call(copy);
        lat.push(performance.now() - t);
      }
    }));
  } finally { clearInterval(timer); }
  const batchMs = performance.now() - b0;
  const marks = [0, ...ticks, batchMs];
  let maxGap = 0;
  for (let i = 1; i < marks.length; i++) maxGap = Math.max(maxGap, marks[i] - marks[i - 1]);
  console.log(JSON.stringify({
    mode, size, workers: lanes.length, digest: [...digests][0], rssMB: MB(process.memoryUsage().rss), maxRssMB: MB(process.resourceUsage().maxRSS * 1024),
    firstMs, medMs: median(lat), ticks: ticks.length, maxGap, batchMs, callsPerS: calls / (batchMs / 1000),
  }));
  for (const l of lanes) if (l.worker) await l.worker.terminate();
}

if (process.argv[2] === '--child') {
  const run = process.argv[7] ? childBatch(process.argv[3], Number(process.argv[4]), Number(process.argv[5]), process.argv[6] || 'fast', Number(process.argv[7]))
    : child(process.argv[3], Number(process.argv[4]), Number(process.argv[5]), process.argv[6] || 'fast');
  run.catch((e) => { console.error(e); process.exit(2); });
} else {
  // ---- parent side: validate, then one fresh child process per (size, mode).
  const flagError = checkFlags(process.argv.slice(2), { values: ['--sizes', '--calls', '--quality', '--workers', '--isolation'] });
  if (flagError) fail(flagError);
  const sizes = String(arg('sizes', '400,800')).split(',').map((s) => (/^\d+$/.test(s) ? Number(s) : NaN));
  const callsArg = String(arg('calls', '5'));
  if (sizes.length === 0 || sizes.some((s) => !(s >= 400 && s <= 800))) fail('--sizes must be a comma list of integers from 400 to 800');
  if (!/^\d+$/.test(callsArg) || Number(callsArg) < 1) fail('--calls must be an integer >= 1');
  const quality = String(arg('quality', 'fast'));
  if (quality !== 'fast' && quality !== 'high') fail('--quality must be fast or high');
  const calls = Number(callsArg);
  const isolation = String(arg('isolation', 'worker'));
  if (isolation !== 'worker' && isolation !== 'process') fail('--isolation must be worker or process');
  const workersArg = process.argv.includes('--workers') ? String(arg('workers', '')) : null;
  if (workersArg !== null && !/^[1-4]$/.test(workersArg)) fail('--workers must be an integer from 1 to 4');
  const workers = workersArg === null ? null : Number(workersArg);
  if (isolation === 'process' && workers !== null) fail('--isolation process cannot be combined with --workers');
  const f = (v, d = 0) => v.toFixed(d);
  console.log(`${quality}, CPU, factor ${FACTOR}, ${calls} calls after the first; probe every ${TICK_MS} ms on the main thread; one fresh process per row`);
  if (workers !== null) console.log(`batch mode (BL133): ${workers} worker(s); first_ms = all lanes' cold call at once; median_ms = latency per call; ticks and max_gap_ms over the whole batch; calls/s = ${calls} / batch seconds`);
  console.log(['mode'.padEnd(7), 'size'.padStart(5), 'first_ms'.padStart(9), 'median_ms'.padStart(10), 'ticks(med)'.padStart(11),
    'max_gap_ms(med)'.padStart(16), 'RSS_MB'.padStart(7), 'maxRSS_MB'.padStart(10), ...(workers !== null ? ['calls/s'.padStart(8), 'batch_ms'.padStart(9)] : [])].join(' '));
  let ok = true;
  for (const size of sizes) {
    const rows = {};
    for (const mode of ['direct', isolation]) {
      const childArgs = [__filename, '--child', mode, String(size), String(calls), quality];
      if (workers !== null) childArgs.push(String(workers));
      const r = spawnSync(process.execPath, childArgs, { encoding: 'utf8', timeout: 300000 });
      if (r.status !== 0) fail(`child ${mode} ${size} failed: ${r.stderr}`);
      const o = JSON.parse(r.stdout.trim().split('\n').pop());
      rows[mode] = o;
      if (workers !== null) {
        console.log([mode.padEnd(7), String(size).padStart(5), f(o.firstMs).padStart(9), f(o.medMs).padStart(10), String(o.ticks).padStart(11),
          f(o.maxGap).padStart(16), f(o.rssMB).padStart(7), f(o.maxRssMB).padStart(10), f(o.callsPerS, 3).padStart(8), f(o.batchMs).padStart(9)].join(' '));
        continue;
      }
      console.log([mode.padEnd(7), String(size).padStart(5), f(o.firstMs).padStart(9), f(o.medMs).padStart(10), String(o.medTicks).padStart(11),
        f(o.medMaxGap).padStart(16), f(o.rssMB).padStart(7), f(o.maxRssMB).padStart(10)].join(' '));
    }
    const equal = rows.direct.digest === rows[isolation].digest;
    if (!equal) ok = false;
    if (workers !== null) {
      console.log(`  ${size}: bytes equal: ${equal ? 'yes' : 'NO'}; ${workers} worker(s): ${f(rows.worker.callsPerS, 3)} calls/s against ${f(rows.direct.callsPerS, 3)} direct`);
      continue;
    }
    console.log(`  ${size}: bytes equal: ${equal ? 'yes' : 'NO'}; ${isolation} − direct: first ${f(rows[isolation].firstMs - rows.direct.firstMs)} ms, ` +
      `median ${f(rows[isolation].medMs - rows.direct.medMs)} ms, RSS ${f(rows[isolation].rssMB - rows.direct.rssMB)} MB`);
  }
  if (!ok) process.exitCode = 1;
}
