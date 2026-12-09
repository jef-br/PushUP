# Licence review: may the owner use each model in a for-profit workflow? (OD1)

Researched 2026-12-09 by an overnight run. **This is research, not legal advice.**

Owner criterion (D20): "free license. pushup won't be sold to anybody. i will use it as part of my workflow, i make
money from that workflow". So the question is internal use inside a workflow that earns money.

**What this run could and could not reach.** The session's network allows `huggingface.co` and `github.com`; it does
**not** resolve `creativecommons.org` or `openmodeldb.info` (`getaddrinfo ENOTFOUND`). The deep-research skill
was not used: with those two hosts closed, a multi-agent search had nothing more to read than the few pages below.
Claims that rest on the unreachable hosts are marked *not re-verified*.

## Verdicts

| Model | Licence | Verdict |
| --- | --- | --- |
| 4x-UltraSharpV2-Lite (candidate `high`, T8) | CC BY-NC-SA 4.0 | **does not fit** |
| 4x_foolhardy_Remacri (shipped `high`) | CC BY-NC-SA 4.0 | **unclear, leaning does not fit** |
| 4xLSDIRCompactC3 (shipped `fast`) | CC BY 4.0 | **fits** for the weights; the LSDIR dataset terms are **unclear** |

## 1. 4x-UltraSharpV2-Lite

- Publisher: Kim2091, `https://huggingface.co/Kim2091/UltraSharpV2`. The page's licence field reads
  `cc-by-nc-sa-4.0`. It says: "The Lite model is based on the RealPLKSR architecture, rather than DAT2." No separate
  licence is given for Lite, so the family licence applies.
- The same author, asked on the sibling repo whether the model may be used commercially
  (`https://huggingface.co/Kim2091/UltraSharp/discussions/4`, 2024-09-07): "You are not allowed to use the model
  itself for commercial purposes" and "the outputs probably can't be used commercially either". The author adds
  that they are not a lawyer and that the community debates the licence.
- The ONNX file used in `docs/TEXTURE.md` is a third-party conversion
  (`https://huggingface.co/yuvraj108c/ComfyUI-Upscaler-Onnx`, `4x-UltraSharpV2_Lite.onnx`). That page has no model
  card and no licence text, so it adds no permission. A conversion of CC BY-NC-SA weights stays under CC BY-NC-SA
  (ShareAlike), so converting it ourselves would not change this either.
- **Verdict: does not fit.** The author's own reading is that even outputs may not be used commercially.
  What would settle it: written permission from Kim2091 for use inside a for-profit workflow.

## 2. 4x_foolhardy_Remacri

- Licence recorded in `models/LICENSES.md`: CC BY-NC-SA 4.0, author foolhardy, listed on OpenModelDB
  (*not re-verified: `openmodeldb.info` is not reachable*).
- CC's legal code defines NonCommercial as "not primarily intended for or directed towards commercial advantage or
  monetary compensation" (quoted from memory of the licence text; *not re-verified here*:
  `creativecommons.org` and the GitHub copy of the legal code at the paths tried (404) were not reachable). CC's FAQ
  on whether internal use at a company is NonCommercial could not be fetched, so it is **not quoted**.
- Reading: the workflow earns money, and PushUP's output is a step in it. That is plausibly "directed towards
  commercial advantage", and the only author statement found for the same licence (section 1) takes the strict side.
  The run could not find a source that says internal for-profit use is allowed.
- **Verdict: unclear, leaning does not fit.** What would settle it: the CC FAQ and legal code text (allow
  `creativecommons.org`), or foolhardy's written permission.

## 3. 4xLSDIRCompactC3

- Author Philip Hofmann (helaman), repo `https://github.com/Phhofm/models`; `models/LICENSES.md` records CC BY 4.0
  (*not re-verified: the GitHub page fetched shows no licence line for this model, and `openmodeldb.info` is
  closed*). CC BY 4.0 allows commercial use with attribution; `models/LICENSES.md` carries the attribution.
- Training data: the repo says "Trained on the huge LSDIR dataset (84991 images *2 for paired training C around
  160 GB)". The LSDIR repo (`https://github.com/ofsoundof/LSDIR`) shows an MIT label in its sidebar, with no
  licence text and no statement on use of models trained on it. The dataset's image terms were not found.
- **Verdict: fits** as far as the weights' licence goes. Unclear whether the dataset's terms limit weights trained on
  it; no source found says they do. What would settle it: the LSDIR terms of use from the LSDIR website.

## Consequences

- T8 stays `[blocked]` (Lite does not fit; decision rule of OD1).
- `high` (Remacri) is a possible problem for the owner's workflow: `docs/OWNER_DECISIONS.md` row 17. `fast` is
  the default on CPU, which is the deployment target (D23), so `high` is only used when a GPU is present.
