'use strict';
// multiProcess worker (OD6b, D33): one job at a time, one intra-op thread (src/index.js sees workerData.pushupWorker).
const { parentPort } = require('node:worker_threads');
const path = require('node:path');
const ort = require('onnxruntime-node');
const { _infer: infer, _sessionOptions: sessionOptions } = require('./index.js');

const sessions = new Map();
function session(modelPath) {
  if (!sessions.has(modelPath)) sessions.set(modelPath, ort.InferenceSession.create(modelPath, sessionOptions(['cpu'])));
  return sessions.get(modelPath);
}

parentPort.on('message', async ({ id, modelPath, rgb, w, h, tile, pad }) => {
  try {
    const sr = await infer(await session(modelPath), rgb, w, h, tile, pad);
    const data = new Uint8Array(sr.data.buffer, sr.data.byteOffset, sr.data.length);
    parentPort.postMessage({ id, ok: true, data, width: sr.width, height: sr.height, worker: path.basename(__filename) });
  } catch (err) {
    parentPort.postMessage({ id, ok: false, message: String(err && err.message), stack: err && err.stack });
  }
});
