# Decisions

Lightweight log of choices and their rationale, so they survive across sessions. Append new
entries at the bottom. Keep each to a few lines: context → decision → why.

---

## D1 — Weak-denoise model at strength 0 (superseded by D6)
- **Decision:** ship `realesr-general-wdn-x4v3.onnx` (denoise strength 0), not stock
  `realesr-general-x4v3`.
- **Why:** stock x4v3 erased small detail — shirt buttons disappeared, fabric looked
  painted. The weak-denoise variant preserves detail; benchmarks (PSNR/SSIM/GMSD) confirm it
  beats both plain Lanczos and stock x4v3 at 400/600/800 px.

## D2 — Build the ONNX model without PyTorch at runtime
- **Decision:** produce the shipped ONNX from official files via `tools/make_dynamic.py` +
  `tools/blend_denoise.py`, reading `.pth` with a restricted unpickler (`tools/pth_weights.py`).
- **Why:** Hugging Face has no ONNX export of the weak-denoise weights. The restricted
  unpickler only rebuilds tensors and refuses to run any other code in the `.pth` file. At
  runtime only the ONNX file is loaded — no Python, no GPU.

## D3 — Always feed the model the full-size input
- **Decision:** never pre-shrink the input before inference.
- **Why:** feeding a shrunken input to save time made results worse in every tested case.

## D4 — 4× in one pass, then Lanczos down
- **Decision:** upscale the whole image 4× in a single pass, then `sharp` Lanczos-resizes to
  the target; optionally mix in a share of plain Lanczos (`DEFAULT_LANCZOS_MIX`).
- **Why:** a single pass avoids tile seams; Lanczos down from 4× hits any target ≤1000 px.

## D5 — In-memory RGB + stride API, not file paths
- **Decision:** `upscale(arr, stride, factor)` takes/returns raw 8-bit RGB buffers with a
  stride, async, one call at a time.
- **Why:** library embeds in a pipeline without touching disk; each call already saturates
  all cores, so serialising calls avoids oversubscription.

## D6 — Default model: 4xLSDIRCompactC3 (+20% Lanczos mix)
- **Decision:** replace realesr-general-wdn-x4v3 with the community compact model
  4xLSDIRCompactC3 (CC BY 4.0), converted by `tools/build_compact_onnx.py`.
- **Why:** on the same 20 e-commerce photos it scored better on PSNR, SSIM and GMSD at
  400/600/800 px and ran ~1.75x faster (half the layers). Sharper pleats; buttons kept.

## D7 — Large ESRGAN community models are optional, not default (superseded by D9)
- **Context:** Remacri / NMKD-Siax / 4x-UltraSharp keep the most fabric texture, but cost
  16 s (400 px) to ~60 s (800 px) on a 4-core CPU and need tiling to fit in memory.
- **Status:** resolved by D9 (owner: CPU always, GPU when present; Remacri is `high` mode).
- **Licenses:** project is non-commercial; CC BY-NC-SA models are allowed with attribution.
## D8 — No post-sharpening
- **Decision:** don't sharpen the output (T4).
- **Why:** an unsharp mask lowered PSNR/SSIM at every strength on the 20-image subset and
  added no fabric texture, only edge contrast and halos. Missing texture is lost
  information; only a stronger model (e.g. Remacri, T6) restores it.
- **Evidence** (`bench/out/sub20`, `fast` mode, PSNR / SSIM / GMSD; lower GMSD is better):

  | Setting | 400 px | 800 px |
  |---|---|---|
  | no sharpen | 31.51 / 0.894 / 0.108 | 36.28 / 0.954 / 0.049 |
  | sigma 0.5 | 30.75 / 0.887 / 0.107 | 34.88 / 0.953 / 0.050 |
  | sigma 1.0 | 28.97 / 0.873 / 0.110 | 31.43 / 0.940 / 0.071 |
  | sigma 1.5 | 28.21 / 0.868 / 0.116 | 30.16 / 0.932 / 0.084 |


## D9 — CPU always, GPU when present; quality follows the device
- **Owner rule (2026-11-09):** every path must run on CPU only; use a GPU when there is one.
- **Decision:** `auto` picks Remacri (`high`) when a GPU provider loads, else 4xLSDIRCompactC3
  (`fast`) on CPU. Env overrides `PUSHUP_QUALITY` / `PUSHUP_DEVICE`; signature unchanged.
- **Why:** Remacri has the best texture but is ~30x slower on CPU (16-60 s); on a GPU it
  should be ~1-2 s (unmeasured). Fallback on GPU load or run failure keeps CPU-only machines
  working. Env vars (not a parameter) because the `upscale` signature is fixed.

## D10 — SaaS comparison only from vendors' published samples
- **Owner rule (2026-11-09):** no spending, and nothing that needs the owner to act (no trial
  accounts or API keys). "If you can't do it, it's not an option."
- **Decision:** compare against vendors' own before/after marketing images, aligned onto our
  output (`bench/saas/compare_published.py`); images downloaded at run time, never committed.
- **Limits:** one hand-picked sample per page, no ground truth, vendors may add extra steps
  (Claid removed the background and relit). Evidence is visual, not a score.

## D11 — Follow-up tasks are decided by the working session, not the owner
- **Owner rule (2026-11-09):** e.g. T1b — decide from the data, don't ask.
- **Decision:** tasks that wait on a measurement carry an explicit decision rule; the session
  that produces the measurement applies it, records the decision here, and unblocks or
  closes the follow-up itself.

## D12 — Per-task PRs merged by review, not a single `dev` branch
- **Context:** another session (2026-11-09 09:14) pushed a `dev` branch proposing that runs
  push to `dev` and only the owner merges one rolling PR into `main`. Later the same day the
  owner asked for autonomous merging after reviewer + adversary alignment (3b), which is
  what `main` runs.
- **Decision:** keep per-task PRs + 3b. From `dev`, keep the compatible ideas: several tasks
  per run, per-task blockers don't end the run, refill the backlog when empty, a quality
  gate on default changes, precise stop times, and the CUDA-skip install flag. Its
  self-building benchmark set duplicates `bench/fetch_testset.sh`. `dev` holds no code newer
  than `main` (verified file by file), so it is deleted after this merges.
- **Behaviour change to note:** runs now use their whole window (until the hard stop)
  instead of aiming for ~3 hours, and refill the backlog themselves within tight limits
  (playbook section 5): one BACKLOG PR at a time, no new models, dependencies, default
  changes or edits to CLAUDE.md / playbook / `.claude/`.

## D13 — Publish tarball via `files` whitelist; Node >=20.9 (2026-11-08, I3)
- **Decision:** keep the `files` whitelist (`src`, `models/*.onnx`, and since T6 `models/LICENSES.md`) instead of a `.npmignore`;
  add `prepublishOnly: npm test`; raise `engines.node` from `>=18.14` to `>=20.9`.
- **Why:** a whitelist can't leak `bench/`, `tools/`, or fixtures by accident, and
  `test/package.test.js` asserts the contents. `sharp@0.35` requires Node >=20.9, so the old
  `engines` claim was wrong. Publishing itself is left to a human.

## D14 — Texture gap: no swap-in model closes it; UltraSharpV2-Lite is a `high` candidate (2026-11-09, T7)

Tried five ONNX models (published exports, CPU) on the Claid sample and `sub20` at 400 px,
plus the SD x4 upscaler (diffusion) on a crop. None reproduces Claid's suede grain; the
diffusion model takes 65 s and 9 GB for a 128 px crop. UltraSharpV2-Lite beats Remacri on GMSD and PSNR at 1.7x the speed. The
default model is not changed (owner rule); the switch is task T8, blocked on the owner.
Numbers: `docs/TEXTURE.md`.

## D15 — Keep one process using all cores; no thread/process setting without the owner (2026-11-11, P3/P4)

- **Context:** sessions use `intraOpNumThreads = os.availableParallelism()` and run one call at a
  time. `docs/PERF.md` listed thread tuning as an open idea.
- **Evidence** (4 vCPU Xeon, `fast` model, model call only):
  - [Threads](PERF.md#threads-p3-2026-11-11) (P3): one call is ~1.8× slower with 2 threads and
    ~3.2–3.6× slower with 1 thread than with 4; output bytes are identical at every thread count.
  - [Throughput](PERF.md#throughput-p4-2026-11-11) (P4): four 1-thread processes run at the same
    time finish ~9–15% more model calls per second than one 4-thread process, but each image takes
    ~3.5× longer.
- **Decision:** keep the default (all cores, one call at a time): it gives the lowest latency per
  call, which is what an interactive upscale needs. Don't add a thread-count or multi-process
  setting: that is a new option (public behaviour), so it needs an owner-written task.
- **Would reopen it:** an owner-requested batch mode (where ~10% more throughput beats latency),
  or measurements on a many-core host showing that fewer threads per call lose little speed.

## D16 — A quiet library: the ONNX Runtime log level is 'error' unless the application chose one (2026-11-15, F-2026-11-15-0733)

- **Problem:** `test/quiet.test.js` (EX3) failed in CI. On the GitHub runner onnxruntime printed a
  `device_discovery.cc` warning to stderr at the first call, even with `PUSHUP_DEVICE=cpu`. It did not show in the
  sandbox. The line comes from the ORT environment, which `onnxruntime-node` creates once at first use with
  `env.logLevel` (default `warning`); it is not a session setting.
- **Decision:** `src/index.js` sets `ort.env.logLevel = 'error'` when it still has its default `'warning'`, before any
  session exists. A level the application chose (`verbose`, `fatal`, ...) is not touched. Errors stay visible, for
  example the CUDA load error that README "Quality modes and GPU" documents for `auto` on Linux without CUDA.
- **Cost:** ORT warnings about real problems (for example nodes not assigned to the preferred execution provider)
  are no longer printed. An application that wants them sets `ort.env.logLevel = 'warning'` itself after requiring
  PushUP, before the first call. `env` is shared by every user of `onnxruntime-common` in the process, which is why
  an explicit level is never overridden.
- **Edge cases:** (a) the check is `env.logLevel === 'warning'`, so the default cannot be told apart from an
  application that set `'warning'` itself before requiring PushUP: that application also gets `error`. It can set
  `'warning'` again after requiring PushUP, before the first call. (b) `env` is a separate copy in each
  `worker_threads` worker: the fix runs in a worker that requires PushUP too, and a level set on the main thread does
  not carry over to workers.
- **Evidence:** `test/ort-loglevel.test.js`; with `verbose` the same start-up code prints its device discovery lines
  (so the level really controls it). CI on the runner is the check for the warning itself.
- **Would reopen it:** a report that a warning hidden by this was needed, or an owner wish for a PushUP-specific
  setting (new option, owner decision).

## D17 — CI also runs the tests on Windows and macOS; the macOS job is pinned to `PUSHUP_DEVICE=cpu` (2026-11-28, BL77)

- **Context:** CI ran on Ubuntu only, while the README names Windows (DirectML) and macOS arm64 (CoreML). BL77 added a
  `test-os` job (`windows-latest`, `macos-latest`, Node 22, `npm ci`, `npm test`).
- **Findings (first runs):** (a) Windows checks files out with CRLF, and nine tests that read repo files expect LF; the job
  runs `git config --global core.autocrlf false` before checkout, and `test/python-syntax.test.js` now splits the Python
  message on `\r` as well (Windows Python prints it). (b) On macOS arm64 with the default `PUSHUP_DEVICE=auto`, two
  tests failed: "tiled inference places every tile correctly (byte-identical to whole-frame)" and "output colours stay
  close to input (no shift)". With `PUSHUP_DEVICE=cpu` both pass. In `auto` the default call tries CoreML with the
  `high` model (Remacri) first, these tests most likely then run a different model, on a different device, from the CPU `fast`
  path they were written for (inferred from `resolveEngine`, not observed in the log). Not measured further: the runner has no GPU of its own and the log does not say what
  CoreML ran on. (c) Two device tests set only `PUSHUP_QUALITY` and inherited the device setting; they now set
  `PUSHUP_DEVICE: 'auto'` themselves (no assertion changed).
- **Decision:** keep the Windows job on `auto` (it passes, and it exercises the DirectML attempt and its fallback); pin
  the macOS job to `cpu` so it checks install and the CPU path. The CoreML behaviour is not hidden: it is an open
  question for the owner (`docs/OWNER_DECISIONS.md` row 15), because answering it means a change in `src/` or in the
  mode choice on Apple silicon, which a scheduled run may not make.
- **Would reopen it:** a runner with a working CoreML that lets the whole suite pass with `auto`; or an owner answer to
  row 15.

## D18 — `upscale` copies the input array once when the call starts (2026-11-30, BL102)

- **Problem:** `run()` in `src/index.js` read the caller's `arr` after its first `await`: it used `arr` itself as the model
  input when the rows are tightly packed, and read it again after inference to build the plain Lanczos image for the mix.
  A caller that reused its buffer straight after calling `upscale` (a frame pool, a streaming loop) got a result built
  from the new bytes. `test/input-reuse.test.js` showed it before the fix: overwriting the array with zeros right after
  the call changed 355 503 to 359 273 of the 360 000 output bytes (400×300 input, 0, 1 and 2 padding bytes per row).
- **Decision:** one private copy (`new Uint8Array(arr)`) right after the type check, used for everything; a plain `Array`
  is converted as before (one copy only). No change to the API, the sizes or the output bytes (SHA-256 of the output
  unchanged on three sizes and factors: 400×300 at 1.0, 800×600 at 1.5, 600×450 at 2.5).
- **Cost measured (fresh process, one call, `fast`, CPU, peak RSS sampled every 5 ms):** 400×300: 201 → 200 MB;
  600×450 at 2.5: 409 → 411 MB; 800×600 at 1.5, three runs each: 582 / 587 / 587 MB before, 589 / 589 / 590 MB after
  (+2 to +7 MB; the copy is at most 1.9 MB, the rest is noise and allocator behaviour). Under the 10 MB limit that
  BL102 set.
- **Not done:** no new setting (copying is not optional), and the output buffer was already a separate array
  (`test/output-ownership.test.js`).

## D19 — Windows only: macOS support is dropped (owner, 2026-11-28)

- **Owner rule (2026-11-28):** "MacOS support is out of the question. Windows server or desktop only."
- **Decision:** PushUP no longer targets macOS. The CoreML provider, the macOS CI job, the macOS row of the README GPU
  table and the tests that pin them go (task OD2). `docs/OWNER_DECISIONS.md` row 15 is answered by this. Supersedes the
  macOS half of D17 (the Windows job stays).
- **Not decided yet:** whether Linux stays a supported platform or only the place where the project is built and tested
  (cloud sessions and CI run on Linux). Until the owner answers, Linux code and CI stay as they are and row 10 (GP1)
  stays open.

## D20 — Owner answers to `docs/OWNER_DECISIONS.md` rows 1–14 (owner, 2026-11-28)

The owner answered in an interactive session. Each answer, and the task that carries it out (all tasks below are
owner-written, so the limits of `docs/OVERNIGHT_RUN.md` section 5 on self-made tasks do not apply to them):

- **Use of PushUP (applies to every licence question):** PushUP is never sold. The owner uses it inside their own
  workflow, and that workflow earns money. So a model licence must allow use in a for-profit workflow; "non-commercial"
  licences very likely do not. This reverses the premise of D7 ("the project is non-commercial").
- **Row 1 (UltraSharpV2-Lite for `high`, T8):** first research the licence (task OD1, with the deep-research skill).
  T8 goes ahead only if OD1 finds the licence fits the use above.
- **Row 2 (T1a protocol):** option **(a)**: add a text-rich image source by an OCR-independent rule. T1a is ready.
- **Row 3 (vendor hosts, T3c):** stays blocked until the owner adds the hosts in an interactive session.
- **Row 4 (Node >= 22):** yes (task OD5). Such decisions are delegated from now on (D21).
- **Row 5 (thread/process setting):** keep the default as it is; add a boolean toggle, off by default, in one JSON
  config file that holds every PushUP setting; the existing settings move into it (tasks OD6, OD6b). Reopens D15.
- **Row 6 (memory arena):** the server has about 8 GB of RAM. Measured peaks are about 1 GB (`fast`, 800 px) and 1.5 GB
  (`high`, 800 px), so memory is not the limit: **keep the arena on** (faster). Applied by the working session from the
  owner's figure; reopen if the multi-process toggle (OD6b) pushes peaks toward 8 GB.
- **Row 7 (tiny factors):** `upscale_factor` below 1.0 is rejected with a `RangeError` (task OD4). Contract change.
- **Row 8 (mirror pad):** dropped, as recommended.
- **Row 9 (main thread):** reword the `CLAUDE.md` sentence (task OD3). No worker.
- **Row 11 (`CLAUDE.md` step 3):** reword it (task OD3).
- **Row 12 (package licence):** keep `"license": "MIT"`; the package is not sold. The model licences are handled by OD1.
- **Row 13 (colour noise on neutral backdrops):** leave the pipeline as it is, document the limit in the README (task
  OD7), pick it up again when it matters.
- **Row 14 (tile pad):** leave it.
- **Row 10 (GP1):** not answered; it depends on the Linux question in D19.

## D21 — Runtime and tooling versions are decided by the runs (owner, 2026-11-28)

- **Owner rule (2026-11-28):** on row 4 (Node >= 22): "you are allowed to make this type of decisions autonomously."
- **Decision:** a scheduled run may decide, in a self-made task, which Node.js versions are supported (`engines`, CI
  matrix) and routine version bumps of existing dependencies and dev tools, when the change keeps the public contract,
  the output bytes and the default settings. Record each as a D-number as usual. Not covered (still owner-written):
  new dependencies, model changes, default settings, contract changes.

## D22 — Latency target: under 3 s per image, lower is better (owner, 2026-12-09)

- **Owner rule (2026-12-09, PR #289 comment):** "Target is below 3000ms for any image. Lower is better. If we could
  achieve 500 - 1000ms on a powerful enough server that would be insane."
- **Where we stand** (`docs/PERF.md`, 4 vCPU container, CPU): `fast` takes about 0.44–0.59 s at 400×300 and 1.85–2.2 s
  at 800×600 (the largest input) per call, so it meets the target with little margin at 800 px. `high` takes about
  14 s at 400×300 and 58 s at 800×600 on CPU, so it misses the target by far on CPU; it can only meet it on a GPU
  (not measured).
- **Decision:** every change is judged against this target as well as the quality gate. A change that makes the
  default call slower at 800 px states the new figure; one that pushes it above 3000 ms on the reference container is
  not shipped as a default. `high` stays GPU-only by default (`auto`, D9). The multi-process toggle (OD6b) multiplies
  the time per image by about 3.5 (D15), so it would miss the target: it stays off by default and its README entry
  says so. A model or setting that brings `fast` toward 0.5–1 s is welcome as its own task.

## D23 — Owner answers of 2026-12-09: deployment targets, T3c, T8, T1a, T1b, GP1

- **Deployment (owner):** this cloud sandbox (Linux) is the only environment PushUP is developed in. It is deployed
  first on a Dell Precision 5580 laptop and initially on GPU-less Windows servers; GPUs are added once it is proven to
  work. So Linux is for building and testing only (`docs/OWNER_DECISIONS.md` row 16, answer (a)), and the Linux CUDA
  attempt goes (task OD8). GP1 (row 10) is closed, superseded by OD8.
- **T3c (row 3):** no hosts will be added to the allowlist. Find vendor before/after pairs some other way (web search
  and fetch, Hugging Face, comparison articles); vendor images stay out of git.
- **T8 (row 1):** switch `high` to UltraSharpV2-Lite if its perceptual quality is on par with Remacri or better; the rule
  is on T8. The licence research (OD1) still comes first (D20).
- **T1a (row 2):** add more images to the test set: collect them online (licences that allow redistribution), commit
  them with their sources, then continue the measurement.
- **T1b:** continue after T1a is resolved.
- **Housekeeping:** finished tasks are moved out of `TASKS.md` to `docs/TASKS_DONE.md` (done on 2026-12-09 in PR #289).
- **Note for later:** the Precision 5580 can ship with an NVIDIA GPU. If DirectML loads there, `auto` picks `high`, whose
  speed on that GPU is not measured against the 3 s target (D22).

## D24 — `main` is the only branch that outlives a session (owner, 2026-12-09)

- **Owner rule (2026-12-09):** "By the end of a session, all branches should fold into one single main branch. If that
  is not the case the first thing a session should do is minimize the amount of branches by merging what can be merged."
- **Why:** open PRs hid finished work from the runs, which read `main` (PR #289 held the owner's answers for 11 days).
- **Decision:** every session, interactive or scheduled, merges its PR before it ends once tests and CI pass. Each run
  starts by folding other branches in (`docs/OVERNIGHT_RUN.md` step 0.3): merge what is finished, carry blocker notes
  into its own PR and close the rest. A PR that only changes `TASKS.md` needs no reviewer/adversary pass. Only
  unfinished work may stay on a branch, and the next run picks it up first.
- **Applied 2026-12-09:** PR #325 (no macOS CI job) and PR #349's BL127 note were folded into PR #289; PRs #19 (T1a)
  and #140 (GP1) were closed as superseded (D23); they share no history with `main`.

## D25 — macOS code and docs removed (OD2, 2026-12-09)

- Following D19 (macOS not supported): `gpuProviders` returns `[]` for `darwin` (no CoreML attempt), the README GPU
  table and `CLAUDE.md` provider list lose CoreML, and owner row 15 is gone. The macOS CI job and its `cpu` pin were
  already removed; `test/ci-os.test.js` now checks `test-os` runs Windows only. D17's macOS half is superseded.
  Linux (CUDA) is untouched here; OD8 handles it (D23).

## D26 — `upscale_factor` below 1.0 is rejected (OD4, 2026-12-10)

- Owner row 7 / D20: factors below 1.0 throw `RangeError` ("upscale_factor must be a number >= 1, got X"). This removes the
  downscale path (BK5) and the 1 px floor (R14): `test/downscale.test.js`, `test/tiny-factor.test.js` and
  `test/tiny-factor-high.test.js` are deleted, the `Math.max(1, ...)` floor on the target is gone (the target is now at
  least 400), and the aspect test's 0.4 case became a 1 px side at factor 1. Factors >= 1 are unchanged. Contract row
  in `CLAUDE.md` and the README reworded as the owner dictated. (OD1's PR #391 also used D25; it renumbers on merge.)

## D27 — Node.js >= 22 (OD5, 2026-12-10; supersedes the Node part of D13)

- Owner answer (D20 row 4): Node 20 has been end-of-life since April 2026, so `engines.node` is `>=22` (package.json and the
  lockfile root), the CI `test` matrix is 22 and 24, and the README says "Requires Node.js >= 22". The `sharp` minimum
  (20.9) is no longer the limit. Dependencies' own `engines` entries in the lockfile are unchanged.

## D28 — Settings in a JSON config file; env vars kept for now (OD6a, 2026-12-10; step 1 of OD6, supersedes D9 once OD6 lands)

- Owner row 5 (D20): one config file for every setting. OD6 was split because 64 test files and 25 bench scripts set
  `PUSHUP_QUALITY` / `PUSHUP_DEVICE`. OD6a adds the file: `PUSHUP_CONFIG` path, else `pushup.config.json` in
  `process.cwd()`, else defaults; keys `quality` and `device`; read on every call; errors are `RangeError` naming the file
  and key (bad JSON, non-object, unknown key, bad value, unreadable file named by `PUSHUP_CONFIG`; a missing default file is
  not an error). Validation of the whole file happens before the env override, so a bad file always errors.
- Precedence while both exist: a non-empty env var wins for its key, so every existing test and bench script is unchanged.
  This is temporary: OD6 removes the env vars. Bytes with no file and no variable are unchanged.

## D29 — Colour noise is documented, not fixed; row 13's evidence moves to COLOR.md (OD7, 2026-12-10)

- Owner answer (D20 row 13): leave the pipeline as it is and document the limit. README "Known limits" has the entry (`fast`
  16.3 % against 0.2 % for Lanczos on neutral backdrops at 400 px, `high` 50.4 %, white 255 → about (254, 254, 255)).
  Owner row 13 is removed; its evidence paragraph is now `docs/COLOR.md` "Findings summary", and
  `test/owner-decisions-numbers.test.js` checks it (all earlier figure checks kept) plus the README entry's figures against the same tables.

## D30 — Linux has no GPU attempt (OD8, 2026-12-10; applies D23, closes GP1)

- `gpuProviders` returns `['dml']` on Windows and `[]` everywhere else, so `auto` on Linux is the CPU `fast` path and writes
  nothing to stderr (no more red onnxruntime error line, GP1). Windows behaviour is unchanged.
- A committed `.npmrc` sets `onnxruntime-node-install-cuda=skip`, so `npm install` and `npm ci` in the repo never fetch CUDA.
  `.npmrc` is not in `files`, so installs of the package are unaffected; `pack-smoke` installs the tarball in a temp
  directory and keeps `PUSHUP_SMOKE_NPM_ARGS`.
- Tests that stubbed a CUDA attempt on Linux (`device.test.js`, `device-fallback.test.js`) now call the test hook
  `_setPlatform('win32')` so the same fallback logic runs through the stubbed DirectML attempt; assertions unchanged.
  `test/linux-quiet.test.js` checks the real `auto` call on Linux in a child process: exit 0, empty stderr.
- Owner row 10 is answered and removed.

## D31 — Licence research result (OD1, 2026-12-09)

- UltraSharpV2-Lite is CC BY-NC-SA 4.0 and its author (hedged: "from my understanding", not a lawyer) says commercial use is not allowed, so by the OD1 rule
  (D11) **T8 stays `[blocked]`**. Remacri is unclear, leaning no; the owner is asked in `docs/OWNER_DECISIONS.md`
  row 17. LSDIRCompactC3 (`fast`, the CPU default) fits (weights licence as recorded; LSDIR dataset terms not verified). Evidence and the sources that could not be reached:
  `docs/LICENSE_REVIEW.md`.

## D32 — Settings come only from the JSON config file; `PUSHUP_QUALITY` and `PUSHUP_DEVICE` are removed (OD6, 2026-12-11; supersedes the env-var part of D9, ends the transition of D28)

- Owner answer (D20 row 5): one config file for everything. `readSettings` in `src/index.js` now reads `quality` and `device`
  only from `PUSHUP_CONFIG` / `./pushup.config.json` (defaults `auto`); the two variables are ignored (a test sets bad values and
  checks the file still decides). The no-GPU warning says `device "gpu" was requested ...` instead of naming the variable.
- Tests use `test/helpers/config.js` (a temporary file; `childEnv` for child processes); bench scripts use `bench/settings.js`;
  CI no longer sets `PUSHUP_DEVICE` (`auto` is the default). `bench/cpu-fast.config.json` pins CPU + `fast` for the README
  benchmark commands (`PUSHUP_CONFIG=bench/cpu-fast.config.json node bench/bench.js ...`). Same bytes: a file with `fast`/`cpu`
  gave the same output as the variables (checked in the OD6a PR; the suite passes; two tests changed meaning because the env override is gone: the env-vs-file bytes test is deleted, "env wins over the file" became "the old variables are ignored").
- Not changed: past measurement notes in `docs/` (they record the command as it was run) and `docs/OVERNIGHT_RUN.md` line 82
  (`PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu`), because the playbook is owner-only; it needs the owner to say
  `PUSHUP_CONFIG=<file with {"quality":"high","device":"cpu"}>`.

## D33 — `multiProcess` config key: CPU calls spread over worker threads, off by default (OD6b, 2026-12-11; reopens D15)

- Owner answer (D20 row 5): keep the P4 layout as an option, behind a boolean in the config file. `multiProcess: true` runs
  inference in `src/pool.js` workers (`worker_threads`, `src/worker.js`), one intra-op thread each, up to `os.availableParallelism()`
  workers, started on demand. I picked `worker_threads` over child processes: no IPC protocol, same `infer()` code, tile
  arithmetic and bytes as the default path (tested equal), results come back as a transferred buffer. Resize and the Lanczos mix stay on the main thread.
- `false` (default) never loads the pool: same code path, same bytes. A GPU engine ignores the key. A non-boolean value is a `RangeError` naming file and key.
- Live ORT worker threads keep Node from exiting even when unref'd (checked on Node 22), so the pool closes itself after 1 s idle (ref'd timer);
  a burst after a pause pays session creation again. Switching the key back to `false` closes an idle pool.
- Measured (`node bench/multiprocess.js`, 4 vCPU, `fast`, factor 1.5, 4 concurrent callers 20 s / 40 s): see `docs/PERF.md` "multiProcess (OD6b)".
  Throughput +2% to +10%, one call 2.9-3.3x slower, peak RSS about 3-3.5x higher. D22's 3 s target is missed at 800 px with it on, so it stays off.

## D34 — Node 26 joins the CI test matrix (BL127, 2026-12-11; D21)

- Owner rewrite of BL127 (2026-12-11): do not fetch a Node binary in the sandbox (refused twice); read the result from CI instead. `.github/workflows/ci.yml` `test` job now runs Node 22, 24 and 26.
- Result: Node v26.13.1 on ubuntu: install fine, 865 tests, 857 pass, 0 fail, 8 skipped. No `src/`, `package.json` or `engines` change. Node 26 stays in the matrix.

## D35 — Repo split: the root is the client deliverable, `internal/` is private (BL180, 2026-12-29)

- Owner decision (2026-12-29): PushUP is handed to an external client as a finished product in two parts, the `npm pack` tarball and its source. The repo root is that deliverable: `src/`, `models/`, `test/` (contract tests), `README.md`, `docs/CONTRACT_TESTS.md`, `package.json`, `LICENSE`. Everything that documents how the product is built (benchmarks, converters, the overnight playbook, the backlog, the research notes, their tests) moves to `internal/`. Alternatives weighed: a two-folder root (`pushup/` + `internal/`) would have moved `package.json`, CI and every spawned path for no gain; keeping one README would have left client-facing text pointing at private files.
- Rules: (a) paths inside `internal/` are relative to `internal/` (its `package.json` scripts, its README, the tests' `root`); (b) the client README refers to nothing under `internal/` — the figures stay in its prose, the links to the research notes are gone, `test/readme-links.test.js` pins the rule and `internal/scripts/handover-check.sh` proves it on a copy; (c) `.github/`, `CLAUDE.md` and `.claude/` stay at the root for GitHub and Claude Code and are not handed over; (d) CI runs both suites, `npm test` and `npm --prefix internal test`.
- Licence: the owner states the delivery is non-commercial, so the `high` model (Remacri, CC BY-NC-SA 4.0) is part of it and the client README keeps the licence sentence. This is the owner's reading of the use for this handover; D31 and the row 1 answer in `docs/OWNER_DECISIONS.md` (a for-profit workflow) described the earlier plan.

## D36 — onnxruntime intra-op thread spinning is off (BL181, 2026-12-29)

- Finding: on the owner's machine (20 cores, Windows 11 10.0.26300, Node 24.14, onnxruntime-node 1.31.1) a Node process that ran one inference on a multi-thread onnxruntime pool hung forever at process exit about half the time when the CPU was busy (26 of 32 one-call children spawned 16 at a time; one thread left, no CPU use, the process no longer openable). It stalled the BL180 suite run for 2.5 h because `node --test` has no timeout. Full numbers on BL181 in `TASKS.md`.
- Ruled out: sharp (0 of 64), a session that was only created or the module alone (0), pipes or the console, `session.release()` before exit (36 of 64, although it does end the pool threads: 34 threads before, 15 after), `process.exit()` (4 of 16).
- Decision: every session sets `session.intra_op.allow_spinning` to `0` (`extra.session.intra_op.allow_spinning` in `sessionOptions()`), so onnxruntime's worker threads sleep between jobs instead of spin-waiting. Result 0 of 64, and 0 of 128 through `src`. Measured cost: none (`fast`, 800x600, 5 runs: median 1.49 s off vs 1.52 s on); PushUP runs one inference at a time on big images, where spinning buys nothing. Alternatives: one intra-op thread also gives 0 but makes CPU inference many times slower; a `--test-timeout` on the runner would only have shortened the wait, not fixed a user's batch job.
- Why spinning trips the Windows exit path is not proven (no debugger on the machine); the decision rests on the reproduction, which `test/session-spinning.test.js` pins by the flag.
