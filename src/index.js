'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { isMainThread, workerData } = require('node:worker_threads');
const ort = require('onnxruntime-node');

// onnxruntime creates its environment once, at first use, with `env.logLevel` (default 'warning'), and warnings from
// that start-up (for example device discovery on some VMs) go to stderr. A library should be quiet, so lower the level
// to 'error' while it still has its default; any level the application chose is left alone. Errors stay visible.
if (ort.env.logLevel === 'warning') ort.env.logLevel = 'error';
const sharp = require('sharp');

const MIN_INPUT = 400;
const MAX_INPUT = 800;
const MAX_OUTPUT = 1000; // hard cap on the output's largest side
const MODEL_SCALE = 4;

// Largest side (px) fed to the model. Smaller = faster, larger = keeps more
// of the input's detail. Tuned with the benchmark runner.
const DEFAULT_MODEL_INPUT_MAX = Infinity;

// Share of a plain Lanczos upscale mixed into the model output (0 = model only).
// Used only when a caller passes an explicit modelPath (bench); modes set their own.
const DEFAULT_LANCZOS_MIX = 0.2;

// Tile size (input px) and context padding for inference. The small model fits
// in memory whole; large RRDBNet models need tiles.
const DEFAULT_TILE = Infinity;
const DEFAULT_TILE_PAD = 16;

const MODELS_DIR = path.join(__dirname, '..', 'models');
const MODEL_PATH = path.join(MODELS_DIR, '4xLSDIRCompactC3.onnx');

// Quality modes. `fast` runs anywhere in ~0.5-2 s on a 4-core CPU; `high` (Remacri) keeps
// the most fabric texture but is ~30x slower on CPU, so `auto` uses it only on a GPU.
const MODES = {
  fast: { modelPath: MODEL_PATH, tile: Infinity, lanczosMix: 0.2 },
  high: { modelPath: path.join(MODELS_DIR, '4x_foolhardy_Remacri.onnx'), tile: 192, lanczosMix: 0 },
};

// GPU execution providers that onnxruntime-node ships per platform.
// Linux is build-and-test only (D23, OD8): no GPU attempt there, so `auto` is the quiet CPU path.
let platformOverride = null; // tests only, see _setPlatform
function gpuProviders(platform = platformOverride ? platformOverride.platform : process.platform) {
  if (platform === 'win32') return ['dml']; // DirectML: NVIDIA, AMD and Intel GPUs
  return [];
}

// Settings: `quality` (auto | fast | high) and `device` (auto | cpu | gpu), read on every call from a JSON file:
// the path in PUSHUP_CONFIG, else pushup.config.json in process.cwd(), else the defaults (OD6a/OD6, D28, D32).
// `multiProcess` (boolean, default false, OD6b/D33): spread CPU calls over worker threads with one intra-op thread each.
const CONFIG_KEYS = { quality: ['auto', 'fast', 'high'], device: ['auto', 'cpu', 'gpu'], multiProcess: 'boolean' };

function readConfigFile() {
  const explicit = process.env.PUSHUP_CONFIG;
  const file = explicit !== undefined && explicit !== '' ? path.resolve(explicit) : path.join(process.cwd(), 'pushup.config.json');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT' && !(explicit !== undefined && explicit !== '')) return {}; // no default file: defaults
    throw new RangeError(`PushUP config ${file} cannot be read: ${err.message}`);
  }
  let cfg;
  try {
    cfg = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text); // a UTF-8 BOM (Notepad, PowerShell 5) is not part of the JSON
  } catch (err) {
    throw new RangeError(`PushUP config ${file} is not valid JSON: ${err.message}`);
  }
  if (cfg === null || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new RangeError(`PushUP config ${file} must be a JSON object`);
  }
  for (const key of Object.keys(cfg)) {
    if (!(key in CONFIG_KEYS)) {
      throw new RangeError(`PushUP config ${file}: unknown key "${key}"; allowed: ${Object.keys(CONFIG_KEYS).join(', ')}`);
    }
  }
  for (const [key, allowed] of Object.entries(CONFIG_KEYS)) {
    if (cfg[key] === undefined) continue;
    if (allowed === 'boolean') {
      if (typeof cfg[key] !== 'boolean') {
        throw new RangeError(`PushUP config ${file}: "${key}" must be true or false; got ${JSON.stringify(cfg[key])}`);
      }
      continue;
    }
    const v = typeof cfg[key] === 'string' ? cfg[key].trim().toLowerCase() : cfg[key];
    if (!allowed.includes(v)) {
      throw new RangeError(`PushUP config ${file}: "${key}" must be one of ${allowed.join(', ')}; got ${JSON.stringify(cfg[key])}`);
    }
    cfg[key] = v;
  }
  return cfg;
}

function readSettings() {
  const cfg = readConfigFile();
  const out = {};
  for (const key of ['quality', 'device']) out[key] = cfg[key] === undefined ? 'auto' : cfg[key];
  out.multiProcess = cfg.multiProcess === true;
  return out;
}

// A multiProcess worker (src/pool.js) runs one intra-op thread; everything else uses every core.
const IN_WORKER = !isMainThread && !!workerData && workerData.pushupWorker === true;
// `allow_spinning: '0'`: onnxruntime's worker threads sleep between jobs instead of spin-waiting. With spinning on,
// a Windows process that ran an inference on a multi-thread pool can hang forever at exit when the CPU is busy
// (2026-12-29, 20-core Windows 11, onnxruntime-node 1.31.1: 26 of 32 one-call children; with spinning off 0 of 64;
// inference time unchanged). test/session-spinning.test.js pins the flag.
function sessionOptions(providers) {
  return {
    executionProviders: providers,
    graphOptimizationLevel: 'all',
    intraOpNumThreads: IN_WORKER ? 1 : os.availableParallelism(),
    executionMode: 'sequential',
    extra: { session: { intra_op: { allow_spinning: '0' } } },
  };
}

const cpuSessions = new Map();
function getSession(modelPath = MODEL_PATH) {
  if (!cpuSessions.has(modelPath)) {
    const p = ort.InferenceSession.create(modelPath, sessionOptions(['cpu']));
    p.catch(() => cpuSessions.delete(modelPath));
    cpuSessions.set(modelPath, p);
  }
  return cpuSessions.get(modelPath);
}

// Try each GPU provider in turn; null if none can load this model here.
let gpuBroken = false; // set after a GPU fails at run time; stays on CPU from then on
const gpuSessions = new Map();
function getGpuSession(modelPath) {
  if (gpuBroken) return Promise.resolve(null);
  if (!gpuSessions.has(modelPath)) {
    const p = (async () => {
      for (const ep of gpuProviders()) {
        try {
          return await ort.InferenceSession.create(modelPath, sessionOptions([ep]));
        } catch {
          // provider missing or failed to load: try the next one, then CPU
        }
      }
      return null;
    })();
    gpuSessions.set(modelPath, p);
  }
  return gpuSessions.get(modelPath);
}

// Decide mode + device. A GPU is never required: every path ends on CPU if needed.
async function resolveEngine() {
  const { quality, device, multiProcess } = readSettings();
  const wanted = quality === 'auto' ? 'high' : quality;
  if (device !== 'cpu') {
    const gpu = await getGpuSession(MODES[wanted].modelPath);
    if (gpu) return { mode: wanted, session: gpu, onGpu: true, quality, multiProcess };
    if (device === 'gpu' && !warnedNoGpu) {
      warnedNoGpu = true;
      process.emitWarning('device "gpu" was requested but no GPU provider could load; using CPU', 'PushupWarning');
    }
  }
  const mode = quality === 'auto' ? 'fast' : quality;
  const modelPath = MODES[mode].modelPath;
  if (multiProcess) return { mode, modelPath, session: null, onGpu: false, quality, multiProcess }; // the workers make their own sessions
  return { mode, modelPath, session: await getSession(modelPath), onGpu: false, quality, multiProcess };
}
let warnedNoGpu = false;

// One inference at a time: each run already uses every core, so running two
// in parallel only makes both slower.
let queue = Promise.resolve();
function serialize(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// multiProcess: inference runs in src/pool.js workers instead of serialize(); loaded lazily so the default path is unchanged.
let pool = null;
function runInPool(modelPath, rgb, w, h, tile, pad) {
  if (!pool) pool = require('./pool');
  return pool.run({ modelPath, rgb, w, h, tile, pad });
}
function closePool(force) {
  if (pool && (force || pool.idle())) pool.close();
}

function readDims(arr, stride) {
  if (!Number.isInteger(stride) || stride < 3) {
    throw new TypeError('stride must be an integer >= 3 (bytes per image row)');
  }
  const width = Math.floor(stride / 3);
  const rowBytes = width * 3;
  let height = Math.floor(arr.length / stride);
  if (arr.length - height * stride >= rowBytes) height += 1; // last row may skip padding
  if (height < 1) throw new RangeError('arr is shorter than one row');
  return { width, height, rowBytes };
}

// Copy rows into a tightly packed RGB buffer (drops any row padding).
function packRows(arr, stride, width, height, rowBytes) {
  if (stride === rowBytes && arr.length === rowBytes * height) return arr;
  const out = Buffer.allocUnsafe(rowBytes * height);
  for (let y = 0; y < height; y++) {
    out.set(arr.subarray(y * stride, y * stride + rowBytes), y * rowBytes);
  }
  return out;
}

// Region (x0, y0, cw, ch) of a packed RGB image -> NCHW float tensor in [0, 1].
function toTensor(rgb, w, x0, y0, cw, ch) {
  const plane = cw * ch;
  const data = new Float32Array(3 * plane);
  for (let y = 0, i = 0; y < ch; y++) {
    for (let x = 0, j = ((y0 + y) * w + x0) * 3; x < cw; x++, i++, j += 3) {
      data[i] = rgb[j] / 255;
      data[plane + i] = rgb[j + 1] / 255;
      data[2 * plane + i] = rgb[j + 2] / 255;
    }
  }
  return new ort.Tensor('float32', data, [1, 3, ch, cw]);
}

// Copy region (sx, sy, cw, ch) of an NCHW output tensor into a packed RGB
// buffer of width outW at (dx, dy).
function copyFromTensor(tensor, sx, sy, cw, ch, out, outW, dx, dy) {
  const [, , th, tw] = tensor.dims;
  const src = tensor.data;
  const plane = tw * th;
  const plane2 = 2 * plane;
  for (let y = 0; y < ch; y++) {
    let i = (sy + y) * tw + sx;
    let j = ((dy + y) * outW + dx) * 3;
    for (const end = i + cw; i < end; i++, j += 3) {
      // Same bytes as the original Math.round(v * 255) + clamp, ~5x faster: for float32 inputs,
      // v * 255 + 0.5 is exact in float64, so truncating it equals Math.round(v * 255).
      let t = src[i] * 255 + 0.5;
      out[j] = t <= 0 ? 0 : t >= 255 ? 255 : t | 0;
      t = src[plane + i] * 255 + 0.5;
      out[j + 1] = t <= 0 ? 0 : t >= 255 ? 255 : t | 0;
      t = src[plane2 + i] * 255 + 0.5;
      out[j + 2] = t <= 0 ? 0 : t >= 255 ? 255 : t | 0;
    }
  }
}

// Run the model over the image in tiles of `tile` px (plus `pad` px of
// context on each side, which is cut away again). Big models need this to
// keep memory bounded; tile = Infinity runs the whole image in one pass.
async function infer(session, rgb, w, h, tile, pad) {
  const inName = session.inputNames[0];
  const outName = session.outputNames[0];
  const step = Math.min(tile, Math.max(w, h));
  let out = null;
  let scale = 0;
  for (let ty = 0; ty < h; ty += step) {
    for (let tx = 0; tx < w; tx += step) {
      const x1 = Math.min(tx + step, w);
      const y1 = Math.min(ty + step, h);
      const px0 = Math.max(tx - pad, 0);
      const py0 = Math.max(ty - pad, 0);
      const px1 = Math.min(x1 + pad, w);
      const py1 = Math.min(y1 + pad, h);
      const result = await session.run({ [inName]: toTensor(rgb, w, px0, py0, px1 - px0, py1 - py0) });
      const t = result[outName];
      if (!out) {
        scale = t.dims[3] / (px1 - px0);
        out = Buffer.allocUnsafe(w * scale * h * scale * 3);
      }
      copyFromTensor(t, (tx - px0) * scale, (ty - py0) * scale, (x1 - tx) * scale, (y1 - ty) * scale,
        out, w * scale, tx * scale, ty * scale);
    }
  }
  return { data: out, width: w * scale, height: h * scale };
}

// out[i] = round((1 - mix) * out[i] + mix * plain[i]), in place. For bytes and 0 <= mix <= 1
// the value is >= 0, so (v + 0.5) | 0 gives the same bytes as Math.round(v), ~5x faster
// (checked over all byte pairs for the shipped share and for 0.05..0.95 in test/mix.test.js).
function mixLanczos(out, plain, mix) {
  const a = 1 - mix;
  for (let i = 0; i < out.length; i++) out[i] = (a * out[i] + mix * plain[i] + 0.5) | 0;
}

function resizeRaw(data, width, height, outW, outH) {
  return sharp(data, { raw: { width, height, channels: 3 } })
    .resize(outW, outH, { kernel: 'lanczos3', fit: 'fill' })
    .raw()
    .toBuffer();
}

/**
 * Upscale an 8-bit RGB image.
 *
 * @param {Uint8Array|Buffer|number[]} arr  RGB bytes, row by row.
 * @param {number} stride  Bytes per row: width * 3, plus 0-2 padding bytes
 *   (width is read as floor(stride / 3), so 3+ padding bytes would look like pixels).
 * @param {number} [upscale_factor=1.0]  Must be >= 1.0, else RangeError.
 *   Output largest side = min(round(input largest side * factor), 1000). 1.0 keeps the size but
 *   still runs the model (cleans compression artifacts, sharpens edges).
 * @returns {Promise<[Buffer, number]>}  [arr_out, stride_out], tightly packed RGB.
 */
async function upscale(arr, stride, upscale_factor = 1.0) {
  return run(arr, stride, upscale_factor);
}

// Internal entry point; the bench uses it to compare settings.
async function run(
  arr,
  stride,
  upscale_factor,
  opts = {},
) {
  const { modelInputMax = DEFAULT_MODEL_INPUT_MAX, modelPath, tilePad = DEFAULT_TILE_PAD } = opts;
  let { lanczosMix = DEFAULT_LANCZOS_MIX, tile = DEFAULT_TILE } = opts;
  if (upscale_factor === undefined) upscale_factor = 1.0;
  // One private copy of the input, so the caller may reuse its array as soon as upscale() has been called: the rest of
  // this function reads `arr` after awaits (model input, Lanczos mix). A plain Array is copied by Uint8Array.from anyway.
  if (Array.isArray(arr)) arr = Uint8Array.from(arr);
  else if (arr instanceof Uint8Array) arr = new Uint8Array(arr);
  else throw new TypeError('arr must be a byte array');
  if (typeof upscale_factor !== 'number' || !Number.isFinite(upscale_factor) || upscale_factor < 1) {
    throw new RangeError(`upscale_factor must be a number >= 1, got ${String(upscale_factor)}`);
  }

  const { width, height, rowBytes } = readDims(arr, stride);
  const longest = Math.max(width, height);
  if (longest < MIN_INPUT || longest > MAX_INPUT) {
    throw new RangeError(`largest input side must be ${MIN_INPUT}-${MAX_INPUT}px, got ${longest}px`);
  }

  const target = Math.min(Math.round(longest * upscale_factor), MAX_OUTPUT);
  const outW = Math.max(1, Math.round((width * target) / longest));
  const outH = Math.max(1, Math.round((height * target) / longest));

  let rgb = packRows(arr, stride, width, height, rowBytes);
  let w = width;
  let h = height;

  // Optionally shrink what the model sees, but never below what a 4x model
  // needs to reach the target size.
  const modelMax = Math.max(Math.ceil(target / MODEL_SCALE), Math.min(longest, modelInputMax));
  if (modelMax < longest) {
    w = Math.max(1, Math.round((width * modelMax) / longest));
    h = Math.max(1, Math.round((height * modelMax) / longest));
    rgb = await resizeRaw(rgb, width, height, w, h);
  }

  let engine;
  let useWorkers = false;
  if (modelPath) {
    engine = { session: await getSession(modelPath), onGpu: false };
  } else {
    engine = await resolveEngine();
    const m = MODES[engine.mode];
    if (opts.tile === undefined) tile = m.tile;
    if (opts.lanczosMix === undefined) lanczosMix = m.lanczosMix;
    useWorkers = engine.multiProcess && !engine.onGpu;
  }
  if (!useWorkers) closePool(); // the setting went back to false: free the workers' memory
  let sr;
  try {
    sr = useWorkers
      ? await runInPool(engine.modelPath, rgb, w, h, tile, tilePad)
      : await serialize(() => infer(engine.session, rgb, w, h, tile, tilePad));
  } catch (err) {
    if (!engine.onGpu) throw err;
    // GPU failed while running: stay on CPU from now on and retry this image once.
    gpuBroken = true;
    process.emitWarning(`GPU inference failed (${err.message}); falling back to CPU`, 'PushupWarning');
    const mode = engine.quality === 'auto' ? 'fast' : engine.mode;
    const m = MODES[mode];
    if (opts.tile === undefined) tile = m.tile;
    if (opts.lanczosMix === undefined) lanczosMix = m.lanczosMix;
    const cpu = await getSession(m.modelPath);
    sr = await serialize(() => infer(cpu, rgb, w, h, tile, tilePad));
  }

  const out =
    sr.width === outW && sr.height === outH
      ? sr.data
      : await resizeRaw(sr.data, sr.width, sr.height, outW, outH);

  // Mix in a plain Lanczos upscale of the original. The model's output and
  // Lanczos agree on coarse shapes, so this only brings back fine real
  // texture (fabric weave, print) that the model smooths away.
  if (lanczosMix > 0) {
    const plain = await resizeRaw(packRows(arr, stride, width, height, rowBytes), width, height, outW, outH);
    mixLanczos(out, plain, lanczosMix);
  }

  return [out, outW * 3];
}

module.exports = { upscale };
module.exports.default = upscale;
module.exports._run = run;
module.exports._copyFromTensor = copyFromTensor;
module.exports._mixLanczos = mixLanczos;
module.exports._toTensor = toTensor;
module.exports._gpuProviders = gpuProviders;
module.exports._MODES = MODES;
module.exports._sessionOptions = sessionOptions; // bench scripts reuse the shipped options
// Tests only: forget cached sessions and GPU state.
module.exports._infer = infer; // used by src/worker.js
module.exports._reset = () => {
  closePool(true);
  cpuSessions.clear();
  gpuSessions.clear();
  gpuBroken = false;
  warnedNoGpu = false;
};
// Tests only: pretend to run on this platform (null = the real one), to exercise the GPU path.
module.exports._setPlatform = (platform) => { platformOverride = platform ? { platform } : null; };
// Tests only: the contract limits, so a test can compare them with the documented contract.
module.exports._LIMITS = { MIN_INPUT, MAX_INPUT, MAX_OUTPUT };
