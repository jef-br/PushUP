# PROGRESS

Decision log, one block per ISO week (newest first). Only decisions, each pointing to where
it's documented — the reasoning lives in `docs/DECISIONS.md` (D-numbers) and the other docs.
Run details and numbers go in the PR description; next steps and blockers go on the task in
`TASKS.md`. When a run makes a decision, add one line to the current week's block (start a
new block on Monday).

---

## 2026-W53 (Dec 28–Jan 3)

- **Repo split for the handover:** the repo root is the client deliverable (package, contract tests, client README); everything about how it is built lives in `internal/`, with its own README, scripts and tests; the client README refers to nothing internal, proven by `internal/scripts/handover-check.sh`. — D35, task BL180
- **The `high` model ships:** the owner states the delivery is non-commercial, so Remacri (CC BY-NC-SA 4.0) stays in the package. — D35, task BL180
- **onnxruntime thread spinning is off:** with spinning on, a Windows process that ran an inference hung forever at exit about half the time under CPU load; `allow_spinning = 0` ends that, at no cost in inference time. — D36, task BL181

## 2026-W50 (Dec 7–13)

- **Node 26 in the CI matrix:** installs and passes (865 tests, 0 fail), so it stays. — D34, task BL127
- **Multi-process mode is a config toggle, off by default:** `multiProcess` runs CPU calls in worker threads, +2–10% calls/s, ~3x latency, ~3x RSS. — D33, task OD6b
- **Linux has no GPU attempt:** CUDA provider removed, `.npmrc` skips the CUDA download; `auto` on Linux is quiet CPU `fast`. — D30, task OD8
- **Colour noise documented, not fixed:** README "Known limits" entry; owner row 13 removed, its evidence now in `docs/COLOR.md`. — D29, task OD7
- **Config file (step 1):** `quality` / `device` come from `PUSHUP_CONFIG` or `pushup.config.json`; the env vars stay as a temporary override until OD6 migrates tests and bench. — D28, task OD6a
- **Node >= 22:** `engines`, README and the CI matrix (22, 24); Node 20 dropped. — D27, task OD5
- **Factors below 1.0 rejected:** `upscale_factor < 1.0` throws `RangeError`; downscale and 1×1-floor behaviour removed. — D26, task OD4
- **Settings only in the config file:** `PUSHUP_QUALITY` / `PUSHUP_DEVICE` removed; tests, bench scripts and CI use a temporary config file. — D32, task OD6
- **Licences:** UltraSharpV2-Lite does not fit a for-profit workflow (CC BY-NC-SA), so T8 stays blocked; Remacri unclear, owner asked (row 17). — D31, `docs/LICENSE_REVIEW.md`

## 2026-W49 (Nov 30–Dec 6)

- **Input copy:** `upscale` copies the caller's array once when the call starts, so the caller may reuse it at once; output bytes unchanged, +2–7 MB peak RSS at 800 px. — D18, `docs/DECISIONS.md`

## 2026-W48 (Nov 23–29)

- **Platform:** Windows only; macOS dropped (CoreML, macOS CI). Linux status still open. — D19, task OD2
- **Owner answers (rows 1–14 of `docs/OWNER_DECISIONS.md`):** PushUP is used in a for-profit workflow, so model
  licences must allow that (licence research OD1 before T8); T1a option (a); Node >= 22; one JSON config file with a
  multi-process toggle; arena stays on; factors below 1.0 rejected; `CLAUDE.md` rewordings; keep MIT; document the
  colour noise. — D20, tasks OD1–OD7
- **Delegated:** Node versions and routine version bumps are decided by the runs. — D21
- **Latency target:** under 3 s per image, lower is better; `fast` meets it (about 2 s at 800 px), `high` on CPU does not. — D22
- **Deployment:** Linux sandbox is for development only; targets are a Windows laptop, then GPU-less Windows servers. Linux CUDA attempt goes (OD8, closes GP1); T3c, T8, T1a and T1b unblocked with owner rules. — D23
- **One branch:** sessions merge their PR before ending and start by folding other branches into `main`. — D24

- **CI on Windows and macOS:** a `test-os` job runs the suite on both; Windows on `auto`, macOS pinned to `cpu` because
  CoreML (the `auto` default on Apple silicon) gave different output in two tests, which is now an owner question. — D17, `docs/OWNER_DECISIONS.md` row 15

## 2026-W46 (Nov 9–15)

- **Devices:** every path runs on CPU; a GPU is used when present (DirectML / CUDA / CoreML,
  fallback to CPU on any failure). `auto` = Remacri on GPU, `fast` on CPU; overrides
  `PUSHUP_QUALITY`, `PUSHUP_DEVICE`. — D9 (supersedes D7), README "Quality modes and GPU"
- **Quiet library:** ORT log level set to `error` unless the application chose one; a CI-only start-up warning had broken the quiet test. — D16
- **No post-sharpening:** lowered every score, added no texture. — D8
- **Byte conversion:** inline `floor(v*255+0.5)`, byte-identical and ~5x faster; not
  `Uint8ClampedArray` (rounds ties to even). — `docs/PERF.md`
- **SaaS comparison** only from vendors' own published samples (no accounts, no spending).
  Claid: PushUP is behind on perceived texture → task T7. — D10, `docs/SAAS.md`
- **Texture gap:** no tested model closes it; UltraSharpV2-Lite is a candidate for `high` (owner decision, T8). — D14, `docs/TEXTURE.md`
- **Merging:** a PR merges when reviewer, adversary and working session agree; the owner
  granted the merge permission. Open PRs are the claim registry. — playbook §1, §3b
- **Follow-ups** with a decision rule (T1a → T1b) are decided by the session, not the
  owner. — D11
- **Runs:** per-task PRs (not a `dev` branch); several tasks per run until the hard stop;
  refill the backlog within limits; quality gate on default changes. — D12, playbook §0–5
- **Benchmark data** is rebuilt by `bench/fetch_testset.sh`, not stored in git. — playbook §0
- **Branches:** repo setting "Automatically delete head branches" is on (owner, Nov 9);
  `main` is the only long-lived branch.
- **Network / permissions:** PushUP environment allows Hugging Face and `claid.ai`;
  `Bash(curl:*)` and `mcp__github__merge_pull_request` are allowed in `.claude/settings.json`.
- **CI:** Node 24 (current LTS) added; the matrix is now Node 20, 22 and 24. `engines` stays
  `>=20.9` (dropping Node 20, EOL since April 2026, is an owner decision). — I5,
  `.github/workflows/ci.yml`
- **Threads:** keep `intraOpNumThreads = os.availableParallelism()`: fewer threads are slower
  per call (near-linear scaling on 4 vCPU) and output bytes don't depend on it. — D15, P3, `docs/PERF.md`
- **Throughput:** N one-thread processes give ~9–15% more model calls/s than one N-thread process
  but ~3.5× the latency per image; default unchanged, a thread setting would be an owner
  decision. — D15, P4, `docs/PERF.md`

## 2026-W45 (Nov 2–8)

- **Pipeline:** whole image 4x through the model, then Lanczos down; always the full-size
  input; in-memory RGB + stride API. — D2, D3, D4, D5
- **Model:** realesr-general weak-denoise at strength 0 (stock version erased buttons). — D1
  (superseded by D6)
- **Large community models** (Remacri, Siax, UltraSharp) optional, tiled 192 px to bound
  memory. — D7 (superseded by D9)
- **Default model:** 4xLSDIRCompactC3 + 20% Lanczos mix replaces realesr-general-wdn-x4v3:
  better at every size, ~1.75x faster. — D6 (merged to `main` in W46), README "Model choice"
- **Licenses:** non-commercial project, so CC BY-NC-SA models (Remacri) are allowed with
  attribution. — `models/LICENSES.md`
- **Self-running project:** overnight runs follow `docs/OVERNIGHT_RUN.md`, backlog in
  `TASKS.md`, decisions in `docs/DECISIONS.md`, helpers in `.claude/agents/`.
- **CI:** `npm ci` + `npm test` on push to `main` and every PR, Node 20 and 22 (Node 18
  untested, so not in the matrix; Node 24 added in W46, I5). — I1, `.github/workflows/ci.yml`
- **Publishing:** `files` whitelist, `prepublishOnly: npm test`, Node >=20.9. — D13
- **Latency:** inference is ~90% of the time; speed has to come from the model runtime. —
  `docs/PERF.md`
