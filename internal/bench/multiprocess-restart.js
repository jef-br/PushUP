'use strict';
// BL176: what a worker start costs under `multiProcess: true` (src/pool.js closes the workers IDLE_MS = 1 s after the
// last call). Each start runs in a fresh child process (clean state): the first call after the pool starts ("cold"),
// a second call made at once ("warm"), then a call made after the pool has closed itself again ("restart").
// Usage: node bench/multiprocess-restart.js [--starts 5] [--size 400x300] [--quality fast]
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };

if (args.includes('--child')) {
  const [W, H] = opt('--size', '400x300').split('x').map(Number);
  const { upscale } = require('../../src');
  const pool = require('../../src/pool');
  const img = new Uint8Array(W * H * 3).map((_, i) => (i * 7 + (((i / (W * 3)) | 0) * 13)) & 255);
  (async () => {
    const time = async () => { const t = performance.now(); await upscale(img, W * 3, 1.5); return performance.now() - t; };
    const cold = await time();
    const warm = await time();
    const t0 = Date.now();
    while (pool._workers().length && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 50));
    const closed = pool._workers().length === 0;
    const restart = await time();
    console.log(JSON.stringify({ cold, warm, restart, closed, spawned: pool.stats.spawned }));
    process.exit(0);
  })();
} else {
  const starts = Number(opt('--starts', '5'));
  const size = opt('--size', '400x300');
  const quality = opt('--quality', 'fast');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-restart-'));
  const cfg = path.join(dir, 'pushup.config.json');
  fs.writeFileSync(cfg, JSON.stringify({ quality, device: 'cpu', multiProcess: true }));
  const rows = [];
  for (let i = 0; i < starts; i++) {
    const r = spawnSync(process.execPath, [__filename, '--child', '--size', size], { env: { ...process.env, PUSHUP_CONFIG: cfg }, encoding: 'utf8' });
    if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
    rows.push(JSON.parse(r.stdout.trim().split('\n').pop()));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  const median = (k) => { const v = rows.map((r) => r[k]).sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  console.log(`${starts} starts, ${size}, ${quality}, multiProcess true, pool closed before restart: ${rows.every((r) => r.closed)}`);
  console.log('| call | median ms |');
  console.log('| --- | ---: |');
  for (const k of ['cold', 'warm', 'restart']) console.log(`| ${k} | ${median(k).toFixed(0)} |`);
}
