# PushUP

Async, in-memory image upscaler for e-commerce photos (on-model apparel,
lifestyle shots, packaged goods, appliances, sports gear). It runs
ESRGAN-family super-resolution models through ONNX Runtime. It runs on any CPU and uses a GPU
automatically when one is available. No Python at runtime.

## Install

```bash
npm install pushup
```

Requires Node.js >= 22 (Node 20 reached end of life in April 2026). Both ONNX models ship in the
package (~70 MB download, mostly the high-quality model). No Python or GPU is needed.

## Usage

```js
const { upscale } = require('pushup');

// arr: 8-bit RGB bytes, row by row. stride: bytes per row (width * 3).
const [arr_out, stride_out] = await upscale(arr, stride, 1.5);
```

| Rule | Value |
|---|---|
| Input | 8-bit RGB. Largest side must be 400-800 px, otherwise `RangeError`. |
| `stride` | Bytes per row: `width * 3`, plus 0-2 padding bytes. Width is read as `floor(stride / 3)`. |
| `upscale_factor` | Default `1.0`, must be `>= 1.0`, else `RangeError`. Output largest side = `min(round(input largest side * factor), 1000)`. |
| Output | `[arr_out, stride_out]`: tightly packed RGB, `stride_out = out_width * 3`. |

Examples: 800 px at 1.5 gives 1000 px (1200, capped); 400 px at 2.5 gives
1000 px; 400 px at 1.5 gives 600 px. With 1.0 the size stays the same, but the
model still runs: it makes JPEG block borders less visible (about two thirds of the excess
block contrast is gone at JPEG quality 50 and 75; PSNR rises 0.7 dB at quality 50 and falls 0.4 dB
at quality 75) and edges get sharper. On a clean (never compressed) 600 px input the output stays close to the input (mean PSNR 44.0 dB against it).

The input array is copied when `upscale` is called, so you may reuse or overwrite it right
after the call, without waiting for the promise.

Calls are async (`upscale` returns a promise) and run one at a time, because each one
already uses every CPU core. They do **not** leave the Node.js event loop free: while the model
runs, timers and I/O in the same process are delayed for about the length of the call. In `fast`
mode on a 4 vCPU machine that is about 0.4 s for a 400×300 image and 1.8 s for 800×600. The block
is inside ONNX Runtime. Calling
`upscale` from a worker thread keeps the main loop free in `fast` mode: in a test it stayed responsive (longest gap
6–7 ms), with no measurable change in call time at 400×300 and about 30–50 ms (2–3%) more at 800×600, tens of ms up to
about 200 ms more on the first call, and about 40 MB more memory at 800×600 (not resolved at 400×300). With `high` mode at 400×300 on CPU, a worker also kept the main loop free (longest gap 8–10 ms against 3.4–3.5 s direct), the output bytes were equal, and the median call was 1.1–1.2 s longer. At 800×600 the worker also kept the loop free (longest gap 7–9 ms against 3.6 s direct) with equal bytes and no consistent change in call time. A separate process (`child_process.fork`, `fast`, 400×300 and 800×600) kept the loop free too (longest gap 5–7 ms), with equal bytes, no consistent change in median call time (within about 50 ms of direct in the two recorded runs per size); `high` in a separate process was not tested.
`high` mode blocks the loop too: a 400×300 image takes about 12 s on this machine, with timers delayed up to
3.8 s at a time. A GPU was not measured.

### Errors

`upscale` is async, so every error arrives as a rejected promise:

| Trigger | Rejects with |
|---|---|
| `arr` is not a byte array (`Uint8Array`, `Buffer`) or a plain `Array` (an `Array` is not checked: its values are converted to bytes as by `Uint8Array.from`) | `TypeError` |
| `upscale_factor` is not a finite number >= 1.0 | `RangeError` |
| `stride` is not an integer >= 3 | `TypeError` |
| `arr` is shorter than one row (`width * 3` bytes) | `RangeError` |
| Largest side outside 400-800 px | `RangeError` |
| The settings file is unreadable, not valid JSON, has an unknown key, or `quality` / `device` is not one of its allowed values (the message names the file and the key) | `RangeError` |

Checks run in that order, so only the first problem is reported.

## Quality modes and GPU

Two modes, picked automatically; the function signature never changes.

| Mode | Model | 4-core CPU (400 / 800 px input) | Used when |
|---|---|---|---|
| `fast` | 4xLSDIRCompactC3 (2.5 MB) | ~0.5 s / ~2 s | No GPU (default on CPU) |
| `high` | 4x_foolhardy_Remacri (67 MB) | ~15 s / ~60 s | A GPU is available |

`high` keeps the most fabric texture and the roundest buttons. On the 20-image subset
(PSNR / SSIM / GMSD, lower GMSD is better): 400 px 31.12 / 0.899 / 0.102 vs fast
31.51 / 0.894 / 0.108; 800 px 36.32 / 0.960 / 0.039 vs fast 36.28 / 0.954 / 0.049.

GPU support (whatever onnxruntime-node ships for the platform):

| Platform | GPU provider | Needs |
|---|---|---|
| Windows x64/arm64 | DirectML | Any DirectX 12 GPU (NVIDIA, AMD, Intel) |

If the GPU can't load the model, or fails while running, PushUP falls back to the CPU
(and to `fast` mode in auto) and keeps going. It never fails just because there is no
GPU. GPU speeds were not measured (no GPU in the test environment).

Linux is supported for development and CI only: there is no GPU attempt on Linux, so `auto`
is the CPU `fast` path and writes nothing to the console. PushUP is deployed on Windows.

PushUP itself writes nothing to the console. Its only messages are two Node warnings
of type `PushupWarning`, shown once and only on the GPU path:

- `device "gpu" was requested but no GPU provider could load; using CPU` (you asked for a GPU and none could load);
- `GPU inference failed (<error message>); falling back to CPU` (a GPU run failed; PushUP
  retries that image on the CPU and stays on the CPU from then on).

They go through Node's warning channel: listen with `process.on('warning', (w) => { if (w.name === 'PushupWarning') ... })`,
or silence them with `node --no-warnings`. `"device": "cpu"` never produces them.

Settings live in one JSON file, read on every call (a change applies to the next call, no restart).
PushUP reads the file named in `PUSHUP_CONFIG`, else `pushup.config.json` in the working directory,
else uses the defaults. Keys: `quality` (`auto`, `fast`, `high`), `device` (`auto`, `cpu`, `gpu`) and `multiProcess` (below);
a missing `quality` or `device` means `auto`. Example `pushup.config.json`:

```json
{ "quality": "fast", "device": "cpu" }
```

A UTF-8 byte-order mark at the start of the file (Windows editors add one) is accepted.
Bad JSON, an unknown key or a bad value throws a `RangeError` that names the file and the key.
The old variables `PUSHUP_QUALITY` and `PUSHUP_DEVICE` are gone: the file is the only place for these settings.
`quality: "high"` works on CPU, just slowly; `device: "gpu"` falls back to CPU with a warning.

`multiProcess` (`true` or `false`, default `false`) spreads CPU calls over worker threads, one intra-op thread each, up to one
worker per core, so several calls run at once. Output bytes are the same as with `false`. It trades latency for throughput:
measured here it finishes only about 10% more images per second, but each image takes about 3x longer (measured on 4 cores), so `fast` at 800 px would miss a 3 s per-image target. Each worker holds its own model session: about 1 GB
per worker in `fast` and 1.5 GB in `high` at 800 px. (Measured in `high` at 400 px on 4 cores: peak RSS 1.3 GB with `false`, 4.8 GB with `true`, same calls per second; at 800 px with 2 workers: 1.6 GB with `false`, 3.1 GB with `true`.) On an 8 GB server, `high` with many workers may not fit. The workers close themselves after 1 s without a call (live onnxruntime threads would keep Node from exiting), and the next call starts a new one: in `fast` this costs under about 0.1 s per start (measured at 400x300). It has no effect on a
GPU (a GPU call is never sent to workers). Example: `{ "quality": "fast", "device": "cpu", "multiProcess": true }`.

Environment variables:


| Variable | Values | Default | Read by |
|---|---|---|---|
| `PUSHUP_CONFIG` | path of the JSON settings file (see above) | `pushup.config.json` in the working directory | `src/index.js` (every call) |

No other environment variable affects `upscale`.

Licenses: `fast` is CC BY 4.0. `high` (Remacri) is **CC BY-NC-SA 4.0, non-commercial
only**; see `models/LICENSES.md`.

## How it works

1. The model upscales the image 4x. In `fast` mode,
   [4xLSDIRCompactC3](https://openmodeldb.info/models/4x-LSDIRCompactC3)
   (2.5 MB ONNX) does the whole image in one pass, so there are no tile seams.
   In `high` mode, Remacri runs in 192 px tiles with 16 px of overlap to keep
   memory down (about 0.9 GB at a 400 px input and 1.5 GB at 800 px). It's a community model by
   foolhardy, trained on real photos with JPEG damage. License:
   CC BY-NC-SA 4.0, non-commercial only (see `models/LICENSES.md`).
2. sharp's Lanczos resize takes that down to the target size.
3. In `fast` mode, 20% of a plain Lanczos upscale is mixed in
   (`MODES.fast.lanczosMix` in `src/index.js`); `high` mode mixes nothing
   (`MODES.high.lanczosMix` is 0). Both images agree on the coarse shapes, so
   the mix only brings back some real fine texture that the model smooths
   away. It takes a few ms.

### Model choice

Compared on the same 20 e-commerce photos (13 Amazon, 7 Lamoda), 4-core CPU:

| Model (design, license) | 400 px: PSNR / GMSD / time | 600 px: PSNR / GMSD / time |
|---|---|---|
| realesr-general-wdn-x4v3 + 20% (previous default) | 30.96 / 0.114 / 1.0 s | 32.96 / 0.085 / 2.2 s |
| **4xLSDIRCompactC3 + 20% (default)** | **31.51 / 0.108 / 0.55 s** | **34.05 / 0.075 / 1.3 s** |
| 4x_foolhardy_Remacri (ESRGAN, CC BY-NC-SA 4.0) | 31.12 / 0.102 / 16 s | 33.47 / 0.070 / 36 s |

At 800 px, LSDIRCompactC3 + 20% scores PSNR 36.28 and GMSD 0.049 in 2.3 s;
the previous default scored 35.13 and 0.059 in 3.9 s.

The large ESRGAN community models (Remacri, NMKD-Siax, 4x-UltraSharp) keep
the most fabric texture, but on CPU they are 15-30x slower and need tiled
inference to fit in memory. The stock Real-ESRGAN general model erased small
details such as shirt buttons, which is why it was replaced.

### Where the model files come from

Community models are published as PyTorch weights. The two ONNX files in `models/` were
converted from those weights at build time, without PyTorch. Both converters were checked
against reference ONNX exports of the official Real-ESRGAN models: max difference 0.0
(compact) and 3e-7 (ESRGAN).

Download sources and SHA-256 hashes are listed in
[OpenModelDB](https://openmodeldb.info/models/4x-LSDIRCompactC3). The
`4xLSDIRCompactC3.pth` used here has SHA-256 `a330cac38d95...` and comes
from [Phhofm/models](https://github.com/Phhofm/models).

At runtime only the ONNX file is used.

## Known limits / next steps

- **Colour noise on neutral and white backdrops:** `fast` adds faint colour noise on flat grey or neutral backdrops
  (on 12 of 20 real photos, 16.3 % of pixels in such regions (`fast`) have a channel spread of 3 or more at 400 px, against 0.2 % for
  plain Lanczos; `high` 50.4 %), a smaller excess on flat coloured backdrops, and turns a pure white 255 backdrop into about
  (254, 254, 255). No fix ships: the grey-preserving step that was tried passes the quality gate at 400 px but fails it at 800 px,
  and a larger Lanczos mix fails it at both sizes.

- **Speed:** time grows with the number of input pixels. `fast` mode on CPU takes
  about 0.44 s for a 400×300 image and 1.85 s for 800×600 (median, 4 vCPU cloud
  container). `high` mode on CPU is about 30x slower.
- **Memory:** one `fast` call peaks at about 0.2 GB (400 px) to 0.57 GB (800 px); `high`
  about 0.9 GB (400 px) to 1.5 GB (800 px).
  A process does not give memory back between calls (a second `high` call creeps up a little
  more). `high` grows with input size mainly (not only) because of the ONNX Runtime memory
  arena; the image arrays explain only a few percent of it;
  budget about 1.5 GB per `high` process at 800 px.
  A `fast` process that has made two or more calls settles at about 0.37–0.39 GB (400 px),
  0.61 GB (600 px) and 0.93 GB (800 px, about 1 GB peak), and stays flat afterwards (no creep
  over 30 calls at 600 and 800 px, 100 calls at 400 px). The step above the first-call
  figure comes from the ONNX Runtime memory arena: with the arena switched off in a test run it
  disappears at 800 px (about 0.26 GB settled instead of 0.93 GB) and at 600 px (about 0.19 GB
  instead of 0.61 GB), and shrinks but does not disappear at 400 px (the settled value varied
  between 0.20 and 0.39 GB over four runs); calls were about 1.2–1.6× (400 px), 1.9× (600 px)
  and 1.65× (800 px) slower (sizes measured on 4:3 images 400×300, 600×450 and 800×600).
- **Fine texture** (fabric weave, suede grain) that isn't present in a small input
  can't be restored faithfully. A model can only invent it. Compared with Claid.ai's
  own published sample, PushUP is clean and faithful but behind on perceived texture.
  None of the community models and the one diffusion
  model we tried closes the gap; a candidate for the GPU `high` mode is waiting for an
  owner decision.
- **Text on packaging** (ingredient lists, labels) is handled by the general model;
  there is no text-specific path. Whether one is needed has not been measured yet: the
  planned OCR test found too few text lines in the benchmark set (7 usable crops,
  15 needed); the owner chose to add text-rich images to the test data, but no redistributable
  source of such photos is reachable from the build sandbox, so the test is waiting on an owner
  action. A text detector plus a
  text-specific upscaler is a possible next step.
- **Hard edges** (garment edge, thin line, small dark shape): on synthetic edges `fast` overshoots
  more than plain Lanczos in every case, by 2 to 18 bytes on a 175-byte contrast (worst: a 1 px
  dark line at factor 2.5, 31 bytes below the dark level where Lanczos has none), but its edges
  are sharper (a step edge 0.97 to 0.99 px wide against 1.44 to 1.81). `high` is not better than
  `fast` here: about the same on a step edge and a small disc, worse on the 1 px line, with the sharpest
  edges. A check on 20 real photos found almost no overshoot on or beside the strongest edges (at most 9 levels for `fast`, 12 for Lanczos, in under 1 % of the samples), but its positive control (a degraded ideal step) read only 2 levels, so the check is inconclusive and does not show that halos are absent; on thin dark features of real photos (1 to 3 px lines: stitching, strokes, chains) `fast` goes more than 8 levels below the reference's dark level for 5.8 % of the feature pixels at factor 2.5 from a 400 px input (Lanczos 0.6 %), more than 24 levels for 1.4 % (Lanczos 0.2 %); the positive control (a pasted 1 px line) reads 31 levels at that factor, so the measure sees the effect there; at smaller factors (1.0, and 1.25 / 1.67 from 800 / 600 px) the control reads 0, so those rows only show the same direction with a smaller gap, and the deepest tail (> 24 levels) is a tie with Lanczos at 800 px / 1.25; `high` (first 10 images, 400 px, factor 2.5) is worse: 14.3 % of the feature pixels more than 8 levels below, 5.8 % more than 24, against 5.1 % and 1.3 % for `fast` on the same images (`fast` has a 20 % Lanczos mix, `high` none; that share of the gap is not separated out, and the `high` control line reaches the dark level, so its 39.8 is a lower bound).
- **Flat saturated colours** move through the model: the largest single-channel shift of the
  shipped `fast` pipeline on 27 uniform test colours is 29 bytes (the blue channel of magenta,
  255,0,255), 26 on saturated green. The model causes it (plain Lanczos returns every colour
  exactly; the 20 % mix only scales it by about 0.8). Most of it is a band within about 8 px of the
  image border (model alone, more than 16 px from the border: magenta 6 bytes); saturated green also shifts by
  10 to 14 bytes in the interior. On 20 real photos the shipped `fast` pipeline has a mean bias of about −1 byte in red and green
  (Lanczos −0.1), none in blue, and about the same mean error as Lanczos (lower in blue), at input sizes of 400, 600 and 800 px; 20 images.
- **Other vendors:** only Claid.ai has been compared, using the vendor's own published
  before/after images. Comparing more vendors needs their sample images.

## Development

```bash
npm install   # if the CUDA download fails: npm install --onnxruntime-node-install-cuda=skip
npm test      # contract tests (node --test); CI also runs them on Windows (CPU runner without a GPU)
```

- The repo's `.npmrc` sets `onnxruntime-node-install-cuda=skip`, so `npm install` and `npm ci` here never download the
  CUDA libraries (Linux is build-and-test only and has no GPU attempt). For a package install elsewhere, pass
  `--onnxruntime-node-install-cuda=skip` yourself where that download is blocked or not wanted.
- Which test covers each row of the contract is listed in [docs/CONTRACT_TESTS.md](docs/CONTRACT_TESTS.md).
