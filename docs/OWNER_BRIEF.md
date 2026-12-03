# Owner brief

Two-minute version of [OWNER_DECISIONS.md](OWNER_DECISIONS.md), as of its last-updated date (2026-11-28; no row is marked answered there). Each entry: the question, what an answer does, which open task it unblocks, and what happens if you say nothing. Figures and evidence stay in the linked row. Rows that unblock an open task come first; the rest follow in row order.

**2 — Text-test protocol** ([row 2](OWNER_DECISIONS.md)). Add a text-rich image source, or lower the OCR threshold? Either way a run continues the text measurement from the branch named in the row. Unblocks: T1a. Default: nothing changes (T1a is blocked today).

**10 — Skip the CUDA attempt on Linux without CUDA** ([row 10](OWNER_DECISIONS.md)). Let the existing device tests stub the new check, or drop the skip? Stubbing has a run rewrite GP1 and set it back to ready; dropping has a run close GP1. Unblocks: GP1. Default: nothing changes (GP1 is blocked today).

**1 — UltraSharpV2-Lite as the `high` model** ([row 1](OWNER_DECISIONS.md)). Replace Remacri in `high`? "Go for T8" starts a licence check, an ONNX build and the quality gate. Unblocks: T8. Default: Remacri stays.

**3 — Vendor hosts for the allowlist** ([row 3](OWNER_DECISIONS.md)). Add the vendors' sites and image hosts to the network allowlist, or drop T3c? Unblocks: T3c. Default: nothing changes (T3c is blocked today).

**4 — Node 20** ([row 4](OWNER_DECISIONS.md)). Require Node 22 or later? Yes edits `package.json`, the lockfile root, the CI matrix and the README. Unblocks no open task. Default: unchanged.

**5 — Thread/process setting** ([row 5](OWNER_DECISIONS.md)). Add a setting for several one-thread processes, or keep as is? Unblocks no open task. Default: none added.

**6 — ONNX Runtime memory arena** ([row 6](OWNER_DECISIONS.md)). Turn it off for `high`, for `fast`, or keep it on? Unblocks no open task. Default: on.

**7 — Contract text for tiny factors** ([row 7](OWNER_DECISIONS.md)). Reword the contract row, or reject such factors in code? Unblocks no open task. Default: unchanged.

**8 — Mirror-pad the model input** ([row 8](OWNER_DECISIONS.md)). Dropped; no decision needed. Default: stays dropped.

**9 — "Run off the main thread" in `CLAUDE.md`** ([row 9](OWNER_DECISIONS.md)). Reword the sentence, or move inference to a worker? Unblocks no open task. Default: unchanged.

**11 — Pipeline step 3 wording in `CLAUDE.md`** ([row 11](OWNER_DECISIONS.md)). Reword it to name the per-mode mix settings, or leave it? Unblocks no open task. Default: unchanged.

**12 — Package licences** ([row 12](OWNER_DECISIONS.md)). How should the npm package declare its licences, given that it ships the non-commercial Remacri model? The row gives options (a) to (c). Unblocks no open task. Default: unchanged.

**13 — Colour noise and a post-step** ([row 13](OWNER_DECISIONS.md)). Leave it, or ship a grey-preserving post-step? Unblocks no open task; a yes to the post-step has a run write a task. Default: leave it.

**14 — Tile pad in `high`** ([row 14](OWNER_DECISIONS.md)). Leave it (the row's recommendation) or choose a larger pad? Unblocks no open task. Default: unchanged.

**15 — Apple silicon default** ([row 15](OWNER_DECISIONS.md)). What should `auto` do on a Mac? The row gives options (a) to (c). Unblocks no open task. Default: unchanged.
