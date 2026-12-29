# CLAUDE.md — PushUP

Guidance for any Claude session working in this repo. Read this first, every session.

## What PushUP is

An async, in-memory **image upscaler for e-commerce photos**, published as a Node.js
package. It runs super-resolution models through **ONNX Runtime** — no Python at runtime.
**Every path must run on CPU only; a GPU is used automatically when present** (owner rule).

Public API (CommonJS):

```js
const { upscale } = require('pushup');
// arr: 8-bit RGB bytes, row by row. stride: bytes per row (width * 3).
const [arr_out, stride_out] = await upscale(arr, stride, 1.5);
```

**Contract** (keep this exact — tests and README depend on it):

| Rule | Value |
| --- | --- |
| Input | 8-bit RGB. Largest side 400–800 px, else `RangeError`. |
| `stride` | Bytes per row = `width * 3` (+0–2 padding). Width = `floor(stride / 3)`. |
| `upscale_factor` | Default `1.0`, must be `>= 1.0`, else `RangeError`. Output largest side = `min(round(input_largest * factor), 1000)`. |
| Output | `[arr_out, stride_out]`, tightly packed RGB, `stride_out = out_width * 3`. |

Calls are async and run one at a time (each uses all CPU cores); inference blocks the Node.js event loop for most of each call (`internal/docs/PERF.md` EL1).

## Repo layout (2026-12-29)

The repo root is the client deliverable: `src/`, `models/`, `test/` (contract tests), `README.md`,
`docs/CONTRACT_TESTS.md`, `package.json`, `LICENSE`. It must refer to nothing under `internal/`.
`internal/` holds everything about how the product is built: `bench/`, `tools/`, `scripts/`,
`TASKS.md`, `PROGRESS.md`, `docs/` (research notes, decisions, the overnight playbook), its own
`README.md`, `package.json` (scripts only) and `test/` (tests of the tooling and documents). Paths
inside `internal/` are relative to `internal/`. `.github/`, `CLAUDE.md` and `.claude/` stay at the
root for GitHub and Claude Code but are not handed over. `bash internal/scripts/handover-check.sh`
builds the deliverable copy and proves the rule.

## Stack

- Node.js, **CommonJS** (`require`), plain `.js` (no TypeScript).
- Inference: `onnxruntime-node`. Resize: `sharp` (Lanczos down from the 4× model output).
- Tests: Node's built-in runner (`node:test` / `node --test`). Package manager: npm.
- Build/bench tooling in `internal/tools/` and `internal/bench/` uses **Python** — build-time only, never a
  runtime dependency.

## Commands

```bash
npm install   # sandbox: add --onnxruntime-node-install-cuda=skip if the CUDA download is blocked
npm test                     # contract tests of the package (test/)
npm --prefix internal test   # tooling and document tests (internal/test/); CI runs both
node internal/bench/bench.js internal/bench/out/set --methods lanczos,sr-full
bash internal/bench/fetch_testset.sh            # builds internal/bench/out/set (60) + internal/bench/out/sub20 (20)
node internal/bench/profile.js                  # per-stage latency
```

## Model

- Two modes (`MODES` in `src/index.js`), chosen per call from the JSON settings file
  (`PUSHUP_CONFIG`, else `./pushup.config.json`): `quality` (`auto|fast|high`) and `device` (`auto|cpu|gpu`):
  - `fast`: `models/4xLSDIRCompactC3.onnx` (~2.5 MB, CC BY 4.0), whole image, 20% Lanczos mix.
  - `high`: `models/4x_foolhardy_Remacri.onnx` (~67 MB, **CC BY-NC-SA 4.0, non-commercial**),
    192 px tiles, no mix. ~30x slower on CPU.
  - `auto` = `high` on a GPU, `fast` on CPU. GPU provider: DirectML (Windows); Linux has none
    (build-and-test only). Any GPU load or run failure falls back to CPU.
- Converters: `internal/tools/build_compact_onnx.py`, `internal/tools/build_rrdb_onnx.py`; attribution and
  source hashes in `models/LICENSES.md`. See `internal/docs/DECISIONS.md`.

## Pipeline

1. The model upscales the image 4× (`fast`: one pass, no seams; `high`: 192 px tiles).
2. `sharp` Lanczos-resizes down to target size.
3. Optional: mix in a share of plain Lanczos: `MODES.fast.lanczosMix` (0.2) and `MODES.high.lanczosMix` (0) in `src/index.js`; `DEFAULT_LANCZOS_MIX` is only the fallback for an explicit `modelPath`.

Feeding the model a shrunken input always made results worse, so it gets the full input.

## How this project runs itself

This repo is built partly by **unattended overnight sessions**. The system that makes that
safe lives in three files — treat them as the source of truth:

- `internal/docs/OVERNIGHT_RUN.md` — the operating playbook every autonomous run follows.
- `internal/TASKS.md` — the backlog and task conventions. Pick work from here.
- `internal/PROGRESS.md` — decision log, one block per week, decisions only (links to `internal/docs/`).

Decisions and their rationale go in `internal/docs/DECISIONS.md`. Reusable helpers (benchmark
runner, model builder, reviewer) are defined as subagents in `.claude/agents/`.

### Working agreement (all sessions, human or scheduled)

- Small, verified increments. Finish one task fully — code **and** tests — before the next.
- `npm test` must pass before you commit. Run the benchmark when a change can affect output
  quality, and record the numbers.
- Never skip, disable, or weaken a test to go green.
- **One branch at the end of a session: `main`.** Merge your PR once tests and CI pass. A
  session that finds other branches first folds them in (`internal/docs/OVERNIGHT_RUN.md` step 0.3).
- Commit with a clear message, update `internal/TASKS.md` (and `internal/PROGRESS.md` + `internal/docs/DECISIONS.md`
  when you made a decision), then push. Run details go in the PR description.
- Don't guess on ambiguity or a blocked dependency — record the blocker on the task in `internal/TASKS.md`
  and stop.
