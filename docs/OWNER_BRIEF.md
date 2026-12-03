# Owner brief

Two-minute version of [OWNER_DECISIONS.md](OWNER_DECISIONS.md), as of its last-updated date (2026-11-28; no row is marked answered there). Each entry: the question, what a yes does, what it unblocks, and what happens if you say nothing. Figures and evidence stay in the linked row. Most work unblocked first.

**12 — Package licences** ([row 12](OWNER_DECISIONS.md)). Does `npm install pushup` keep declaring MIT while it ships the non-commercial Remacri model? Yes to declaring both or shipping only `fast` changes `package.json`, `files` and the README. Unblocks: nothing else. Default: nothing changes.

**1 — UltraSharpV2-Lite as the `high` model** ([row 1](OWNER_DECISIONS.md)). Replace Remacri in `high`? Yes starts a licence check, an ONNX build and the quality gate. Unblocks: T8. Default: Remacri stays.

**2 — Text-test protocol** ([row 2](OWNER_DECISIONS.md)). Add a text-rich image source or lower the OCR threshold? Either lets the text measurement run. Unblocks: T1a, then T1b. Default: both stay blocked.

**10 — Skip the CUDA attempt on Linux without CUDA** ([row 10](OWNER_DECISIONS.md)). Let existing device tests stub the new check, or drop the idea? Yes (stub) removes one red error line in `auto` mode. Unblocks: GP1. Default: GP1 stays blocked.

**9 — "Run off the main thread" in `CLAUDE.md`** ([row 9](OWNER_DECISIONS.md)). Reword the sentence or move inference to a worker? Reword is a one-sentence edit; a worker is a larger change. Unblocks: nothing else. Default: sentence stays as is.

**11 — Pipeline step 3 wording in `CLAUDE.md`** ([row 11](OWNER_DECISIONS.md)). Name the per-mode mix settings instead of the constant? Yes is a one-sentence edit you approve. Unblocks: nothing else. Default: unchanged.

**7 — Contract text for tiny factors** ([row 7](OWNER_DECISIONS.md)). Mention the 1 px floor, or reject such factors? Either changes the contract text or the code. Unblocks: nothing else. Default: unchanged.

**4 — Node 20** ([row 4](OWNER_DECISIONS.md)). Require Node 22 or later? Yes edits `package.json`, the lockfile root, the CI matrix and the README. Unblocks: nothing else. Default: Node 20 stays supported.

**15 — Apple silicon default** ([row 15](OWNER_DECISIONS.md)). What should `auto` do on a Mac? The row gives three options. Unblocks: nothing else. Default: CoreML on Macs, macOS CI pinned to CPU.

**3 — Vendor hosts for the allowlist** ([row 3](OWNER_DECISIONS.md)). Allow the vendors' sites, or drop the comparison? Yes lets more vendors be compared. Unblocks: T3c. Default: T3c stays blocked.

**5 — Thread/process setting** ([row 5](OWNER_DECISIONS.md)). Add a setting for several one-thread processes? Yes adds public API. Unblocks: nothing else. Default: none added.

**6 — ONNX Runtime memory arena** ([row 6](OWNER_DECISIONS.md)). Turn it off for `high`, `fast`, or neither? Yes lowers memory and costs speed. Unblocks: nothing else. Default: on.

**14 — Tile pad in `high`** ([row 14](OWNER_DECISIONS.md)). Larger pad or no tiling? The row recommends leaving it. Unblocks: nothing else. Default: pad stays 16 px.

**13 — Colour noise and a post-step** ([row 13](OWNER_DECISIONS.md)). Leave it, or ship a post-step that cleans it? Yes to a post-step starts a task written from the row. Unblocks: nothing else. Default: leave it.

**8 — Mirror-pad the model input** ([row 8](OWNER_DECISIONS.md)). Dropped; no decision needed. Default: stays dropped.
