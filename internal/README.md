# PushUP internal notes

Everything in this folder documents how PushUP is built and measured. None of it ships, and the
client-facing files (the package at the repo root: `src/`, `models/`, `test/`, `README.md`,
`docs/CONTRACT_TESTS.md`) do not refer to it. Paths in this folder are relative to `internal/`:
run the commands below from here. `npm test` here runs the tooling tests in `test/`; `npm test` in
the repo root runs the contract tests of the package.

- `TASKS.md`: the backlog and task conventions. `PROGRESS.md`: the decision log by week.
- `docs/`: the research notes (list below). `docs/OVERNIGHT_RUN.md` is the playbook of the
  scheduled runs; `docs/TASKS_DONE.md` the archive of finished task blocks.
- `bench/`: benchmark and measurement scripts. `tools/`: the model converters (Python, build time
  only). `scripts/`: `pack-smoke.sh` and `test-times.js`.
- `test/`: tests of the tooling and of the documents (the contract tests of `src/` live in the
  repo root `test/`).

## Research notes

- [docs/HANDOVER_2026-12-29.md](docs/HANDOVER_2026-12-29.md): state of the repo split and the exit-hang fix when the owner session stopped, open problems, how to finish
- [docs/PERF.md](docs/PERF.md): latency, memory, event loop, throughput, test suite time
- [docs/COLOR.md](docs/COLOR.md): colour shifts, neutral and white backdrops, the grey-preserving and white-snap experiments
- [docs/EDGES.md](docs/EDGES.md): overshoot and edge width on synthetic and real edges
- [docs/JPEG.md](docs/JPEG.md): JPEG blocking at factor 1.0, clean input
- [docs/BANDING.md](docs/BANDING.md): banding of soft shadows and gradients
- [docs/SEAMS.md](docs/SEAMS.md): tile seams of the `high` mode
- [docs/PAD.md](docs/PAD.md): mirror-padding experiment
- [docs/TEXTURE.md](docs/TEXTURE.md): candidate models for fine texture
- [docs/SAAS.md](docs/SAAS.md): comparison with hosted vendors
- [docs/DECISIONS.md](docs/DECISIONS.md): the decision log (D-numbers)
- [docs/OWNER_DECISIONS.md](docs/OWNER_DECISIONS.md): decisions that wait for the owner
- [docs/OWNER_BRIEF.md](docs/OWNER_BRIEF.md): brief for the owner
- [docs/LICENSE_REVIEW.md](docs/LICENSE_REVIEW.md): licence review of the models and data

## Environment variables (internal)

Variables read by the scripts and CI, not by the package (the package reads only `PUSHUP_CONFIG`,
see the client README):

| Variable | Values | Default | Read by |
|---|---|---|---|
| `PUSHUP_SMOKE_NPM_ARGS` | extra arguments for the `npm install` of the tarball, e.g. `--onnxruntime-node-install-cuda=skip` | none | `scripts/pack-smoke.sh` and the CI `pack-smoke` job (not used at runtime) |
| `P4_THREADS`, `P4_SIZE`, `P5_CHILD_INDEX` | internal | none | `bench/throughput.js`, which sets them for its own child processes; not for users |
| `P5_FAIL_CHILD` | `load` or `run` (test hook) | none | `bench/throughput.js`: makes child 0 crash before the session is created (`load`) or after the warm-up (`run`); for testing the script only |

## Converting the model files

Community models are published as PyTorch weights. `tools/` converts them
to ONNX without PyTorch:

- `tools/build_compact_onnx.py`: compact models (realesr-general-x4v3,
  LSDIRCompact, Rybu).
- `tools/build_rrdb_onnx.py`: ESRGAN models (Remacri, UltraSharp, Siax,
  RealESRGAN_x4plus).
- `tools/pth_weights.py`: reads `.pth` (zip and legacy formats) and
  `.safetensors`. Its restricted unpickler only rebuilds tensors and
  refuses to run any other code in the file.

Both builders were checked against reference ONNX exports of the official
Real-ESRGAN models: max difference 0.0 (compact) and 3e-7 (ESRGAN).

```bash
python tools/build_compact_onnx.py 4xLSDIRCompactC3.pth ../models/4xLSDIRCompactC3.onnx
```

## Benchmark

Test set: 60 real e-commerce photos, built by `bench/build_testset.py`.
40 come from [Amazon Berkeley Objects](https://huggingface.co/datasets/huggingface/amazon-berkeley-objects)
(Amazon catalog photos, CC BY 4.0) and 20 from
[Lamoda](https://huggingface.co/datasets/PestoRosso/lamoda-fashion-product-images)
(on-model fashion). Each photo is resized to 1000 px and used as the
reference. That reference is shrunk to 400/600/800 px and saved as JPEG
quality 85, the way a typical marketplace upload looks. Each method then
upscales it back to 1000 px, and the result is scored against the
reference.

COCO doesn't work for this: its images are at most 640 px, so there is no
1000 px reference to score against.

```bash
python bench/build_testset.py abo.parquet lamoda.parquet bench/out/set
node bench/bench.js bench/out/set --methods lanczos,sr-full
```

The usual route, as the overnight runs do it: `bench/fetch_testset.sh` downloads the source
parquet files from Hugging Face and builds `bench/out/set` (60 images) and `bench/out/sub20`
(20 images, the quality-gate subset). It installs `pyarrow` and `pillow` with `python3 -m pip`, or into a virtual environment under `bench/out/venv` if a global install is refused. To check that a change doesn't lower quality, score
`sub20` before and after it and compare the two runs:

```bash
bash bench/fetch_testset.sh
PUSHUP_CONFIG=bench/cpu-fast.config.json node bench/bench.js bench/out/sub20 --sizes 400,800 --methods lanczos,sr-full --json > before.json
# ...make the change...
PUSHUP_CONFIG=bench/cpu-fast.config.json node bench/bench.js bench/out/sub20 --sizes 400,800 --methods lanczos,sr-full --json > after.json
node bench/gate.js before.json after.json   # GATE: PASS / FAIL (exit 0 / 1)
```

The gate is defined for CPU and the `fast` mode, hence the two variables (on a GPU machine
`auto` would score `high`). `--json` prints the scores as one JSON object instead of the
table; `--by-source` adds rows per image source (`abo`, `lamoda`), so you can see whether an
average hides a regression in one of them, and `--by-aspect` adds rows for `portrait`,
`landscape` and `square` images. `bench/gate.js` applies the limits from
`docs/OVERNIGHT_RUN.md` §2 (PSNR may drop at most 0.02 dB, SSIM 0.001, GMSD may rise 0.001)
to every size; it checks the overall rows only, not the per-source or per-aspect ones.

Current default, `fast` mode (4xLSDIRCompactC3 + 20% Lanczos), CPU, 60 images, measured
2026-11-11 with
`PUSHUP_CONFIG=bench/cpu-fast.config.json node bench/bench.js bench/out/set --methods lanczos,sr-full`
on a 4-core CPU (higher PSNR/SSIM is better, lower GMSD is better):

| Input | Method | PSNR | SSIM | GMSD | Time |
|---|---|---|---|---|---|
| 400 px | Lanczos | 28.71 | 0.883 | 0.132 | 0.02 s |
| | **4xLSDIRCompactC3 + 20% Lanczos (default)** | **31.02** | **0.901** | **0.111** | **0.42 s** |
| 600 px | Lanczos | 30.30 | 0.917 | 0.098 | 0.02 s |
| | **4xLSDIRCompactC3 + 20% Lanczos (default)** | **33.41** | **0.936** | **0.076** | **0.90 s** |
| 800 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.02 s |
| | **4xLSDIRCompactC3 + 20% Lanczos (default)** | **36.53** | **0.962** | **0.046** | **1.6 s** |

The "Model choice" figures above come from the 20-image subset, so they differ from these
60-image ones; both measure the same model, and this 2026-11-11 run is the newer measurement
(the "Model choice" table was added to this README on 2026-11-06). Times also vary between
sessions and machine load, so compare times only within one table. The Lanczos quality
metrics here match the earlier 60-image run exactly, so the set and protocol are unchanged.

Earlier results on a 4-core CPU for the realesr-general models (60 images). Higher PSNR/SSIM is better;
lower GMSD is better (GMSD compares edges, which tracks perceived
sharpness).

| Input | Method | PSNR | SSIM | GMSD | Time |
|---|---|---|---|---|---|
| 400 px | Lanczos | 28.71 | 0.883 | 0.132 | 0.03 s |
| | stock x4v3 | 28.57 | 0.892 | 0.132 | 0.9 s |
| | wdn-x4v3 | 29.92 | 0.892 | 0.119 | 1.0 s |
| | wdn-x4v3 + 20% Lanczos (previous default) | 30.61 | 0.897 | 0.117 | 1.0 s |
| 600 px | Lanczos | 30.30 | 0.917 | 0.098 | 0.03 s |
| | stock x4v3 | 29.96 | 0.920 | 0.105 | 2.2 s |
| | wdn-x4v3 | 31.61 | 0.922 | 0.093 | 2.2 s |
| | wdn-x4v3 + 20% Lanczos (previous default) | 32.64 | 0.928 | 0.086 | 2.2 s |
| 800 px | Lanczos | 30.38 | 0.929 | 0.090 | 0.03 s |
| | stock x4v3 | 32.38 | 0.947 | 0.074 | 3.9 s |
| | wdn-x4v3 | 34.68 | 0.953 | 0.060 | 4.0 s |
| | wdn-x4v3 + 20% Lanczos (previous default) | 35.87 | 0.957 | 0.054 | 3.9 s |

Feeding the model a shrunken input to save time made results worse in every
case, so the model always gets the full-size input.

## Development

```bash
npm install                           # if the CUDA download fails: npm install --onnxruntime-node-install-cuda=skip
npm test                              # the tooling tests in test/ (node --test); `npm test` in the repo root runs the contract tests of the package; CI also runs them on Windows (CPU runner without a GPU), both suites; macOS is not supported or tested, see docs/DECISIONS.md D19
npm run bench -- bench/out/set --methods lanczos,sr-full   # compare methods on the test set (same as node bench/bench.js ...; set: bash bench/fetch_testset.sh)
bash scripts/pack-smoke.sh            # pack the package, install it in a temp dir, run one upscale there
node scripts/test-times.js           # wall time of each test file, one at a time (several minutes; --only <name> for one file; results: docs/PERF.md "Test suite time")
node bench/profile.js                 # per-stage latency of the fast pipeline (synthetic images)
node bench/cold.js --modes fast       # first-call vs warm latency, each in a fresh process
node bench/threads.js                 # inference time vs ONNX Runtime thread count (--quality high: Remacri, one tile)
node bench/throughput.js              # model calls per second: one N-thread process vs several smaller ones
node bench/multiprocess.js            # end-to-end upscale(): calls/s, latency and peak RSS with `multiProcess` false vs true
node bench/multiprocess-restart.js    # what a worker start costs under `multiProcess` (first, warm and after-idle-close call)
node bench/memory.js                  # peak memory (RSS) of one call, each size in a fresh process
node bench/memory-breakdown.js        # where `high` mode's extra memory comes from (add --arena for the arena test)
node bench/arena.js                   # latency, memory and output bytes with the ONNX Runtime CPU arena on vs off
node bench/memory-creep.js            # does memory keep growing over repeated `fast` calls? (30 calls, one process)
node bench/queue.js                   # memory and order with many calls started at once (50 calls, `fast`, one process)
node bench/edges.js                   # overshoot and edge width on synthetic hard edges, `fast` vs plain Lanczos (--quality high: Remacri)
node bench/colors.js                  # how far flat colours move through `fast` (27 colours; model vs mix; border vs interior)
node bench/colors-real.js              # colour bias of `fast` vs plain Lanczos on real photos (needs bench/out/sub20; results: docs/COLOR.md "Real photos (BL13)")
node bench/banding.js                   # banding of soft shadows and gradients through `fast` (synthetic, no download; results: docs/BANDING.md)
node bench/jpeg.js                      # does a factor-1 call remove JPEG blocking? (needs bench/out/set; results: docs/JPEG.md)
node bench/neutral.js                   # do neutral greys stay neutral through `fast`? (synthetic, no download; results: docs/COLOR.md "Neutral greys (BL43)")
node bench/neutral-real.js              # do near-neutral backdrops of real photos stay neutral through `fast`? (needs bench/out/sub20; options --dir, --limit, --size, --mix, --quality fast|high and --jpeg 50..100 (input JPEG quality, default 85); results: docs/COLOR.md "Neutral backdrops on real photos (BL46)" and "`high` mode on CPU (BL49)")
node bench/grey-step.js                # would a grey-preserving post-step (offline, not shipped) pass the quality gate, and fix the neutral-backdrop noise? (needs bench/out/sub20; options --dir, --limit, --size 400|800 (input size, default 400), --quality fast|high (default fast; high takes about 5 min), --t, --region (BL59: step limited to flat neutral regions) and --changed (BL55: how many pixels the step changes, how many of them had a real tint in the ground truth); results: docs/COLOR.md "Grey-preserving step, offline (BL51)", "Grey-preserving step at 800 px (BL53)" and "Grey-preserving step on `high` (BL54)")
node bench/chroma-real.js              # does `fast` add chroma noise to flat coloured backdrops of real photos? (needs bench/out/sub20; options --dir, --limit, --size, --jpeg 50..100 (input JPEG quality, default 85) and --quality fast|high (default fast; high takes about 2 min on sub20); results: docs/COLOR.md "Flat coloured backdrops (BL58)", "Flat coloured backdrops by size and JPEG quality (BL60)" and "Flat coloured backdrops in `high` mode (BL64)")
node bench/seams.js                  # do the 192 px tiles of `high` leave seams on real photos? (needs bench/out/sub20; options --dir, --limit, --size; about 45 s per image; results: docs/SEAMS.md)
node bench/greyscale-real.js          # do real photos turned greyscale (R = G = B in the input) stay neutral through `fast`? (needs bench/out/sub20; options --dir, --limit, --size, --jpeg 50..100 (input JPEG quality, default 85); results: docs/COLOR.md "Greyscale photos (BL72)")
node bench/white.js                   # does `fast` keep a pure white (255) backdrop pure white? (needs bench/out/sub20; options --dir, --limit, --size 400|600|800, --backdrop white|black, --quality fast|high; results: docs/COLOR.md "White backdrops (BL74)", "Black backdrops (BL105)", "White backdrops through `high` (BL106)")
node bench/white-snap.js              # does a white-snap step restore 255 on a white backdrop, and does it pass the quality gate? (needs bench/out/sub20; options --dir, --limit, --size 400|600|800, --changed (BL109: how the step moves the pixels it changes outside the backdrop) and --worse (BL111: where the worse ones sit, by distance to the backdrop) --worse-kind (BL113, with --worse: product whites or missed backdrop), and --threshold <200-254> / --window <3-9, odd> (BL112: other variants of the step; default 252 and 5); results: docs/COLOR.md "White-snap (BL104)", "What the white-snap step changes outside the backdrop (BL109)", "White-snap threshold and window (BL112)", "Kinds of worse pixels (BL113)", "White-snap threshold and window at 800 px (BL114)", "White-snap threshold and window on the 60-image set (BL115)")
node bench/white-delta.js             # how visible is the white shift of `fast`: CIELAB colour difference of (254, 254, 255) to white (no model, no images, no flags; results: docs/COLOR.md "How visible is the white shift (BL108)")
node bench/clean.js                  # how far does a factor-1 call move a clean (never JPEG-compressed) input? (needs bench/out/sub20; options --dir, --limit, --size 400..800 (default 600); results: docs/JPEG.md "Clean input at factor 1.0 (BL73)")
node bench/pad.js                     # does mirror-padding the model input help at the image border? (needs bench/out/sub20)
node bench/edges-real.js              # overshoot of `fast` vs plain Lanczos at the strongest edges of real photos (needs bench/out/sub20; results: docs/EDGES.md "Real photos (CV2)")
node bench/thin-real.js               # does `fast` go below the dark level of thin real features (1 to 3 px lines) more than Lanczos? (needs bench/out/sub20; options --dir, --limit, --size 400|600|800, --mix 0,0.2,0.4, --quality fast|high; results: docs/EDGES.md "Thin real features (BL78)")
node bench/eventloop.js               # is the event loop blocked during a call? (timer probe around `upscale` and a bare `session.run`; results: docs/PERF.md "Event loop")
node bench/worker.js                  # cost of running `upscale` in a worker_threads worker: latency, cold start, memory, event loop (results: docs/PERF.md "Worker")
```

Newer Node releases (BL127): CI also runs the suite on Node 26 (v26.13.1 on 2026-12-11, Linux). `npm ci` installed `onnxruntime-node` and `sharp` and `npm test` passed: 865 tests, 857 pass, 0 fail, 8 skipped (the same skips as on Node 22 and 24). Node 26 stays in the CI matrix; `engines` is unchanged (`>=22`).

- `PUSHUP_SLOW_TESTS=1 npm test` also runs the tests that are skipped by default because they are slow on a CPU (today: the `high` case of `bench/arena.js`, about 50 s, `bench/memory-breakdown.js`, about 15 s, and `bench/colors.js`, about 25 s). Only the value `1` turns it on. Run them with `npm run test:slow` (Linux/macOS shell syntax): it sets the variable and runs the test files one at a time, because in parallel the `high` case shares the CPU with the other files and runs into its own 120 s cap (236 s in the parallel run, 52 s one at a time, 4 vCPU). GitHub runs `npm run test:slow` weekly and on demand (`.github/workflows/slow-tests.yml`, Actions tab, "Run workflow"); `ci.yml` does not run them.
- The repo's `.npmrc` sets `onnxruntime-node-install-cuda=skip`, so `npm install` and `npm ci` here never download the
  CUDA libraries (Linux is build-and-test only and has no GPU attempt). For a package install elsewhere, pass
  `--onnxruntime-node-install-cuda=skip` yourself where that download is blocked or not wanted.
- `bench/cold.js` measures `high` mode too unless given the modes option shown above (`high`
  takes minutes on a CPU).
- `scripts/pack-smoke.sh` is what CI's `pack-smoke` job runs; pass extra `npm install`
  arguments in `PUSHUP_SMOKE_NPM_ARGS` (e.g. the CUDA skip flag above).
- The results of the throughput, memory and arena scripts are in [docs/PERF.md](docs/PERF.md#throughput-p4-2026-11-11)
  ("Throughput"), [Memory](docs/PERF.md#memory-m1-2026-11-12) (with the
  [`high` breakdown](docs/PERF.md#high-memory-breakdown-m4-2026-11-13)) and
  [Arena](docs/PERF.md#arena-p6-2026-11-13).
- The edge script's results are in [docs/EDGES.md](docs/EDGES.md), the colour script's in [docs/COLOR.md](docs/COLOR.md), the padding experiment's in [docs/PAD.md](docs/PAD.md).
  The banding script's results are in [docs/BANDING.md](docs/BANDING.md). Which test covers each row of the
  contract is listed in [../docs/CONTRACT_TESTS.md](../docs/CONTRACT_TESTS.md).
- The latency scripts, their options and results are in [docs/PERF.md](docs/PERF.md).
  Quality benchmarking is described under "Benchmark" above.
- Every `bench/` script that takes flags (`bench/colors.js` takes none, `bench/gate.js` and `bench/saas/` take file
  names) checks them before it loads a model: a malformed or out-of-range number or list, an unknown or misspelled
  flag, or the `--flag=value` form ends in one line on stderr that names the problem, with exit 1 (the usage error of
  `bench/bench.js` and of `bench/gate.js` exits 2). The names given to `bench/bench.js --methods` are checked too
  (`lanczos`, `sr-full`, `sr-<max input px>`, `sr:<model path>`, each with optional `#<tile>` and `@<mix 0-1>`): a typo such as
  `sr-ful` ends in one line, exit 1, instead of a row of meaningless numbers. The checks are kept true by `test/flags.test.js` and the
  `test/*-args.test.js` files (`bench-args`, `memory-args`, `throughput-breakdown-args`, `arena-cold-args`,
  `threads-profile-args`, `eventloop-args`, `worker-args`, `memory-creep-args`, `queue-args`, `edges-args`, `pad-args`).
