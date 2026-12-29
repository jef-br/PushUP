# Latency profile

## Methodology

`node bench/profile.js [--runs 5] [--sizes 400,600,800] [--factor 1.5]`

- Synthetic 4:3 images (gradient + noise). Latency depends on pixel count, not content.
- `total` is the public `upscale()` call, median of N runs after one warm-up call (so the
  one-off ONNX session load is excluded). Stage columns replay the same steps in the
  script, median of N runs, and are indicative (they don't sum exactly to `total`).
- Machine: 4 vCPU cloud container (`cpus=4`), Node 22 (v22.23.4 in the 2026-11-11 run), onnxruntime-node 1.31, sharp 0.35,
  `fast` mode Lanczos mix 0.2 (`MODES.fast.lanczosMix`), full input fed to the model. Re-measure on your own hardware.

## Results (median ms)

Current (2026-11-11, D4): model 4xLSDIRCompactC3, after the faster mix loop (P2).
`PUSHUP_QUALITY=fast PUSHUP_DEVICE=cpu node bench/profile.js --runs 5` (factor 1.5), run twice;
this is the second run. Same machine as above (4 vCPU cloud container, header
`cpus=4 node=v22.23.4`):

| Input | total | toTensor | inference | fromTensor | Lanczos resize | Lanczos mix (incl. plain resize) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 443 | 1 | 428 | 13 | 9 | 13 |
| 600×450 | 1014 | 2 | 932 | 31 | 12 | 21 |
| 800×600 | 1854 | 3 | 1768 | 52 | 15 | 25 |

First run, for the spread (the stage columns differ from the second run by at most 4 ms;
`inference` by up to 62 ms at 600 px):

| Input | total | toTensor | inference | fromTensor | Lanczos resize | Lanczos mix (incl. plain resize) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 455 | 1 | 416 | 12 | 6 | 13 |
| 600×450 | 1038 | 2 | 994 | 32 | 12 | 23 |
| 800×600 | 1874 | 3 | 1751 | 48 | 15 | 27 |

What changed since 2026-11-09 (every cell that moved by more than the spread between the two
runs above, checked cell by cell): the Lanczos mix fell 18 / 36 / 46 → 13 / 21 / 25 ms, the only
change with a code cause (P2), while 400 px `toTensor` 6 → 1 and `inference` 399 → 428, 600 px
`total` 1039 → 1014 and Lanczos resize 11 → 12, and 800 px `total` 1792 → 1854 and Lanczos resize
17 → 15 ms moved with no code change in those stages, so they are session-to-session variation
(single runs on two days; the 400 px inference rise is unexplained and worth re-measuring if it
recurs).

Earlier (2026-11-09): model 4xLSDIRCompactC3, faster byte conversion (T5). Factor 1.5
(800 px input is capped to a 1000 px output). `total` and the stage columns come from
separate timed passes, so stages don't sum exactly to `total`; small stages are noisy:

| Input | total | toTensor | inference | fromTensor | Lanczos resize | Lanczos mix (incl. plain resize) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 452 | 6 | 399 | 13 | 6 | 18 |
| 600×450 | 1039 | 2 | 955 | 32 | 11 | 36 |
| 800×600 | 1792 | 3 | 1784 | 48 | 17 | 46 |

Conversion stage before → after T5 (same machine, median of 5): 63 → 13 ms @400,
148 → 32 ms @600, 250 → 48 ms @800. Same-session end-to-end totals: 493 → 468 ms @400,
1999 → 1921 ms @800 (the gain is about the stage saving; inference dominates).

Earlier (2026-11-07, realesr-general-wdn-x4v3, old conversion): 823 / 1933 / 3513 ms total.
Totals vary run to run by ±100-200 ms (inference); compare stages, or totals measured in
the same session (T5 same-session: 1999 → 1921 ms @800 px).
The model always runs at 4×, so the factor barely changes latency.

## Findings

- **Model inference is ~90-99% of the time** and scales roughly with input pixel count.
- `fromTensor` (float → bytes over the 4× output) was ~6% and is now ~2-3% (T5: inline
  `floor(v*255+0.5)`, byte-identical to `Math.round` + clamp for float32 inputs).
- Pre/post resizing with sharp and the Lanczos mix are each ≲ 1–2%.
- First call additionally pays session creation: small for `fast`, a few seconds for `high`
  (see "Cold start" below).

## Lanczos mix loop (P2, 2026-11-10)

The 20% Lanczos mix used `Math.round(a * o + m * p)` per byte (2.25 M bytes for a 1000×750
output). It is now `(a * o + m * p + 0.5) | 0` in `_mixLanczos` (`src/index.js`): the value is
never negative, so it gives the same bytes. `test/mix.test.js` checks that over all 256×256
byte pairs for the shipped share (0.2) and for shares 0, 0.05 … 1, and on a real `upscale`
output; `bench/profile.js` now calls the shipped function.

800×600 input, factor 1.25 (1000×750 output), `fast`, same machine (4 vCPU, Node 22.23), ms:

| Measurement | Before | After |
| --- | ---: | ---: |
| `profile.js --runs 7 --sizes 800 --factor 1.25`, `lanczosMix` column (includes the plain Lanczos resize), 2 runs | 55, 53 | 28, 29 |
| Mix loop alone on a real model output, median of 15 calls, 5 alternating rounds | 18.1–22.3 | 3.1–3.7 |

So about 15–19 ms less per 800 px call (~1% of the ~2 s total; totals vary by more than that
between runs). Output bytes are unchanged.

## Follow-up ideas (not implemented)

Further speed has to come from inference: fp16/int8 quantisation, thread tuning, or a GPU.
These change output quality or depend on hardware, so they need a human decision first.
Thread tuning was measured in P3 (section "Threads" below): fewer threads are not faster per
call, and the output bytes don't depend on the thread count.

- **Throughput with one thread per process (measured in P4, see "Throughput" below).** In the
  P3 numbers, one thread spends about 11–20% fewer core-milliseconds per image than four threads.
  Run concurrently on 4 vCPU, four 1-thread processes finish 9–15% more model calls per second
  than one 4-thread process (model call only, without tensor conversion, resize or mix), but each
  image takes ~3.5× longer. Worth it only for batch jobs where
  per-image latency doesn't matter; it would need a way to set the thread count (a new setting
  or API: an owner decision).
- **Turn the ONNX Runtime CPU memory arena off (measured in M4 and P6).** M4 found the arena is the
  main reason `high` mode's memory grows with input size. P6 measured the option (`enableCpuMemArena:
  false` and `enableMemPattern: false`): output bytes identical (max difference 0), the model call
  1.2× (`high` 400 px) to 1.75–1.86× (`fast` 800 px) slower, peak RSS about 40% lower at 800 px
  `fast` and 400 px `high`. M7 then traced `fast` mode's memory step after the first call to the arena: with
  it off, an 800×600 process settled at about 0.26 GB instead of 0.93 GB (median call about 1.65× slower).
  Changing the session options is an owner decision. Numbers and method:
  [Arena (P6, 2026-11-13)](#arena-p6-2026-11-13),
  [`high` memory breakdown (M4, 2026-11-13)](#high-memory-breakdown-m4-2026-11-13) and
  [the M7 paragraph](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) (bold "Is the call-2 step the ONNX Runtime arena? (M7)" under that heading).

## Cold start (Q3, 2026-11-10)

`node bench/cold.js` runs each measurement in a **fresh process** (sessions are cached per
model, so a second size in the same process would not be cold), on CPU, factor 1.5, synthetic
4:3 image. `require` = loading `src/index.js` (onnxruntime-node, sharp); `cold` = the first
`upscale()` call (includes creating the ONNX session); `warm` = median of the following calls.
Same machine as above (4 vCPU Xeon @ 2.1 GHz, Node 22.23). ms:

| Mode | Input | require | cold (1st call) | warm median | cold − warm | warm calls |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `fast` | 400×300 | 50 | 589 | 522 | 67 | 5 |
| `fast` | 800×600 | 42 | 2203 | 2131 | 72 | 5 |
| `high` | 400×300 | 57 | 15585 | 14254 | 1331 | 1 |
| `high` | 800×600 | 49 | 61150 | 57955 | 3195 | 1 |

A first `fast` run of the same script gave cold − warm of 65 ms @400 and 148 ms @800, so the
`fast` overhead is about 0.07-0.15 s and within run-to-run noise. `high` has one warm call
only (it takes about 14 s @400 and 58 s @800 per call), so its cold − warm figure is rougher;
the 67 MB model costs roughly 1.3-3 s extra on the first call.

**Repeated `high` runs (BL130, 2026-12-05).** `high` has one warm call per process (`bench/cold.js` caps it at one), so
the cold − warm figure above is one sample. `PUSHUP_DEVICE=cpu node bench/cold.js --modes high --sizes 400 --warm 1`, run four
times one after the other, fresh processes, 400×300, CPU, 4 vCPU Xeon, Node 22.23.5, same script and settings as the table above (ms):

| Mode | Input | require | cold (1st call) | warm median | cold − warm | warm calls |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `high` (BL130 run 1) | 400×300 | 77 | 14172 | 12976 | 1196 | 1 |
| `high` (BL130 run 2) | 400×300 | 42 | 14995 | 13946 | 1050 | 1 |
| `high` (BL130 run 3) | 400×300 | 30 | 12491 | 11631 | 860 | 1 |
| `high` (BL130 run 4) | 400×300 | 33 | 12208 | 10992 | 1216 | 1 |

Over these four runs and the 1331 ms above, cold − warm at 400 px has a median of 1196 ms and a range of 860–1331 ms. That is
at or a little below the "roughly 1.3-3 s" given above for 400 px (the upper end of that range comes from 800 px, which was not
repeated); each run has one warm call, and the warm call itself varies by 11.0–13.9 s between runs, so the figure is still rough.
The pre-warm conclusion below does not change: about 1 s once per process, against 11-15 s per call.

**Would pre-warming help?** Not for `fast`: the first call costs about 0.1 s more than later
ones, which is below the noise of one request. For `high` it would save about 1-3 s once per
process, small next to the 14-58 s per call, and `high` is meant for GPU machines anyway
(not measured here). A pre-warm call would need a new API or a dummy upscale at start-up, so
there is no case for it now.

## Threads (P3, 2026-11-11)

`node bench/threads.js [--runs 5] [--sizes 400,800] [--threads 1,2,4] [--quality fast|high]` creates one CPU session
of the `fast` model (`4xLSDIRCompactC3.onnx`) per `intraOpNumThreads` value. By default the
values are {1, 2, N/2, N}, N = `os.availableParallelism()`, with duplicates removed; the other
session options are as in `src/index.js`. It times `session.run` on a deterministic synthetic
whole-image input (4:3, gradient + noise): median of the runs after one warm-up. Only the model
call is timed, so tensor conversion, Lanczos resizing and the mix are not included. Each count's
output is converted to bytes with `_copyFromTensor` (the function `src/` ships) and compared
with the bytes at N threads.

Machine: `Intel(R) Xeon(R) Processor @ 2.10GHz`, N = 4 (4 vCPU cloud container), Node v22.23.4,
onnxruntime-node 1.31.1. `node bench/threads.js --runs 7`, run twice. Median ms, and the
ratio to N threads:

| Input | Threads | Run 1 ms | vs N | Run 2 ms | vs N | Bytes equal to N | Max abs byte diff |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 400×300 | 1 | 1367 | 3.30× | 1589 | 3.37× | yes | 0 |
| 400×300 | 2 | 773 | 1.86× | 834 | 1.77× | yes | 0 |
| 400×300 | 4 (N) | 415 | 1.00× | 471 | 1.00× | — | — |
| 800×600 | 1 | 5999 | 3.20× | 6135 | 3.55× | yes | 0 |
| 800×600 | 2 | 3389 | 1.81× | 3192 | 1.85× | yes | 0 |
| 800×600 | 4 (N) | 1876 | 1.00× | 1728 | 1.00× | — | — |

**Result:** latency scales almost linearly with the thread count: 2 threads are ~1.8× and
1 thread is ~3.2–3.6× slower than 4. No smaller count is within 5% of N's time, so the
current default (`intraOpNumThreads = os.availableParallelism()`) stays the fastest setting
for one call. The output bytes are identical at every thread count, so the thread count doesn't
change results. Only a 4-vCPU machine was measured; on many-core hosts the curve may flatten,
so re-run the script there. For several processes per host, see the throughput idea under
"Follow-up ideas".

**`high` mode (BL139, 2026-12-06).** `node bench/threads.js --quality high --sizes 400 --runs 3 --threads 1,2,4`
(same machine type, Node v22.23.5, onnxruntime-node 1.31.1, one run). The model is `4x_foolhardy_Remacri.onnx` with the
session options of `src/index.js`. The timed unit is **one interior tile**, a 224×224 crop (tile 192 + 16 px padding on each
side) from the top-left of the synthetic 400×300 image, not a whole image (a whole `high` image is several such tiles), so
the ms are per tile. Median of 3 runs after one warm-up:

| Threads | ms per tile | vs N | Bytes equal to N | Max abs byte diff |
| ---: | ---: | ---: | --- | ---: |
| 1 | 12445 | 3.57× | yes | 0 |
| 2 | 6363 | 1.83× | yes | 0 |
| 4 (N) | 3483 | 1.00× | — | — |

`high` scales about as `fast` did: 2 threads are 1.83× and 1 thread 3.57× slower than 4 (`fast`: 1.77–1.86× and 3.2–3.6×),
so no smaller count is close to N, and the bytes of the tile are identical at every thread count. One run, one tile size,
a 4-vCPU machine; throughput with several processes is in [P4 `high` (BL140)](#high-process-layouts-p4-bl140-2026-12-06). The event-loop probe
with other thread counts was not measured for `high` (the probe at the default count is in EL3). No change to
the thread default (D15; owner decision).

## Throughput (P4, 2026-11-11)

`node bench/throughput.js [--seconds 30] [--sizes 400,800]` compares one process using all N
threads with several processes using fewer threads each, all running at the same time:
1 × N, N/2 × 2 (when N ≥ 4) and N × 1 (processes × threads). Each process creates one CPU
session of the `fast` model (`_sessionOptions` from `src/`, only `intraOpNumThreads` changed),
does one warm-up run, waits until all processes are ready, then runs `session.run` on the same
deterministic synthetic whole-image input in a loop for the given wall time. Only `session.run`
is timed (no tensor conversion, resize or mix). `images/s` = images finished by all processes /
wall time until the last one finished (a run that started before the deadline still counts).

Machine: `Intel(R) Xeon(R) Processor @ 2.10GHz`, N = 4 (4 vCPU cloud container), Node v22.23.4,
onnxruntime-node 1.31.1. `node bench/throughput.js --seconds 30`, run twice:

| Input | Processes × threads | Run 1 images/s | vs 1 × 4 | Run 2 images/s | vs 1 × 4 | Median ms per image (run 1 / 2) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 1 × 4 | 2.35 | 1.00× | 2.34 | 1.00× | 418 / 423 |
| 400×300 | 2 × 2 | 2.46 | 1.05× | 2.57 | 1.10× | 803 / 783 |
| 400×300 | 4 × 1 | 2.55 | 1.09× | 2.69 | 1.15× | 1541 / 1497 |
| 800×600 | 1 × 4 | 0.53 | 1.00× | 0.56 | 1.00× | 1860 / 1773 |
| 800×600 | 2 × 2 | 0.58 | 1.09× | 0.57 | 1.02× | 3398 / 3418 |
| 800×600 | 4 × 1 | 0.61 | 1.15× | 0.63 | 1.12× | 6104 / 6356 |

Images finished per configuration: 71–84 at 400×300, only 16–22 at 800×600, so the 800 px rows
are rougher (one image more or less moves images/s by ~5%).

**Result:** running N single-thread processes gives about 9–15% more throughput than one
N-thread process on this 4-vCPU machine (model call only). P3's core-ms figures alone would
predict 12–25% (11–20% fewer core-ms); the measured gain is at the low end of that, but the
difference is within the run-to-run spread above (up to ~7 points), so these runs can't say how
much contention between processes costs. The price is latency: each image takes ~3.5×
longer (1.5 s instead of 0.42 s at 400×300; 6.1–6.4 s instead of 1.8 s at 800×600). PushUP's
default (one process, all cores, one call at a time) is the right choice for interactive use,
where latency matters. A batch user who wants the extra ~10% would need a way to set the
thread count, which PushUP doesn't offer; adding one is an owner decision. Only one 4-vCPU
machine was measured; re-run on the target hardware.

### `high` process layouts (P4, BL140, 2026-12-06)

`node bench/throughput.js --quality high --sizes 400 --seconds 60`, one run on the final code, Intel Xeon @ 2.10 GHz, N = 4 vCPU, Node 22.23.5,
onnxruntime-node 1.31.1, CPU. The unit is one interior 224×224 tile (192 + 2×16 px padding), not an image; `--sizes` only sets the
image it is cut from, so the work per run is the same at every size.

| procs x threads | tiles | wall s | tiles/s | vs 1 x 4 | median ms per tile |
| --- | --- | --- | --- | --- | --- |
| 1 x 4 | 15 | 62.4 | 0.24 | 1.00× | 4132 |
| 2 x 2 | 16 | 64.6 | 0.25 | 1.03× | 8013 |
| 4 x 1 | 16 | 62.9 | 0.25 | 1.06× | 15586 |

Two or four processes gave 3–6% more tiles per second than one process with four threads, a smaller gain than `fast` showed
(about 5–15%), and the latency per tile grew about 1.9× and 3.8×. A first run with the same flags (the quality still passed to the child by an environment variable) gave 0.24, 0.26 and 0.26 tiles/s. One run only, and the counts are 15–16 tiles, so a 3–8% difference
is within what one tile more or less changes; it is not a result. No recommendation (D15, thread default: owner decision).

## Memory (M1, 2026-11-12)

### Summary: settled RSS

One table for sizing a box (MB, `fast`/`high` on CPU, synthetic 4:3 images, factor 1.0, the machine described in this section). Every cell is copied from the
section named in the last column; only the `high` rows are from newer runs (BL125, BL134). "First call" = RSS after the first call; "settled" = RSS after call 30 (`fast`) or after call 10 (`high` 400×300, BL125; and the same after call 10 for `high` 800×600, BL134); "max RSS" = OS peak of the same run.

| Mode | Input | Arena | First call | Settled | Max RSS | Source |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `fast` | 400×300 | on | 199 | 369 | 369 | [M6 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `fast` | 400×300 | off | 113 | 198 | 288 | [M9 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `fast` | 600×450 | on | 346 | 606 | 656 | [M6 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `fast` | 600×450 | off | 172 | 193 | 374 | [M9 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `fast` | 800×600 | on | 561 | 934 | 1022 | [M5 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `fast` | 800×600 | off | 222 | 258 | 597 | [M7 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `high` | 400×300 | on | 890 | 1258 (call 10) | 1258 | [BL125 run 1](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14) |
| `high` | 800×600 | on | 1460 | 1524 (call 10) | 1542 | [BL134 run 1](#high-at-800600-over-repeated-calls-bl134-2026-12-05) |

Where each column comes from: `fast` first-call, settled and max RSS are the "after call 1", "call 30" and "max RSS" cells of run 1 of the named multi-call table
(M6, M5, M7 and M9 sit under the M5 heading); the `high` 400×300 row is run 1 of the BL125 table and the `high` 800×600 row is run 1 of the BL134 table (10 calls each, so "settled" is call 10, not call 30); the single-call `high` 800×600 peak of M4 (1493 MB) is in the M1 and M4 tables below. Run-to-run noise is large at 400 px (M6 and M9 show settled values from 0.20 to 0.39 GB), and
this table does not cover other image shapes or other machines.

`node bench/memory.js` runs each measurement in a **fresh process** (CPU, synthetic 4:3 image,
one `upscale()` call). `peak sampled` = `process.memoryUsage().rss` read every 10 ms during the
call; `max RSS` = `process.resourceUsage().maxRSS` (the OS peak for the whole process, the figure
to use). Same machine as above (4 vCPU Xeon @ 2.1 GHz, 16 GB, Node 22.23). MB:

| Mode | Input | Factor | RSS after `require` | RSS after call | Peak sampled | Max RSS |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `fast` | 400×300 | 1.0 | 68 | 202 | 222 | 222 |
| `fast` | 400×300 | 1.5 | 69 | 205 | 205 | 223 |
| `fast` | 800×600 | 1.0 | 68 | 564 | 564 | 564 |
| `fast` | 800×600 | 1.5 | 68 | 566 | 566 | 566 |
| `high` | 400×300 | 1.0 | 69 | 898 | 902 | 915 |
| `high` | 400×300 | 1.5 | 68 | 898 | 902 | 915 |
| `high` | 800×600 | 1.0 | 67 | 1468 | 1501 | 1501 |
| `high` | 800×600 | 1.0 (2nd run) | 67 | 1454 | 1481 | 1481 |

The two `high` 800×600 rows were added by M3 (2026-11-13), same machine, with
`node bench/memory.js --sizes 400 --factors 1 --high-sizes 800` (the call takes about 47 s;
the command also runs one cheap `fast` 400 px job).

- `fast` needs roughly 0.2 GB at 400 px and 0.57 GB at 800 px for one call; the factor (1.0 vs
  1.5) changes it by under 1%. It grows with the input pixel count (the 4× model output
  alone is 3200×2400×3 floats ≈ 92 MB at 800 px; the rest is ONNX Runtime's intermediate
  buffers and the image copies, which were not broken down).
- `high` at 400 px peaks near 0.9 GB (the 67 MB model plus tiles) and at 800 px near 1.5 GB
  (1.48–1.50 GB in two runs). So tiling does **not** keep memory flat: it still grows with the
  input size (about +0.6 GB from 400 to 800 px; `fast` grows by about +0.35 GB over the same
  range). An earlier README figure of "around 1.6 GB" for tiling was a design
  note (removed in DOC1); the measured 800 px peak is close to it. Where the growth comes from:
  see "`high` memory breakdown (M4)" below.
- Calls run one at a time inside a process, so a process needs about the peak of its largest
  call, not the sum. Several processes (see "Throughput") each need their own copy: four
  `fast` processes at 800 px need about 2.3 GB, plus headroom for the input and output buffers.

### Does `fast` mode creep over repeated calls? (M5, 2026-11-14)

`node bench/memory-creep.js` (one fresh process; `fast` on CPU; the public `upscale()` on a synthetic
800×600 image at factor 1.0; 30 sequential calls) prints the RSS after calls 1, 2, 5, 10, 20 and 30.
Same machine as above (`Intel(R) Xeon(R) Processor @ 2.10GHz`, 4 vCPU, Node v22.23.4, onnxruntime-node
1.31.1). Two runs, MB:

| Run | After call 1 | 2 | 5 | 10 | 20 | 30 | Max RSS | Call 30 vs call 5 | Median call |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 561 | 908 | 934 | 934 | 934 | 934 | 1022 | +0 MB (0.0%) | 1990 ms |
| 2 | 473 | 908 | 934 | 907 | 929 | 929 | 1039 | −5 MB (−0.6%) | 1966 ms |

**Flat after the second call: no creep.** RSS after call 30 is within 1% of RSS after call 5 in both
runs (+0.02 and −0.21 MB per call), so a long-running `fast` process does not keep growing. What the
table shows instead is a **warm-up step**: RSS after the first call is 473–561 MB (what the single-call
rows above measure), after the second call it is 908 MB in both runs, and it then stays at about
0.91–0.93 GB (max RSS 1.02–1.04 GB). So a `fast` process serving 800 px images settles at roughly
**0.93 GB resident (about 1 GB peak), not 0.57 GB**: the first-call figure understates a server that
has handled more than one call. The extra ~0.35–0.45 GB after call 2 is the ONNX Runtime memory arena
(M7 below: with the arena off the step disappears at 800 px, 222 → 231 MB instead of 473–561 → 908 MB, and at 600 px; at 400 px it shrinks but does not disappear, M9 below), at a cost in speed (about 1.65× slower per call at 800 px in M7, 1.75–1.86× for the model call alone in [Arena (P6)](#arena-p6-2026-11-13)). Only 800×600 was run here (400 and 600 px: see M6 below). How to run
(about 1 minute): `node bench/memory-creep.js [--calls 30] [--size 800]`.

**Smaller sizes (M6, 2026-11-14).** `node bench/memory-creep.js --size 400` and `--size 600`, two runs each,
same machine and settings (4:3 images, MB):

| Input | Run | After call 1 | 2 | 5 | 10 | 20 | 30 | Max RSS | Call 30 vs call 5 | Median call |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 1 | 199 | 312 | 359 | 368 | 369 | 369 | 369 | +10 MB (2.7%) | 442 ms |
| 400×300 | 2 | 200 | 313 | 360 | 383 | 386 | 386 | 386 | +26 MB (7.2%) | 415 ms |
| 600×450 | 1 | 346 | 590 | 605 | 606 | 606 | 606 | 656 | +1 MB (0.2%) | 994 ms |
| 600×450 | 2 | 395 | 540 | 604 | 605 | 605 | 605 | 655 | +1 MB (0.1%) | 1010 ms |

- **400 px:** the step after call 1 appears (about +0.11 GB at call 2, 0.20 → 0.31 GB), but it is not
  flat by the 5% rule: call 30 is 2.7% above call 5 in run 1 and 7.2% above it in run 2 (over the 5% limit). Both runs
  rise only until call 10 (run 2: 360 → 383) and are unchanged from call 20 on, so it settles at about
  0.37–0.39 GB rather than growing without bound; two runs are too few to say more.
- **600 px:** the step appears too (about +0.15–0.24 GB, 0.35–0.40 → 0.54–0.59 GB at call 2) and it is flat
  after it: call 30 is within 0.2% of call 5 in both runs; it settles at about 0.61 GB (max RSS 0.66 GB).

**More 400 px runs (M8, 2026-11-14).** `node bench/memory-creep.js --size 400 --calls 100`, three runs, same
machine and settings (MB):

| Run | After call 1 | 2 | 5 | 10 | 20 | 100 | Max RSS | Call 100 vs call 20 | Median call |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 198 | 311 | 358 | 359 | 362 | 369 | 369 | +7 MB (1.9%) | 460 ms |
| 2 | 200 | 313 | 360 | 367 | 370 | 388 | 388 | +18 MB (4.9%) | 457 ms |
| 3 | 200 | 314 | 361 | 367 | 369 | 371 | 371 | +2 MB (0.5%) | 473 ms |

By the rule (call 100 within 5% of call 20 in all three runs) the 400 px steady state is **flat**: it settles
at about 0.37–0.39 GB and no run ends above 2× the RSS of call 5. Run 2 is close to the limit (4.9%, about 0.2 MB per call between calls 20 and 100),
so a slow rise of the order of 0.1–0.2 MB per call is not ruled out by three runs; max RSS never exceeded 0.39 GB.

**Is the call-2 step the ONNX Runtime arena? (M7, 2026-11-14).** `node bench/memory-creep.js --arena off`
wraps `ort.InferenceSession.create` in the benchmark process so the CPU session also gets
`enableCpuMemArena: false` and `enableMemPattern: false` (bench-only; `src/` is unchanged). Two runs, 800×600,
30 calls, same machine, MB (the "arena on" rows are the M5 runs above):

| Arena | Run | After call 1 | 2 | 5 | 10 | 20 | 30 | Max RSS | Median call |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| on | M5 1 | 561 | 908 | 934 | 934 | 934 | 934 | 1022 | 1990 ms |
| on | M5 2 | 473 | 908 | 934 | 907 | 929 | 929 | 1039 | 1966 ms |
| off | 1 | 222 | 231 | 263 | 275 | 258 | 258 | 597 | 3243 ms |
| off | 2 | 222 | 231 | 263 | 264 | 258 | 258 | 597 | 3255 ms |

With the arena off the step after call 1 **disappears** (222 → 231 MB instead of 473–561 → 908 MB), so the
step is the arena; RSS settles at about 0.26 GB (call 30 is 1.9–2.0% below call 5 in both runs; a third check run by the reviewer was 5.8% below, so the exact figure is noisy; max RSS 0.60 GB,
against 0.93 GB and 1.02–1.04 GB with the arena on). The cost is speed: the median call goes from about 2.0 s to
about 3.2 s (about 1.65×; "Arena (P6)" measured 1.75–1.86× for the model call alone). Whether to change the session
options is an owner decision; nothing was changed.

**Arena off at 400 and 600 px (M9, 2026-11-14).** `node bench/memory-creep.js --arena off --size 400` and `--size 600`,
two runs each, same machine and settings, 30 calls (MB; the arena-on rows are the M6 runs above):

| Input | Arena | Run | After call 1 | 2 | 5 | 10 | 20 | 30 | Max RSS | Median call |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | on | M6 1 | 199 | 312 | 359 | 368 | 369 | 369 | 369 | 442 ms |
| 400×300 | on | M6 2 | 200 | 313 | 360 | 383 | 386 | 386 | 386 | 415 ms |
| 400×300 | off | 1 | 113 | 141 | 223 | 195 | 198 | 198 | 288 | 695 ms |
| 400×300 | off | 2 | 115 | 144 | 255 | 258 | 230 | 230 | 318 | 503 ms |
| 600×450 | on | M6 1 | 346 | 590 | 605 | 606 | 606 | 606 | 656 | 994 ms |
| 600×450 | on | M6 2 | 395 | 540 | 604 | 605 | 605 | 605 | 655 | 1010 ms |
| 600×450 | off | 1 | 172 | 177 | 192 | 193 | 193 | 193 | 374 | 1925 ms |
| 600×450 | off | 2 | 122 | 177 | 192 | 192 | 192 | 192 | 373 | 1957 ms |

- **400 px:** the step after call 1 shrinks but does not disappear: call 2 is 25% above call 1 in both runs (141 vs 113, 144 vs 115; arena on: +56%),
  so the "within 15%" test fails; RSS also moves around until call 5 to 10 (223 and 255 MB at call 5) and then settles at about
  0.20–0.23 GB, against 0.37–0.39 GB with the arena on. The median call is 503–695 ms against 415–442 ms (about 1.2–1.6×; the two off runs differ a lot).
- **600 px:** the step disappears: call 2 is 177 MB in both runs (call 1 is 172 in run 1, within 3%; in run 2 call 1 was 122, so the
  15% test fails there because call 1 was low, not because call 2 grew), RSS is flat from call 5 (192–193 MB, call 30 within 0.2% of call 5), against 0.61 GB
  with the arena on. The median call is 1925–1957 ms against 994–1010 ms (about 1.9×).

So the arena explains most of the memory the `fast` process keeps at 600 px (about 0.4 GB less), and the step after call 1 is smaller at 400 px,
where a smaller step still remains with the arena off. The settled value with the arena off is not stable at 400 px: the two runs above settle at 0.20 and 0.23 GB,
and two further check runs by the reviewer settled at 0.26 and 0.39 GB (the latter equal to the arena-on value), so "about 0.17 GB less at 400 px" is not a firm
figure. At 600 px a third check run ended 8.9% above call 5 (210 vs 193 MB; call 20 was 229 MB), so the "flat" reading rests on two clean runs. No default is proposed (owner decision).

**`high` over repeated calls (BL125, 2026-12-05).** `node bench/memory-creep.js --quality high --size 400 --calls 10`, two runs one after the other, 400×300, factor 1.0, `PUSHUP_DEVICE=cpu`, arena on, same 4 vCPU container as above, Node v22.23.5, MB:

| Run | After call 1 | 2 | 5 | 10 | Max RSS | Call 10 vs call 5 | Median call |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 890 | 1214 | 1221 | 1258 | 1258 | +38 MB (+3.1%) | 10645 ms |
| 2 | 890 | 1213 | 1241 | 1258 | 1258 | +17 MB (+1.4%) | 10567 ms |

RSS at call 10 is within 5% of RSS at call 5 in both runs (yes: +3.1% and +1.4%). Like `fast`, `high` steps up after the first call (890 to 1213–1214 MB at call 2) and then moves by a few tens of MB; ten calls is a short window, so this is not a proof that growth stops. `--quality high` was added to `bench/memory-creep.js` (default `fast` output unchanged); `src/` is unchanged.

### `high` at 800×600 over repeated calls (BL134, 2026-12-05)

`node bench/memory-creep.js --quality high --size 800 --calls 10`, two runs one after the other, 800×600, factor 1.0, `PUSHUP_DEVICE=cpu`, arena on, same 4 vCPU container, Node v22, MB:

| Run | After call 1 | 2 | 5 | 10 | Max RSS | Call 10 vs call 5 | Median call |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1460 | 1499 | 1503 | 1524 | 1542 | +21 MB (+1.4%) | 41616 ms |
| 2 | 1461 | 1502 | 1545 | 1546 | 1546 | +0 MB (0.0%) | 41771 ms |

The two runs agree within 2% at call 10 (1524 and 1546 MB), so the settled value is about 1.5 GB, close to the single-call figure of M4 (1493 MB). `high` at 800 px does not creep from call 5 to call 10 (within 5% in both runs); ten calls is a short window, not a proof. The median call here (41.6–41.8 s) is the same order as the 50–54 s call time that EL3 measured for `high` at 800 px ([EL3](#high-mode-el3-2026-11-15), "Call ms" column; a different harness, about 20% faster here). Run 2 settled later than run 1 (1502 MB at call 2, 1545 MB at call 5), so "flat" is a reading of calls 5 to 10 only. No owner action follows from the RSS numbers.

### `high` memory breakdown (M4, 2026-11-13)

`node bench/memory-breakdown.js` (one fresh process per size, `high` on CPU, factor 1.0; same
machine as above; MB):

| Input | RSS after `require` | RSS after session creation | Peak (sampled) | Max RSS | RSS after the call |
| --- | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 67 | 281 | 890 | 895 | 886 |
| 800×600 | 67 | 281 | 1493 | 1493 | 1493 |

"Session creation" is one call on a thin 400×12 image (inputs under 400 px are rejected), which
loads the 67 MB model and runs three small tiles. Arrays held by `src/index.js`, from the
image size (arithmetic, not measured: `infer()` is not exported, so stage boundaries inside a
call are not observable without a `src/` change):

| Input | Tiles (192 px + 16 px pad) | Largest tile | Packed input | Whole-image 4× output (uint8) | Returned image (factor 1.0) | Largest tile, float32 in / out |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 400×300 | 6 | 224×208 | 0.3 | 5.5 | 0.3 | 0.5 / 8.5 |
| 800×600 | 20 | 224×224 | 1.4 | 22.0 | 1.4 | 0.6 / 9.2 |

**Result:** the whole-image arrays grow by 18 MB from 400 to 800 px, which is **3%** of the
598 MB growth in max RSS, so they explain far less than half. The per-tile tensors are nearly
the same size at both inputs (largest tile 224×208 vs 224×224). RSS after the call equals the
peak (the process keeps what it grew to), and a second `high` call at 800 px in the same process
moved RSS from 1459 to 1521 MB (max 1510 → 1533 MB; ad-hoc check, not in the script), so
memory is retained, not freed between calls, and creeps up a little more.

**The ONNX Runtime CPU memory arena is the main cause.** `node bench/memory-breakdown.js --arena`
runs only the tile loop (ORT inference on the Remacri model, no sharp, no whole-image buffers)
with the shipped session options (`_sessionOptions`, a bench-only use of an existing export) and
again with `enableCpuMemArena: false` and `enableMemPattern: false` added, max RSS in MB:

| Input | Shipped options (arena on) | Arena and mem-pattern off |
| --- | ---: | ---: |
| 400×300 (6 tiles) | 906 | 642 |
| 800×600 (20 tiles) | 1450 | 732 |

With the arena off the 400 → 800 px growth drops from about 540–570 MB to about 60–90 MB (two
runs), and the 800 px peak from about 1.45 GB to about 0.7 GB (ORT inference alone; the full call
adds the sharp and output buffers, estimated at a few tens of MB from the arrays above). So the extra memory is blocks the
arena keeps while tiles of varying shapes run; it is not any one array. The questions this
section left open were measured afterwards: with the arena off the output bytes are equal in all
three cases and the model call is about 1.2× (`high` 400 px) to 1.8× (`fast` 800 px) slower
([Arena (P6)](#arena-p6-2026-11-13)), and `fast` mode's memory step after the first call disappears at 800 px
(about 0.26 GB instead of 0.93 GB settled at 800 px, [M7](#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14)).
`src/` is unchanged and no default is proposed here: changing the session options
is an owner decision (see the note on task M4 in `docs/TASKS_DONE.md`). Until then: budget about 1.5 GB per
`high` process at 800 px and expect it to stay allocated.

## Arena (P6, 2026-11-13)

M4 found the ONNX Runtime CPU memory arena to be the main reason `high` grows with input size. This
section measures what turning it off (`enableCpuMemArena: false` and `enableMemPattern: false`, added to
`_sessionOptions(['cpu'])`) costs in time and output. Bench-only; `src/` is unchanged and no default is
proposed here (an owner decision).

Machine: `Intel(R) Xeon(R) Processor @ 2.10GHz`, N = 4 (4 vCPU cloud container), Node v22.23.4,
onnxruntime-node 1.31.1. How to run (about 4 minutes):

```bash
node bench/arena.js                              # --runs 5 --cases fast:400,fast:800,high:400
node bench/arena.js --runs 7 --cases fast:800    # one case
```

Each case runs in a fresh child process per setting: 1 warm-up, then `--runs` timed model calls
(`fast`: one whole-image `session.run`; `high`: one pass of the 192 px tile loop, 6 tiles at 400×300).
Median ms is the model call only. Max RSS is the child's `resourceUsage().maxRSS`. Bytes are the
warm-up output after the shipped `_copyFromTensor`, compared across the two settings.

| Case | Arena | Median ms | Max RSS MB | Time vs on | Bytes equal to on | Max abs byte diff |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `fast` 400×300 | on | 481 | 331 | 1.00× | – | – |
| `fast` 400×300 | off | 699 | 286 | 1.45× | yes | 0 |
| `fast` 800×600 | on | 1892 | 1012 | 1.00× | – | – |
| `fast` 800×600 | off | 3308 | 569 | 1.75× | yes | 0 |
| `high` 400×300 (6 tiles) | on | 13567 | 1239 | 1.00× | – | – |
| `high` 400×300 (6 tiles) | off | 16505 | 729 | 1.22× | yes | 0 |

A first run of the `fast` cases gave 493 / 525 ms at 400×300 (1.07×) and 1829 / 3402 ms at 800×600
(1.86×), with max RSS 357 / 431 MB and 990 / 569 MB, so the 400 px time ratio varies a lot between runs
(1.07× to 1.45×); the 800 px ratio (1.75× to 1.86×) and the memory figures are stable.

Reading: the output is **lossless** (every byte equal in all three cases) but turning the arena off is
**costly** in time: the model call is about 1.2× (`high`) to 1.8× (`fast` at 800 px) slower, while
peak memory falls by about 40% (`fast` 800 px: ~1.0 GB to ~0.57 GB; `high` 400 px: ~1.24 GB to ~0.73 GB).
At 400×300 `fast` the memory was not lower in one of two runs (431 vs 357 MB), so there is no
reliable saving there. The option is not free; whether the memory is worth the time is the owner's
decision (see the note on task M4 in `docs/TASKS_DONE.md`).

## Event loop (EL1, 2026-11-15)

`node bench/eventloop.js [--sizes 400,800] [--calls 3] [--threads default]` runs a timer probe
(`setInterval`, 2 ms) on the main thread while one call runs, and reports the number of ticks, the
longest gap between ticks and the time spent in gaps above 10 ms ("blocked"). The start and the end of
the call count as ticks, so a call during which no timer ever fired shows one gap as long as the call.
It does this for the public `upscale()` (factor 1.5) and for a bare ONNX Runtime `session.run` on a
float32 `1×3×H×W` input of the same size (fresh session, `fast` model, CPU, warm-up call first).
Control: an idle 300 ms sleep gives 142 ticks and a longest gap of 3 ms in both runs, so the probe works.
The probe also runs on the main thread, so it shows how long the main thread cannot serve timers, not
CPU use.

Machine: `Intel(R) Xeon(R) Processor @ 2.10GHz`, 4 vCPU cloud container, Node v22.23.4,
onnxruntime-node 1.31.1. The numbers are for this machine and will differ elsewhere. Two runs
(`node bench/eventloop.js --calls 3 --threads 1,default`); each cell is the median of 3 calls; ticks are
listed per call (run 1 / run 2). Blocked time equalled the longest gap in every row.

| Case | Input | Threads | Call ms (run 1 / 2) | Ticks per call, run 1 | Ticks per call, run 2 | Longest gap ms (run 1 / 2) |
| --- | --- | --- | ---: | --- | --- | ---: |
| `upscale()` | 400×300 | default (4) | 394 / 413 | 7, 8, 6 | 7, 7, 7 | 379 / 395 |
| `session.run` | 400×300 | 1 | 1123 / 1163 | 0, 0, 0 | 0, 0, 0 | 1123 / 1163 |
| `session.run` | 400×300 | default (4) | 351 / 290 | 0, 0, 0 | 0, 0, 0 | 351 / 290 |
| `upscale()` | 800×600 | default (4) | 1814 / 1719 | 18, 18, 19 | 17, 16, 17 | 1772 / 1682 |
| `session.run` | 800×600 | 1 | 4873 / 4562 | 0, 0, 0 | 0, 0, 0 | 4873 / 4562 |
| `session.run` | 800×600 | default (4) | 1414 / 1422 | 0, 0, 0 | 0, 0, 0 | 1414 / 1422 |

- **`session.run` alone:** the loop is blocked for the whole call, at 400 and 800 px and also with one
  thread. No timer fired in any of the 24 calls, although `run()` returns its promise at once
  (in an ad-hoc check, not part of the script: about 0.1 ms).
- **`upscale()`:** the loop is blocked for almost the whole call: the longest gap is 96–98% of the
  call time (379–395 ms of 394–413 ms at 400×300; 1682–1772 ms of 1719–1814 ms at 800×600). The few ticks
  that do fire (6–8 and 16–19, i.e. about 12–38 ms) come at the end, probably from the resize and mix steps, which
  yield to the event loop (inferred, not traced).
- **Where it comes from:** the bare `session.run` already blocks the loop, so the block is inside the
  ONNX Runtime binding (onnxruntime-node 1.31.1 here), not in PushUP's JavaScript. This was not traced
  further (for example into how the binding schedules the run).
- **What it means:** timers and I/O in the same process are delayed for about the length of each call, so
  a server that calls `upscale()` is unresponsive for 0.4 s (400 px) to 1.8 s (800 px) per call on this
  machine, in `fast` mode. `high` mode on CPU blocks it too: for more than 99.9% of the call, with a longest gap of
  3.4–3.8 s at 400 px and 4.2–4.6 s at 800 px ([EL3](#high-mode-el3-2026-11-15)). A GPU was not measured. `CLAUDE.md` says the model
  runs off the main thread (the README said so too until DOC16); for the event loop this is not what
  was measured. No change to code or
  defaults is proposed here; running inference in a `worker_threads` worker would be an owner decision
  (see task DOC16 in `docs/TASKS_DONE.md`).

### `high` mode (EL3, 2026-11-15)

`node bench/eventloop.js --quality high --sizes 400 --calls 1` (the same probe and machine as above; `high` is the
Remacri model, 192 px tiles with 16 px context). `tile.run` is a bare `session.run` of the `high` model on one tile
input, `1×3×224×224` (192 + 2·16): what one of the many runs of a `high` call feeds. A 400×300 image is covered by
6 tiles (3×2); the context padding is cut at the image edges, so those tiles are smaller than 224 px and
`tile.run` is an upper bound for one of them. One `upscale()` call makes 6 such runs. Two runs, one call per row (the idle control gave 141
and 143 ticks, longest gap 2 ms):

| Case | Input | Call ms (run 1 / 2) | Ticks (run 1 / 2) | Longest gap ms (run 1 / 2) | Blocked ms (run 1 / 2) |
| --- | --- | ---: | ---: | ---: | ---: |
| `upscale()`, `high` | 400×300 | 12136 / 11504 | 8 / 9 | 3812 / 3438 | 12127 / 11497 |
| `tile.run` | one 224×224 tile | 4059 / 3897 | 0 / 0 | 4059 / 3897 | 4059 / 3897 |

- **`high` mode blocks the loop too:** for 99.9% of the call (the time in gaps above 10 ms is 12127 of 12136 ms and
  11497 of 11504 ms). Only 8–9 ticks fired in about 11–12 s (the probe does not say where in the call), so timers ran
  at most a handful of times during the call.
- **Longest gap:** 3.4–3.8 s, of the same size as one bare tile run (3.9–4.1 s), so the loop is blocked for about one
  tile run at a time. The bare tile run blocks it for its whole length (0 ticks), as the bare `session.run` of `fast` does.
- **800 px input (BL121, 2026-12-04):** `PUSHUP_DEVICE=cpu node bench/eventloop.js --sizes 800 --quality high --calls 2`, run twice (same machine, 4 vCPU, default threads; the idle control gave 141 and 139 ticks, longest gap 3 and 5 ms). Two calls per row, so two rows per case and run (call 1, call 2):

  | Case | Input | Call ms (run 1: call 1 / 2; run 2: call 1 / 2) | Ticks | Longest gap ms | Blocked ms |
  | --- | --- | ---: | ---: | ---: | ---: |
  | `upscale()`, `high` | 800 px | 53506 / 51750; 49981 / 51172 | 29 / 28; 28 / 28 | 4625 / 4341; 4227 / 4210 | 53486 / 51731; 49964 / 51154 |
  | `tile.run` | one 224×224 tile | 4377 / 4214; 4142 / 3859 | 0 / 0; 0 / 0 | 4377 / 4214; 4142 / 3859 | 4377 / 4214; 4142 / 3859 |

  The call blocks the loop for more than 99.9% of its time (99.96–99.97% in all four calls, with 28–29 ticks in 50–54 s), and the longest gap was 4.2–4.6 s at 800 px against 3.4–3.8 s at 400 px (above); in each of the four calls the longest gap was 85–351 ms longer than the bare tile run measured in the same run (3.9–4.4 s). Two runs, one machine.
- **Thread counts with the probe (BL142, 2026-12-06):** `node bench/eventloop.js --quality high --sizes 400 --calls 1 --threads 1,2,4` (same machine, 4 vCPU, one run; the idle control gave 141 ticks, longest gap 3 ms). `--threads` applies to the bare `tile.run` rows only; the `upscale()` row always uses the default thread count (4), so it is the same case as the table above.

  | Case | Threads | Call ms | Ticks | Longest gap ms | Blocked ms |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | `upscale()`, `high` (400×300) | default (4) | 12335 | 9 | 3776 | 12326 |
  | `tile.run` (224×224) | 1 | 15601 | 0 | 15601 | 15601 |
  | `tile.run` (224×224) | 2 | 7860 | 0 | 7860 | 7860 |
  | `tile.run` (224×224) | 4 | 4370 | 0 | 4370 | 4370 |

  The bare tile run blocked the loop for its whole length at every thread count (0 ticks, blocked time equal to the call time), so the longest gap is the run time itself (blocked share 100% at every count; 99.93% for the `upscale()` row, 12326 of 12335 ms): it grew from 4.4 s at 4 threads to 7.9 s at 2 and 15.6 s at 1 (3.57× and 1.80×, close to the P3 latency ratios). One run; the 1-thread tile took 15.6 s here against 12.4 s per tile in P3 (a different harness and a different crop), so compare the ratios, not the absolute times.
- **Not measured:** a GPU, and `upscale()` (the whole call) with a thread count other than the default under the event-loop probe (`bench/eventloop.js --threads` does not change it). Thread counts were measured for `fast`: latency and throughput in [P3](#threads-p3-2026-11-11) and P4, and the probe at one thread for `session.run` in EL1; for `high`, latency per tile (P3, BL139), throughput per tile for process layouts ([P4 `high`](#high-process-layouts-p4-bl140-2026-12-06), BL140) and the probe on a bare tile run at 1, 2 and 4 threads (above, BL142). No recommendation to change code or
  defaults (owner decision, row 9 of `docs/OWNER_DECISIONS.md`).

## Worker (EL2, 2026-11-15)

`node bench/worker.js [--sizes 400,800] [--calls 5]` compares `upscale()` on the main thread ("direct") with
`upscale()` inside a `worker_threads` Worker ("worker"; the worker requires `src/index.js`, the input is sent as a
transferred `ArrayBuffer` and the output comes back as one). `fast`, CPU, factor 1.5, synthetic 4:3 image, **one fresh
process per row** (so the first call is cold and RSS is not shared with another row). The main thread runs the EL1
timer probe (2 ms `setInterval`) during every call. First = the first call (for the worker: worker start, loading
`src/`, session creation, first call); median = the median of the next 5 calls, as the main thread sees them (for the
worker: from before `postMessage` to the arrival of the output, including copying the output into a transferable
buffer; the input copy is made before the timer starts); ticks and longest gap are medians over those 5 calls; RSS =
RSS of the whole process after the last call (main thread and worker share the process). The output bytes (sha256 of
the first call) were equal in all four row pairs.

Machine: `Intel(R) Xeon(R) Processor @ 2.10GHz`, 4 vCPU cloud container, Node v22.23.4, onnxruntime-node 1.31.1. The
numbers are for this machine and will differ elsewhere. Two runs (`node bench/worker.js --calls 5`), run 1 / run 2:

| Mode | Input | First call ms | Median call ms | Ticks per call (median) | Longest gap ms (median) | RSS MB | Max RSS MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| direct | 400×300 | 460 / 512 | 408 / 418 | 7 / 5 | 393 / 399 | 346 / 368 | 346 / 368 |
| worker | 400×300 | 533 / 528 | 403 / 413 | 190 / 195 | 6 / 6 | 398 / 367 | 398 / 367 |
| direct | 800×600 | 1809 / 1889 | 1735 / 1706 | 17 / 18 | 1686 / 1667 | 953 / 953 | 1038 / 1039 |
| worker | 800×600 | 2031 / 2078 | 1766 / 1754 | 824 / 826 | 7 / 7 | 994 / 996 | 1082 / 1084 |

- **Latency per call:** at 400×300 the worker is not measurably slower (−6 and −4 ms against direct, inside the
  run-to-run spread); at 800×600 it is 31 and 48 ms slower (about 2–3%).
- **Cold start:** the first call costs more with the worker (it has to start, load `src/` and create its session):
  +73 and +16 ms at 400×300 and +222 and +189 ms at 800×600 in this table (worker minus direct, run 1 and run 2). This is noisy: a later check run on the same machine
  gave +106 ms (400×300) and +72 ms (800×600), so read it as "tens of ms up to about 200 ms" (the largest difference in this table is 222 ms). The worker's first call also includes loading `src/` inside the worker, which the direct row does before its timer starts, so the difference is not a pure worker-start cost.
- **Memory:** RSS after the last call is 41–43 MB higher with the worker at 800×600 (both runs of this table; max RSS
  44 and 45 MB higher; a later check run gave +42 MB). At 400×300 the differences were +52 and −1 MB in this table and
  +44 MB in the check run, so up to about 45 MB cannot be ruled out there either.
- **Main loop:** with the worker the main thread's loop stays free: 190–195 ticks and a longest gap of 6 ms at 400×300,
  824–826 ticks and 7 ms at 800×600, against 5–7 ticks with a longest gap of about 0.4 s and 17–18 ticks with about
  1.7 s for the direct calls. This is the same effect EL1 found (see "Event loop (EL1, 2026-11-15)").
- **`high` mode (BL120, 2026-12-04):** `node bench/worker.js --sizes 400 --calls 1 --quality high`, run twice (4 vCPU, `PUSHUP_DEVICE=cpu`, one fresh process per row, factor 1.5, one call after the first; the tick and gap columns are from that one call). The cold first call includes loading the 67 MB model in both modes.

  | Run | Mode | First (ms) | Median (ms) | Ticks | Longest gap (ms) | RSS (MB) | Max RSS (MB) | Bytes equal |
  | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
  | 1 | direct | 15243 | 11476 | 8 | 3502 | 1211 | 1211 | yes |
  | 1 | worker | 13792 | 12716 | 6089 | 8 | 1219 | 1237 | yes |
  | 2 | direct | 13605 | 11339 | 9 | 3376 | 1211 | 1211 | yes |
  | 2 | worker | 14227 | 12443 | 5938 | 10 | 1217 | 1227 | yes |

  In both runs the worker kept the main-thread probe free during a `high` call (5938–6089 ticks and a longest gap of 8–10 ms, against 8–9 ticks and 3.4–3.5 s for the direct call) and the output bytes of the first call were equal to the direct call's. The worker's median call was 1.1–1.2 s longer than the direct one in both runs (the first call differed by -1.5 s and +0.6 s, so no sign there). Two runs, one machine. No recommendation to move inference to a worker (row 9 of `docs/OWNER_DECISIONS.md`).
- **`high` mode at 800 px (BL132, 2026-12-05):** `PUSHUP_DEVICE=cpu node bench/worker.js --quality high --sizes 800 --calls 1`, run twice (4 vCPU Xeon, Node 22.23.5, one fresh process per row, factor 1.5; one call after the first, so the tick and gap columns are from that one call; the cold first call includes loading the 67 MB model).

  | Run | Mode | First (ms) | Median (ms) | Ticks | Longest gap (ms) | RSS (MB) | Max RSS (MB) | Bytes equal |
  | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
  | 1 | direct | 45888 | 44565 | 26 | 3584 | 1515 | 1521 | yes |
  | 1 | worker | 48288 | 46523 | 22263 | 7 | 1525 | 1540 | yes |
  | 2 | direct | 46143 | 45389 | 26 | 3635 | 1515 | 1521 | yes |
  | 2 | worker | 44856 | 42547 | 20390 | 9 | 1530 | 1541 | yes |

  In both runs the worker kept the main-thread probe free during an 800 px `high` call (20390–22263 ticks and a longest gap of 7–9 ms, against 26 ticks and 3.6 s for the direct call) and the output bytes of the first call were equal to the direct call's. The worker's median call was 1958 ms longer than direct in run 1 and 2843 ms shorter in run 2, so there is no consistent change in call time (the first call differed by +2400 and -1286 ms); RSS was 10–15 MB higher in the worker. Two runs, one machine. No recommendation to move inference to a worker (row 9 of `docs/OWNER_DECISIONS.md`).
- **Several workers (BL133, 2026-12-05):** `PUSHUP_DEVICE=cpu node bench/worker.js --sizes 400 --calls 8 --workers N` with N = 1 and 2, two runs each (4 vCPU Xeon, Node 22.23.5, `fast`, 400×300, factor 1.5, one fresh process per row). With `--workers`, the "direct" row has one lane (`upscale()` on the main thread) and the "worker" row has N lanes, one worker each, every worker with its own session and all CPU threads. Each lane first makes one cold call on the same input (all lanes at once: "first"); then the 8 calls are shared out, a lane taking the next call as soon as it is free, so N calls run at once. Calls/s = 8 / batch seconds with one wall-clock timer around the 8 calls; median = latency per call; ticks and longest gap are from one probe over the whole batch; RSS is the process after the batch; max RSS is the OS peak. `src/` still queues calls inside one process, so one worker is serial by design.

  | N | Run | Mode | First (ms) | Median call (ms) | Calls/s | Ticks | Longest gap (ms) | RSS (MB) | Max RSS (MB) | Bytes equal |
  | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
  | 1 | 1 | direct | 436 | 376 | 2.658 | 49 | 402 | 349 | 349 | yes |
  | 1 | 1 | worker | 510 | 378 | 2.483 | 1522 | 7 | 382 | 382 | yes |
  | 1 | 2 | direct | 453 | 385 | 2.442 | 51 | 501 | 365 | 365 | yes |
  | 1 | 2 | worker | 593 | 390 | 2.516 | 1510 | 9 | 388 | 388 | yes |
  | 2 | 1 | direct | 419 | 392 | 2.608 | 51 | 415 | 359 | 359 | yes |
  | 2 | 1 | worker | 1085 | 1004 | 1.983 | 1859 | 10 | 650 | 698 | yes |
  | 2 | 2 | direct | 479 | 404 | 2.500 | 50 | 462 | 376 | 376 | yes |
  | 2 | 2 | worker | 1175 | 969 | 2.058 | 1772 | 16 | 634 | 682 | yes |

  Two workers gave 1.98 and 2.06 calls/s against 2.48 and 2.52 for one worker (and 2.4–2.7 for the direct rows), with a median call latency of 969–1004 ms against 378–390 ms, and a process RSS of 634–650 MB (peak 682–698 MB) against 382–388 MB. On this 4 vCPU machine two workers did not raise throughput: each call took about 2.5 times as long, the 8 calls took longer in total, and memory rose by about 250 MB. The output bytes of the first (cold) call of every lane were equal to each other and to the direct first call in every run (the 8 batch outputs were not hashed). Two runs per case, one machine; the direct rows of the two groups were separate processes and differ by up to 0.2 calls/s. No recommendation (row 9 of `docs/OWNER_DECISIONS.md`).

- **Three and four workers (BL135, 2026-12-05):** the same command with N = 1, 2, 3 and 4, two runs each, all eight in one session on the same 4 vCPU machine (`nproc` = 4; Node 22, `fast`, 400×300, factor 1.5, `--calls 8`, `PUSHUP_DEVICE=cpu`, one fresh process per row). The N = 1 and 2 rows are a re-run, in the same session as N = 3 and 4, so all four are comparable; the BL133 table above is the earlier run.

  | N | Run | Mode | First (ms) | Median call (ms) | Calls/s | Ticks | Longest gap (ms) | RSS (MB) | Max RSS (MB) | Bytes equal |
  | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
  | 1 | 1 | direct | 435 | 354 | 2.804 | 48 | 364 | 346 | 365 | yes |
  | 1 | 1 | worker | 469 | 374 | 2.635 | 1429 | 7 | 379 | 379 | yes |
  | 2 | 1 | direct | 412 | 366 | 2.760 | 50 | 390 | 366 | 366 | yes |
  | 2 | 1 | worker | 957 | 911 | 2.234 | 1665 | 10 | 644 | 663 | yes |
  | 3 | 1 | direct | 405 | 353 | 2.767 | 50 | 416 | 376 | 376 | yes |
  | 3 | 1 | worker | 1588 | 1499 | 2.017 | 1799 | 12 | 909 | 964 | yes |
  | 4 | 1 | direct | 463 | 370 | 2.728 | 55 | 376 | 345 | 369 | yes |
  | 4 | 1 | worker | 2441 | 2117 | 1.858 | 1900 | 14 | 1175 | 1175 | yes |
  | 1 | 2 | direct | 413 | 375 | 2.585 | 42 | 438 | 352 | 362 | yes |
  | 1 | 2 | worker | 480 | 386 | 2.587 | 1454 | 8 | 391 | 391 | yes |
  | 2 | 2 | direct | 415 | 363 | 2.673 | 51 | 426 | 360 | 360 | yes |
  | 2 | 2 | worker | 1050 | 929 | 2.263 | 1613 | 10 | 621 | 678 | yes |
  | 3 | 2 | direct | 448 | 360 | 2.768 | 50 | 373 | 364 | 364 | yes |
  | 3 | 2 | worker | 1662 | 1467 | 2.049 | 1763 | 13 | 900 | 955 | yes |
  | 4 | 2 | direct | 453 | 353 | 2.828 | 46 | 357 | 367 | 367 | yes |
  | 4 | 2 | worker | 2406 | 2233 | 1.798 | 1974 | 9 | 1196 | 1196 | yes |

  Worker rows, calls/s: 2.635 and 2.587 (1 worker), 2.234 and 2.263 (2), 2.017 and 2.049 (3), 1.858 and 1.798 (4), against 2.59–2.83 for the direct rows. Throughput fell with every added worker: three workers did not beat one, and four were about 30% below one worker. Median call latency grew faster than N (374–386 ms, 911–929, 1467–1499, 2117–2233 ms: about 2.4, 3.9 and 5.7 times the one-worker latency at N = 2, 3, 4), which is consistent with one call already using the 4 cores and extra workers adding contention (CPU use and thread counts were not measured). Memory rose by about 0.26 GB per extra worker (RSS 379–391 MB at N = 1, 621–644 at 2, 900–909 at 3, 1175–1196 at 4; peak 1175–1196 MB at N = 4). The longest event-loop gap stayed 7–14 ms with workers. Output bytes of the first (cold) call of every lane were equal to the direct first call in all eight runs (the batch outputs were not hashed). Two runs per case, one machine, `fast` at 400 px only. No recommendation (row 9 of `docs/OWNER_DECISIONS.md`).
- **Large queue (BL137, 2026-12-06):** `node bench/queue.js --calls N --size 800` (4 vCPU, Node 22, `fast`, CPU, 800×600, factor 1.0, one fresh process per row). One warm-up call, then N calls started at once, each with its own input array (made before the baseline RSS is read); each result is dropped as it settles, so the script holds no outputs. Results in start order: yes in every run.

  | Calls | RSS after warm-up (MB) | RSS all started (MB) | RSS after all settled (MB) | max RSS (MB) | median call (ms) | total (s) |
  | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
  | 50 (run 1) | 621 | 600 | 1068 | 1205 | 1454 | 72.7 |
  | 50 (run 2) | 620 | 600 | 1067 | 1204 | 1449 | 72.7 |
  | 200 | 826 | 1011 | 1368 | 1620 | 1448 | 290.6 |

  Waiting calls added no memory that RSS can show at 50 calls (-20 MB in both runs) and 185 MB at 200 calls (0.93 MB per call, less than the 1.37 MB input), so the figure is not a clean per-call cost: the baseline differs between rows (621 and 826 MB, the 200-call run had made 150 more input arrays first) and the process RSS also moves with the ONNX Runtime arena. The peak was 1.2 GB at 50 calls and 1.6 GB at 200 calls; RSS grew by 0.45 GB (50 calls) and 0.54 GB (200 calls) between the warm-up and the end, which is the same kind of step after the first calls as in M5 (the arena), but this run did not separate it from the queue. The per-call time did not grow with queue length (1.45 s at both lengths). One run of the 200-call row and two of the 50-call row; this is the measurement only (row 9 of `docs/OWNER_DECISIONS.md`).
- **Large queue with `high` (BL141, 2026-12-06):** `node bench/queue.js --quality high --calls 10 --size 400` (4 vCPU Xeon, Node 22, CPU, 400×300, factor 1.0, one fresh process, one run). Same method as the BL137 row: one warm-up call, then 10 calls started at once, each with its own input, results dropped as they settle.

  | | MB |
  | --- | --- |
  | RSS after warm-up | 889 |
  | RSS all calls started | 889 (added 0 MB; the 10 inputs are 0.34 MB each, 3.4 MB in all) |
  | RSS after all settled | 1263 |
  | max RSS | 1263 |

  Median call 12.9 s, total 128.4 s; the results arrived in start order. The waiting inputs added nothing RSS can show (3.4 MB in all is below its resolution here, as at 50 calls with `fast`), and the median call took 12.9 s (no separate single-call run was made), so a queue of ten waited about two minutes. RSS grew by 0.37 GB between the warm-up and the end, the same kind of step after the first calls as for `fast` (the arena), not separated from the queue here. Measurement only (row 9 of `docs/OWNER_DECISIONS.md`).
- **Separate process (BL138, 2026-12-06):** `PUSHUP_DEVICE=cpu node bench/worker.js --isolation process --sizes 400,800 --calls 5`, twice (4 vCPU Xeon, Node 22.23.5, `fast`, factor 1.5, one fresh process per row). The second row, "process", runs `upscale()` in a `child_process.fork` of the script with an IPC channel and `serialization: 'advanced'`; the input and the output travel by IPC (structured clone, one copy each way), nothing goes through a temp file. The RSS column is the main process only; the child's own RSS was not read.

  | Size | Run | Row | first ms | median ms | probe ticks (median) | longest gap ms | main RSS MB | bytes equal |
  | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
  | 400×300 | 1 | direct | 473 | 356 | 6 | 342 | 349 | |
  | 400×300 | 1 | process | 470 | 404 | 190 | 5 | 58 | yes |
  | 400×300 | 2 | direct | 454 | 370 | 7 | 352 | 342 | |
  | 400×300 | 2 | process | 498 | 394 | 187 | 6 | 58 | yes |
  | 800×600 | 1 | direct | 1567 | 1557 | 17 | 1520 | 945 | |
  | 800×600 | 1 | process | 1743 | 1521 | 723 | 5 | 65 | yes |
  | 800×600 | 2 | direct | 1675 | 1571 | 17 | 1533 | 944 | |
  | 800×600 | 2 | process | 1745 | 1574 | 751 | 7 | 70 | yes |

  A separate process kept the main-thread probe free (longest gap 5–7 ms against 342–1533 ms direct) and the output bytes of the first call were equal to the direct ones in all four runs. The median call was 24 and 48 ms longer at 400 px and 36 ms shorter and 3 ms longer at 800 px (two runs each; a separate 2-call check at 400 px gave 16 ms shorter, so no consistent change in call time), the first call was 3 ms shorter to 176 ms longer, and the main process held 58–70 MB instead of 342–945 MB because the model session lives in the child. Only `fast` was measured, two runs per size, one machine; `high` in a process, the child's own memory and startup time, and a process pool were not measured. No recommendation (row 9 of `docs/OWNER_DECISIONS.md`).
- **What was not measured:** a GPU, more than four workers, a worker pool, and `high` or a pool of separate processes.
  A worker would not remove the one-call-at-a-time rule inside one worker. No change to code or
  defaults is proposed here: whether to move inference to a worker is an owner decision (row 9 of
  `docs/OWNER_DECISIONS.md`).

## Bench-run test timeouts (BL3)

Each `test/bench-run-*.test.js` runs a `bench/` script as a child process with a timeout. Measured 2026-11-19, 4 vCPU,
`PUSHUP_DEVICE=cpu`, `node --test <file>` three times, longest of the three per case (the case time includes
starting the child and the asserts). Headroom = timeout / longest time. Every case has at least 5x, so no timeout was
changed; the opt-in `high` case of `bench/arena.js` (50.6 s, own 120 s timeout, skipped unless `PUSHUP_SLOW_TESTS=1`), the opt-in `bench/memory-breakdown.js` case (15.2–15.8 s, own 90 s timeout, same variable) and the opt-in `bench/colors.js` case (23.7–25.2 s, own 150 s timeout, same variable) are exempt.

| Test file | Case | Child timeout | Longest of 3 runs | Headroom |
| --- | --- | --- | --- | --- |
| `bench-run-arena-eventloop-worker` | `arena.js` (`fast:400`) | 30 s | 2.30 s | 13x |
| `bench-run-arena-eventloop-worker` | `eventloop.js` | 30 s | 1.95 s | 15x |
| `bench-run-arena-eventloop-worker` | `worker.js` | 30 s | 2.03 s | 15x |
| `bench-run-chroma-real` | `chroma-real.js` (two generated images, BL58) | 60 s | 0.81 s | 74x |
| `bench-run-clean` | `clean.js` (one generated image, BL73) | 60 s | 0.80 s | 75x |
| `bench-run-edges-real` | `edges-real.js` | 60 s | 1.52 s | 39x |
| `bench-run-memory` | `memory.js` | 30 s | 1.12 s | 27x |
| `bench-run-memory` | `memory-creep.js` | 30 s | 2.54 s | 11x |
| `bench-run-greyscale-real` | `greyscale-real.js` (two generated images, BL72) | 60 s | 1.40 s | 43x |
| `bench-run-neutral-real` | `neutral-real.js` (two generated images, BL46) | 60 s | 0.75 s | 80x |
| `bench-run-white` | `white.js` (two generated images, BL74) | 60 s | 1.21 s | 50x |
| `bench-run-white-black` | `white.js --backdrop black` (two generated images, BL105) | 60 s | 1.2 s | 50x |
| `bench-run-white-quality` | `white.js --quality high` (one generated 400 px image, `high` on CPU, BL106) | 180 s | 17.9 s | 10x |
| `bench-run-white-snap` | `white-snap.js` (two generated images, BL104) | 60 s | 1.8 s | 33x |
| `bench-run-thin-real` | `thin-real.js` (one generated image, BL78) | 120 s | 3.2 s | 37x |
| `bench-run-seams` | `seams.js` (bad flags, missing folder; the real run is not in the suite, BL71) | 60 s | 0.40 s | 150x |
| `bench-run-pad` | `pad.js` (two-image run) | 300 s | 6.34 s | 47x |
| `bench-run-pad` | `pad.js --limit 1` | 300 s | 5.55 s | 54x |
| `bench-run-profile-threads` | `profile.js` | 30 s | 1.37 s | 21x |
| `bench-run-profile-threads` | `threads.js` | 30 s | 3.65 s | 8x |
| `bench-run-sr` | `bench.js --methods lanczos,sr-full` (BL12) | 60 s | 2.59 s | 23x |
| `bench-run-throughput-cold` | `throughput.js` | 30 s | 2.12 s | 14x |
| `bench-run-throughput-cold` | `cold.js` | 30 s | 0.94 s | 31x |

`test/bench-run-timeouts.test.js` is a guard rail, not a contract: it fails if a numeric child timeout in those files is
below 20 s, so an edit cannot lower one by accident. (`bench-run-pad` once timed out at 60 s on a loaded CI runner, so a
runner can be much slower than this table; the 5x rule is a minimum, not a promise.)

## Test suite time (BL6)

Where the time of `npm test` goes (refreshed by BL117). Measured 2026-12-03 with `node scripts/test-times.js`, 4 vCPU, no `PUSHUP_DEVICE` / `PUSHUP_QUALITY` set (see below): each of the 148 files runs alone in its own `node --test` process, one at a time, one run per file (the first measurement, BL6, was made by hand on 2026-11-19 with 458 tests and 172 s). A file's time includes starting Node and loading the model session. The shares are of the sum of the files, 434.6 s; `npm test` (all files together, 745 tests, 8 skipped) took about 265 s the same day on the same machine, so running the files together was slower than one by one here (each model call already uses all cores, so files running at the same time slow each other down), not faster. The rows for `multiprocess-high.test.js` (BL161, 21.3 s), `multiprocess-stride.test.js` (BL162, 2.6 s), `multiprocess-idle.test.js` (BL163, 3.0 s), `multiprocess-queue.test.js` (BL165, 0.9 s), `multiprocess-session.test.js` (BL168, 1.6 s), `multiprocess-modes.test.js` (BL166, 9.4 s), `multiprocess-gpu.test.js` (BL167, 1.2 s), `multiprocess-close-queue.test.js` (F-20261214-0055, 5.1 s) and `multiprocess-toggle.test.js` (BL170, 1.0 s) and `multiprocess-modelpath.test.js` (BL171, 1.0 s) and `multiprocess-large.test.js` (BL172, 19.5 s) and `multiprocess-close-twice.test.js` (BL173, 1.8 s) and `multiprocess-arrtypes.test.js` (BL174, 1.2 s) and `bench-multiprocess-doc.test.js` (BL175, 0.1 s) and `config-edge.test.js` (BL177, 1.0 s) were added on 2026-12-13 to 2026-12-15 from one `node --test` run of each file alone on the same kind of machine, not from `scripts/test-times.js`; the sentences below about the five slowest files were written before it and still describe the older total.

| Test file | Seconds | Share |
| --- | ---: | ---: |
| `input-high.test.js` | 36.0 | 8.3% |
| `determinism-high.test.js` | 24.6 | 5.7% |
| `bench-run-grey-step.test.js` | 24.5 | 5.6% |
| `multiprocess-high.test.js` | 21.3 | 4.9% |
| `multiprocess-large.test.js` | 19.5 | 4.5% |
| `device.test.js` | 15.2 | 3.5% |
| `bench-run-white-quality.test.js` | 13.8 | 3.2% |
| `upscale.test.js` | 13.5 | 3.1% |
| `bench-run-pad.test.js` | 13.2 | 3.0% |
| `bench-run-white-snap.test.js` | 11.8 | 2.7% |
| `aspect.test.js` | 11.7 | 2.7% |
| `multiprocess-modes.test.js` | 9.4 | 2.2% |
| `length-high.test.js` | 9.3 | 2.1% |
| `bench-run-thin-real.test.js` | 8.6 | 2.0% |
| `device-fallback.test.js` | 7.3 | 1.7% |
| `queue-high.test.js` | 7.0 | 1.6% |
| `bench-run-arena-eventloop-worker.test.js` | 6.4 | 1.5% |
| `bench-run-neutral-real.test.js` | 5.8 | 1.3% |
| `unhandled-high.test.js` | 5.7 | 1.3% |
| `multiprocess-crash.test.js` | 5.7 | 1.3% |
| `convert.test.js` | 5.3 | 1.2% |
| `bench-run-profile-threads.test.js` | 5.2 | 1.2% |
| `install-path.test.js` | 5.1 | 1.2% |
| `multiprocess-close-queue.test.js` | 5.1 | 1.2% |
| `bench-json.test.js` | 5.0 | 1.2% |
| `package.test.js` | 4.9 | 1.1% |
| `determinism.test.js` | 4.5 | 1.0% |
| `bench-run-chroma-real.test.js` | 4.5 | 1.0% |
| `extremes.test.js` | 4.2 | 1.0% |
| `multiprocess-batch.test.js` | 4.1 | 0.9% |
| `bench-run-memory.test.js` | 3.8 | 0.9% |
| `exit-high.test.js` | 3.7 | 0.9% |
| `pack-run.test.js` | 3.6 | 0.8% |
| `bench-run-throughput-cold.test.js` | 3.3 | 0.8% |
| `queue.test.js` | 3.2 | 0.7% |
| `input.test.js` | 3.2 | 0.7% |
| `colors-real-args.test.js` | 3.2 | 0.7% |
| `output-ownership.test.js` | 3.1 | 0.7% |
| `quiet-high.test.js` | 3.0 | 0.7% |
| `bench-args.test.js` | 3.0 | 0.7% |
| `bench-run-greyscale-real.test.js` | 3.0 | 0.7% |
| `multiprocess-idle.test.js` | 3.0 | 0.7% |
| `size-rule-high.test.js` | 2.8 | 0.6% |
| `aspect-high.test.js` | 2.8 | 0.6% |
| `edges-border.test.js` | 2.7 | 0.6% |
| `multiprocess-stride.test.js` | 2.6 | 0.6% |
| `input-reuse.test.js` | 2.5 | 0.6% |
| `tiling.test.js` | 2.4 | 0.6% |
| `bench-run-jpeg.test.js` | 2.4 | 0.6% |
| `padding-high.test.js` | 2.3 | 0.5% |
| `batch-reject-high.test.js` | 2.3 | 0.5% |
| `arr-types-high.test.js` | 2.3 | 0.5% |
| `ownership-high.test.js` | 2.2 | 0.5% |
| `threads-profile-args.test.js` | 2.1 | 0.5% |
| `bench-run-neutral.test.js` | 2.1 | 0.5% |
| `bench-run-sr.test.js` | 1.8 | 0.4% |
| `extremes-high.test.js` | 1.8 | 0.4% |
| `multiprocess-close-twice.test.js` | 1.8 | 0.4% |
| `bench-run-edges-real.test.js` | 1.7 | 0.4% |
| `multiprocess-session.test.js` | 1.6 | 0.4% |
| `multiprocess.test.js` | 1.5 | 0.3% |
| `flags.test.js` | 1.4 | 0.3% |
| `mix.test.js` | 1.3 | 0.3% |
| `multiprocess-gpu.test.js` | 1.2 | 0.3% |
| `multiprocess-arrtypes.test.js` | 1.2 | 0.3% |
| `bench-run-clean.test.js` | 1.1 | 0.3% |
| `bench-run-white.test.js` | 1.1 | 0.3% |
| `contract-numbers.test.js` | 1.0 | 0.2% |
| `bench-run-white-black.test.js` | 1.0 | 0.2% |
| `multiprocess-toggle.test.js` | 1.0 | 0.2% |
| `multiprocess-modelpath.test.js` | 1.0 | 0.2% |
| `config-edge.test.js` | 1.0 | 0.2% |
| `arena-cold-args.test.js` | 0.9 | 0.2% |
| `throughput-stop.test.js` | 0.9 | 0.2% |
| `throughput-breakdown-args.test.js` | 0.9 | 0.2% |
| `multiprocess-queue.test.js` | 0.9 | 0.2% |
| `bench-exports.test.js` | 0.8 | 0.2% |
| `gate.test.js` | 0.8 | 0.2% |
| `pad-args.test.js` | 0.8 | 0.2% |
| `batch-reject.test.js` | 0.8 | 0.2% |
| `bench-method-validate.test.js` | 0.7 | 0.2% |
| `memory-args.test.js` | 0.7 | 0.2% |
| `edges-args.test.js` | 0.6 | 0.1% |
| `branches.test.js` | 0.6 | 0.1% |
| `readme.test.js` | 0.6 | 0.1% |
| `bench-trailing-dir.test.js` | 0.6 | 0.1% |
| `bench-run-banding.test.js` | 0.5 | 0.1% |
| `edges-real.test.js` | 0.5 | 0.1% |
| `length.test.js` | 0.5 | 0.1% |
| `config-file.test.js` | 0.5 | 0.1% |
| `eventloop-args.test.js` | 0.4 | 0.1% |
| `bench-run-seams.test.js` | 0.4 | 0.1% |
| `ort-loglevel.test.js` | 0.4 | 0.1% |
| `model-input.test.js` | 0.4 | 0.1% |
| `unhandled.test.js` | 0.4 | 0.1% |
| `quiet.test.js` | 0.3 | 0.1% |
| `mixed-queue.test.js` | 0.3 | 0.1% |
| `degrade.test.js` | 0.3 | 0.1% |
| `exit.test.js` | 0.3 | 0.1% |
| `arr-types.test.js` | 0.3 | 0.1% |
| `python-syntax.test.js` | 0.3 | 0.1% |
| `worker-args.test.js` | 0.3 | 0.1% |
| `esm.test.js` | 0.3 | 0.1% |
| `memory-creep-args.test.js` | 0.3 | 0.1% |
| `queue-args.test.js` | 0.3 | 0.1% |
| `session-retry.test.js` | 0.3 | 0.1% |
| `env-per-call.test.js` | 0.2 | 0.0% |
| `readme-usage-examples.test.js` | 0.2 | 0.0% |
| `models.test.js` | 0.2 | 0.0% |
| `readme-errors.test.js` | 0.2 | 0.0% |
| `test-times-args.test.js` | 0.2 | 0.0% |
| `bench-multiprocess-doc.test.js` | 0.1 | 0.0% |
| `readme-model-source.test.js` | 0.1 | 0.0% |
| `white-delta.test.js` | 0.1 | 0.0% |
| `readme-how-it-works.test.js` | 0.1 | 0.0% |
| `owner-decisions-numbers.test.js` | 0.1 | 0.0% |
| `workflows.test.js` | 0.1 | 0.0% |
| `readme-gpu.test.js` | 0.1 | 0.0% |
| `profile-sync.test.js` | 0.1 | 0.0% |
| `doc-links.test.js` | 0.1 | 0.0% |
| `suite-time.test.js` | 0.1 | 0.0% |
| `slow-workflow.test.js` | 0.1 | 0.0% |
| `readme-links.test.js` | 0.1 | 0.0% |
| `readme-memory.test.js` | 0.1 | 0.0% |
| `doc-tables.test.js` | 0.1 | 0.0% |
| `tasks-format.test.js` | 0.1 | 0.0% |
| `readme-env.test.js` | 0.1 | 0.0% |
| `owner-decisions.test.js` | 0.1 | 0.0% |
| `task-refs.test.js` | 0.1 | 0.0% |
| `readme-model-choice.test.js` | 0.1 | 0.0% |
| `readme-timings.test.js` | 0.1 | 0.0% |
| `bench-run-timeouts.test.js` | 0.1 | 0.0% |
| `readme-limits.test.js` | 0.1 | 0.0% |
| `contract-tests.test.js` | 0.1 | 0.0% |
| `readme-texture.test.js` | 0.1 | 0.0% |
| `readme-colors.test.js` | 0.1 | 0.0% |
| `doc-reachable.test.js` | 0.1 | 0.0% |
| `readme-edges.test.js` | 0.1 | 0.0% |
| `decision-refs.test.js` | 0.1 | 0.0% |
| `readme-dev-commands.test.js` | 0.1 | 0.0% |
| `bench-run-doc-tables.test.js` | 0.1 | 0.0% |
| `readme-bench.test.js` | 0.1 | 0.0% |
| `readme-benchmark-tables.test.js` | 0.1 | 0.0% |
| `owner-brief.test.js` | 0.1 | 0.0% |
| `readme-jpeg.test.js` | 0.1 | 0.0% |
| `readme-eventloop.test.js` | 0.1 | 0.0% |
| `lockfile.test.js` | 0.1 | 0.0% |
| `fetch-testset.test.js` | 0.1 | 0.0% |
| `bench-run-colors.test.js` | 0.1 | 0.0% |
| `ci-os.test.js` | 0.1 | 0.0% |
| `bench-sizes-doc.test.js` | 0.1 | 0.0% |
| `node-versions.test.js` | 0.1 | 0.0% |
| `bench-method.test.js` | 0.1 | 0.0% |
| `linux-quiet.test.js` | 0.1 | 0.0% |
| `white-direction.test.js` | 0.1 | 0.0% |
| `session-spinning.test.js` | 0.1 | 0.0% |
| **Total** | **434.6** | |

`input-high.test.js` (BL143, 36.0 s), `determinism-high.test.js` (BL144, 24.6 s) and `size-rule-high.test.js` (BL145, 2.8 s) and `padding-high.test.js` (BL146, 2.3 s) and `aspect-high.test.js` (BL147, 2.8 s) and `batch-reject-high.test.js` (BL148, 2.3 s) and `ownership-high.test.js` (BL149, 2.2 s) and `extremes-high.test.js` (BL150, 1.8 s) and `arr-types-high.test.js` (BL151, 2.3 s) and `tiny-factor-high.test.js` (BL152, 4.2 s) and `length-high.test.js` (BL153, 9.3 s) and `exit-high.test.js` (BL154, 3.7 s) and `queue-high.test.js` (BL155, 7.0 s) and `unhandled-high.test.js` (BL156, 5.7 s) and `quiet-high.test.js` (BL157, 3.0 s) were added on 2026-12-06, 2026-12-07, 2026-12-08 and 2026-12-09 and timed alone with `node --test`, not with `scripts/test-times.js`; the rest of the table is the 2026-12-03 measurement. Without them, the five slowest files take 80.2 s of 249.9 s (32%); the other 117 files take the rest, most of them under 2 s. Why each of the five is slow (read from the files):

- `bench-run-grey-step.test.js` (24.5 s): starts `bench/grey-step.js` as a child process many times; the bad-flag cases exit before the model loads, but seven runs on two generated images (`--dir` alone, `--size 800`, `--quality fast`, `--region`, `--region --changed`, `--changed`, `--t 3`) each load the model in a fresh process and upscale both images.
- `device.test.js` (15.2 s): `_run` appears at 9 call sites on a 400×300 image; two of them (bad `PUSHUP_QUALITY` / `PUSHUP_DEVICE` values) reject before any inference, the others each run a full model pass, and a lazy `fastRef()` helper adds one `fast` reference pass on first use; the `high` case loads Remacri (67 MB).
- `bench-run-white-quality.test.js` (13.8 s): one child process of `bench/white.js --quality high`, which loads Remacri and runs it on CPU (the file's own comment: about 10 s).
- `upscale.test.js` (13.5 s): many real `upscale` calls on generated images in one process (the model session is loaded once): for example the row-padding test calls it 9 times (3 widths: one reference and two padded variants each), the concurrent-calls test runs two at once; the bad-size and bad-argument cases reject before the model runs.
- `bench-run-pad.test.js` (13.2 s): starts `bench/pad.js` twice as a child process (`--limit 2`, `--limit 1`); each loads the model and scores the padded and unpadded variants.

**Can the slowest files be made faster without weakening a test? No (BL118, measured 2026-12-04).** Every model call in the four touchable files among the five slowest (`device.test.js` stubs the ONNX session on purpose and is off limits) has an input or a flag of its own that an assertion depends on, so none can be computed once and reused:

- `bench-run-grey-step.test.js`: the seven child runs differ by flag. The `--quality fast` run exists to assert that its stdout equals the default run's, and `--changed` asserts that its output starts with the plain run's and `--region --changed` that its output starts with the `--region` output; dropping or merging a run removes the assertion.
- `bench-run-white-quality.test.js`: one `high` run, the only one in the file.
- `bench-run-pad.test.js`: `--limit 2` and `--limit 1` run on copies of the same two images in two folders and assert different headers (2 of 2, 1 of 1).
- `upscale.test.js`: the model session is already created once per process; almost every call has its own size, padding or factor (two pairs feed the model the same input, `400×300` at factors 2.5 and 3 and `800×600` at the default factor and 0.5, but they assert different resize paths, so they stay). The one repeat, the reference output per width in the padding test, is already computed once per width.

Running tests inside a file at the same time would not help either: `npm test` already keeps the 4 vCPUs busy (user time 852 s against 220.6 s wall, a factor of 3.9), so scheduling inside a file cannot help; the parallel run used more CPU time than the sequential one (852 s against 575 s), so some of it is contention, but the sequential run was only 3.6% faster, so removing that contention would not give a large gain either. One run each on the same machine, 755 tests, 747 pass, 8 skipped in both: `npm test` 220.6 s; `node --test --test-concurrency=1 test/*.test.js` 212.7 s (3.6% lower, user time 575 s; a single run each, so within noise and not a gain to build on). No test file was changed and `npm test` is unchanged.

**Does `--test-concurrency` change the wall time? (BL119, measured 2026-12-04, 4 vCPU).** `node --test --test-concurrency=N test/*.test.js`, three runs for each N, run one after the other with nothing else running, in the order N = 1, 2, 4, default, repeated three times; `PUSHUP_DEVICE` and `PUSHUP_QUALITY` not set. The default is Node's own (`availableParallelism() - 1`, which is 3 on this machine). All 12 runs print `# tests 755`, `# pass 747`, `# fail 0`, `# skipped 8` (755 is the count on `main` at the time); no file failed under any N.

| `--test-concurrency` | Run 1 (s) | Run 2 (s) | Run 3 (s) | Median (s) | Spread (max - min, s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 213.6 | 214.9 | 212.1 | 213.6 | 2.9 |
| 2 | 209.5 | 209.2 | 211.1 | 209.5 | 1.9 |
| 4 | 225.4 | 224.0 | 229.7 | 225.4 | 5.6 |
| default (3) | 219.8 | 219.1 | 220.4 | 219.8 | 1.2 |

The best N (2, median 209.5 s) is 10.3 s (4.7%) below the default (median 219.8 s); the two ranges do not overlap, so the difference is larger than the spread of the repeated runs here. N = 4 is the slowest (225.4 s). N = 1 and N = 2 differ by 4.0 s, with ranges that do not overlap either. One machine and one day: a CI runner or another core count may differ. No change to `package.json` is proposed here; that is the owner's decision.

(Written when `PUSHUP_DEVICE` existed; since OD6, D32, the variable is gone.) Do not pin `"device": "cpu"` in a config file for the whole suite when you time it: `device.test.js` "a GPU that fails while running falls back to CPU and retries" fails with it set, because that test stubs a GPU attempt.

`test/suite-time.test.js` checks that this table lists every `test/*.test.js` file (and no other name), sorted slowest first, with shares that add up to about 100%. It does not check the seconds: a new test file must be added here, and the numbers are a record of one measurement, not a limit.

### Opt-in slow tests (BL20)

What `PUSHUP_SLOW_TESTS=1` costs. Measured 2026-11-20 (the `bench-run-memory.test.js` row again on 2026-11-22, BL33, two runs), 4 vCPU, `PUSHUP_DEVICE` / `PUSHUP_QUALITY` unset, each file run alone (`node --test test/<file>`), one run per figure otherwise. The default suite is the table above; this does not change it.

| Test file | Default (s) | With `PUSHUP_SLOW_TESTS=1` (s) | Opt-in case | Added (s) |
| --- | ---: | ---: | --- | ---: |
| `bench-run-arena-eventloop-worker.test.js` | 6.2 (3 pass, 1 skipped) | 58.3 (4 pass) | `arena.js` `high:400` | 52.1 |
| `bench-run-colors.test.js` | 0.1 (1 skipped) | 17.2 (1 pass) | `colors.js` | 17.1 |
| `bench-run-memory.test.js` | 3.7 (2 pass, 2 skipped) | 70.5 (4 pass) | `memory-breakdown.js` and `memory-breakdown.js --arena` (BL33) | 66.8 |
| `bench-run-doc-tables.test.js` | 0.1 (2 skipped) | 32.7 (4 pass) | `banding.js` (27.2 s, own 150 s cap) and `neutral.js` (5.5 s, own 60 s cap), BL45, measured 2026-11-24 | 32.6 |
| Sum | 10.1 | 178.7 | | 168.6 |

The `bench-run-doc-tables.test.js` row (BL45) was measured on 2026-11-24, one run; the sums include it, the paragraph figures below do not. Alone, all 9 tests of the first three files pass with the flag (0 skipped). The `bench-run-memory.test.js` row was measured again on 2026-11-22 (BL33, two runs: 70.2 s and 70.8 s, so 70.5 s) after the `--arena` case was added; the `--arena` run alone takes 47.2 s; the other rows are from 2026-11-20. The figures in the rest of this paragraph (123 s together, 92.4 s sum, 483 tests, 245 s whole suite) are from 2026-11-20, before BL33, and are not re-measured. In a plain parallel flagged run (`PUSHUP_SLOW_TESTS=1 node --test test/*.test.js`, 2026-11-22, 517 tests, 350 s) the `--arena` case took 188 s of its 240 s cap (about 4x its solo time), so it passed there, but with less margin than under `npm run test:slow`. Run together in one `node --test` command with the flag the three files took 123 s (earlier the same day, 8 pass), more than the 92.4 s sum, because they share the CPU. **In the whole suite they do not:** `PUSHUP_SLOW_TESTS=1 npm test` took 245 s (default `npm test` 158 s the same day) and reported 483 tests, 482 pass, 1 fail, 0 skipped, in two runs out of two. The failing case is `arena.js --runs 1 --cases high:400 prints arena on and off, with identical output bytes`: the child process is killed at the case's own 120 s cap (`status` is `null`, the assertion `null !== 0`), because the other test files use the CPU at the same time (58 s alone). The cap was not changed (BL21, below).

**Fix (BL21).** Measured on the same machine: with a throwaway 600 s cap the parallel flagged run passes and the `high:400` case takes 236.7 s inside it (whole run 285 s); with `--test-concurrency=1` the case takes 51.6 s and the whole run 229 s, so running the files one at a time is also faster overall (the default `npm test` is unchanged). `npm run test:slow` (`PUSHUP_SLOW_TESTS=1 node --test --test-concurrency=1 test/*.test.js`, Linux/macOS shell syntax) was run three times in a row, 483 tests, 483 pass, 0 fail, 0 skipped each time:

| Run | Whole run (s) | `high:400` case (s) |
| --- | ---: | ---: |
| 1 | 228.3 | 52.2 |
| 2 | 237.7 | 53.4 |
| 3 | 233.8 | 53.6 |

The case keeps its 120 s cap (about 2.2x the slowest of these runs) and all its assertions.

**Refresh (BL123, 2026-12-05).** `npm run test:slow` (`PUSHUP_SLOW_TESTS=1 node --test --test-concurrency=1 test/*.test.js`) on `main` at `1c4f471`, 4 vCPU, `PUSHUP_DEVICE` / `PUSHUP_QUALITY` unset, `bench/out/set` and `bench/out/sub20` freshly fetched with `bench/fetch_testset.sh`, one run: 763 tests, 763 pass, 0 fail, 0 skipped, whole run 378.9 s (the default suite skips 8 tests, all 8 ran). No group was left out. The earlier runs above (483 tests) predate the current suite size.

## multiProcess (OD6b, 2026-12-11)

`node bench/multiprocess.js --size WxH --seconds N` (each row in a fresh process; `multiProcess` false/true from a temp config file; `fast`, CPU, factor 1.5, 4 concurrent callers; 4 vCPU Xeon @ 2.1 GHz, Node 22). "single call" = median of 3-5 calls alone; "under load" = median latency with 4 callers always waiting (with `false` that includes queueing); RSS = peak of the whole process (workers are threads).

| Input | multiProcess | single call ms | calls/s | median ms under load | peak RSS MB |
| --- | --- | ---: | ---: | ---: | ---: |
| 400x300 | false | 392 | 2.73 | 1459 | 410 |
| 400x300 | true | 1305 | 2.79 | 1407 | 1362 |
| 800x600 | false | 1908 | 0.62 | 6216 | 1109 |
| 800x600 | true | 5505 | 0.68 | 5665 | 3841 |

One run each; the 400 px row is +2% calls/s (+4% in a 10 s trial), 800 px +10% on 26 vs 31 calls, within the noise of a call or two. A single call takes 3.3x / 2.9x longer, about 1 GB more peak RSS per worker at 800 px. Default stays off (D33).

### `high` at 400 px (BL160, 2026-12-12)

Command: `node bench/multiprocess.js --quality high --size 400x300 --seconds 60 --single 3`. Machine: 4 vCPU Intel Xeon @ 2.30 GHz (`availableParallelism` 4, so 4 concurrent callers), 15 GB RAM, Node 22.23.5, CPU, factor 1.5, one run each.

| Input | multiProcess | single call ms | calls | calls/s | median ms under load | peak RSS MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 400x300 | false | 11031 | 9 | 0.09 | 43237 | 1270 |
| 400x300 | true | 41265 | 8 | 0.09 | 42244 | 4767 |

`high` is about 28x slower than `fast` (11 s against 0.39 s per call), so 60 s of load gives only 8-9 calls per row: the calls/s figures are equal within the noise of one call, and no throughput gain is shown (the `fast` rows above show +2%). A single call takes 3.7x longer with `multiProcess: true`. Peak RSS is 3.8x higher: about 1.2 GB per extra worker at 400 px, 4.8 GB for 4 workers. That is well inside this sandbox's 15 GB (no kill, exit code 0), but on the owner's 8 GB server 4 `high` workers at 800 px (README: about 1.5 GB per worker, 6 GB for four before the operating system) may not fit; that was not measured. Not measured: 800 px `high`, other worker counts.

### `high` at 800 px with 2 workers (BL164, 2026-12-13)

Command: `node bench/multiprocess.js --quality high --size 800x600 --seconds 120 --callers 2 --single 2`. Machine: 4 vCPU Intel Xeon @ 2.10 GHz (`availableParallelism` 4, so up to 4 workers can exist, but only 2 callers run at once), 15 GB RAM, Node 22.23.5, CPU, factor 1.5, one run each, exit code 0.

| Input | multiProcess | single call ms | calls | calls/s | median ms under load | peak RSS MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 800x600 | false | 54920 | 4 | 0.02 | 108296 | 1556 |
| 800x600 | true | 190170 | 2 | 0.01 | 194522 | 3082 |

120 s gives only a few calls (4 and 2), so calls/s is too coarse to compare (0.02 against 0.01 is a difference of two calls; with `multiProcess: true` the two callers each finished one call after about 195 s, so the window ended before a second round). A single call takes 3.5x longer with `multiProcess: true` (55 s to 190 s). Peak RSS doubles: 1.6 GB with `false`, 3.1 GB with `true` for 2 workers, about 1.5 GB per `high` worker at 800 px, which matches the README figure. That fits this sandbox's 15 GB (nothing killed); on an 8 GB server 2 workers (3.1 GB) fit, 4 workers would need about 6 GB plus the operating system, which was not measured. Not measured: more than 2 workers at 800 px.


### Idle close and restart (BL176, 2026-12-14)

`src/pool.js` closes its workers 1 s (`IDLE_MS`) after the last call, so a caller that sends an image every few seconds starts a worker (and loads the model session in it) for each call. `node bench/multiprocess-restart.js` (5 starts, each in a fresh process; `fast`, CPU, 400x300, factor 1.5, `multiProcess: true`; 4 vCPU Xeon @ 2.1 GHz, Node 22) times the first call after the pool starts ("cold"), a second call made at once ("warm"), and a call made after the pool had closed itself again ("restart"; the script waits until `pool._workers()` is empty):

| call | median ms |
| --- | ---: |
| cold (first call, pool just started) | 1315 |
| warm (second call, worker alive) | 1326 |
| restart (after the idle close) | 1386 |

A worker start costs about 60 ms in `fast` (restart minus warm, about 5%); the first call in a fresh process is no slower than a warm one within the noise here (the model is 2.5 MB). `high` loads a 67 MB model per worker and was not measured. Run-to-run spread of a single call is about +/-100 ms, so the 60 ms is an estimate, not a precise figure (other runs gave 23 to 72 ms for restart minus warm and a cold call from 11 ms faster to 122 ms slower than warm, so the sign of cold minus warm is noise); the README therefore says "under about 0.1 s".

## Bench scripts and `multiProcess` (BL175)

Bench scripts call `_run(arr, stride, factor, opts)` from `src/index.js`. `_run` reads the config file like `upscale`, so with `multiProcess: true` a call **without** `opts.modelPath` runs on the pool workers (timings and peak RSS are then not comparable with the tables above; the output bytes are equal, `test/multiprocess*.test.js`). A call **with** `opts.modelPath` never uses workers (`src/index.js`, `useWorkers` stays false; pinned by `test/multiprocess-modelpath.test.js`).

Which config a script sees matters as much. Every script that calls `bench/settings.js` `set(...)` (to pick `quality` and `device`) points `PUSHUP_CONFIG` at its own temporary file that holds only the keys it set, so it never reads the caller's `multiProcess` and runs on the default engine. Checked 2026-12-14: with `{"multiProcess": true}` in the working directory's `pushup.config.json`, `_run` spawned a worker before `settings.set` and none after it. Only a script that never calls `set` reads the caller's file. Written from `grep -rln "_run(" bench/`; `test/bench-multiprocess-doc.test.js` fails when a script that calls `_run(` is missing from the lists below.

**Uses workers when the caller's config says `multiProcess: true`:**

- `bench/bench.js`: mixed. It never calls `settings.set`. The methods `sr-full`, `sr-<n>` and the `@mix` / `#tile` variants call `_run` without `modelPath` and use workers; the `sr:<path>` methods pass `modelPath` (`bench/method.js`) and do not; `lanczos` calls no model.

**Does not use workers (the script's own temporary config has no `multiProcess`):**

- `bench/colors.js` (`upscale` and `_run` without `modelPath`; both on the default engine)
- `bench/edges-real.js`
- `bench/memory-breakdown.js` (also creates its own onnxruntime session for the breakdown)
- `bench/neutral-real.js` (mixed: `upscale` on one path, `_run` with `lanczosMix` only on the other; both on the default engine)
- `bench/pad.js`
- `bench/saas/upscale_file.js`
- `bench/thin-real.js`

**Does not use workers (passes `modelPath`):**

- `bench/seams.js`
- `bench/saas/upscale_model.js` (no `settings.set`; `modelPath` alone keeps it off the workers)

This documents today's behaviour. `bench/multiprocess.js` is the script that measures the setting itself (its children write their own config with `multiProcess` true or false).
