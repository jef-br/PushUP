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

### [blocked] OD1 — Licence research: can the owner use each model in a for-profit workflow? (research, no product code; owner-written 2026-11-28, D20)
- **Goal:** PushUP is never sold, but the owner uses it inside a workflow that earns money (D20). Find out, for each model, whether its licence allows that use. Owner instruction: use the deep-research skill (`anthropic-skills:deep-research`) when the session has it; otherwise research by hand with web search and fetch.
- **Models:** (1) **4x-UltraSharpV2-Lite** (candidate for `high`, T8): who published the weights, under which licence, where it is stated; whether the third-party Hugging Face ONNX conversion may be used, or whether we must convert it ourselves (`tools/build_rrdb_onnx.py` or a new converter, model-builder subagent); (2) **4x_foolhardy_Remacri** (shipped `high`, CC BY-NC-SA 4.0): does "NonCommercial" cover internal use inside a for-profit workflow (CC's own definition and FAQ, quoted); (3) **4xLSDIRCompactC3** (shipped `fast`, CC BY 4.0): confirm, and confirm the LSDIR training data terms do not add limits on the weights.
- **Accept:** (1) new `docs/LICENSE_REVIEW.md`: per model, the licence, the source links, the quoted lines that decide it, and a verdict in plain words: **fits**, **does not fit** or **unclear** (with what would settle it); a note that this is research, not legal advice; (2) decision rule, applied by this session (D11): Lite **fits** → set T8 to `[ ]` and record it on T8; otherwise T8 stays `[blocked]` with the reason; (3) if Remacri **does not fit** or is **unclear**, add a row to `docs/OWNER_DECISIONS.md` ("replace or remove Remacri as the `high` model") with the evidence; do **not** change `src/`, `models/` or `package.json` in this task; (4) `models/LICENSES.md` gets one line per model pointing to the review; (5) `npm test` passes.
- **Blocked 2026-12-09 on two hosts (PR #391, D31): the owner must allow `creativecommons.org` and `openmodeldb.info` in the session network settings.** Then a run quotes CC's NonCommercial definition and FAQ (Remacri) and the OpenModelDB licence lines in `docs/LICENSE_REVIEW.md`, changes the Remacri verdict if they say so, and sets this `[x]`. Done so far: `docs/LICENSE_REVIEW.md`: Lite does not fit, Remacri unclear (leaning no), LSDIRCompactC3 fits. T8 stays blocked; owner row 17 added. `creativecommons.org` and `openmodeldb.info` did not resolve (`ENOTFOUND` in the first run; the proxy now answers 403 for both) (not re-verified items are marked); allowing them would let a later run quote CC's FAQ and OpenModelDB.
- **Notes:** if the research tools cannot reach the sources (network allowlist), mark this `[blocked]` and list the exact hosts needed. Owner's licence criterion, in their words: "free license. pushup won't be sold to anybody. i will use it as part of my workflow, i make money from that workflow".

### [x] OD2 — Drop macOS: remove CoreML, the macOS CI job and the macOS docs (owner-written 2026-11-28, D19)
- **Done 2026-12-09 (PR #393, D25):** CoreML attempt, README row, `CLAUDE.md` phrase, owner row 15 and the test expectations changed; the macOS CI job and cpu pin were already gone on `main`.
- **Goal:** owner rule D19: Windows only, macOS out. Remove what exists only for macOS. Linux stays untouched (its status is still open, D19).
- **Accept:** (1) `src/index.js`: `gpuProviders` returns `[]` for `darwin` (no `coreml` attempt); no other provider or fallback change; (2) `.github/workflows/ci.yml`: the `test-os` job runs `windows-latest` only (the macOS entry and its `cpu` pin go); (3) README: the macOS arm64 row of the GPU table goes; the "Development" sentence names Windows only; any other "macOS"/"CoreML"/"Apple" text in README, `docs/` (current text, not history sections) and `package.json` is removed or says macOS is not supported (`grep -rniE "macos|coreml|darwin|apple"` before and after, both in the PR); `npm run test:slow`'s note may keep "Linux shell syntax"; (4) tests: `test/readme-gpu.test.js` expects `darwin`/`arm64` → `[]` and no macOS row; `test/ci-os.test.js` checks the job has Windows only; any device test that names `coreml` is changed to the new expectation (an expectation change required by D19, not a weakening); (5) `CLAUDE.md` (edit authorised by the owner for this task only): in "Model", drop ", CoreML (macOS arm64)" from the GPU provider list; (6) a D-number noting the removal (cite D19; D17's macOS half is superseded); (7) `npm test` passes and CI is green on all jobs on the final head.
- **Notes:** do not add an `os` field to `package.json` (it would block Linux installs, whose status is open).

### [x] OD3 — `CLAUDE.md`: reword the "main thread" sentence and pipeline step 3 (docs only; owner-written 2026-11-28, D20 rows 9 and 11)
- **Done 2026-12-09 (PR #392):** both sentences reworded as specified, rows 9 and 11 removed, `npm test` 844 pass / 0 fail.
- **Goal:** two `CLAUDE.md` sentences are wrong (`docs/OWNER_DECISIONS.md` rows 9 and 11). The owner authorises editing exactly these two sentences.
- **Accept:** (1) "Calls are async and run off the main thread, one at a time (each uses all CPU cores)." becomes a true sentence, e.g. "Calls are async and run one at a time (each uses all CPU cores); inference blocks the Node.js event loop for most of each call (`docs/PERF.md` EL1)."; no worker is added; (2) pipeline step 3 names where the mix comes from: `MODES.fast.lanczosMix` (0.2) and `MODES.high.lanczosMix` (0); `DEFAULT_LANCZOS_MIX` is only the fallback for an explicit `modelPath`; check both against `src/index.js`; (3) no other line of `CLAUDE.md` changes (`git diff --stat` and the diff in the PR); (4) rows 9 and 11 are removed from `docs/OWNER_DECISIONS.md`; (5) `npm test` passes.

### [x] F-20261210-0132 — Windows CI flake: `test/edges-args.test.js` wall-clock limit (found 2026-12-10)
- **Done 2026-12-10 (PR #395):** `edges-args` now asserts empty stdout + one stderr line (speed-independent proof no model ran); wall-clock backstop raised 2000 → 15000 ms. Same backstop raised 5000 → 15000 ms in the other Node-spawning arg tests (arena-cold-args, worker-args, eventloop-args, edges-real, memory-creep-args, threads-profile-args).
- **Goal:** `test-os (windows-latest)` fails intermittently in `test/edges-args.test.js` ("took 2120–2643 ms: the model must not start", limit 2000 ms): seen on PR #391 twice (docs-only) and on `main` after the PR #392 merge, while the same job passed on other heads. The cause is process start-up time on a loaded Windows runner, not a bug in `bench/edges.js`.
- **Accept:** (1) the 2 s limit is replaced by a check that does not depend on speed, e.g. the child exits 1 and its stderr shows that no model file was opened or no `onnxruntime` session was created (an env flag or a check on stdout/stderr, whichever `bench/edges.js` allows without changing its output), or the limit is raised well above runner start-up with the reason stated, while still catching a model run (a model run takes tens of seconds); (2) every other assertion in the test stays; (3) other tests with a `< 2000` ms limit (`grep -rn "elapsed <" test/`) are listed in the PR and given the same treatment if they spawn Node; (4) `npm test` passes; CI green on three consecutive pushes or re-runs is not required, but the PR names the evidence the check is stable.
- **Notes:** do not delete or skip the test.

### [x] OD4 — Reject `upscale_factor` below 1.0 (contract change; owner-written 2026-11-28, D20 row 7)
- **Done 2026-12-10 (PR #396, D26):** factors < 1.0 throw RangeError; downscale and tiny-factor tests removed (owner removed that behaviour); bench/cold.js and bench/profile.js still accept `--factor` > 0, so a value below 1 now fails at the first call (not changed here).
- **Goal:** owner: "upscale_factors below 1.000 are rejected". Today factors in (0, 1) shrink the image (BK5, `test/downscale.test.js`) and tiny factors give 1×1 (R14).
- **Accept:** (1) `upscale` throws `RangeError` (message names the value and the rule `>= 1`) for a factor `< 1.0`; `1.0` and the default still work; NaN, infinities, non-numbers and `<= 0` keep throwing `RangeError` as today; (2) contract row updated in `CLAUDE.md` (edit authorised by the owner for that one table row: "`upscale_factor` | Default `1.0`, must be `>= 1.0`, else `RangeError`. Output largest side = …") and in the README contract table; (3) tests: factors `0.999`, `0.5`, `0.001` → `RangeError`; `1.0` → same size; the BK5 downscale tests in `test/downscale.test.js` are replaced by these (the owner removed that behaviour; say so in the PR), the 1 px floor case of R14 likewise; `docs/CONTRACT_TESTS.md` and `test/contract-numbers.test.js` follow; (4) bench scripts that call with a factor below 1 are listed in the PR and changed or noted; (5) a D-number; row 7 removed from `docs/OWNER_DECISIONS.md`; (6) `npm test` passes. No quality gate needed (factors >= 1 give the same bytes as before; show it on 3 images at 1.0 and 2.5).

### [x] OD5 — Require Node.js >= 22, drop Node 20 from CI (owner-written 2026-11-28, D20 row 4)
- **Done 2026-12-10 (PR #397, D27).**
- **Goal:** Node 20 is end-of-life since April 2026; the owner said yes.
- **Accept:** (1) `package.json` `engines.node` is `>=22`, the lockfile root agrees; (2) the CI `test` matrix drops 20 (keeps 22 and 24); (3) README install/requirements text agrees; (4) `test/node-versions.test.js` (and any other test reading these) passes with the new values; (5) a D-number superseding the Node part of D13; row 4 removed from `docs/OWNER_DECISIONS.md`; (6) `npm test` passes, CI green.

### [x] OD6a — JSON config file for `quality` and `device`, env vars kept as a temporary override (split from OD6, 2026-12-10)
- **Done 2026-12-10 (PR for branch `overnight/2026-12-10-OD6a`, D28):** `src/index.js` reads `PUSHUP_CONFIG` / `./pushup.config.json` on every call (keys `quality`, `device`; bad JSON, unknown key, bad value, unreadable `PUSHUP_CONFIG` file → `RangeError` naming the file and key); no file = defaults, same bytes. `PUSHUP_QUALITY` / `PUSHUP_DEVICE` still work and win over the file for their key (temporary). New `test/config-file.test.js`; README documents the file.

### [x] OD6 — Move tests and bench scripts to the config file, then remove the env vars (rest of the original OD6; OD6a did the file support) (owner-written 2026-11-28, D20 row 5)
- **Done 2026-12-11 (PR #401, D32):** all of `test/`, `bench/`, CI and `scripts/test-times.js` use the config file; the env override is gone from `src/index.js`; README table and `CLAUDE.md` "Model" sentence updated. Left for the owner: `docs/OVERNIGHT_RUN.md` line 82 still names the two variables (owner-only file). Past measurement notes in `docs/` keep the commands as run. OD6b is now ready.
- **Goal:** owner: "Use one config file for everything. Merge any existing config into this one file (ideally a json or similar)." Today the settings are the environment variables `PUSHUP_QUALITY` and `PUSHUP_DEVICE` (D9). (`PUSHUP_SLOW_TESTS` and `PUSHUP_SMOKE_NPM_ARGS` are test/CI switches, not PushUP settings, and stay.)
- **Accept:** (1) settings are read from a JSON file: the path in `PUSHUP_CONFIG` if set, else `pushup.config.json` in `process.cwd()`, else built-in defaults (no file = today's default behaviour, same output bytes); keys `quality` (`auto|fast|high`) and `device` (`auto|cpu|gpu`), values and defaults as today; (2) the file is read on each call, so a change applies to the next call without a restart (as the env vars do today, `test/env-per-call.test.js`); (3) bad JSON, an unknown key or a bad value: handled the same way a bad env value is handled today (read `resolveEngine` first and keep that behaviour), with a message that names the file and the key; (4) `PUSHUP_QUALITY` and `PUSHUP_DEVICE` are removed (one place for settings); tests that set them now write a temporary config file and pass its path in `PUSHUP_CONFIG`; every such test keeps its assertions; (5) README "Quality modes and GPU" documents the file with an example; `CLAUDE.md` "Model" sentence that names the two env vars is updated to name the file (edit authorised by the owner for that sentence); (6) a D-number (supersedes the env-var part of D9); (7) `npm test` passes, CI green.
- **Remaining after OD6a:** points (4)–(7) above: 64 `test/*.test.js` files and 25 `bench/` scripts (plus `.github`, `scripts/`, 9 docs files) still set `PUSHUP_QUALITY`/`PUSHUP_DEVICE`; migrate them to a temporary config file + `PUSHUP_CONFIG` (bench scripts that start a child process for a model write the file for the child), then delete the env override from `readSettings` in `src/index.js` and its test in `test/config-file.test.js`, update the README variable table, the `CLAUDE.md` "Model" sentence (owner-authorised) and `test/readme-env.test.js`. A shared helper in `test/` would keep the migration mechanical. Consider doing it in two PRs (tests, then bench).
- **Notes:** the `upscale` signature does not change.

### [x] OD6b — Config toggle for multi-process mode, off by default (owner-written 2026-11-28, D20 row 5; needs OD6)
- **Goal:** owner: "Keep as-is, provide a boolean toggle via a config file." P4 (`docs/PERF.md`, D15) measured several one-thread processes giving 9–15 % more model calls per second at about 3.5× the latency per image.
- **Accept:** (1) config key `multiProcess` (boolean, default `false`); `false` = exactly today's behaviour and bytes; (2) `true` = calls are spread over N workers (child processes or `worker_threads`, the run picks and says why), each with 1 intra-op thread, N = available cores, so up to N calls run at once; output bytes equal to the default path for the same input and mode; (3) tests: bytes equal on/off; with `true`, N concurrent calls overlap (timing-free check, e.g. worker ids); a bad value handled as in OD6; (4) measured on this sandbox like P4 (calls/s and median latency, `fast`, on and off) and put in the PR and `docs/PERF.md`; peak RSS with `true` reported; (5) README documents the toggle, its latency cost, and the memory per worker (about 1 GB `fast`, 1.5 GB `high` at 800 px), with a warning that on the owner's 8 GB server `high` with many workers may not fit; (6) a D-number reopening D15; (7) `npm test` passes, CI green.
- **Done 2026-12-11 (PR #404, D33):** `multiProcess` key, `src/pool.js` + `src/worker.js` (worker_threads), `test/multiprocess.test.js`, `bench/multiprocess.js`, numbers in `docs/PERF.md`.
- **Latency (D22, 2026-12-09):** with the toggle on, each image takes about 3.5× longer, so `fast` at 800 px would miss the owner's 3 s target; the README says this plainly and the toggle stays off by default.

### [x] OD7 — README: document the colour noise on neutral and white backdrops (docs only; owner-written 2026-11-28, D20 row 13)
- **Done 2026-12-10 (PR #399, D29).**
- **Goal:** owner: leave the pipeline as it is, document the limit, pick it up when useful.
- **Accept:** (1) README "Known limits" gets a short entry: `fast` adds faint colour noise on flat grey/neutral backdrops (share of pixels with channel spread >= 3: 16.3 % against 0.2 % for Lanczos at 400 px; `high` 50.4 %), on flat coloured backdrops, and turns pure white 255 into about (254, 254, 255); link `docs/COLOR.md`; say no fix ships and why (the tested grey step fails the quality gate at 800 px); (2) row 13 of `docs/OWNER_DECISIONS.md` is removed, and `test/owner-decisions-numbers.test.js` is re-targeted so it checks the README entry's figures against `docs/COLOR.md` (keep the check; do not delete it); (3) `npm test` passes.

### [x] OD8 — Linux is build-and-test only: remove the Linux CUDA attempt (owner-written 2026-12-09, D23)
- **Done 2026-12-10 (PR #400, D30):** `gpuProviders` is `['dml']` on Windows, `[]` elsewhere; `.npmrc` skips the CUDA download; stub tests use `_setPlatform('win32')`; new `test/linux-quiet.test.js`; README and `CLAUDE.md` updated; owner row 10 removed.
- **Goal:** the owner ruled (D23) that this cloud sandbox (Linux) is the only place PushUP is developed, and that it
  is deployed only on Windows: first a Dell Precision 5580 laptop, then GPU-less Windows servers; GPUs are added
  once it is proven to work. The CUDA provider on Linux x64 serves no target and makes `auto` print a red
  onnxruntime error line in the sandbox (GP1).
- **Accept:** (1) `gpuProviders` returns `[]` on Linux (no `cuda` attempt), so `auto` on Linux is the CPU `fast`
  path and writes nothing to stderr; `dml` on Windows is unchanged; (2) installs skip the CUDA download (for example
  `onnxruntime-node-install-cuda=skip` in a committed `.npmrc`; check `npm ci` and `pack-smoke` still work); (3) the
  tests that stubbed a CUDA attempt on Linux (`test/device-fallback.test.js`, `test/device.test.js`, named in row 10
  of `docs/OWNER_DECISIONS.md`) exercise the same fallback logic through a stubbed Windows/`dml` provider instead,
  assertions unchanged in meaning; a new test checks `auto` on Linux is quiet (no stub); (4) README: the GPU table
  names Windows (DirectML) only and says Linux is supported for development and CI only; the CUDA paragraph goes;
  `CLAUDE.md` "Model" GPU provider list loses "CUDA (Linux x64)" (edit authorised for that phrase); (5) a D-number
  citing D23; (6) `npm test` passes, CI green (Ubuntu CI stays: it is where tests run).
- **Notes:** do this before or together with OD2 if they touch the same lines; neither changes Windows behaviour.

### [blocked] T3c — Repeat the published-sample comparison for more vendors
- **Blocked 2026-12-12 (PR #406):** tried `letsenhance.io`, `pixelcut.ai`, `picsart.com`, `topazlabs.com`, `upscale.media` with curl (proxy 403, "not in the session's network settings") and `letsenhance.io` with the web fetch tool (`ENOTFOUND`). Hugging Face and PyPI are reachable, but no vendor-labelled before/after pairs were found there. Owner action needed: allow at least three of those hosts (and their image CDNs), or name a reachable page that shows a vendor's real before/after pair. `claid.ai` is reachable (already compared).
- **Goal:** add Let's Enhance, Pixelcut, Picsart, Topaz, Upscale.media samples to
  `docs/SAAS.md` with `bench/saas/compare_published.py` (one entry per vendor).
- **Blocked on:** reaching the vendors' sample images. **Owner (2026-12-09, D23): no hosts will be added to the
  allowlist; find another way:** take relevant before/after image pairs from wherever the run can reach them
  (web search and fetch tools, Hugging Face, reviews or comparison articles that show a vendor's before and after).
  Each pair must be a real before/after of the same vendor's output; record its source URL in `docs/SAAS.md`.
  Vendor images stay out of git (`bench/out/saas/`, copyrighted), as for the first vendor.
- **Accept:** at least 3 of the 5 vendors compared as in `docs/SAAS.md`, each with its source; vendors with no
  reachable pair are listed with what was tried. If no vendor is reachable at all, mark `[blocked]` with that list.

### [blocked] T8 — Consider UltraSharpV2-Lite as the `high` model (owner decision)
- **Blocked (OD1 partly done 2026-12-09, D31; OD1 itself still blocked):** Lite is CC BY-NC-SA 4.0 and does not fit the for-profit workflow
  (`docs/LICENSE_REVIEW.md`). Stays blocked unless the author permits it.
- **Decision rule (owner, 2026-12-09, D23):** switch `high` to UltraSharpV2-Lite if its perceptual quality is on
  par with Remacri or better: on `bench/out/sub20` at 400 and 800 px (`PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu`),
  GMSD no more than 0.001 worse than Remacri at each size, and the texture comparison of `docs/TEXTURE.md` not
  worse. The session applies this rule itself (D11); if it fails, keep Remacri and record the numbers.
  Latency (D22): on CPU `high` takes 14–58 s per image, far over the 3 s target; T8 only changes what a GPU runs.
- **Why:** T7 found it better than Remacri on GMSD/PSNR, 1.7x faster on CPU, 3x less memory
  (`docs/TEXTURE.md`). Changing a default model needs an owner-written decision.
- **Then:** verify the license of the Lite weights (no OpenModelDB
  entry; the HF ONNX is a third-party conversion), build the ONNX ourselves or record upstream
  hash, run the quality gate (`PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu`), update README and
  `models/LICENSES.md`.

### [blocked] T1a — Measure how well text on packaging survives (research, no product code)
- **Blocked 2026-12-12 (PR #406): no licence-clean source of product photos with text was reachable.** Tried: Wikimedia Commons (`commons.wikimedia.org`, `upload.wikimedia.org`: proxy answers 403, not in the network allowlist); Hugging Face dataset search for product/packaging/grocery/cosmetics/food/e-commerce images under CC0 / CC BY / MIT. Found only: Open Food Facts image datasets (`openfoodfacts/*`: CC BY-SA 3.0/4.0, ODbL; share-alike is outside the task's CC0/CC BY/public-domain rule); `Innovatiana/innv-cosmetics-dataset-for-retail` (CC BY 4.0 label, but shelf video frames whose README says the rights to the content belong to the brands/owners, 1.7 GB zip; the label cannot be relied on for redistribution); `C0casio45/french-grocery-aisles` (CC0, shelf photos, text far too small for 1000 px crops, not checked image by image); `Matthijs/snacks` (CC BY 4.0, food photos not packaging); `Qdrant/hm_ecommerce_products` (clothing, H&M copyright behind a CC BY label). **Owner action needed, either:** (a) allow `commons.wikimedia.org` and `upload.wikimedia.org` (Commons has CC0/CC BY/PD packaging photos with author and licence per file), or (b) accept CC BY-SA images (Open Food Facts) for this research set, or (c) name a source. Then a run builds the set by the OCR-independent rule written first (e.g. "files in a food-packaging category"), and measures as specified.
- **Unblocked 2026-11-28 (owner, D20 row 2): option (a)** — add a text-rich image source to the set by an
  OCR-independent rule (the rule must not look at OCR results; e.g. a product category known for labels).
- **How (owner, 2026-12-09, D23):** collect product photos with text on the packaging online, **add them to the
  repo**, then continue the measurement. Only images whose licence allows redistribution (CC0, CC BY, public
  domain); list each with source URL, author and licence in a `LICENSES.md` next to them; keep the set small
  (about 20–30 images, longest side 1000 px, under 20 MB in total). Choose them by the OCR-independent rule above,
  written down before looking at OCR results.
- **Was blocked (noted on `main` 2026-11-14 by this PR; details on branch `overnight/2026-11-10-T1a`, PR #19):** the fixed protocol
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
- **Blocked on:** T1a being finished. **Owner (2026-12-09, D23): continue with T1b once T1a is resolved.** The
  session that finishes T1a sets T1b to `[ ]` and splits it into sub-tasks here (detector, text model, compositing,
  tests, benchmark), using T1a's numbers to decide where to focus. Any default change still passes the quality gate
  and the latency target (D22: under 3 s per image).

### [split] T1 — Text-on-packaging upscaler → see T1a (measure) and T1b (build).

### [blocked] BL142b — `upscale()` under the event-loop probe at 1 and 2 threads in `high` mode (split from BL142)
- **Goal:** measure the whole `upscale()` call (not a bare tile run) with the probe at 1, 2 and 4 threads, `high`, 400 px.
- **Blocked on:** an owner decision. `src/index.js` fixes `intraOpNumThreads` at `os.availableParallelism()` and `bench/eventloop.js --threads` only changes the bare `tile.run` rows. A way to set the thread count for `upscale()` (a setting or a test hook) is an owner decision (D15, `docs/OWNER_DECISIONS.md`). When it exists: add `--threads` to the `upscale()` row of `bench/eventloop.js`, run `node bench/eventloop.js --quality high --sizes 400 --calls 1 --threads 1,2,4`, put the rows under EL3, remove the remaining gap from the EL3 "Not measured" line.

### [x] BACKLOG-2026-12-12-0610 — (done 2026-12-12, tasks BL158–BL160 below) Add three follow-up tasks BL158–BL160 from the `multiProcess` mode (OD6b, D33), whose tests cover only `fast` on one happy path
- **Goal:** `test/multiprocess.test.js` has six tests; the batch, ownership, worker-death and `high` paths that the default engine has tests for are not covered with `multiProcess: true`.
- **Accept:** BL158–BL160 below are in this file, each with a goal, verifiable acceptance criteria and a one-run scope; `npm test` passes.

### [x] BL158 — (done 2026-12-12, test/multiprocess-batch.test.js) Test: `multiProcess: true` keeps the batch rules (reject alone, own output, input untouched)
- **Goal:** `test/batch-reject.test.js`, `test/output-ownership.test.js` and `test/input-reuse.test.js` pin these rules for the default engine only. With `multiProcess: true` calls overlap on different workers and the result crosses a thread boundary, so each rule could break there without a test noticing.
- **Accept:** (1) a new `test/multiprocess-batch.test.js` (config file written like `test/multiprocess.test.js`, `_reset()` in `test.after`, CPU `fast`, images 400x40 so it stays fast) with four tests: (a) a batch of 6 started at once, one with an invalid factor and one with `arr` of the wrong type in the middle, rejects only those two with the same errors as the default engine and returns the other four equal byte for byte to a `multiProcess: false` run; (b) the batch's returned arrays are independent: writing to one changes no other (`buffer` not shared, `byteOffset` 0, `byteLength === length`); (c) the input arrays are byte-identical after the calls; (d) 8 calls of different sizes (400x40, 500x60, 400x80) each return the dimensions of their own input. (2) `docs/CONTRACT_TESTS.md` lists the new file under the contract rule it pins, if one fits (`test/contract-tests.test.js` checks that every listed test exists). (3) `npm test` passes; no `src/` change.
- **Notes:** if a rule really breaks under `multiProcess`, that is a finding: record it with the output and add an `F-<date>-<HHMM>` task instead of editing the test.
- **Done (2026-12-12):** `test/multiprocess-batch.test.js`, four tests, all pass with no `src/` change: the rules hold under `multiProcess: true` (rejections match the default engine's class and message, good calls are byte-equal to the default engine, outputs own their buffers and are independent, inputs untouched, sizes follow each input).

### [x] BL159 — (done 2026-12-12, test/multiprocess-crash.test.js + src/pool.js `_workers`) Test: a worker that dies in the middle of a job rejects only that call, and the next call works
- **Goal:** `src/pool.js` handles a worker `error` / `exit` while a job is in flight (`dead()`), re-spawns on the next job and keeps `stats.inFlight` right. No test kills a worker; only a job that throws inside a live worker is tested.
- **Accept:** (1) a test in `test/multiprocess.test.js` or a new `test/multiprocess-crash.test.js` that starts one real job, then ends its worker while the job runs (use only what `src/pool.js` already exports; if a hook is needed add one underscore-named export to `src/pool.js` that returns the live worker records, described in the PR) and asserts: the call rejects with an `Error` (message names the worker or the pool), a second job started at the same time on another worker still resolves with the right bytes, `pool.stats.inFlight` is 0 afterwards, and a call made after the crash resolves (a new worker is spawned, `pool.stats.spawned` went up by one). (2) A second test: `close()` while a job is in flight rejects it with "pool closed" and leaves `inFlight` 0. (3) `docs/CONTRACT_TESTS.md` lists a new file if a contract rule fits. (4) `npm test` passes, and the new tests take under 20 s on the CI runners (Windows included).
- **Notes:** do not add a sleep to wait for the job to start; wait for `stats.inFlight` to reach the number you expect, with a timeout.
- **Done (2026-12-12):** `test/multiprocess-crash.test.js` (2 tests, about 5.7 s): ending a worker mid-job rejects only that call ("worker stopped"), the other call returns the solo bytes, `inFlight` is 0, and two calls made afterwards work with `spawned` up (the survivor takes one, a fresh worker the other; a single later call would reuse the idle survivor, so `spawned` would not change); `close()` mid-job rejects with "pool closed". One test-only export `_workers` in `src/pool.js` (returns the live worker records); no behaviour change. No `docs/CONTRACT_TESTS.md` row: no contract rule fits.

### [x] F-20261213-0030 — (done 2026-12-13, PR #412) `test/multiprocess-crash.test.js` aborts the test process now and then (found 2026-12-12)
- **Found:** CI `test (24)` on PR #411 (head 4dfbfec, docs only): `terminate called after throwing an instance of 'Napi::Error'`, then `✖ test/multiprocess-crash.test.js`. One local `npm test` on `main` failed once as well; 8 isolated runs of the file passed. Cause: the test ends a worker with `terminate()` (and `pool.close()`) while onnxruntime is running inference inside it; that is a race in the native module that kills the whole process.
- **Done (2026-12-13):** `src/worker.js` `_test` field (`exit`, `hold`; no effect when absent); the two tests use it instead of `terminate()`/`close()` during inference; same assertions; file passed 20 runs in a row. Narrowed on purpose: the tests no longer end a worker in the middle of an onnxruntime run (the race is avoided, not fixed). Residual risk, not covered: `pool.close()` with `force` while a real inference is running can still abort the process; add a task if that path is ever used with live calls.
- **Goal:** the same pool behaviours are tested without ending a worker in the middle of a native inference run.
- **Accept:** (1) `src/worker.js` accepts a test-only job field `_test`: `'exit'` ends the worker thread with `process.exit(1)` before any session or inference is used, `'hold'` never replies; no change when it is absent; (2) `test/multiprocess-crash.test.js` uses them: one call on a worker that exits rejects (`worker stopped`), the other real call returns the solo bytes, `inFlight` 0, two later calls work and `spawned` went up; a held call is rejected with `pool closed` by `close()` and `inFlight` is 0; (3) no assertion is dropped; (4) `npm test` passes, the file passes 20 runs in a row.

### [x] BL160 — (done 2026-12-12, PR #411) Measure `multiProcess` in `high` mode at 400 px (measurement, no product code)
- **Goal:** D33 and `docs/PERF.md` give the `multiProcess` cost for `fast` (+2–10 % calls/s, about 3x latency, about 3x RSS). `high` was not measured: its session is 67 MB and one call peaks near 0.9 GB, so several workers could cost far more memory than the `fast` figures suggest. The owner reads these numbers before turning the setting on.
- **Accept:** (1) `bench/multiprocess.js --quality high` already exists as a flag: run `node bench/multiprocess.js --quality high --size 400x300 --seconds 60 --single 3` on this sandbox (CPU), `multiProcess` false and true, and put the table (latency median, calls/s, peak RSS; the caller count is `availableParallelism`, state it in the machine line) in `docs/PERF.md` next to the `fast` rows, with the machine line and the command. (2) If the flag does not pass `high` through to the child or to the config file, fix `bench/multiprocess.js` (a test in `test/bench-run-*.test.js` keeps the default `fast` output unchanged). (3) One sentence on the result in README "Known limits" only if README has a `multiProcess` sentence to update (`test/readme-*.test.js` stays green). (4) State in the PR whether the peak RSS of `high` with `multiProcess: true` exceeds the sandbox's memory; if the run is killed, record that as the result with the `dmesg`/exit code evidence and the largest worker count that did finish.
- **Done (2026-12-12):** `docs/PERF.md` has the `high` 400 px table: calls/s equal (0.09), single call 11.0 s → 41.3 s, peak RSS 1270 → 4767 MB (fits the 15 GB sandbox, nothing killed); README sentence extended. `bench/multiprocess.js` already passes `--quality`; no code change.
- **Notes:** `high` is about 30x slower than `fast`, so 60 s of load gives few calls: say so next to the table. The run takes about 5–10 minutes; the quality gate does not apply (no output change).

### [x] BL127 — Does the suite pass on the newest Node release? (measurement, no product code)
- **Goal:** `package.json` says `engines.node >=20.9` and CI runs Node 20, 22 and 24. Nobody has recorded whether `onnxruntime-node` and `sharp` install and the suite passes on the newest release. The sandbox has Node 22; the newest can be fetched with `npx -y node@<major>` (the `node` package on npm) if the network allows.
- **Accept (rewritten 2026-12-11, owner session, D21/D24):** (1) do **not** download or run a Node binary in the sandbox (refused twice); add the newest Node major (26) to the CI test matrix in `.github/workflows/ci.yml` (and any test that pins the matrix) — a D21 decision, record it as a D-number; (2) read the result from the PR's CI run: install result and pass/fail per job, and the name of any failing test file; put it in a "Newer Node releases (BL127)" line in README "Development"; (3) if the Node 26 job fails on a real incompatibility, take 26 back out of the matrix before merging, record the failure there, and add an `F-<date>-<HHMM>` task when it is a `src/` bug; (4) no `package.json`/`engines` or `src/` change; `npm test` passes.
- **Notes:** a failure that is a real incompatibility is a finding, not a reason to edit a test; record it with the output and, if it is a `src/` bug, as an `F-<date>-<HHMM>` task.
- **Done 2026-12-11 (PR #405, D34):** Node 26 added to the CI `test` matrix; v26.13.1 installed and passed (865 tests, 857 pass, 0 fail, 8 skipped); README "Development" has the line.
- **History:** fetching Node 26 locally was refused by the session's permission classifier on 2026-12-05 (`npx -y node@26`, PR #349) and 2026-12-11 (`npm pack node-linux-x64@26.15.0`, PR #402); hence the CI route.

### [x] BACKLOG-2026-12-13-0241 — (done 2026-12-13, tasks BL161–BL164 below) Add follow-up tasks BL161–BL164 from the `multiProcess` mode (OD6b, D33) and the pool
- **Goal:** every task is done or blocked; `multiProcess: true` is tested only in `fast` mode with 0-padding strides, and its idle close and `high` memory at 800 px are unchecked.
- **Accept:** BL161–BL164 are in this file, each with a goal, verifiable acceptance criteria and a one-run scope; `npm test` passes.

### [x] BL161 — (done 2026-12-13, test/multiprocess-high.test.js) Test: `multiProcess: true` gives the default engine's bytes in `high` mode
- **Goal:** `test/multiprocess.test.js` compares `multiProcess` true and false only in `fast`. `high` tiles the image (192 px, pad 16) inside the worker, uses a 67 MB session and no Lanczos mix; nothing checks that the worker path gives the same bytes there.
- **Accept:** (1) a new `test/multiprocess-high.test.js` (config file written like `test/multiprocess-batch.test.js`, CPU, `quality: 'high'`, `_reset()` in `test.after`) with an image of about 400x40 (several tiles wide) and factor 1.5: the `multiProcess: true` output equals the `multiProcess: false` output byte for byte, with the same `stride_out` and length; (2) a second test: two calls started at once with different images each return the bytes of their own solo run; (3) the file takes under 60 s on the CI runners (Windows included; keep the images small, `high` is about 30x slower than `fast`); (4) `npm test` passes; no `src/` change.
- **Notes:** if the bytes differ, that is a finding: record the first differing offset and add an `F-<date>-<HHMM>` task instead of editing the test.
- **Done (2026-12-13):** `test/multiprocess-high.test.js`, two tests, about 21 s locally (4 vCPU), no `src/` change: `high` with `multiProcess: true` gives the default engine's bytes and stride (400x40, factor 1.5), and two overlapping calls each equal their own solo run.

### [x] BL162 — (done 2026-12-13, test/multiprocess-stride.test.js) Test: `multiProcess: true` handles padded strides and odd sizes like the default engine
- **Goal:** the contract allows `stride = width * 3 + 0..2`; `test/padding-high.test.js` and `test/aspect.test.js` pin that for the default engine. The worker path receives `arr` and `stride` over a thread boundary and was only tested with `stride = width * 3`.
- **Accept:** (1) a new `test/multiprocess-stride.test.js` (CPU `fast`, 400x40 and similar small images): for strides `width*3`, `+1`, `+2` and for widths 401, 403 and a 400x41 image, the `multiProcess: true` output equals the `multiProcess: false` output byte for byte, and `stride_out === out_width * 3`; (2) the padding bytes of the input hold random values in one case and the output is the same as with zero padding; (3) under 20 s on CI; (4) `npm test` passes; no `src/` change.
- **Notes:** a mismatch is a finding (record it, add an `F-<date>-<HHMM>` task), not a reason to edit the test.
- **Also:** add the new file to the docs/PERF.md "Test suite time" table (re-sort, recompute Total and shares, update the total in the intro); `test/suite-time.test.js` fails without it.
- **Done (2026-12-13):** `test/multiprocess-stride.test.js`, 7 tests, about 2.6 s, no `src/` change: for 400x40 with padding 0/1/2, 401x40, 403x40 with padding 2 and 400x41 with padding 1, `multiProcess: true` gives the default engine's bytes and `stride_out = out_width * 3`; random padding bytes give the same output as zero padding. No mismatch found.

### [x] BL163 — (done 2026-12-13, test/multiprocess-idle.test.js) Test: the `multiProcess` pool closes itself when idle and a later call works
- **Goal:** `src/pool.js` closes its workers `IDLE_MS` (1 s) after the last call because live ORT worker threads keep Node from exiting. No test checks the idle close or the restart after it, though the comment calls it what lets the process end.
- **Accept:** (1) a new `test/multiprocess-idle.test.js`: after one `multiProcess: true` call, wait (poll `pool.stats` and `pool.idle()` with a 10 s timeout, no fixed sleep) until the workers are gone (`pool._workers()` is empty); `stats.inFlight` is 0; a following call resolves with the same bytes as the first and `stats.spawned` went up; (2) a child-process test (like `test/exit.test.js`): a script that makes one `multiProcess: true` call and does nothing else exits by itself with code 0 within 15 s; (3) under 30 s on CI; (4) `npm test` passes; no `src/` change.
- **Notes:** a test must not rely on exact timing; only on "within the timeout".
- **Also:** add the new file to the docs/PERF.md "Test suite time" table (re-sort, recompute Total and shares, update the total in the intro); `test/suite-time.test.js` fails without it.
- **Done (2026-12-13):** `test/multiprocess-idle.test.js`, 2 tests, about 3 s, no `src/` change: within the poll after a call the workers are gone (`_workers()` empty, `inFlight` 0), the next call spawns a new worker and returns the same bytes; a child that makes one `multiProcess` call exits by itself with code 0. Suite-time table updated (143 files, 390.8 s).

### [x] BL164 — (done 2026-12-13) Measure `multiProcess` in `high` mode at 800 px with 2 workers (measurement, no product code)
- **Goal:** BL160 measured `high` at 400 px (peak RSS 4.8 GB for 4 workers) and says 800 px was not measured; the owner's server has about 8 GB and README budgets 1.5 GB per `high` process at 800 px. The owner reads this before turning the setting on.
- **Accept:** (1) with `bench/multiprocess.js --quality high --size 800x600 --seconds 120 --callers 2 --single 2` (check that `--callers` exists, as `bench/multiprocess.js` reads it), `multiProcess` false and true, put the table (latency median, calls/s, peak RSS) in `docs/PERF.md` next to the BL160 rows, with the machine line and the command; (2) state in the PR whether the peak RSS fits this sandbox's memory; if the run is killed, record that with the exit code and `dmesg` evidence and stop (no retry with more workers); (3) one sentence in the README `multiProcess` paragraph (config section) only if it already quotes the BL160 figures (`test/readme-*.test.js` stays green); (4) `npm test` passes; no `src/` change.
- **Notes:** the run takes about 10 to 15 minutes; the quality gate does not apply (no output change). Say next to the table that 120 s gives only a few calls.
- **Done (2026-12-13):** `docs/PERF.md` has the `high` 800 px table (2 callers): single call 54.9 s → 190.2 s, peak RSS 1556 → 3082 MB, 4 and 2 calls in 120 s (too few to compare calls/s); fits the 15 GB sandbox, exit code 0, nothing killed. README `multiProcess` paragraph extended. No `src/` change.

### [x] BACKLOG-2026-12-13-0642 — (done 2026-12-13, tasks BL165–BL168 below) Add follow-up tasks BL165–BL168 from the `multiProcess` pool (OD6b, D33)
- **Goal:** every task is done or blocked; the pool's queue limit, session reuse across modes, GPU bypass and error path are untested.
- **Accept:** BL165–BL168 are in this file, each with a goal, verifiable acceptance criteria and a one-run scope; `npm test` passes.

### [x] BL165 — (done 2026-12-13, test/multiprocess-queue.test.js) Test: more `multiProcess` calls than cores queue instead of spawning more workers
- **Goal:** `src/pool.js` spawns at most `os.availableParallelism()` workers and queues the rest (`waiting`). No test starts more calls than cores, so a regression that spawns a worker per call (memory use of about 1 GB each in `fast`) would pass.
- **Accept:** (1) a new `test/multiprocess-queue.test.js` (config file written like `test/multiprocess-batch.test.js`, CPU `fast`, images 400x40, `_reset()` in `test.after`): `availableParallelism() + 3` calls started at once all resolve with the default engine's bytes for their own input (use 2 distinct inputs); (2) `pool.stats.maxInFlight <= availableParallelism()`, `pool._workers().length <= availableParallelism()`, `pool.stats.spawned - spawnedBefore <= availableParallelism()`, and `pool.stats.inFlight` is 0 at the end; (3) under 20 s on CI; (4) add the file to the docs/PERF.md "Test suite time" table (re-sort, recompute Total and shares, update the file count and total in the intro, and add the file to the sentence on rows added later, as BL161–BL163 did); (5) `npm test` passes; no `src/` change.
- **Notes:** a runner with 1 core still runs the test (it only checks the limits). A broken limit is a finding: record it and add an `F-<date>-<HHMM>` task instead of editing the test.
- **Done (2026-12-13):** `test/multiprocess-queue.test.js`, 1 test, about 1 s, no `src/` change: `cores + 3` calls on 2 inputs all equal the default engine's bytes; `maxInFlight`, workers alive at once (sampled every 5 ms) and spawns stay within `availableParallelism()` (4 here); `inFlight` 0 at the end.

### [x] BL166 — (done 2026-12-13, test/multiprocess-modes.test.js) Test: `multiProcess: true` keeps one session per model inside a worker when the mode changes between calls
- **Goal:** `src/worker.js` caches one session per `modelPath`. Nothing checks that alternating `fast` and `high` calls in the same process (the config file is read on each call) return each mode's own bytes with `multiProcess: true`, or that a worker that served `fast` then `high` still gives `fast` bytes afterwards.
- **Accept:** (1) a new `test/multiprocess-modes.test.js` (CPU, 400x40 image, factor 1.0, `_reset()` in `test.after`): calls in the order `fast`, `high`, `fast`, one at a time with the config file rewritten between them, each equal byte for byte to the same call with `multiProcess: false`; the `fast` and `high` outputs differ from each other (so the test cannot pass by returning one result twice); (2) compute the three `multiProcess: false` baselines first (a non-worker call closes the pool, `src/index.js`), then make the three `multiProcess: true` calls, so a worker that served `fast`, then `high`, then `fast` again is what is tested; `pool.stats.spawned` went up by 1 over the three calls (one worker serves all of them, as an idle worker is reused); (3) under 60 s on CI (`high` is about 30x slower than `fast`); (4) docs/PERF.md "Test suite time" table updated as in BL165; (5) `npm test` passes; no `src/` change.
- **Notes:** the idle close (1 s) can end the worker between calls on a slow runner; if `spawned` is higher for that reason, assert the `spawned` delta is `<= 3` instead and say why in a comment (no sleeps either way).
- **Done (2026-12-13):** `test/multiprocess-modes.test.js`, 1 test, about 9.4 s, no `src/` change: `fast`, `high`, `fast` with `multiProcess: true` each equal the default engine's bytes and stride for that mode, `fast` and `high` differ, the two `fast` calls are equal; one worker served all three here (`spawned` +1). The assertion allows 1–3 spawns (the 1 s idle close can end the worker between calls on a slow runner), as the task notes allow.

### [x] BL167 — (done 2026-12-13, test/multiprocess-gpu.test.js) Test: a GPU call is never sent to the `multiProcess` workers
- **Goal:** README says "a GPU call is never sent to workers" (`useWorkers = engine.multiProcess && !engine.onGpu` in `src/index.js`). Nothing tests it; the GPU path can only be reached here through the stub that `test/device-fallback.test.js` uses (`_setPlatform('win32')` and a stubbed provider).
- **Accept:** (1) a new `test/multiprocess-gpu.test.js` that reuses the stubbing approach of `test/device-fallback.test.js` (read it first; no change to that file): with `multiProcess: true` and `device: 'gpu'`, a stub provider that loads (its `run` is called once, whether it returns a tensor or throws and the call falls back to the main-thread CPU session) and `pool.stats.spawned` and `pool.stats.byWorker.size` do not change; (2) with the stub failing to load, the call falls back to CPU and then does use the workers (`spawned` goes up) and returns the default engine's bytes; (3) `_reset()` and `_setPlatform` restored in `test.after`; (4) under 20 s on CI; (5) docs/PERF.md "Test suite time" table updated as in BL165; (6) `npm test` passes; no `src/` change.
- **Notes:** if the stub cannot give a usable session without copying much of `device-fallback.test.js`, move the shared part into `test/helpers/` and say so in the PR (the existing test keeps its assertions).
- **Done (2026-12-13):** `test/multiprocess-gpu.test.js`, 2 tests, about 1 s, no `src/` change (the small stub is written in the file, `device-fallback.test.js` and `test/helpers/` untouched): with `multiProcess: true`, `device: 'gpu'`, `quality: 'fast'` and a stub GPU session that loads and fails on run, the GPU is run once, the CPU retry stays on the main thread (`spawned` and `byWorker.size` unchanged) and equals the default engine's bytes; with a stub that fails to load the call uses a worker (`spawned` up, no main-thread CPU session) and gives the default engine's bytes. Checked the test fails when `src/index.js` sends GPU calls to the pool (reverted).

### [x] BL168 — (done 2026-12-13, test/multiprocess-session.test.js) Test: a worker that fails to create its session rejects the call with the cause and the next call still works
- **Goal:** `test/multiprocess.test.js` "an error in a worker rejects the call" covers a bad input. A model file that cannot be loaded in a worker (the session is created lazily there) is a different path: the rejection must carry the load error, `inFlight` must return to 0, and the worker must stay usable.
- **Accept:** (1) a new `test/multiprocess-session.test.js` using `pool.run` directly (as `test/multiprocess-crash.test.js` does) with `modelPath` pointing at a file that is not an ONNX model (a temporary text file): the call rejects with an `Error` whose message is non-empty and is not "worker stopped"; `pool.stats.inFlight` is 0 afterwards; (2) a second `pool.run` with the real `fast` model path and a 400x40 image resolves with the same bytes as `upscale` under `multiProcess: false`, and it ran on the same worker (`pool.stats.byWorker` has the same id for both, `spawned` did not change); (3) a missing model path (`ENOENT`) gives the same kind of rejection; (4) under 20 s on CI; (5) docs/PERF.md "Test suite time" table updated as in BL165; (6) `npm test` passes; no `src/` change.
- **Notes:** `sessions.set` in `src/worker.js` caches the promise, so a failed load stays cached for that path; the test only needs the real path to work after it. If the failed promise is also reused for the same bad path on a second call, record that as a finding (an `F-<date>-<HHMM>` task), do not assert it either way.
- **Done (2026-12-13):** `test/multiprocess-session.test.js`, 1 test, about 1.6 s, no `src/` change: a text file and a missing path both reject with the load error (not "worker stopped"), `inFlight` 0 after each, then the real `fast` model on the same worker (one worker id, `spawned` unchanged) gives the bytes of a solo `pool.run` made before the failures. The reference is `pool.run` output (raw 4x model output), not `upscale`, because `pool.run` is what the test calls; `upscale` bytes under `multiProcess` are covered by `test/multiprocess.test.js`. Not asserted (per the task notes): whether the failed load is cached for the same bad path.
