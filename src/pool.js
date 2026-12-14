'use strict';
// multiProcess pool (OD6b, D33): up to os.availableParallelism() worker threads, each with its own session and one
// intra-op thread, so up to that many calls run at once. Workers start on demand and are unref'd (they never keep the
// process alive); close() ends them. Tile arithmetic is the same infer() as the default path, so bytes are the same.
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const MAX = () => os.availableParallelism();
let workers = []; // { w, id, busy, job }
const waiting = [];
let nextWorkerId = 1;
let nextJob = 1;
const stats = { inFlight: 0, maxInFlight: 0, byWorker: new Map(), spawned: 0 };

function spawn() {
  const rec = { id: nextWorkerId++, busy: false, job: null };
  rec.w = new Worker(path.join(__dirname, 'worker.js'), { workerData: { pushupWorker: true } });
  rec.w.unref();
  stats.spawned++;
  rec.w.on('message', (m) => {
    const job = rec.job;
    rec.job = null;
    rec.busy = false;
    stats.inFlight--;
    if (job && job.id === m.id) {
      if (m.ok) {
        const data = Buffer.from(m.data.buffer, m.data.byteOffset, m.data.length);
        job.resolve({ data, width: m.width, height: m.height });
      } else {
        job.reject(new Error(m.message));
      }
    }
    pump();
    armIdle();
  });
  const dead = (err) => {
    workers = workers.filter((x) => x !== rec);
    const job = rec.job;
    rec.job = null;
    if (job) {
      stats.inFlight--;
      job.reject(err || new Error('PushUP multiProcess worker stopped'));
    }
    pump();
  };
  rec.w.on('error', dead);
  rec.w.on('exit', () => dead(null));
  workers.push(rec);
  return rec;
}

// Live ORT worker threads keep Node from exiting even when unref'd (checked on Node 22), so the pool closes itself
// after IDLE_MS without a call. The timer is ref'd on purpose: it is what lets the process end. Cost: a burst after a
// pause pays the session start again.
const IDLE_MS = 1000;
let idleTimer = null;
function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = null;
  if (workers.length && stats.inFlight === 0 && waiting.length === 0) {
    idleTimer = setTimeout(() => { if (idle()) close(); }, IDLE_MS);
  }
}

function pump() {
  clearTimeout(idleTimer);
  idleTimer = null;
  while (waiting.length) {
    let rec = workers.find((x) => !x.busy);
    if (!rec && workers.length < MAX()) rec = spawn();
    if (!rec) return;
    const job = waiting.shift();
    rec.busy = true;
    rec.job = job;
    job.workerId = rec.id;
    stats.inFlight++;
    stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight);
    stats.byWorker.set(rec.id, (stats.byWorker.get(rec.id) || 0) + 1);
    rec.w.postMessage({ id: job.id, ...job.args });
  }
}

function run(args) {
  return new Promise((resolve, reject) => {
    waiting.push({ id: nextJob++, args, resolve, reject });
    pump();
  });
}

function close() {
  clearTimeout(idleTimer);
  idleTimer = null;
  const old = workers;
  workers = [];
  for (const rec of old) {
    rec.w.removeAllListeners('exit');
    rec.w.terminate();
    if (rec.job) { stats.inFlight--; rec.job.reject(new Error('PushUP multiProcess pool closed')); }
  }
  // Calls still waiting for a worker would otherwise stay pending for ever.
  for (const job of waiting.splice(0)) job.reject(new Error('PushUP multiProcess pool closed'));
}

const idle = () => stats.inFlight === 0 && waiting.length === 0;

// Tests only: the live worker records ({ w, id, busy, job }), so a test can end a worker in the middle of a job.
const _workers = () => workers.slice();

module.exports = { run, close, idle, stats, _workers };
