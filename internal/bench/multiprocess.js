'use strict';
// OD6b (D33): end-to-end cost of the `multiProcess` setting. Each row runs in a fresh child process (clean RSS):
//   latency = one upscale() call alone (median of --single calls); load = --callers concurrent callers loop for --seconds.
// Usage: node bench/multiprocess.js [--size 400x300] [--seconds 20] [--callers N] [--single 5] [--quality fast]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };

if (process.argv.includes('--child')) {
  (async () => {
    const [W, H] = arg('size', '400x300').split('x').map(Number);
    const seconds = Number(arg('seconds', 20));
    const callers = Number(arg('callers', os.availableParallelism()));
    const singles = Number(arg('single', 5));
    const { upscale } = require('../../src');
    const stride = W * 3;
    const img = new Uint8Array(stride * H);
    for (let i = 0; i < img.length; i++) img[i] = (i * 7 + (i >> 5) * 3 + ((i / stride) | 0)) & 255;
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    await upscale(img, stride, 1.5); // warm-up (one worker or the main session)
    const lat = [];
    for (let i = 0; i < singles; i++) { const t = performance.now(); await upscale(img, stride, 1.5); lat.push(performance.now() - t); }
    const lats = [];
    let done = 0;
    const end = performance.now() + seconds * 1000;
    const t0 = performance.now();
    let last = t0;
    await Promise.all(Array.from({ length: callers }, async () => {
      while (performance.now() < end) {
        const t = performance.now();
        await upscale(img, stride, 1.5);
        last = Math.max(last, performance.now());
        lats.push(performance.now() - t);
        done++;
      }
    }));
    console.log(JSON.stringify({ singleMs: med(lat), calls: done, wallS: (last - t0) / 1000, callsPerS: done / ((last - t0) / 1000),
      loadMedianMs: med(lats), maxRssMB: process.resourceUsage().maxRSS / 1024 }));
  })();
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-mpb-'));
  const quality = arg('quality', 'fast');
  const rows = [];
  for (const multiProcess of [false, true]) {
    const cfg = path.join(dir, `${multiProcess}.json`);
    fs.writeFileSync(cfg, JSON.stringify({ quality, device: 'cpu', multiProcess }));
    const r = spawnSync(process.execPath, [__filename, '--child', ...process.argv.slice(2)], {
      env: { ...process.env, PUSHUP_CONFIG: cfg }, encoding: 'utf8' });
    if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
    rows.push({ multiProcess, ...JSON.parse(r.stdout.trim().split('\n').pop()) });
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('| multiProcess | single call ms | calls | calls/s | median ms under load | max RSS MB |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const r of rows) console.log(`| ${r.multiProcess} | ${r.singleMs.toFixed(0)} | ${r.calls} | ${r.callsPerS.toFixed(2)} | ${r.loadMedianMs.toFixed(0)} | ${r.maxRssMB.toFixed(0)} |`);
}
