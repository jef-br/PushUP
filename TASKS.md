# TASKS

The backlog for PushUP. Scheduled overnight runs pick work from here; see
`docs/OVERNIGHT_RUN.md`.

## Conventions

- Status: `[ ]` ready · `[~]` in progress · `[x]` done · `[blocked]` waiting on something ·
  `[split]` replaced by sub-tasks (never picked up).
- Each task has an **ID** (stable, used in branch names), a goal, and acceptance criteria.
- One task = one branch (`overnight/<date>-<id>`) = one draft PR.
- Keep tasks small enough to finish and verify in a single ~4-hour window. If a task is
  bigger, split it and add the sub-tasks here first.
- When you claim a task, mark it `[~]` with the date and branch and push that change before
  starting real work.
- Finished (`[x]`) tasks live in `docs/TASKS_DONE.md`, so this file stays small enough to read in one
  call (a test keeps it under 200 000 bytes). A run that finishes a task does not have to move it;
  the next run that touches this file may. A finished task still needs its done note.

## Backlog (highest priority first)

> This is a **seed** backlog derived from the README's "Known limits / next steps" plus the
> infrastructure a continuable project needs. Re-prioritise freely; add detail as you learn.

### [blocked] T3c — Repeat the published-sample comparison for more vendors
- **Goal:** add Let's Enhance, Pixelcut, Picsart, Topaz, Upscale.media samples to
  `docs/SAAS.md` with `bench/saas/compare_published.py` (one entry per vendor).
- **Blocked on:** each vendor's site and image CDN must be added to the environment's
  network allowlist, which needs an interactive session (owner approves host additions).

### [blocked] T8 — Consider UltraSharpV2-Lite as the `high` model (owner decision)
- **Why:** T7 found it better than Remacri on GMSD/PSNR, 1.7x faster on CPU, 3x less memory
  (`docs/TEXTURE.md`). Changing a default model needs an owner-written decision.
- **Blocked on:** owner says go. Then: verify the license of the Lite weights (no OpenModelDB
  entry; the HF ONNX is a third-party conversion), build the ONNX ourselves or record upstream
  hash, run the quality gate (`PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu`), update README and
  `models/LICENSES.md`.

### [blocked] T1a — Measure how well text on packaging survives (research, no product code)
- **Blocked (noted on `main` 2026-11-14 by this PR; details on branch `overnight/2026-11-10-T1a`, PR #19):** the fixed protocol
  finds only 7 usable crops (needs ≥ 15). Fixing it means changing the test set or the confidence
  threshold, i.e. the protocol, which this task fixes on purpose. **Needs an owner-written choice:**
  (a) add a text-rich image source to the set by an OCR-independent rule, or (b) lower the
  threshold to 0.80. Then a run can continue on PR #19's branch (it has no merge base with `main`:
  cherry-pick `bench/text/*` instead).
- **Goal:** Decide with data whether text needs special handling. Text on labels
  (ingredients, brand names, sizes) is where upscalers fail most visibly.
- **Accept:**
  - OCR engine (fixed, so results can't be steered): `rapidocr-onnxruntime` from PyPI with
    its bundled default models; record its version, model files, licenses and SHA-256.
  - Text test set: run that OCR on the 1000 px references from `bench/out/set`; keep text
    lines with recognition confidence ≥ 0.90 and ≥ 4 characters, as crops of the line box
    padded by 8 px (≥15 crops; list them in `docs/TEXT.md` with image name + box).
  - References are built exactly as `bench/bench.js` builds them (set image resized to
    1000 px on its largest side). Protocol: upscale the **whole image** from its 400 px and
    600 px degraded input (as the bench does), then cut the same box (top-left coordinates)
    from the output; if output and reference differ by 1 px after rounding, clip the box to
    the area both share, as the bench does. Score per crop = character accuracy
    `max(0, 1 − editDistance(ocr(out), ocr(ref)) / len(ocr(ref)))`; crops whose reference
    OCR text is empty are excluded. "Mean" = unweighted mean over crops.
  - Methods: Lanczos (baseline), `fast` and `high` (via `PUSHUP_QUALITY` in a small script;
    `high` takes ~15 s per 400 px image on CPU, so budget ~30 min for 15 images × 2 sizes).
  - Decision rule, applied at 400 px and written into `docs/TEXT.md`: recommend T1b if
    `fast`'s mean accuracy < 0.90, **or** ≥ 3 crops have `fast` accuracy < 0.50. Otherwise
    recommend closing T1b. Also report `fast − Lanczos` and `high − fast`: if `high` already
    fixes most failures, say so (text might only need `high` mode, not a new model).
  - `docs/TEXT.md` has the numbers, ≤6 side-by-side crops (images outside git if large) and
    the recommendation.

### [blocked] T1b — Text-aware upscaling
- **Goal:** detect text regions, upscale them with a text-specialised path, blend back.
- **Blocked on:** T1a's result only. The decision is the working session's, not the
  owner's: if T1a's decision rule recommends T1b, the session that finishes T1a sets T1b to
  `[ ]`, splits it into sub-tasks here (detector, text model, compositing, tests, benchmark)
  and records the decision in `docs/DECISIONS.md`. If the rule says no, set T1b to `[x]`
  closed with the evidence.

### [split] T1 — Text-on-packaging upscaler → see T1a (measure) and T1b (build).

### [ ] GP1 — Do not try the CUDA provider on Linux when its libraries are not installed (no error line in `auto` mode)
- **Goal:** README "Quality modes and GPU" says that on Linux without CUDA the first call in `auto` mode logs one red onnxruntime error and that the user should set `PUSHUP_DEVICE=cpu` to avoid it. That makes the default setup noisy, which `test/quiet.test.js` (EX3) deliberately does not cover (it pins `PUSHUP_DEVICE=cpu`). Checked 2026-11-15 in this sandbox (`npm install --onnxruntime-node-install-cuda=skip`, so no CUDA libraries): `PUSHUP_QUALITY=fast PUSHUP_DEVICE=auto` on a 400×4 image succeeds, stdout is clean, and stderr holds one `[E:onnxruntime:..., provider_bridge_ort.cc:...] Failed to load library .../node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_shared.so ... No such file or directory`. The failing file is `libonnxruntime_providers_shared.so`, **not** `libonnxruntime_providers_cuda.so` as README line ~89 says (so that README quote is wrong); the CUDA download puts `_shared.so`, `_cuda.so` and `_tensorrt.so` together in that binding directory (`node_modules/onnxruntime-node/script/install.js`, `BIN_FOLDER`).
- **Accept:** (1) reproduce it first and put the stderr in the PR; (2) in `src/index.js` add a small helper (exported with an underscore name, so a test can stub the directory) that returns whether `libonnxruntime_providers_shared.so` and `libonnxruntime_providers_cuda.so` both exist in the directory of the loaded onnxruntime-node binding (derive it from `require.resolve('onnxruntime-node')`, do not hard-code an install path; the binding lives in `bin/napi-v6/linux/x64/` below the package); call it from `getGpuSession` (not from `gpuProviders`, which `test/device.test.js` pins) and skip the `cuda` attempt only on Linux x64 and only when the helper says a file is missing; **if the directory cannot be resolved or read (bundlers, Electron asar, symlinked installs, an unexpected layout), attempt as before**: the check may only skip an attempt that would fail, never block one; when both files exist, behaviour is unchanged (the attempt, the fallback to CPU on any failure, `gpuBroken`); `dml` and `coreml` are untouched; no change in output bytes, mode choice or the contract; `PUSHUP_DEVICE=gpu` still warns `PushupWarning` when no provider can load; (3) tests: a unit test of the helper with a stubbed directory (both files / one missing / unreadable directory → "attempt as before"); a child process with `PUSHUP_DEVICE=auto PUSHUP_QUALITY=fast` that writes nothing to stdout/stderr when the files are absent (skip it with a clear message when they are present, as on a runner that downloads CUDA, where the attempt is expected); `test/device.test.js` and `test/device-fallback.test.js` pass unchanged; (4) README: correct the quoted file name, say the message now appears only where the CUDA libraries are installed but cannot be loaded (for example no driver), and keep `PUSHUP_DEVICE=cpu` as the way to skip the attempt; a D-number in `docs/DECISIONS.md` that says the check is by file existence in the binding directory and why it only skips, names the known risk (a later onnxruntime-node that renames or moves the CUDA provider libraries would make the check skip a working setup silently, so upgrading onnxruntime-node means re-checking these two file names; the README already says which CUDA version it expects) and says what `PUSHUP_DEVICE=gpu` prints when the check skips (the existing `PushupWarning`; name the missing file in it if that is a one-line change); (5) CI must be green on all jobs on the final head before the merge (CI runners download CUDA, so the skip branch is not exercised there: say so in the PR).

### [x] BACKLOG-2026-12-01-2350 — (done 2026-12-01, tasks BL104–BL106 below) Add follow-up tasks BL104–BL106
- **Goal:** nothing on `main` is ready: GP1 is blocked on the owner (PR #140; PR #289 keeps it blocked until the Linux question is answered), T1a/T1b/T3c/T8 are blocked, OD1–OD7 are in the owner's draft PR #289 and not claimable. Line coverage of `src/index.js` is already 100% (branch 98.4%, measured 2026-12-01 with `node --test --experimental-test-coverage`), so there is no untested code to cover. The benchmark gaps left are in the backdrop measurements: BL74 found that a pure white backdrop leaves `fast` as about (254, 254, 255) and measured only `fast`, only white, and no remedy.
- **Accept:** BL104–BL106 are in `TASKS.md` with a goal, verifiable acceptance criteria and a one-run scope; none is on the "never as a self-made task" list (`docs/OVERNIGHT_RUN.md` section 5): none changes a default, the contract, a dependency, `CLAUDE.md` or `.claude/`.

- **Done (2026-12-01):** BL104–BL106 are added by this PR. BL103's finished block was moved to `docs/TASKS_DONE.md` byte-for-byte (roundtrip identical: True, checked by script). Order: BL104 (white-snap measurement) first, then BL105, then BL106 (both edit `bench/white.js`).

### [x] BL104 — (done 2026-12-01, bench/white-snap.js + docs/COLOR.md + docs/OWNER_DECISIONS.md row 13 + tests) Measure a white-snap step on white backdrops: does restoring 255 pass the quality gate? (research, no product code)
- **Goal:** BL74 found that `fast` turns a flat 255 backdrop into about (254, 254, 255) (0.00% of the backdrop pixels are exactly 255, mean luma deficit 0.886) and that the cause is the model for flat input, not JPEG or the mask; row 13 of `docs/OWNER_DECISIONS.md` names a "white-snap step" but nobody has measured one. White-page packshots are the typical upload, so the owner needs the numbers to decide. This task measures a candidate step in a bench script only. It does not touch `src/`.
- **Accept:** (1) a new script `bench/white-snap.js` (`// Usage:` line in its first 15 lines, flags via `bench/flags.js`: `--dir` default `bench/out/sub20`, `--limit`, `--size 400|600|800` default 400; bad values exit 1 with one stderr line before any model loads; a missing folder exits 1 with the fetch hint) that builds the same inputs as `bench/white.js` (reuse its flood fill and erosion by requiring them; if they are not exported, export them without changing `bench/white.js`'s output: `test/bench-run-white.test.js` must pass unchanged), runs the shipped `fast` pipeline (`upscale`, CPU) and applies the candidate step to its output: the step already named in row 13 of `docs/OWNER_DECISIONS.md`: every output pixel whose three channels are all ≥ 252 and whose 5 × 5 neighbourhood (pixels outside the image count as not ≥ 252) is entirely ≥ 252 in all channels is set to (255, 255, 255); it needs no mask, so it also acts on whites the flood fill did not reach, which is counted in (3). It reports, for the eroded region as in BL74, the share exactly 255 before and after the step; (2) quality on the same inputs against the 1000 px reference over the whole image: PSNR, SSIM and GMSD of `fast` and of `fast` + step, using the metric code of `bench/metrics.js`, at 400 and 800 px (the quality gate's sizes, sub20). Report the differences with the gate's thresholds beside them (PSNR may drop at most 0.02 dB, SSIM at most 0.001, GMSD may rise at most 0.001) and say per size whether the step passes; (3) a section "White-snap (BL104)" in `docs/COLOR.md` (with its entry in the Contents list, in file order) holding both tables and one sentence: does the step make the backdrop exactly 255 (yes/no, figures), does it pass the gate at each size (yes/no, figures), and where it changed pixels (count of changed pixels outside the eroded backdrop region, as a share of all changed pixels, so a change inside the product or at its edge is visible); (4) one sentence in row 13 of `docs/OWNER_DECISIONS.md` with the two numbers, naming the step as measured and not shipped (`test/owner-decisions-numbers.test.js` pins figures in row 13: extend it for the new figures, do not loosen an assertion); (5) a test `test/bench-run-white-snap.test.js` in the style of `test/bench-run-white.test.js` (skip with a message when `bench/out/sub20` is missing; bad flags exit 1) and the README Development line for the script (`test/readme-dev-commands.test.js` requires it); (6) no change to `src/`, any default or the contract; `npm test` passes.
- **Notes:** the step is a measurement candidate, not a proposal to ship; whether to ship it (a default change) is the owner's decision. `bash bench/fetch_testset.sh` if `bench/out/sub20` is missing. About 1 minute per size.

- **Done (2026-12-01):** `bench/white-snap.js` measures the white-snap step of row 13 (all channels >= 252 over a 5 x 5 neighbourhood become 255) on the BL74 inputs; sub20, 16 images used. Share exactly 255 in the eroded backdrop: 0.00% -> 100.00% at 400 and 800 px. Quality gate limits: 400 px PSNR +0.0777 dB, SSIM -0.00022, GMSD -0.00006; 800 px PSNR +0.1922 dB, SSIM -0.00015, GMSD 0.00000: passes at both sizes. Changed pixels outside the eroded backdrop region: 12.28% (400 px), 5.28% (800 px) of all changed. Section "White-snap (BL104, 2026-12-01)" in `docs/COLOR.md` (the stale "not measured" wording in the BL74 section and row 13 updated), row 13 sentence pinned by `test/owner-decisions-numbers.test.js`, `test/bench-run-white-snap.test.js`, `bench/white-snap.js` added to `test/bench-trailing-dir.test.js`, README Development line, `docs/PERF.md` rows. Not shipped: whether to ship it (a default change) is the owner's decision.

### [x] BL105 — (done 2026-12-01, bench/white.js --backdrop + docs/COLOR.md + docs/OWNER_DECISIONS.md row 13 + tests) Measure whether `fast` keeps a pure black (0) backdrop black (measurement, no product code)
- **Goal:** BL74 measured white backdrops; black-background packshots (jewellery, electronics, watches) are the second common kind. `docs/COLOR.md` has black only in the synthetic flat-colour table (BK4: black moves 1 to 2 bytes), nothing on real photos with a black page background. Does a black backdrop stay exactly 0, or is there a haze (lifted blacks are visible on a black web page)?
- **Accept:** (1) `bench/white.js` gets an optional `--backdrop white|black` flag (default `white`; the default output is **byte-identical** to today's, and `test/bench-run-white.test.js` passes unchanged). For `black` the region is the near-black region connected to the image border (flood fill over pixels with R, G and B all ≤ 10; covering under 20% of the frame skips the image, as for white), set to exactly 0 after the JPEG round trip; every statistic is mirrored (share exactly 0, share 0 per channel, share ≤ 3, highest channel value seen, mean luma excess `luma - 0`); a bad value exits 1 with one stderr line before any model loads. The first 15 lines' `// Usage:` line names the flag. If the number of images with a near-black border region in sub20 is under 5, say so in the doc and still report it (do not add images); (2) run it at 400 and 800 px and add a section "Black backdrops (BL105)" to `docs/COLOR.md` (Contents entry in file order) with both tables and one sentence: is the share exactly 0 in the `fast` output more than 1 point below Lanczos's (yes/no, figures, per size), and which channels move; (3) one sentence in row 13 of `docs/OWNER_DECISIONS.md` with the share exactly 0 per size (extend `test/owner-decisions-numbers.test.js`; no loosened assertion); (4) a new case in `test/bench-run-white.test.js` (or a new test file) for the flag: a bad value exits 1, and a made-up image with a black border region gives a region mask that covers it (unit test of the exported helper); (5) README Development line for `bench/white.js` mentions the flag; `npm test` passes; no change to `src/`.
- **Notes:** if the sub20 set has almost no black-backdrop images, the honest result is a table with few images; say that in the section's Limits line.

- **Done (2026-12-01):** `bench/white.js --backdrop white|black` added (default output byte-identical: `cmp` on a `--limit 6` run, and `test/bench-run-white.test.js` unchanged; `borderRegion` and `addMasked` take an optional `black` argument). Result: **not measurable on this set**: 0 of 20 sub20 images (and 0 of the 60-image set at 400 px, one-off) have a near-black border region covering 20% of the frame, at 400 and 800 px; the largest black region of any image is 1.5% of a frame. So there is no share-exactly-0 figure for `fast`; the sentence in row 13 says so, and that a black-backdrop test set needs an owner choice (rule for adding images, as for T1a). Section "Black backdrops (BL105, 2026-12-01)" in `docs/COLOR.md`, count pinned in `test/owner-decisions-numbers.test.js`, new `test/bench-run-white-black.test.js` (flag validation, black region mask, black statistics, a generated black-page image), README line, `docs/PERF.md` rows. BL106 may start: it edits the same script.

### [x] BL106 — (done 2026-12-01, bench/white.js --quality + docs/COLOR.md + docs/OWNER_DECISIONS.md row 13 + tests) Measure the white backdrop through `high` mode (measurement, no product code)
- **Goal:** BL74 measured only `fast`. `high` (Remacri, no Lanczos mix) is what `auto` runs on a GPU, so on a GPU machine the white-backdrop behaviour is that of `high`, which nobody has measured. BL49 and BL54 added a `--quality` flag to the neutral scripts; the white script lacks it.
- **Accept:** (1) `bench/white.js` gets `--quality fast|high` (default `fast`, output byte-identical to today's, `test/bench-run-white.test.js` unchanged) that sets `PUSHUP_QUALITY` and `PUSHUP_DEVICE=cpu` for the model run, in the way `bench/neutral-real.js --quality` does (read how that script does it first and copy the pattern; bad value exits 1 with one stderr line before any model loads); `high` takes about 15 s per 400 px image on CPU, so the run is 400 px and `--limit 8` plus a note of the time it took; (2) add a section "White backdrops through `high` (BL106)" to `docs/COLOR.md` (Contents entry in file order) with the table (same columns as BL74, `fast` row repeated from BL74 for the same 8 images so the comparison is on the same set: run `fast` with the same `--limit`) and one sentence: is the `high` share exactly 255 above or below `fast`'s on the same images (figures), and which channels move; (3) one sentence in row 13 of `docs/OWNER_DECISIONS.md` (figures pinned in `test/owner-decisions-numbers.test.js`, no loosened assertion); (4) a test for the flag in `test/bench-run-white.test.js` (bad value exits 1; the flag is listed in the usage line); `npm test` passes; no change to `src/`.
- **Notes:** do BL105 first if both are open: they edit the same script, so the flags are added one after the other, not in parallel. `PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu` is how the playbook asks to benchmark `high` here.

- **Done (2026-12-01):** `bench/white.js --quality fast|high` added (default output byte-identical: `cmp` on a `--limit 8` run; `test/bench-run-white.test.js` unchanged; `high` runs on CPU, `PUSHUP_DEVICE=cpu`). On the first 8 sub20 images at 400 px (6 used, 2 skipped; the script lists the images with `--quality high`): `high` keeps the flat 255 backdrop exactly (100.00% exactly 255, all channels, lowest value 255) against 0.00% for `fast` on the same 6 images, so the one-level yellow shift of BL74 (and the BL104 snap step) belongs to `fast`; the `high` run took 81 s. Section "White backdrops through `high` (BL106, 2026-12-01)" in `docs/COLOR.md`, row 13 sentence pinned by `test/owner-decisions-numbers.test.js`, `test/bench-run-white-quality.test.js` (flag validation, one generated `high` run), README line, `docs/PERF.md` rows. The BL105 nits carried here are applied: the black-region figures are scoped to sub20 and the 60-image set, and the thresholds 20 and 40 are mentioned.

### [~] BACKLOG-2026-12-02-0300 — (claimed 2026-12-02, branch overnight/2026-12-02-BACKLOG-2026-12-02-0300) Add follow-up tasks BL107–BL109
- **Goal:** nothing on `main` is ready (GP1, T1a, T1b, T3c, T8 blocked; OD1–OD7 are in the owner's draft PR #289, not claimable; `src/` line coverage is 100%). The open measurement questions left are around the white-snap step of row 13 of `docs/OWNER_DECISIONS.md`.
- **Accept:** BL107–BL109 are in `TASKS.md` with a goal, verifiable acceptance criteria and a one-run scope; none is on the "never as a self-made task" list (`docs/OVERNIGHT_RUN.md` section 5).

