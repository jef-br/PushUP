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

### [x] BL88 — (done 2026-11-29, TASKS.md + docs/TASKS_DONE.md) Move finished blocks from `TASKS.md` to `docs/TASKS_DONE.md` again (housekeeping)
- **Goal:** `TASKS.md` is about 40 KB again and 13 of its blocks are `[x]` (BL76 moved 48 on 2026-11-27); every run reads the file first. BL40 allows the next run that touches it to move them.
- **Accept:** same as BL76: (1) every `### [x]` block of `TASKS.md` that is `[x]` when this task starts (this task's own block, `BL88`, and any `[ ]` / `[~]` / `[blocked]` / `[split]` block stay; the `BACKLOG-...` block that added BL86–BL88 is `[x]` and moves; a `[x]` block that another open PR's task block depends on is moved too, the PR's own `TASKS.md` edit is on its branch) is appended to `docs/TASKS_DONE.md` **byte-for-byte, in the same order**; check with a script that re-interleaving the blocks of both files by their original position gives the old `TASKS.md` exactly, and put the output (`roundtrip identical: true`) in the PR; (2) `TASKS.md` keeps its intro, Conventions and every non-`[x]` block; (3) `npm test` passes **without weakening any assertion** (`test/tasks-format.test.js`, `owner-decisions.test.js`, `decision-refs.test.js`, `doc-links.test.js`); (4) this block gets its done note.
- **Notes:** a block starts at its `### ` heading and ends at the next `### ` or end of file. Do not rename, renumber or edit any block while moving it. Do it last, when other PRs are merged, so it does not conflict with their `TASKS.md` edits; the owner's draft PR #289 also edits `TASKS.md`, so if it is still open, check that it merges cleanly afterwards (a conflict is resolved by keeping both sides) and say so in the PR.

- **Done (2026-11-29):** 16 `[x]` blocks moved byte-for-byte, in order, from `TASKS.md` to the end of `docs/TASKS_DONE.md` (BL76 through BL87, including the three BACKLOG blocks; BL76 and the backlog block that added BL86–BL88 were among them; the count in the Goal said 13, the file had 16). Checked with a script (`roundtrip identical: True`): the old `docs/TASKS_DONE.md` is a byte-for-byte prefix of the new one; the appended text equals the moved blocks in order; re-interleaving the blocks of both new files by their original position gives the old `TASKS.md` exactly; the intro is unchanged. `TASKS.md` went from about 40 KB to 10 739 bytes, `docs/TASKS_DONE.md` is now 455 458 bytes. `TASKS.md` now holds the intro and conventions, T3c, T8, T1a, T1b, T1, GP1 and this block (finished here, so it stays until the next run that touches the file moves it). The owner's draft PR #289 also edits `TASKS.md`; merge check below in the PR. `npm test`: no assertion changed.

### [x] BACKLOG-2026-11-29-0340 — (done 2026-11-29, tasks BL89–BL92 below) Add follow-up tasks BL89–BL92
- **Goal:** BL86–BL88 are merged. Everything else open is blocked on the owner (GP1 = `docs/OWNER_DECISIONS.md` row 10, PR #140; T1a, T1b, T3c, T8) or in the owner's draft PR #289 (not claimable). Gaps found in the repo: README "Known limits" has a Memory bullet with eight figures and no test tying them to `docs/PERF.md`; its "Text on packaging" and "Other vendors" bullets state facts that live in `TASKS.md` (T1a) and `docs/SAAS.md` and no test checks them; the README "Benchmark" tables have no consistency test; BL88 moved blocks to `docs/TASKS_DONE.md` and the adversary found a doc sentence that still says a moved block is in `TASKS.md`.
- **Accept:** BL89–BL92 are in `TASKS.md` with a goal, verifiable acceptance criteria and a one-run scope, and none is on the "never as a self-made task" list (`docs/OVERNIGHT_RUN.md` section 5): each is a test plus, at most, a docs wording fix; none changes `src/`, a default, a dependency, the contract, `CLAUDE.md` or `.claude/`.

### [x] BL89 — (done 2026-11-29, test/readme-memory.test.js) Test: the README "Memory" figures agree with `docs/PERF.md` "Summary: settled RSS" (test and docs only)
- **Goal:** the README "Known limits" bullet **Memory** quotes `fast` 0.2 GB (400 px) to 0.57 GB (800 px) for one call, `high` 0.9 GB (400 px) to 1.5 GB (800 px), a settled `fast` process at 0.37–0.39 GB (400 px), 0.61 GB (600 px), 0.93 GB (800 px, about 1 GB peak), and arena-off settled values 0.26 GB (800 px) and 0.19 GB (600 px). Only the speed sentence has a test (`test/readme-timings.test.js`); a re-measurement of `docs/PERF.md` could leave these stale.
- **Accept:** (1) a new test `test/readme-memory.test.js`, in the style of `test/readme-edges.test.js` (bullet found by its bold heading text, not a line number; figures looked up by section heading and table-row text in `docs/PERF.md`: the "Summary: settled RSS" table rows by their Mode, Input and Arena cells, and the `fast` first-call figures at 400 and 800 px from the "Memory (M1, 2026-11-12)" section or the summary table, whichever holds them); README GB figure = PERF.md MB value / 1000, rounded to the README's own number of decimals; ranges ("0.37–0.39") must contain the table's settled value, and "about 1 GB peak" is the summary table's max RSS rounded to one decimal; (2) the links the bullet makes into `docs/PERF.md` (`#memory-m1-2026-11-12`, `#high-memory-breakdown-m4-2026-11-13`, `#does-fast-mode-creep-over-repeated-calls-m5-2026-11-14`) exist as headings; (3) a helper case on made-up text shows a changed figure is reported naming the README bullet and the PERF.md section, and that a value taken from the wrong row is not accepted; (4) if the README and `docs/PERF.md` already disagree, fix the README wording (docs only) and say so in the PR; no existing assertion changes; `docs/PERF.md` suite-time table gets its row (Total and intro updated, see `test/suite-time.test.js`); `npm test` passes.
- **Notes:** the first-call 0.2 GB (400 px) is 199 MB and 0.57 GB (800 px) is 561 MB in the summary table (README says 0.57; check which table row gives 0.57 and point the entry at it, or fix the README wording to the table: that is finding (4), not a reason to drop the entry). The upper end of "0.37–0.39 GB" (400 px) is not in the summary table (369 MB gives 0.37); the 0.39 comes from the M5 / M6 / M9 run tables under "Does `fast` mode creep over repeated calls?", so look that figure up there. Do not change `src/` or the benchmarks.

- **Done (2026-11-29):** new `test/readme-memory.test.js` finds the README "Memory" bullet by its bold heading and checks 12 figures against the `docs/PERF.md` table row that holds each (by heading and row text; README GB = table MB / 1000 rounded to the README's decimals): from the single-call table (under "Summary: settled RSS") `fast` 0.2 GB (400 px, 202 MB) and 0.57 GB (800 px, factor 1.5, 566 MB; the 1.0 row has 564 MB = 0.56, so the README figure is the factor-1.5 row's, as the PERF.md prose says), `high` 0.9 GB (915 MB) and 1.5 GB (1501 MB); from the summary table `fast` settled 0.37 (400 px), 0.61 (600 px), 0.93 GB (800 px), about 1 GB peak (1022 MB), and the arena-off settled values 0.26 and 0.19 GB with the arena-on values they are compared with (0.93, 0.61). Five statements that no single cell holds are checked as text in the section that states them: "0.37–0.39 GB" (M5 section), "0.20 and 0.39 GB" (summary section), and the slowdowns 1.2–1.6×, 1.9× (M5 section); the 1.65× at 800 px is also in the M5 section. The three links into `docs/PERF.md` exist as headings. Helper case on made-up text: a changed figure, a missing figure, a missing section, a changed statement and a value from the wrong section are reported naming the README bullet and the PERF.md section. A mutation check (934 changed to 900 in `docs/PERF.md`) failed the test naming both. README and `docs/PERF.md` already agreed (no README change; the 0.57 vs 0.56 case is explained above); no assertion changed; `docs/PERF.md` suite-time row added (Total and intro 223.1 s); no `src/` change.

### [ ] BL90 — Test: the README "Text on packaging" and "Other vendors" bullets agree with `TASKS.md` T1a and `docs/SAAS.md` (test and docs only)
- **Goal:** two README "Known limits" bullets state facts kept elsewhere: "Text on packaging" says the planned OCR test found 7 usable crops and needs 15 and is waiting on a decision about the test data (that is the `[blocked]` T1a block in `TASKS.md`); "Other vendors" says only Claid.ai has been compared (that is `docs/SAAS.md`, whose vendor sections are its `## ` headings). When T1a is unblocked or a second vendor is added, the README can stay stale unnoticed.
- **Accept:** (1) a new test `test/readme-limits.test.js` that finds both bullets by their bold heading text and checks: the numbers in the "Text on packaging" bullet (7 and 15) equal the numbers in the T1a block of `TASKS.md` ("only 7 usable crops (needs ≥ 15)"), parsed by pattern from the block found by its heading text `T1a`, and the README says "waiting" only while that block's status is `[blocked]` (if the block is `[x]` or `[~]` or lives in `docs/TASKS_DONE.md`, the test fails with a message naming the README bullet and asking for a wording update); the vendors named in "Other vendors" (Claid.ai) are exactly the vendor sections of `docs/SAAS.md` (a section is a `## ` heading whose text names a vendor domain or name, the Claid one is `Claid.ai — enhancement page sample`; a second vendor section makes the test fail naming the README bullet); (2) a helper case on made-up text shows each failure is reported naming the README bullet and the source; (3) if README and sources already disagree, fix the README wording (docs only) and say so in the PR; no existing assertion changes; `docs/PERF.md` suite-time table gets its row; `npm test` passes.
- **Notes:** the test is meant to fail on purpose when T1a or T3c moves on, so the README gets reviewed; say so in the test's header comment. T3c's blocked status is in `TASKS.md` too; do not edit it. `docs/SAAS.md` also has a `## Other vendors` heading, which is not a vendor section: exclude it by name.

### [ ] BL91 — Test: the README "Benchmark" tables are consistent with each other (test and docs only)
- **Goal:** the README "Benchmark" section has two result tables (the current default, `fast` + 20 % Lanczos, 60 images; the earlier realesr-general models) and states that "the Lanczos quality metrics here match the earlier 60-image run exactly" and that the default beats Lanczos. No test reads these tables, so an edit that changes one Lanczos row, or bolds the wrong row, goes unnoticed.
- **Accept:** (1) a new test `test/readme-benchmark-tables.test.js` that parses both tables by their header row (`| Input | Method | PSNR | SSIM | GMSD | Time |`) and checks: each table has rows for 400, 600 and 800 px in that order; for every size the Lanczos PSNR, SSIM and GMSD of the two tables are equal (the sentence in the README says so); in the "current default" table the default row has higher PSNR and SSIM and lower GMSD than Lanczos at every size and is the only bold row of its size; the Time column of the default row is larger than Lanczos's and increases with the size; in the earlier table every `+ 20% Lanczos` row has a higher PSNR than the same model without the mix at the same size (the table's own claim); (2) a helper case on made-up tables shows each failed check is reported naming the README table and the row; (3) if a check fails on the real README because the README is wrong, fix the wording or number only if a source in `docs/` or `docs/DECISIONS.md` gives the right value and say so in the PR; otherwise drop that check and record why on this task (do not weaken a check to pass); no existing assertion changes; `docs/PERF.md` suite-time table gets its row; `npm test` passes.
- **Notes:** parse rows by the Method cell text, because the size cell is empty on the second and third row of each size (rows inherit the size above). Do not rerun any benchmark.

### [ ] BL92 — Test: a doc that says a task's block is "in `TASKS.md`" names a block that is there (test and docs only)
- **Goal:** BL88 moved 16 finished blocks to `docs/TASKS_DONE.md`. Its adversary found `docs/OWNER_DECISIONS.md` row 15, which says "task BL77 (done; its block in `TASKS.md` has the run details)": BL77's block is now in `docs/TASKS_DONE.md`. `test/doc-links.test.js` checks links, not sentences like this, so every later move can leave more of them.
- **Accept:** (1) a new test `test/task-refs.test.js` that scans `README.md`, `docs/*.md` (except `docs/TASKS_DONE.md`) and `PROGRESS.md` for sentences of the form "<task ID> ... block in `TASKS.md`" (the exact pattern is stated in the test and must match the row-15 sentence; write it so that a task ID and the words "in `TASKS.md`" within the same sentence are matched) and checks that a block with that task ID in its heading exists in `TASKS.md`, and, for the same pattern with `docs/TASKS_DONE.md`, in that file; a mismatch is reported naming the file, the sentence and where the block actually is; (2) fix the stale sentences the test finds in this repo (docs wording only: change the path to `docs/TASKS_DONE.md`; the pattern is the loose one, a task ID and "in `TASKS.md`" in the same sentence, so besides `docs/OWNER_DECISIONS.md` row 15 it also finds `docs/PERF.md` sentences such as "task M4 in `TASKS.md`" and "task DOC16 in `TASKS.md`" (their blocks are in `docs/TASKS_DONE.md`), which are in scope; `docs/OWNER_DECISIONS.md` rows 2 and 3 (T1a, T3c) name blocks that are in `TASKS.md` and must pass; if a test pins the exact text of an owner-written row, such as `test/owner-decisions.test.js`, change only the path and keep every assertion), listing each changed sentence in the PR; (3) a helper case on made-up text shows a task whose block is in the other file, and one that is nowhere, are reported; (4) no existing assertion changes; `docs/PERF.md` suite-time table gets its row; `npm test` passes.
- **Notes:** the owner's draft PR #289 also edits docs rows; if it is still open, check that this PR merges cleanly with it (`git merge-tree`) and say so in the PR. Do not edit `CLAUDE.md`, `.claude/` or `docs/OVERNIGHT_RUN.md`.

- **Done (2026-11-29):** the four tasks above are added (BL89 README Memory figures, BL90 README "Text on packaging" and "Other vendors" bullets, BL91 README benchmark tables, BL92 task-block references); this block is finished with the PR that adds them.
