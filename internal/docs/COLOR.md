# Flat saturated colours through `fast` mode (BK10)

Question: BK4 found flat green and blue moving by 20 to 30 bytes through the `fast` pipeline (white 3, black 1 to 2).
Which step causes it, and how does it depend on the colour? Date: 2026-11-15.

**Answer: the model causes it, not the Lanczos mix** (a plain Lanczos resize returns every one of the 27 test colours exactly;
the 20 % mix only reduces the model's shift to about 0.8 of its size). **The largest deviations are a border effect:** away from the
image border (more than 16 px from every edge) the shift is much smaller (blue 24 → 4, magenta 36 → 6), except for
saturated green, which also shifts by 10 to 14 bytes in the interior.

**Contents** (one line per section, in file order; the question and answer above come first)

- [Method](#method): how the 27 flat test colours were built
- [Results](#results): measured shift per colour, border and interior
- [Reading](#reading): what the flat-colour numbers mean
- [Real photos (BL13)](#real-photos-bl13): colour bias of `fast` against Lanczos on 20 real photos
- [800 px and 600 px input (BL17)](#800-px-and-600-px-input-bl17): the same colour-bias check at larger input sizes
- [Neutral greys (BL43, 2026-11-24)](#neutral-greys-bl43-2026-11-24): synthetic greys: does R = G = B survive `fast`?
- [Neutral backdrops on real photos (BL46, 2026-11-24)](#neutral-backdrops-on-real-photos-bl46-2026-11-24): colour noise in grey backdrops of real photos
- [Model alone against the Lanczos mix (BL47, 2026-11-24)](#model-alone-against-the-lanczos-mix-bl47-2026-11-24): how much of that noise the 20% Lanczos mix removes
- [800 px and 600 px input (BL48, 2026-11-25)](#800-px-and-600-px-input-bl48-2026-11-25): neutral-backdrop noise at 600 and 800 px input
- [`high` mode on CPU (BL49, 2026-11-25)](#high-mode-on-cpu-bl49-2026-11-25): neutral-backdrop noise in `high` mode
- [Cost of a larger Lanczos mix (BL50, 2026-11-25)](#cost-of-a-larger-lanczos-mix-bl50-2026-11-25): PSNR, SSIM and GMSD cost of a 40% or 60% mix
- [Grey-preserving step, offline (BL51, 2026-11-25)](#grey-preserving-step-offline-bl51-2026-11-25): a post-step that flattens near-grey pixels, at 400 px
- [Grey-preserving step at 800 px (BL53, 2026-11-25)](#grey-preserving-step-at-800-px-bl53-2026-11-25): the same step at 800 px: fails the PSNR gate
- [Grey-preserving step on `high` (BL54, 2026-11-25)](#grey-preserving-step-on-high-bl54-2026-11-25): the step on `high` output, T = 2 to 6
- [What the grey-preserving step changes (BL55, 2026-11-25)](#what-the-grey-preserving-step-changes-bl55-2026-11-25): share of pixels changed and of real tints flattened
- [Grey-preserving step on the 60-image set (BL56, 2026-11-26)](#grey-preserving-step-on-the-60-image-set-bl56-2026-11-26): step results on 60 images instead of 20
- [Neutral backdrops by JPEG quality (BL57, 2026-11-26)](#neutral-backdrops-by-jpeg-quality-bl57-2026-11-26): neutral-backdrop noise at input JPEG q60, q85, q95
- [Flat coloured backdrops (BL58, 2026-11-26)](#flat-coloured-backdrops-bl58-2026-11-26): chroma noise on flat coloured backdrops, 20 images
- [Region-limited grey-preserving step (BL59, 2026-11-26)](#region-limited-grey-preserving-step-bl59-2026-11-26): step limited to flat neutral regions, at 400 and 800 px
- [Flat coloured backdrops on the 60-image set (BL61, 2026-11-26)](#flat-coloured-backdrops-on-the-60-image-set-bl61-2026-11-26): coloured-backdrop chroma noise on 60 images
- [Flat coloured backdrops by size and JPEG quality (BL60, 2026-11-26)](#flat-coloured-backdrops-by-size-and-jpeg-quality-bl60-2026-11-26): coloured backdrops by input size and JPEG quality, 20 images
- [Flat coloured backdrops by size and JPEG quality on the 60-image set (BL62, 2026-11-26)](#flat-coloured-backdrops-by-size-and-jpeg-quality-on-the-60-image-set-bl62-2026-11-26): the same by size and quality on 60 images
- [Flat coloured backdrops in `high` mode (BL64, 2026-11-26)](#flat-coloured-backdrops-in-high-mode-bl64-2026-11-26): coloured-backdrop chroma noise in `high` mode, 20 images
- [Flat coloured backdrops in `high` mode on the 60-image set (BL65, 2026-11-26)](#flat-coloured-backdrops-in-high-mode-on-the-60-image-set-bl65-2026-11-26): `high` mode coloured backdrops on 60 images
- [Flat coloured backdrops at 600 px (BL70, 2026-11-27)](#flat-coloured-backdrops-at-600-px-bl70-2026-11-27): coloured-backdrop chroma noise at 600 px input
- [Greyscale photos (BL72, 2026-11-27)](#greyscale-photos-bl72-2026-11-27): real photos turned grey: does `fast` keep R = G = B?
- [White backdrops (BL74, 2026-11-27)](#white-backdrops-bl74-2026-11-27): does `fast` keep a pure white (255) backdrop at 255?
- [White-snap (BL104, 2026-12-01)](#white-snap-bl104-2026-12-01): does a step that restores 255 on a white backdrop pass the quality gate?
- [Black backdrops (BL105, 2026-12-01)](#black-backdrops-bl105-2026-12-01): does `fast` keep a pure black (0) backdrop at 0? No black-backdrop image in the test sets
- [White backdrops through `high` (BL106, 2026-12-01)](#white-backdrops-through-high-bl106-2026-12-01): does `high` keep a pure white backdrop at 255? (6 images, 400 px)
- [White-snap on the 60-image set (BL107, 2026-12-02)](#white-snap-on-the-60-image-set-bl107-2026-12-02): does the white-snap step still pass the gate on 51 images, and at 600 px?
- [How visible is the white shift (BL108, 2026-12-02)](#how-visible-is-the-white-shift-bl108-2026-12-02): CIELAB colour difference between 255 and `fast`'s (254, 254, 255)
- [What the white-snap step changes outside the backdrop (BL109, 2026-12-02)](#what-the-white-snap-step-changes-outside-the-backdrop-bl109-2026-12-02): do the pixels it changes outside the backdrop move toward the reference?
- [Where the white-snap step makes pixels worse (BL111, 2026-12-02)](#where-the-white-snap-step-makes-pixels-worse-bl111-2026-12-02)
- [White-snap threshold and window (BL112, 2026-12-03)](#white-snap-threshold-and-window-bl112-2026-12-03): nine variants of the step: which pass the gate and make the backdrop exactly 255?
- [Kinds of worse pixels (BL113, 2026-12-03)](#kinds-of-worse-pixels-bl113-2026-12-03): are the far worse pixels product whites or missed backdrop?
- [White-snap threshold and window at 800 px (BL114, 2026-12-03)](#white-snap-threshold-and-window-at-800-px-bl114-2026-12-03): the nine variants at 800 px: same verdict as at 400 px?
- [White-snap threshold and window on the 60-image set (BL115, 2026-12-03)](#white-snap-threshold-and-window-on-the-60-image-set-bl115-2026-12-03): the nine variants on 51 images: same verdict as on sub20?
- [Sizes between 400 and 800 (BL75, 2026-11-27)](#sizes-between-400-and-800-bl75-2026-11-27): `fast` against Lanczos at 500, 600 and 700 px input
- [Flat saturated colours through `high` at 400x300 (F-2026-12-07-0100, 2026-12-08)](#flat-saturated-colours-through-high-at-400x300-f-2026-12-07-0100-2026-12-08): is the `high` colour shift of BL150 the thin shape or the model? (5 colours, factors 1 and 1.5)
- [Summary: flat coloured backdrops (BL66, 2026-11-26)](#summary-flat-coloured-backdrops-bl66-2026-11-26): one table of every coloured-backdrop condition; start here for coloured backdrops
- [Findings summary: neutral and white backdrops (OD7)](#findings-summary-neutral-and-white-backdrops-moved-from-owner_decisionsmd-row-13-od7): the evidence paragraph that sat in `OWNER_DECISIONS.md` row 13; every figure is checked against the tables above

## Method

`node bench/colors.js` (27 colours × 2 model runs at 400×300, factor 1; about 23 s on 4 vCPU; two runs gave identical output).

- 27 uniform 400×300 images, each channel in {0, 128, 255}.
- Three settings: the shipped `fast` pipeline (`upscale`, 20 % Lanczos mix); the model only (`_run` with `lanczosMix: 0`);
  a plain `sharp` lanczos3 resize to the same size (reference).
- Per setting, the largest absolute byte deviation from the input colour, per channel (R/G/B). For the model only also: the mean signed
  shift per channel over the whole image, and the largest deviation more than 16 px away from every border.
- Last column: largest-channel deviation, shipped divided by model-only.

## Results

| colour (R,G,B) | shipped max dev R/G/B | model-only max dev R/G/B | model-only mean shift R/G/B | model-only max dev away from the border R/G/B | lanczos max dev | shipped / model-only (largest channel) |
|---|---|---|---|---|---|---|
| 0,0,0 | 1/1/1 | 1/1/1 | 0.0/0.0/0.0 | 0/0/0 | 0 | 1.00 |
| 0,0,128 | 3/2/10 | 4/2/12 | 0.0/0.0/-2.1 | 0/0/2 | 0 | 0.83 |
| 0,0,255 | 8/2/19 | 10/3/24 | 1.0/0.0/-4.1 | 1/0/4 | 0 | 0.79 |
| 0,128,0 | 11/8/14 | 14/10/17 | 6.1/-5.1/8.1 | 6/5/8 | 0 | 0.82 |
| 0,128,128 | 9/5/6 | 11/6/8 | 3.0/-3.0/4.1 | 3/3/4 | 0 | 0.82 |
| 0,128,255 | 7/2/7 | 9/2/9 | 0.0/-1.0/-0.0 | 0/1/0 | 0 | 0.78 |
| 0,255,0 | 22/16/26 | 28/20/33 | 10.1/-11.1/14.1 | 10/11/14 | 0 | 0.79 |
| 0,255,128 | 16/13/18 | 20/16/23 | 8.1/-7.1/9.3 | 8/7/9 | 0 | 0.78 |
| 0,255,255 | 14/10/1 | 17/13/1 | 5.1/-6.0/-0.0 | 5/6/0 | 0 | 0.82 |
| 128,0,0 | 5/1/0 | 6/1/0 | -0.2/0.0/0.0 | 1/0/0 | 0 | 0.83 |
| 128,0,128 | 4/2/14 | 5/3/17 | 1.0/0.0/-4.1 | 1/0/4 | 0 | 0.82 |
| 128,0,255 | 6/4/22 | 8/5/28 | 1.9/0.0/-4.2 | 2/0/4 | 0 | 0.79 |
| 128,128,0 | 4/5/8 | 5/6/10 | 2.1/-3.0/4.1 | 2/3/4 | 0 | 0.80 |
| 128,128,128 | 2/1/2 | 2/1/2 | -0.1/-0.1/0.9 | 1/0/1 | 0 | 1.00 |
| 128,128,255 | 4/3/10 | 5/4/13 | -0.1/-1.0/-2.1 | 1/2/2 | 0 | 0.77 |
| 128,255,0 | 14/12/19 | 18/15/24 | 9.0/-7.1/12.1 | 9/7/12 | 0 | 0.79 |
| 128,255,128 | 10/8/12 | 13/10/15 | 7.0/-5.0/8.1 | 7/5/8 | 0 | 0.80 |
| 128,255,255 | 6/6/0 | 8/7/0 | 2.1/-3.0/0.0 | 2/3/0 | 0 | 0.75 |
| 255,0,0 | 7/2/0 | 9/3/0 | -0.1/0.0/0.0 | 0/0/0 | 0 | 0.78 |
| 255,0,128 | 4/3/19 | 5/4/24 | -0.0/0.0/-5.2 | 0/0/5 | 0 | 0.79 |
| 255,0,255 | 5/5/29 | 6/6/36 | -0.0/0.0/-6.3 | 0/0/6 | 0 | 0.81 |
| 255,128,0 | 6/2/5 | 7/2/6 | -1.0/-1.0/1.0 | 1/1/1 | 0 | 0.86 |
| 255,128,128 | 5/2/6 | 6/3/7 | -0.1/-1.0/-2.0 | 1/1/2 | 0 | 0.86 |
| 255,128,255 | 4/7/15 | 5/9/19 | -0.0/-3.0/-4.1 | 0/3/4 | 0 | 0.79 |
| 255,255,0 | 1/9/12 | 1/11/15 | -0.0/-5.1/7.1 | 0/5/7 | 0 | 0.80 |
| 255,255,128 | 0/6/7 | 0/8/9 | 0.0/-3.0/3.1 | 0/3/3 | 0 | 0.78 |
| 255,255,255 | 2/3/1 | 3/4/1 | -1.0/-1.0/-0.0 | 1/1/0 | 0 | 0.75 |

## Reading

- **Lanczos is exact** on all 27 colours (deviation 0 in every row), so the plain-resize part of the pipeline cannot shift a flat colour.
- **The mix helps by about a fifth, as expected:** shipped / model-only is 0.75 to 0.86 in every row with a model-only deviation of 5 or more
  (1.00 for black and grey, where rounding hides it).
- **Which channel:** in the shipped column the blue channel has the largest deviation in 17 of the 27 colours, red in 5, green in 1, two ties, and
  two colours (black, grey) stay within 2 bytes. The worst shipped colours: (255,0,255) 29 on blue, (0,255,0) 26 on blue (R 22, G 16), (128,0,255) 22,
  (255,0,128) 19, (128,255,0) 19, (0,0,255) 19. In the interior of flat saturated blue and magenta only blue moves, down (mean −4 to −6; at the border R and G move too); in green-heavy colours all
  three channels move toward grey (the 255 channel down by 11, the 0 channels up by 10 to 14: a desaturation).
- **Border effect:** the model-only maximum is far larger than the mean shift for blue and magenta, because it sits near the image border. Away from
  the border: (0,0,255) 24 → 4, (128,0,255) 28 → 4, (255,0,128) 24 → 5, (255,0,255) 36 → 6, (0,255,0) 33 → 14, (128,255,0) 24 → 12. So for
  most colours the visible error is a band around the edge of the image, for green a band plus a constant interior shift.
- **What it would take to fix (not implemented):** the border part could be removed by padding the input (mirror) by 16 px before the model and cropping
  the output afterwards; at best the error then drops to the "away from the border" column (blue 24 → 4, magenta 36 → 6, green 33 → 14). That
  is an upper bound from this table; a check by the BK10 adversary (mirror-pad 16 px, model only, crop back; also 32 px) on four colours gave
  exactly the "away from the border" values in every distance band (magenta 0/0/6, blue 1/0/4, green 10/11/14, (128,255,0) 9/7/12), and
  showed the border effect reaching about 8 px from the edge, so 16 px is enough. Uniform images only; textured photos were not tested. The change costs about 19 % more pixels through the model (432×332 vs 400×300, from the sizes, time
  not measured) and changes default output, so it needs a quality-gate run and an owner decision. The interior green shift would need a different model.
- **Limits:** synthetic uniform images (no texture, no gradient), one size, `fast` only; natural photos are measured in "Real photos (BL13)" below (the border band is not visible there; the bias is about −1 byte in R and G).

## Real photos (BL13)

The tables above use uniform images. `node bench/colors-real.js` (about 15 s for 20 images, CPU, `fast`) measures the same pipeline on the 20 real
product photos of `bench/out/sub20` (13 Amazon Berkeley Objects, 7 Lamoda; build with `bash bench/fetch_testset.sh`). Per image: reference = the
source resized to 1000 px on its longest side (Lanczos3), input = that reference downscaled to 400 px (cubic) and JPEG q85 (the way `bench/bench.js`
degrades at `--sizes 400`); outputs: the shipped `fast` pipeline and plain Lanczos3, both 1000 px. Per channel: bias = mean(output − reference),
mean absolute difference, and the 99th percentile of the absolute difference (from a 256-bin histogram over all pixels of all images). The last
column pair is the same over the pixels more than 16 px from every border. Run 2026-11-20:

| region | method | channel | bias | mean abs diff | 99th percentile abs diff |
| --- | --- | --- | --- | --- | --- |
| whole image | `fast` | R | −1.09 | 4.15 | 41 |
| whole image | `fast` | G | −0.96 | 4.23 | 45 |
| whole image | `fast` | B | −0.03 | 4.06 | 47 |
| whole image | Lanczos | R | −0.10 | 4.22 | 51 |
| whole image | Lanczos | G | −0.06 | 4.37 | 58 |
| whole image | Lanczos | B | −0.07 | 4.78 | 61 |
| more than 16 px from the border | `fast` | R | −1.10 | 4.27 | 42 |
| more than 16 px from the border | `fast` | G | −0.96 | 4.36 | 46 |
| more than 16 px from the border | `fast` | B | −0.04 | 4.23 | 48 |
| more than 16 px from the border | Lanczos | R | −0.10 | 4.40 | 52 |
| more than 16 px from the border | Lanczos | G | −0.06 | 4.56 | 59 |
| more than 16 px from the border | Lanczos | B | −0.07 | 5.00 | 62 |

The three images with the largest `fast` bias (R/G/B, bytes): `abo_1df379d8.png` −2.77/−1.43/−0.96, `abo_1d8c3146.png` −1.81/−2.18/−1.10,
`abo_69a18908.png` −0.62/−0.22/1.62.

- **Reading:** on real photos `fast` has a small negative bias in red and green (about −1 byte, 0.99 and 0.90 bytes below Lanczos), none in blue
  (0.04 above Lanczos). The largest bias of any single image is −2.8 bytes (red). Both the whole-image and the interior rows agree to within
  0.2 bytes, so the border band that dominates the uniform-colour result does not show here. The mean absolute difference is about the same as
  Lanczos (R and G) or smaller (B 4.06 vs 4.78), and the 99th percentile is 10 to 14 levels lower than Lanczos: `fast` is closer to the reference
  than Lanczos overall, and its colour offset is small next to the error it removes.
- **Decision rule of the task:** a `fast` bias that exceeds Lanczos by more than 2 bytes on any channel would be recorded as a finding and a new
  task. The largest excess is 0.99 bytes (R), so no follow-up task is added and nothing in the pipeline changes.
- **Limits:** 20 images at one input size (400 px; 600 and 800 px follow below), JPEG q85 degradation, one run (the script is deterministic); the reference is itself a
  resized photo, so a bias shared by both methods would not show. Saturated flat product backgrounds are in the set but not separated out.

### 800 px and 600 px input (BL17)

Same script, same 20 images, same degradation (the input is the 1000 px reference downscaled to the given size, cubic, JPEG q85), factor 1000/800 and
1000/600. Run 2026-11-20 (CPU, `fast`): `PUSHUP_DEVICE=cpu PUSHUP_QUALITY=fast node bench/colors-real.js --size 800` and `... --size 600` (about 15 s each).

| input | region | method | channel | bias | mean abs diff | 99th percentile abs diff |
| --- | --- | --- | --- | --- | --- | --- |
| 800 px | whole image | `fast` | R | −1.14 | 2.76 | 22 |
| 800 px | whole image | `fast` | G | −0.97 | 2.65 | 22 |
| 800 px | whole image | `fast` | B | −0.04 | 2.36 | 23 |
| 800 px | whole image | Lanczos | R | −0.03 | 3.39 | 44 |
| 800 px | whole image | Lanczos | G | 0.00 | 3.45 | 49 |
| 800 px | whole image | Lanczos | B | −0.01 | 3.71 | 50 |
| 800 px | more than 16 px from the border | `fast` | R | −1.15 | 2.84 | 23 |
| 800 px | more than 16 px from the border | `fast` | G | −0.96 | 2.72 | 22 |
| 800 px | more than 16 px from the border | `fast` | B | −0.05 | 2.47 | 24 |
| 800 px | more than 16 px from the border | Lanczos | R | −0.03 | 3.54 | 45 |
| 800 px | more than 16 px from the border | Lanczos | G | −0.00 | 3.60 | 50 |
| 800 px | more than 16 px from the border | Lanczos | B | −0.01 | 3.87 | 51 |
| 600 px | whole image | `fast` | R | −1.14 | 3.35 | 31 |
| 600 px | whole image | `fast` | G | −0.98 | 3.34 | 33 |
| 600 px | whole image | `fast` | B | −0.06 | 3.09 | 34 |
| 600 px | whole image | Lanczos | R | −0.04 | 3.57 | 44 |
| 600 px | whole image | Lanczos | G | −0.01 | 3.59 | 48 |
| 600 px | whole image | Lanczos | B | −0.01 | 3.90 | 50 |
| 600 px | more than 16 px from the border | `fast` | R | −1.15 | 3.44 | 31 |
| 600 px | more than 16 px from the border | `fast` | G | −0.98 | 3.44 | 33 |
| 600 px | more than 16 px from the border | `fast` | B | −0.07 | 3.22 | 35 |
| 600 px | more than 16 px from the border | Lanczos | R | −0.04 | 3.73 | 45 |
| 600 px | more than 16 px from the border | Lanczos | G | −0.01 | 3.75 | 49 |
| 600 px | more than 16 px from the border | Lanczos | B | −0.02 | 4.08 | 51 |

The three images with the largest `fast` bias (R/G/B, bytes). At 800 px: `abo_1df379d8.png` −2.72/−1.82/−1.35, `abo_002a7de9.png` −1.44/−0.68/−0.43,
`lamoda_Tshirts_11382.png` −1.32/−0.79/−0.01. At 600 px: `abo_1df379d8.png` −2.84/−1.70/−1.19, `abo_1d8c3146.png` −1.34/−1.48/−0.46,
`abo_002a7de9.png` −1.41/−0.64/−0.40.

- **Reading:** the bias does not depend on the input size: red −1.09 / −1.14 / −1.14 and green −0.96 / −0.97 / −0.98 at 400 / 600 / 800 px, blue −0.03 to −0.06; Lanczos stays
  at 0 to −0.1. The worst single image is the same one at every size (`abo_1df379d8.png`, red −2.7 to −2.8). The mean absolute difference of `fast`
  falls with the input size (red 4.15, 3.35, 2.76) and is below Lanczos at 600 and 800 px on all three channels; the 99th percentile is 13 to 27 levels
  lower than Lanczos. Whole-image and interior rows agree within 0.1 byte in the bias.
- **Decision rule of the task** (excess of the `fast` bias over Lanczos above 2 bytes on any channel): the largest excess is 1.11 bytes (red, 800 px;
  600 px: 1.10), so it is not exceeded at any size, no follow-up task is added and nothing changes.
- **Limits:** as above (20 images, JPEG q85 degradation, deterministic script, a bias shared with the reference would not show); three input sizes, not the whole 400–800 px range.

## Neutral greys (BL43, 2026-11-24)

Question: product shots on grey or white backdrops need R = G = B to stay equal. A few levels of colour cast in a grey backdrop shows.
The sections above measure flat saturated colours; this one measures greys.

`node bench/neutral.js` (no download, `fast`, CPU): synthetic 400×300 images with R = G = B everywhere (flat grey at 64, 128, 192 and 240; a
horizontal ramp 16 → 240; seeded grey noise 128 ± 8) at factors 1 and 1.5. Spread = max(R,G,B) − min(R,G,B) of an output pixel (0 for a neutral pixel);
"away from the border" = more than 16 px from every edge, as in `bench/colors.js`.

| case | factor | out | max spread (whole image) | mean spread (whole image) | max spread (away from the border) | mean spread (away from the border) |
|---|---|---|---|---|---|---|
| flat64 | 1 | 400x300 | 2 | 1.016 | 2 | 1.001 |
| flat64 | 1.5 | 600x450 | 2 | 1.000 | 1 | 1.000 |
| flat128 | 1 | 400x300 | 2 | 1.034 | 2 | 1.020 |
| flat128 | 1.5 | 600x450 | 3 | 1.000 | 1 | 1.000 |
| flat192 | 1 | 400x300 | 2 | 1.025 | 1 | 1.000 |
| flat192 | 1.5 | 600x450 | 3 | 0.999 | 1 | 1.000 |
| flat240 | 1 | 400x300 | 3 | 1.005 | 1 | 1.000 |
| flat240 | 1.5 | 600x450 | 2 | 1.000 | 1 | 1.000 |
| ramp | 1 | 400x300 | 3 | 1.470 | 2 | 1.481 |
| ramp | 1.5 | 600x450 | 3 | 1.317 | 3 | 1.317 |
| noise | 1 | 400x300 | 6 | 1.570 | 6 | 1.578 |
| noise | 1.5 | 600x450 | 8 | 1.720 | 7 | 1.727 |

- **Flat greys:** the output is never exactly neutral. Almost every pixel has a spread of exactly 1 level (mean 1.00–1.03; interior largest 1–2, whole
  image 2–3 including the border). One level between channels is not visible.
- **Ramp:** mean spread 1.3–1.5, largest 3.
- **Noisy grey:** the model turns grey noise into colour noise: mean spread 1.6–1.7, largest 6 at factor 1 and 8 (7 away from the border) at factor 1.5.
  A few isolated pixels reach 6–8 levels; the mean stays under 2.
- **Result:** greys stay neutral to within 1–2 levels on flat areas and 3 on ramps, but noisy grey areas get isolated pixels with a spread above 2
  levels (the task's threshold), so the finding is added to [OWNER_DECISIONS.md](OWNER_DECISIONS.md) (row 13). No change to `src/`. A test pins the flat-grey
  figure (`test/bench-run-neutral.test.js`: the measured largest spread plus 1), so a later model change that adds a cast fails it.
- **Limits:** synthetic images, one size, `fast` only, grey noise of one amplitude; no real photographs of grey backdrops.

## Neutral backdrops on real photos (BL46, 2026-11-24)

Question: the synthetic noisy grey of BL43 (row 13 of [OWNER_DECISIONS.md](OWNER_DECISIONS.md)) turned into colour noise. Does the same happen on the flat, near-neutral backdrops of real product photos?

`node bench/neutral-real.js` (needs `bench/out/sub20`, `fast`, CPU, about 11 s). Inputs are built as in `bench/colors-real.js` (source at 1000 px, downscaled to 400 px, JPEG q85). Regions are found in the **input**: 16×16 blocks on a grid starting 16 px from the left and top edge, at least 16 px from every edge, with a largest per-pixel channel spread (max(R,G,B) − min(R,G,B)) of at most 2 and a luma standard deviation between 0.5 and 8. Each block is measured in the `fast` output (factor 1000 / longest side) and in plain Lanczos to the same size, in the output box from ceil(x·f) to floor((x+16)·f) (f = 1000 / longest side), so the box lies inside the block's pixels.

20 images, 12 with a region, 317 blocks (no region: abo_002a7de9, abo_1d441bcb, abo_1d8c3146, abo_1df379d8, abo_69a18908, abo_69e928d0, lamoda_Jeans_39386, lamoda_Tshirts_5095).

| method | pixels | mean spread | 99th percentile spread | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|
| `fast` | 507200 | 1.60 | 4 | 16.32 |
| Lanczos | 507200 | 0.64 | 2 | 0.17 |

- **Result:** yes. In near-neutral flat regions of real photos, 16.32% of `fast` output pixels have a channel spread of 3 or more against 0.17% for plain Lanczos (16.15 percentage points more, far above the 1 point of the task's rule); the mean spread is 1.60 against 0.64 and the 99th percentile 4 against 2. So the colour noise seen on synthetic grey noise is real on photos, but small in size (a spread of 3 to 4 levels at the 99th percentile); it is not measured whether it is visible.
- **Limits:** one input size (400 px), JPEG q85 degradation, 12 of 20 images have a qualifying region, the blocks are chosen on the input (a region where the input is already neutral), `fast` only, no visual judgement. No change to `src/`.

### Model alone against the Lanczos mix (BL47, 2026-11-24)

Question: how much of this comes from the model, and how much does the shipped 20% Lanczos mix already hide? `node bench/neutral-real.js --mix <share>` runs the internal `_run` with that Lanczos share (the same 12 images, 317 blocks and 507 200 pixels as above). `--mix 0.2` prints exactly the table above (checked with `diff`); without the flag the shipped `upscale` runs, so nothing else changes.

| Lanczos share in the output | mean spread | 99th percentile spread | share of pixels with spread >= 3 (%) |
|---|---|---|---|
| 0 (model only) | 1.64 | 4 | 17.19 |
| 0.2 (shipped) | 1.60 | 4 | 16.32 |
| 0.4 | 1.39 | 4 | 11.70 |
| 0.6 | 0.86 | 3 | 3.86 |
| 1 (plain Lanczos, from the table above) | 0.64 | 2 | 0.17 |

- **Result:** the share of pixels with spread ≥ 3 falls steadily as the mix grows (17.19 → 16.32 → 11.70 → 3.86 %), but the shipped 20% takes away only 0.87 points of the 17.19 the model alone produces. The effect comes from the model, not from the mix. A larger mix would lower it further, but what that costs in texture or sharpness is not measured here, and a mix change is a default change that needs the quality gate and the owner.

### 800 px and 600 px input (BL48, 2026-11-25)

Question: the BL46 figures are for 400 px input (a 2.5x upscale to 1000 px). Does the effect shrink with a smaller upscale factor? `node bench/neutral-real.js --size 600` and `--size 800` (same script, no change; the block rule is the same, the box scales with f = 1000 / longest side). More blocks qualify at larger input, so the pixel counts differ.

| input | images with a region | blocks | pixels per method | method | mean spread | 99th percentile spread | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|---|---|
| 400 px (BL46) | 12 of 20 | 317 | 507200 | `fast` | 1.60 | 4 | 16.32 |
| 400 px (BL46) | 12 of 20 | 317 | 507200 | Lanczos | 0.64 | 2 | 0.17 |
| 600 px | 17 of 20 | 850 | 574600 | `fast` | 1.64 | 4 | 17.94 |
| 600 px | 17 of 20 | 850 | 574600 | Lanczos | 0.69 | 2 | 0.12 |
| 800 px | 18 of 20 | 1661 | 664400 | `fast` | 1.65 | 4 | 17.82 |
| 800 px | 18 of 20 | 1661 | 664400 | Lanczos | 0.71 | 2 | 0.17 |

- **Result:** the share of pixels with spread ≥ 3 in the `fast` output stays more than 1 point above Lanczos's at both sizes: 600 px yes (17.82 points above), 800 px yes (17.64 points above). It does not fall at 600 or 800 px in this set (the regions differ between sizes, so this is not a controlled trend).
- **Limits:** the sets of regions differ between sizes (more regions qualify at larger input), so the three rows are not the same pixels; JPEG q85 degradation, `fast` only, no visual judgement.


### `high` mode on CPU (BL49, 2026-11-25)

Question: row 13 of `docs/OWNER_DECISIONS.md` only knew the `fast` figures; `high` (Remacri) is what `auto` uses on a GPU. `PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu` gives the same model and tiles as on a GPU, so `node bench/neutral-real.js --quality high` (new option, default `fast`, output unchanged without it) measures it on `bench/out/sub20` at 400 px input, all 20 images, same blocks as BL46 (12 of 20 images, 317 blocks, 507200 pixels per method). `high` mixes in no Lanczos.

| method | mean spread | 99th percentile spread | share of pixels with spread >= 3 (%) |
|---|---|---|---|
| `high` | 2.87 | 7 | 50.43 |
| Lanczos | 0.64 | 2 | 0.17 |
| `fast` (BL46, for comparison) | 1.60 | 4 | 16.32 |

- **Result:** yes, `high` has a share of pixels with spread >= 3 more than 1 point above Lanczos's: 50.27 points above (`fast`: 16.15). The effect is about three times as large in `high`.
- **Limits:** CPU run of the GPU model (same weights; GPU rounding may differ slightly), JPEG q85 inputs, 400 px input only, no visual judgement.

### Cost of a larger Lanczos mix (BL50, 2026-11-25)

Question: BL47 found that a 40% Lanczos mix cuts the share of neutral-backdrop pixels with spread >= 3 from 16.3% to 11.7% (60%: 3.9%), but what that costs in quality was not measured. `PUSHUP_QUALITY=fast PUSHUP_DEVICE=cpu node bench/bench.js bench/out/sub20 --sizes 400,800 --methods lanczos,sr-full@0,sr-full@0.2,sr-full@0.4,sr-full@0.6` (all 20 images, no `--limit`, about 4 min). The differences are to `sr-full@0.2`, the shipped mix.

| input | method | PSNR | SSIM | GMSD | PSNR diff | SSIM diff | GMSD diff |
|---|---|---|---|---|---|---|---|
| 400 px | Lanczos | 28.97 | 0.8785 | 0.1271 | -2.54 | -0.0156 | +0.0195 |
| 400 px | `sr-full@0` | 31.20 | 0.8898 | 0.1082 | -0.31 | -0.0043 | +0.0006 |
| 400 px | `sr-full@0.2` (shipped mix) | 31.51 | 0.8941 | 0.1076 | 0 | 0 | 0 |
| 400 px | `sr-full@0.4` | 31.34 | 0.8954 | 0.1096 | -0.17 | +0.0013 | +0.0020 |
| 400 px | `sr-full@0.6` | 30.80 | 0.8931 | 0.1140 | -0.71 | -0.0010 | +0.0064 |
| 800 px | Lanczos | 30.44 | 0.9226 | 0.0875 | -5.84 | -0.0317 | +0.0383 |
| 800 px | `sr-full@0` | 36.39 | 0.9537 | 0.0484 | +0.11 | -0.0006 | -0.0008 |
| 800 px | `sr-full@0.2` (shipped mix) | 36.28 | 0.9543 | 0.0492 | 0 | 0 | 0 |
| 800 px | `sr-full@0.4` | 35.05 | 0.9514 | 0.0568 | -1.23 | -0.0029 | +0.0076 |
| 800 px | `sr-full@0.6` | 33.54 | 0.9449 | 0.0666 | -2.74 | -0.0094 | +0.0174 |

- **Gate (PSNR down at most 0.02 dB, SSIM down at most 0.001, GMSD up at most 0.001):** a 40% mix passes at 400 px: no (PSNR -0.17, GMSD +0.0020; SSIM improves by 0.0013); at 800 px: no (PSNR -1.23, SSIM -0.0029, GMSD +0.0076). A 60% mix fails at both sizes too.
- **Reading:** at 400 px a 40% mix gives slightly higher SSIM but lower PSNR and worse GMSD; at 800 px every figure is worse, and the loss grows with the mix. The BL47 neutral-region gain from a 40% mix (4.6 points of pixels) is therefore paid for with a measurable quality loss, most at 800 px.
- **Limits:** CPU, `fast` only, JPEG q85 inputs, 20 images, PSNR/SSIM/GMSD are not texture judgements. `sr-full@0.2` is the shipped configuration by construction (whole image, mix 0.2, `src/index.js`); it was not compared byte for byte with `upscale`.

### Grey-preserving step, offline (BL51, 2026-11-25)

Question: option (b) of row 13 of `docs/OWNER_DECISIONS.md` is a post-step that pulls near-neutral output pixels to their channel mean. What would it do to quality and to the neutral-backdrop noise? `node bench/grey-step.js` (new, offline: nothing in `src/` changes) applies the step "every pixel whose channel spread (max - min of R, G, B) is at most T becomes its channel mean, rounded" to the shipped `fast` output for T = 2, 3 and 4. Inputs, blocks and boxes are as in BL46 (`bench/out/sub20`, 400 px, JPEG q85; 12 of 20 images, 317 blocks); PSNR, SSIM and GMSD are whole-image means over all 20 images, scored as `bench/bench.js` scores (`bench/groundtruth.js` is the construction `bench/bench.js` used inline, now shared; its output is unchanged, checked on 4 images at 400 and 800 px by a before/after comparison of `--json` rows without the time column).

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 28.97 | 0.8785 | 0.1271 | 0.64 | 0.17 |
| `fast` (no step) | 31.51 | 0.8941 | 0.1076 | 1.60 | 16.32 |
| `fast` + step T=2 | 31.50 | 0.8940 | 0.1076 | 0.53 | 16.32 |
| `fast` + step T=3 | 31.50 | 0.8940 | 0.1076 | 0.15 | 3.73 |
| `fast` + step T=4 | 31.50 | 0.8940 | 0.1076 | 0.01 | 0.22 |

Differences to `fast` (no step), and the two questions per T:

- **T=2:** PSNR -0.014, SSIM -0.00010, GMSD -0.00003: passes the quality gate (PSNR down at most 0.02 dB, SSIM down at most 0.001, GMSD up at most 0.001). Share of spread >= 3 is 16.15 points above Lanczos: not within 1 point. (The share cannot move at T=2: the step only touches pixels with spread of 2 or less, which are not in the spread >= 3 share.)
- **T=3:** PSNR -0.012, SSIM -0.00013, GMSD -0.00004: passes the gate. 3.56 points above Lanczos: not within 1 point.
- **T=4:** PSNR -0.012, SSIM -0.00015, GMSD -0.00006: passes the gate. 0.06 points above Lanczos: within 1 point.
- **Result:** the smallest T that passes the gate and brings the share within 1 point of Lanczos's is T=4.
- **Limits:** the step acts on the whole image, not only on neutral regions, so it also flattens genuine slight tints with a spread of 4 or less (the metric cost above is small, a visual cost is not judged); `fast` only, 400 px input only (the 800 px result, which fails the gate, is in the next subsection), T = 2, 3 and 4 only (larger T not tried), 20 images, JPEG q85. Shipping it would change default output, so it is an owner decision (row 13, option (b)).

### Grey-preserving step at 800 px (BL53, 2026-11-25)

Question: the quality gate in `docs/OVERNIGHT_RUN.md` is "at each size" (400 and 800 px), and BL51 measured 400 px only. `node bench/grey-step.js --size 800` (new option `--size 400|800`, default 400, output unchanged without it; about 1 min) on `bench/out/sub20`: same step, same scoring, 800 px degraded input, output 1000 px. 18 of 20 images have a neutral region (1661 blocks), as in BL48.

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 30.44 | 0.9226 | 0.0875 | 0.71 | 0.17 |
| `fast` (no step) | 36.28 | 0.9543 | 0.0492 | 1.65 | 17.82 |
| `fast` + step T=2 | 36.24 | 0.9542 | 0.0492 | 0.58 | 17.82 |
| `fast` + step T=3 | 36.24 | 0.9542 | 0.0492 | 0.19 | 4.71 |
| `fast` + step T=4 | 36.25 | 0.9542 | 0.0492 | 0.01 | 0.18 |

Differences to `fast` (no step), and the two questions per T:

- **T=2:** PSNR -0.042, SSIM -0.00005, GMSD +0.00001: fails the quality gate at 800 px (PSNR down more than 0.02 dB). Share 17.64 points above Lanczos: not within 1 point.
- **T=3:** PSNR -0.038, SSIM -0.00008, GMSD +0.00001: fails the gate at 800 px (PSNR). 4.54 points above Lanczos: not within 1 point.
- **T=4:** PSNR -0.035, SSIM -0.00011, GMSD +0.00004: fails the gate at 800 px (PSNR; SSIM and GMSD are within their limits). 0.01 points above Lanczos: within 1 point.
- **Result:** at 800 px no T passes the gate, because PSNR falls by 0.035 to 0.042 dB against a limit of 0.02 dB; at 400 px all three passed (BL51, drops of 0.012 to 0.014 dB). So T=4 does not pass at both sizes, and by the gate rule the step could not ship as a default. The share figures behave as at 400 px (T=4: 17.82% to 0.18%).
- **Limits:** the `fast` row equals the BL48 and BL50 800 px figures (36.28 / 0.9543 / 0.0492, 17.82%); `fast` only, 20 images, JPEG q85, no visual judgement. A step limited to near-neutral regions of the input (instead of the whole image) was not tried.

### Grey-preserving step on `high` (BL54, 2026-11-25)

Question: BL49 found the colour noise is three times larger in `high` (50.4% of neutral-block pixels with spread >= 3). Does the step of BL51 fix it there, and at what quality cost? `PUSHUP_DEVICE=cpu node bench/grey-step.js --quality high` (new option `--quality fast|high`, default `fast`, output unchanged without it; 5 min 20 s for T = 2, 3, 4 on all 20 images), then `--t 5` and `--t 6` as one more run each (about 5 min each; the task allowed it because no T of 2 to 4 reached the target). 400 px input, `bench/out/sub20`, 12 images with a region, 317 blocks; the `high` (no step) and Lanczos rows are identical in the three runs, and the `high` row equals BL49 (50.43%).

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 28.97 | 0.8785 | 0.1271 | 0.64 | 0.17 |
| `high` (no step) | 31.12 | 0.8994 | 0.1018 | 2.87 | 50.43 |
| `high` + step T=2 | 31.12 | 0.8994 | 0.1018 | 2.48 | 50.43 |
| `high` + step T=3 | 31.12 | 0.8994 | 0.1018 | 2.36 | 46.49 |
| `high` + step T=4 | 31.12 | 0.8993 | 0.1018 | 1.91 | 35.16 |
| `high` + step T=5 | 31.11 | 0.8992 | 0.1018 | 0.75 | 11.94 |
| `high` + step T=6 | 31.10 | 0.8992 | 0.1018 | 0.22 | 3.11 |

Differences to `high` (no step), and the two questions per T:

- **T=2:** PSNR 0.000, SSIM -0.00000, GMSD -0.00001: passes the quality gate. Share 50.27 points above Lanczos (from the unrounded values; the rounded cells give 50.26): not within 1 point.
- **T=3:** PSNR -0.001, SSIM -0.00002, GMSD +0.00001: passes the gate. 46.32 points above Lanczos: not within 1 point.
- **T=4:** PSNR -0.005, SSIM -0.00007, GMSD +0.00001: passes the gate. 34.99 points above Lanczos: not within 1 point.
- **T=5:** PSNR -0.012, SSIM -0.00015, GMSD +0.00001: passes the gate. 11.77 points above Lanczos: not within 1 point.
- **T=6:** PSNR -0.019, SSIM -0.00013, GMSD +0.00003: passes the gate (PSNR 0.001 dB inside the 0.02 dB limit). 2.94 points above Lanczos: not within 1 point.
- **Result:** no T from 2 to 6 brings the share of pixels with spread >= 3 within 1 point of Lanczos's in `high` output. The step needs a larger T than in `fast` (where T=4 was enough) because the model's noise is larger (mean spread 2.87, 99th percentile 7), and at T=6 the PSNR cost is already at the gate limit (-0.019 dB), so a larger T would very likely fail it (not run). The step is cheap per point of share removed in `high` (T=4: 0.005 dB for 15.3 points; `fast` T=4: 0.012 dB for 16.1 points), but `high` needs a larger T, and that is what brings the PSNR drop to the limit.
- **Limits:** CPU run of the GPU model, 400 px input only (800 px, where the `fast` step failed the gate, was not run for `high`), T = 2 to 6 only, 20 images, JPEG q85, no visual judgement.

### What the grey-preserving step changes (BL55, 2026-11-25)

Question: the BL51 step acts on the whole image, so how many pixels does it change, and do those pixels end up closer to the ground truth, or did it flatten a real tint? `node bench/grey-step.js --changed` on `bench/out/sub20` (20 images, `fast`, 400 px input, 1000 px output, CPU) prints, after the BL51 table (unchanged), this table. "Changed" is any pixel whose output differs from the `fast` output after the step (this includes a change of one level by rounding the mean). "Real tint" is a ground-truth pixel with channel spread above T. Errors are mean absolute differences to the ground truth per channel (0-255), over the changed pixels only.

| T | pixels changed (% of all) | of those: ground truth spread > T (%) | mean abs error before | mean abs error after |
|---|---|---|---|---|
| 2 | 48.60 | 2.28 | 1.069 | 1.338 |
| 3 | 51.87 | 2.48 | 1.278 | 1.532 |
| 4 | 54.49 | 3.48 | 1.493 | 1.745 |

- **Result for T=4:** the step does not move the changed pixels closer to the ground truth on average (no: mean absolute error 1.493 before, 1.745 after), and 3.48% of the changed pixels had a real tint (spread above 4) in the ground truth.
- **Reading:** the step changes about half of all pixels (it reaches every pixel with spread of 4 or less, in smooth areas of any colour, not only backdrops), and on those pixels the grey mean is on average further from the ground truth than the model output was, although whole-image PSNR barely moves (-0.012 dB) because the errors involved are small (about 1.5 levels per channel). The ground truth is mostly near-neutral where the step acts (spread of T or less for 96-98% of the changed pixels), but it is not exactly grey, so the exact mean is further from it than the model output was. This is a measurement of error, not a visual judgement.
- **Limits:** `fast` only, 400 px input only, T = 2, 3 and 4, 20 images, JPEG q85; pixels the step leaves unchanged are not scored here.

### Grey-preserving step on the 60-image set (BL56, 2026-11-26)

Question: the BL51, BL53 and BL55 figures come from the 20 images of `bench/out/sub20`. Do they hold on the 60 images of `bench/out/set`? `bench/fetch_testset.sh` builds `bench/out/sub20` from `bench/out/set` (every third image of each source), so the 60 contain the 20. Same script and options as before (`node bench/grey-step.js --dir bench/out/set --changed`, about 2 min, and `--size 800`, about 3 min), `fast`, T = 2, 3, 4, JPEG q85.

400 px input, output 1000 px: 29 of 60 images have a neutral region (888 blocks; sub20: 12 of 20, 317 blocks).

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 28.71 | 0.8826 | 0.1315 | 0.67 | 0.18 |
| `fast` (no step) | 31.02 | 0.9006 | 0.1114 | 1.87 | 27.27 |
| `fast` + step T=2 | 31.01 | 0.9005 | 0.1114 | 0.95 | 27.27 |
| `fast` + step T=3 | 31.01 | 0.9005 | 0.1114 | 0.46 | 10.94 |
| `fast` + step T=4 | 31.02 | 0.9005 | 0.1113 | 0.11 | 2.06 |

800 px input, output 1000 px: 44 of 60 images have a neutral region (4016 blocks; sub20: 18 of 20, 1661 blocks).

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 30.38 | 0.9293 | 0.0895 | 0.65 | 0.26 |
| `fast` (no step) | 36.53 | 0.9624 | 0.0460 | 1.75 | 24.01 |
| `fast` + step T=2 | 36.48 | 0.9623 | 0.0461 | 0.80 | 24.01 |
| `fast` + step T=3 | 36.50 | 0.9623 | 0.0461 | 0.31 | 7.51 |
| `fast` + step T=4 | 36.50 | 0.9623 | 0.0461 | 0.02 | 0.45 |

Differences to `fast` (no step), as printed by the script:

- **T=2 at 400 px:** PSNR -0.015, SSIM -0.00011, GMSD -0.00002: passes the quality gate. Share 27.09 points above Lanczos: not within 1 point.
- **T=3 at 400 px:** PSNR -0.009, SSIM -0.00013, GMSD -0.00003: passes the quality gate. 10.76 points above Lanczos: not within 1 point.
- **T=4 at 400 px:** PSNR -0.007, SSIM -0.00015, GMSD -0.00003: passes the quality gate. 1.88 points above Lanczos: not within 1 point.
- **T=2 at 800 px:** PSNR -0.052, SSIM -0.00005, GMSD +0.00002: fails the quality gate. 23.75 points above Lanczos: not within 1 point.
- **T=3 at 800 px:** PSNR -0.036, SSIM -0.00007, GMSD +0.00002: fails the quality gate. 7.24 points above Lanczos: not within 1 point.
- **T=4 at 800 px:** PSNR -0.031, SSIM -0.00009, GMSD +0.00004: fails the quality gate. 0.19 points above Lanczos: within 1 point.

What the step changes (`--changed`, 400 px input, 60 images):

| T | pixels changed (% of all) | of those: ground truth spread > T (%) | mean abs error before | mean abs error after |
|---|---|---|---|---|
| 2 | 56.21 | 1.78 | 1.168 | 1.440 |
| 3 | 59.36 | 2.24 | 1.395 | 1.654 |
| 4 | 61.68 | 2.90 | 1.601 | 1.856 |

- **T=4 on the 60 images:** the step passes the gate at 400 px (PSNR -0.007 dB) and fails it at 800 px (PSNR -0.031 dB against a limit of 0.02), the same pass/fail at both sizes as on sub20 (agree: yes). The step changes 61.68% of all output pixels; it does not move them closer to the ground truth on average (mean absolute error 1.601 before, 1.856 after), and 2.90% of the changed pixels had a real tint (spread above 4) in the ground truth (sub20: 54.49%, 3.48%).
- **Where the 60 images differ from sub20:** the share of spread >= 3 in neutral backdrops is larger without the step (27.27% at 400 px against 16.32%; 24.01% at 800 px against 17.82%), and at 400 px T=4 leaves 2.06% instead of 0.22%, so it is **not** within 1 point of Lanczos on the 60 images (it is at 800 px). The gate result does not depend on which of the two sets is used.
- **Limits:** `fast` only, T = 2, 3 and 4, JPEG q85, no visual judgement; the 60 images contain the 20, so the two sets are not independent.

### Neutral backdrops by JPEG quality (BL57, 2026-11-26)

Question: every neutral-backdrop figure above builds its input with JPEG q85 (`bench/groundtruth.js`, `bench/neutral-real.js`). JPEG noise is itself colour noise, so does the `fast` share of spread >= 3 depend on the input's JPEG quality? `node bench/neutral-real.js --jpeg <q>` (new option `--jpeg 50..100`, default 85, output unchanged without it) on `bench/out/sub20`, 400 px input, `fast`, the shipped pipeline, CPU. The near-neutral blocks are found on the decoded input, so the set of blocks changes with the quality (the shares below are over different pixels).

| JPEG quality | images with a region | blocks found | `fast` share of spread >= 3 (%) | Lanczos share (%) | `fast` mean spread |
|---|---|---|---|---|---|
| q60 | 11 | 237 | 8.36 | 0.26 | 1.49 |
| q85 | 12 | 317 | 16.32 | 0.17 | 1.60 |
| q95 | 10 | 310 | 12.60 | 0.10 | 1.42 |

- **Result:** between q60 and q95 the `fast` share changes by 4.24 points (8.36% and 12.60%): not more than 5 points (no). The share is above Lanczos's (0.26% and 0.10%) at every quality, so the effect is present at every quality tried; the share is not monotonic in the quality either (q85, the quality used elsewhere, has the highest share, 16.32%, equal to the BL46 figure).
- **Reading:** the share moves by a factor of two with the quality, and the blocks differ between the runs (why the share is lowest at q60 and not highest was not investigated), so the figures say the effect exists at q60 to q95, not how large it is for a given photo.
- **Limits:** `fast` only, 400 px input only, three qualities, 20 images, no visual judgement.

### Flat coloured backdrops (BL58, 2026-11-26)

Question: BL46 to BL57 only look at near-neutral backdrops (flat saturated colours were measured on synthetic images only, "Flat saturated colours" above). Does `fast` also add chroma noise to flat **coloured** backdrops of real photos? `node bench/chroma-real.js` (new script; `--dir`, `--limit`, `--size` as `bench/neutral-real.js`) on `bench/out/sub20`, 400 px input, JPEG q85, the shipped `fast` pipeline on CPU. Flat coloured blocks of the input: 16x16 blocks on the grid and edge rule of `neutral-real.js`, mean channel spread (max - min of R, G, B) of at least 20, no channel of any pixel more than 6 levels from the block mean of that channel, luma standard deviation between 0.5 and 8. Chroma noise of an output box: the population standard deviation of R-G and of B-G inside the box (levels), averaged over all blocks.

7 of 20 images have such a block (59 blocks; no region: the other 13).

| method | blocks | mean sd of R-G | mean sd of B-G |
|---|---|---|---|
| `fast` | 59 | 0.85 | 0.83 |
| Lanczos | 59 | 0.38 | 0.38 |

- **Result:** `fast` chroma noise on flat coloured backdrops is at least twice Lanczos's (yes): 0.85 against 0.38 in R-G and 0.83 against 0.38 in B-G (2.25x and 2.20x); 7 of the 20 images have such a block.
- **Reading:** the model adds chroma noise on coloured backdrops too, with a standard deviation 0.4 to 0.5 levels above Lanczos's, so the effect is not limited to grey. The figure is a standard deviation of colour differences, not the channel spread used for the neutral backdrops, so the two are not comparable in size; whether 0.4 to 0.5 levels is visible was not judged. Option (b) of row 13, as tried in BL51 to BL56, acts only on pixels with a channel spread of 4 or less and does not touch these backdrops (by its rule, not measured here: their mean channel spread is at least 20).
- **Limits:** `fast` only, 400 px input only, 59 blocks in 7 images (the same backdrop contributes many blocks; the 60-image set gives a different yes/no answer, see "Flat coloured backdrops on the 60-image set"), JPEG q85, no visual judgement. The block rule is one choice among several; a coloured backdrop with a gradient or texture is not covered.

### Region-limited grey-preserving step (BL59, 2026-11-26)

Question: the whole-image step of BL51 to BL56 fails the PSNR gate at 800 px and flattens pixels everywhere. Does a step limited to flat neutral regions pass the gate at both sizes? `node bench/grey-step.js --region` (new switch, output unchanged without it) changes a pixel to its channel mean only when the 5x5 window around it in the unmodified `fast` output (clamped at the border) has a largest channel spread of at most T and a luma range (Rec. 601, max - min) of at most 12 levels. The window size and the luma range were chosen once and not tuned on these images. `bench/out/sub20`, `fast`, CPU, JPEG q85; about 25 s at 400 px and 30 s at 800 px.

400 px input, output 1000 px (12 of 20 images with a neutral region, 317 blocks):

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 28.97 | 0.8785 | 0.1271 | 0.64 | 0.17 |
| `fast` (no step) | 31.51 | 0.8941 | 0.1076 | 1.60 | 16.32 |
| `fast` + region step T=2 | 31.49 | 0.8941 | 0.1076 | 1.02 | 16.32 |
| `fast` + region step T=3 | 31.50 | 0.8940 | 0.1076 | 0.43 | 10.66 |
| `fast` + region step T=4 | 31.50 | 0.8940 | 0.1076 | 0.11 | 2.74 |

800 px input, output 1000 px (18 of 20 images, 1661 blocks):

| method | PSNR | SSIM | GMSD | mean spread (neutral blocks) | share of pixels with spread >= 3 (%) |
|---|---|---|---|---|---|
| Lanczos | 30.44 | 0.9226 | 0.0875 | 0.71 | 0.17 |
| `fast` (no step) | 36.28 | 0.9543 | 0.0492 | 1.65 | 17.82 |
| `fast` + region step T=2 | 36.24 | 0.9543 | 0.0492 | 0.97 | 17.82 |
| `fast` + region step T=3 | 36.24 | 0.9543 | 0.0492 | 0.49 | 12.80 |
| `fast` + region step T=4 | 36.24 | 0.9542 | 0.0492 | 0.11 | 2.50 |

Differences to `fast` (no step), as printed by the script:

- **T=2 at 400 px:** PSNR -0.016, SSIM -0.00004, GMSD -0.00001: passes the quality gate. 16.15 points above Lanczos: not within 1 point.
- **T=3 at 400 px:** PSNR -0.015, SSIM -0.00008, GMSD -0.00001: passes the quality gate. 10.49 points above Lanczos: not within 1 point.
- **T=4 at 400 px:** PSNR -0.013, SSIM -0.00010, GMSD -0.00002: passes the quality gate. 2.57 points above Lanczos: not within 1 point.
- **T=2 at 800 px:** PSNR -0.046, SSIM -0.00002, GMSD 0.00000: fails the quality gate. 17.64 points above Lanczos: not within 1 point.
- **T=3 at 800 px:** PSNR -0.044, SSIM -0.00004, GMSD -0.00001: fails the quality gate. 12.63 points above Lanczos: not within 1 point.
- **T=4 at 800 px:** PSNR -0.042, SSIM -0.00006, GMSD -0.00000: fails the quality gate. 2.33 points above Lanczos: not within 1 point.
- **Result for T=4:** the region-limited step passes the gate at 400 px (PSNR -0.013 dB) and fails it at 800 px (PSNR -0.042 dB against a limit of 0.02), so it does not pass at both sizes (as the whole-image step, -0.035 dB at 800 px, BL53). The share of spread >= 3 in neutral backdrops is not within 1 point of Lanczos's at either size (2.74% at 400 px, 2.50% at 800 px, against 0.17%), where the whole-image T=4 step reached 0.22% and 0.18%.
- **Reading:** limiting the step to flat regions did not buy the gate at 800 px (the PSNR drop is slightly larger than for the whole-image step: -0.042 against -0.035 dB) and it removes less of the noise: isolated pixels with a spread of 6 to 8 put their whole 5x5 window outside the limit, so the pixels around them stay noisy. A smaller or larger window, or a luma range other than 12, was not tried.
- **Limits:** `fast` only, T = 2, 3 and 4, one window and one luma range, 20 images, JPEG q85, no visual judgement. The 60-image set was not run.

### Flat coloured backdrops on the 60-image set (BL61, 2026-11-26)

Question: the 20-image answer (previous subsection) rests on 7 images with a flat coloured block. `bench/out/set` has 60 images and contains the 20. `node bench/chroma-real.js --dir bench/out/set` (about 1 min, no `--limit`): same script, block rule and statistic, 400 px input, JPEG q85, `fast`, CPU.

15 of 60 images have such a block (176 blocks; sub20: 7 of 20, 59 blocks).

| method | blocks | mean sd of R-G | mean sd of B-G |
|---|---|---|---|
| `fast` | 176 | 0.94 | 1.11 |
| Lanczos | 176 | 0.49 | 0.70 |

- **Result:** on the 60 images `fast` chroma noise is **not** at least twice Lanczos's (no): 0.94 against 0.49 in R-G (1.91x) and 1.11 against 0.70 in B-G (1.58x). The yes/no answer therefore differs from the 20-image one (yes, 2.25x and 2.20x); the excess over Lanczos in levels is about the same (0.45 and 0.41 on the 60 images, 0.47 and 0.45 on the 20), so the Lanczos noise is likely larger on the 40 extra images (their figures were not reported separately), and the ratio falls.
- **Reading:** `fast` has more chroma noise than Lanczos on flat coloured backdrops in both sets, by about 0.4 to 0.5 levels of standard deviation; whether that is "twice" depends on which images are in the set, so the factor of two is not a stable figure and the excess in levels is the better summary. Visibility was not judged.
- **Limits:** `fast` only, 400 px input only, 176 blocks in 15 images (the same backdrop contributes many blocks), JPEG q85; the 60 images contain the 20, so the two sets are not independent.

### Flat coloured backdrops by size and JPEG quality (BL60, 2026-11-26)

Question: BL58 measured flat coloured backdrops at 400 px input and JPEG q85 only, and BL57 showed that the neutral-backdrop effect depends on JPEG quality. `node bench/chroma-real.js` with the new `--jpeg 50..100` switch (default 85, output unchanged without it; the first output line ends with `; input JPEG q<N>` otherwise), same block rule and statistic as BL58, `bench/out/sub20`, `fast`, CPU.

| input | images with a block | blocks | `fast` sd R-G | `fast` sd B-G | Lanczos sd R-G | Lanczos sd B-G | ratio R-G | ratio B-G |
|---|---|---|---|---|---|---|---|---|
| 400 px q60 | 8 | 110 | 0.92 | 0.92 | 0.36 | 0.34 | 2.54x | 2.70x |
| 400 px q85 (BL58) | 7 | 59 | 0.85 | 0.83 | 0.38 | 0.38 | 2.25x | 2.20x |
| 400 px q95 | 6 | 38 | 0.91 | 0.95 | 0.76 | 0.83 | 1.20x | 1.15x |
| 800 px q85 | 13 | 537 | 0.91 | 0.89 | 0.60 | 0.61 | 1.51x | 1.45x |

- **Result:** the `fast` chroma noise is not at least twice Lanczos's in all four rows (no): it is at 400 px q60 (2.54x and 2.70x) and q85 (2.25x and 2.20x), and it is not at 400 px q95 (1.20x and 1.15x) nor at 800 px q85 (1.51x and 1.45x).
- **Reading:** `fast` noise is about 0.9 levels in every row (0.83 to 0.95); what changes is Lanczos's own noise (0.34 to 0.83), which is higher at q95 and at 800 px, so the ratio falls while the excess over Lanczos in levels shrinks too: 0.56 / 0.58 (q60), 0.47 / 0.45 (q85), 0.15 / 0.12 (q95), 0.31 / 0.28 (800 px). The factor of two is not a stable figure (see also the 60-image set above); the block sets differ between rows (6 to 13 images), so the rows are not paired. Visibility was not judged.
- **Limits:** `fast` only, sub20 only, 400 px for the two JPEG rows and q85 for the size row (no 800 px with another quality), blocks from the same backdrop count separately, no visual judgement. The 60-image set gives the same order of rows but a different yes/no at q85: see "Flat coloured backdrops by size and JPEG quality on the 60-image set".

### Flat coloured backdrops by size and JPEG quality on the 60-image set (BL62, 2026-11-26)

Question: the four rows of the BL60 section rest on 6 to 13 images of sub20. Does the pattern (ratio of `fast` to Lanczos falls at q95 and at 800 px) hold on the 60 images of `bench/out/set` (which contain sub20)? `node bench/chroma-real.js --dir bench/out/set` with `--jpeg 60`, `--jpeg 95` and `--size 800` (about 25 s, 15 s and 70 s, no `--limit`); the q85 row is the full run of the BL61 section above. Same block rule and statistic as BL58, `fast`, CPU.

| input | images with a block | blocks | `fast` sd R-G | `fast` sd B-G | Lanczos sd R-G | Lanczos sd B-G | ratio R-G | ratio B-G |
|---|---|---|---|---|---|---|---|---|
| 400 px q60 | 16 | 255 | 0.97 | 1.05 | 0.43 | 0.47 | 2.24x | 2.24x |
| 400 px q85 (BL61) | 15 | 176 | 0.94 | 1.11 | 0.49 | 0.70 | 1.91x | 1.58x |
| 400 px q95 | 13 | 124 | 1.02 | 1.15 | 0.73 | 0.93 | 1.40x | 1.24x |
| 800 px q85 | 29 | 1280 | 0.93 | 0.98 | 0.58 | 0.68 | 1.59x | 1.45x |

- **Result:** the `fast` chroma noise is at least twice Lanczos's in the 400 px q60 row only (yes) and not in the q85, q95 and 800 px rows (no for each; 1.91x / 1.58x, 1.40x / 1.24x, 1.59x / 1.45x). On sub20 (BL60) the q60 and q85 rows reached twice; here q85 does not (the BL61 result). The order of the rows by ratio, highest first, is q60, q85, 800 px, q95 in both R-G and B-G, the same as in BL60 (yes).
- **Reading:** the pattern holds: the ratio is highest at q60 and lowest at q95, with 800 px between q85 and q95. `fast` noise is again about 1 level in every row (0.93 to 1.15) while Lanczos's own noise varies (0.43 to 0.93), so the excess over Lanczos in levels is the more stable figure: 0.54 / 0.58 (q60), 0.45 / 0.41 (q85), 0.29 / 0.22 (q95), 0.35 / 0.30 (800 px), all positive. Visibility was not judged.
- **Limits:** `fast` only; 400 px for the two JPEG rows and q85 for the size row; the 60 images contain the 20, so this set and sub20 are not independent; blocks from the same backdrop count separately; the images with a block differ between rows (13 to 29), so the rows are not paired; no visual judgement.

### Flat coloured backdrops in `high` mode (BL64, 2026-11-26)

Question: BL58 to BL62 measured `fast` only. `high` (Remacri, used on a GPU) may add less or more chroma noise on flat coloured backdrops; BL49 did this check for neutral backdrops. `PUSHUP_DEVICE=cpu node bench/chroma-real.js --quality high` (new switch, default `fast`, output unchanged without it; the first output line ends with `; quality high`), same block rule and statistic as BL58, `bench/out/sub20`, 400 px input, JPEG q85, no `--limit` (7 images with a block, 59 blocks, about 2 min on this CPU). The `fast` and Lanczos rows are the BL58 run (the same blocks).

| method | blocks | mean sd of R-G | mean sd of B-G |
|---|---|---|---|
| `fast` | 59 | 0.85 | 0.83 |
| `high` | 59 | 0.71 | 0.61 |
| Lanczos | 59 | 0.38 | 0.38 |

- **Result:** the `high` chroma noise is lower than `fast`'s in both channel pairs (yes): 0.71 against 0.85 in R-G and 0.61 against 0.83 in B-G; and it is not at least twice Lanczos's (no): 1.87x in R-G and 1.62x in B-G (`fast`: 2.25x and 2.20x).
- **Reading:** `high` adds less chroma noise than `fast` on coloured backdrops but still more than Lanczos: the excess over Lanczos is 0.33 and 0.23 levels (`fast`: 0.47 and 0.45). Whether that is visible was not judged; `high` is used on a GPU by default, and on a CPU only when `PUSHUP_QUALITY=high` is set, and this run is the CPU path of that mode.
- **Limits:** `high` on CPU only (a GPU provider may give slightly different numbers), 400 px input only, sub20 only (the 60-image set is in the section "Flat coloured backdrops in `high` mode on the 60-image set (BL65)" below), 59 blocks in 7 images (the same backdrop contributes many blocks), JPEG q85, no visual judgement.

### Flat coloured backdrops in `high` mode on the 60-image set (BL65, 2026-11-26)

Question: BL64 measured `high` on 7 images of sub20 (59 blocks). BL61 showed that the 60-image answer can differ from the 20-image one, so do BL64's answers hold on the 60 images? `PUSHUP_DEVICE=cpu node bench/chroma-real.js --dir bench/out/set --quality high` (no `--limit`, about 3.5 min on this CPU), same block rule and statistic as BL58, 400 px input, JPEG q85. The `fast` and Lanczos rows are the BL61 run (the same 15 images and 176 blocks).

| method | images with a block | blocks | mean sd of R-G | mean sd of B-G |
|---|---|---|---|---|
| `fast` | 15 | 176 | 0.94 | 1.11 |
| `high` | 15 | 176 | 0.74 | 0.85 |
| Lanczos | 15 | 176 | 0.49 | 0.70 |

- **Result:** the `high` chroma noise is lower than `fast`'s in both channel pairs (yes): 0.74 against 0.94 in R-G and 0.85 against 1.11 in B-G; and it is not at least twice Lanczos's (no): 1.51x in R-G and 1.21x in B-G (`fast`: 1.91x and 1.58x). Both answers agree with BL64's (yes: lower than `fast`, yes in BL64 too; not twice Lanczos's, no in BL64 too).
- **Reading:** the excess over Lanczos is 0.25 and 0.15 levels (`fast`: 0.45 and 0.41); on sub20 it was 0.33 and 0.23 (`fast`: 0.47 and 0.45).
- **Limits:** `high` on CPU only, 400 px input only, JPEG q85, no visual judgement.

### Flat coloured backdrops at 600 px (BL70, 2026-11-27)

Question: BL60 and BL62 measured `fast` at 400 px (q60, q85, q95) and at 800 px (q85); the README's input range is 400 to 800 px, so is the ratio of `fast` chroma noise to Lanczos's at 600 px between its 400 px q85 and 800 px q85 values? `node bench/chroma-real.js --size 600` on `bench/out/sub20` (17 s) and `node bench/chroma-real.js --dir bench/out/set --size 600` (29 s), no `--limit`, same block rule and statistic as BL58, `fast`, CPU, JPEG q85.

| input | images with a block | blocks | `fast` sd R-G | `fast` sd B-G | Lanczos sd R-G | Lanczos sd B-G | ratio R-G | ratio B-G |
|---|---|---|---|---|---|---|---|---|
| sub20, 600 px q85 | 12 | 216 | 0.91 | 0.85 | 0.54 | 0.45 | 1.67x | 1.88x |
| 60 images, 600 px q85 | 22 | 570 | 0.94 | 1.00 | 0.54 | 0.61 | 1.74x | 1.64x |

- **Result:** compared with the ratios printed in the BL60 table (sub20: 2.25x and 2.20x at 400 px q85, 1.51x and 1.45x at 800 px) and the BL62 table (60 images: 1.91x and 1.58x at 400 px, 1.59x and 1.45x at 800 px), the 600 px ratio is between the two in both channel pairs on sub20 (yes: 1.67x and 1.88x) and in R-G but not in B-G on the 60 images (R-G yes, 1.74x; B-G no, 1.64x, above the 400 px value 1.58x). It is not at least twice Lanczos's in any of the four figures.
- **Reading:** the excess over Lanczos in levels at 600 px is 0.37 and 0.40 (sub20) and 0.40 and 0.39 (60 images), which lies in the range of the other `fast` rows (0.12 to 0.58): the dependence on input size is weak next to the dependence on JPEG quality, and the 60-image B-G ratio shows that it is not monotonic. Visibility was not judged.
- **Limits:** `fast` only, JPEG q85 only, blocks from the same backdrop count separately, the 60 images contain the 20, the images with a block differ between rows (12 to 29), no visual judgement.

### Greyscale photos (BL72, 2026-11-27)

Question: BL43 (synthetic greys) and BL46 (grey backdrops inside colour photos) measure neutrality, but a black-and-white product photo, where R = G = B holds for every pixel and any colour is visible, is a separate case. Does `fast` keep it neutral? `node bench/greyscale-real.js` (CPU, about 13 s) and `node bench/greyscale-real.js --size 800` (about 42 s) on the 20 images of `bench/out/sub20`: each image becomes its Rec. 601 luma in all three channels (the 1000 px reference), is cubic-downscaled to 400 or 800 px, JPEG q85 round-tripped, and made exactly neutral again by taking the luma of the decoded image (so R = G = B in every input pixel); the shipped `fast` pipeline and plain Lanczos then upscale it to 1000 px. Spread = max(R,G,B) - min(R,G,B) per output pixel, over all pixels more than 16 px from every edge.

| input | method | pixels | mean spread | 99th percentile spread | share of pixels with spread >= 3 (%) | largest spread |
|---|---|---|---|---|---|---|
| 400 px | `fast` | 15138552 | 1.35 | 5 | 8.60 | 62 |
| 400 px | Lanczos | 15138552 | 0.00 | 0 | 0.00 | 0 |
| 800 px | `fast` | 15135648 | 1.27 | 4 | 6.11 | 61 |
| 800 px | Lanczos | 15135648 | 0.00 | 0 | 0.00 | 0 |

- **Result:** the share of pixels with spread >= 3 in the `fast` output is 8.60% at 400 px and 6.11% at 800 px against 0.00% for Lanczos (which keeps R = G = B exactly), so more than 1 point above Lanczos: yes at both sizes. The mean spread is 1.35 and 1.27 levels, the 99th percentile 5 and 4, and the largest spread seen is 62 and 61 levels.
- **Reading:** the model adds colour to a photo that has none: about one output pixel in twelve at 400 px and one in sixteen at 800 px, a smaller share than in the grey backdrops of colour photos (16.3% at 400 px, 17.8% at 800 px: BL46 and BL48; a different population, flat blocks of colour photos, so only loosely comparable). Because the input is exactly neutral, a grey-preserving step restricted to such inputs (output made neutral when the input is exactly R = G = B) would remove it, and would not flatten genuine slight tints as the whole-image step of BL51 to BL56 does, but its effect on the quality metrics was not measured; this is a note for the owner (row 13), not a change. The largest spreads (above 60 levels) were not located; they are single pixels among 15 million.
- **Limits:** `fast` only, JPEG q85 only, sub20 only (20 images, converted to grey by luma, not photographed in black and white), 400 and 800 px, no visual judgement, spreads away from the 16 px border only.

### White backdrops (BL74, 2026-11-27)

Question: white-background packshots are the most common e-commerce upload; do flat 255 areas stay exactly 255 through `fast`? `node bench/white.js` (CPU, about 30 s) and `node bench/white.js --size 800` on the 20 images of `bench/out/sub20`: each 1000 px reference is cubic-downscaled to 400 or 800 px and JPEG q85 round-tripped, then the near-white region connected to the image border (4-connected flood fill from the border over pixels with R, G and B all >= 245, on the decoded input) is set to exactly 255, as on a packshot with a pure white page background. Images whose region covers under 20% of the frame are skipped (4 of 20 at both sizes). The shipped `fast` pipeline and plain Lanczos then upscale to 1000 px. Counted are the output pixels whose source input pixel lies inside the region eroded by 4 input pixels (so product edges are excluded). The flood fill runs on the decoded input, not on the 1000 px reference, so that the mask and the erosion are at input resolution.

| input | method | images used | pixels | share exactly 255 (%) | share 255 in R / G / B (%) | share >= 252 (%) | lowest channel value | mean luma deficit (255 - luma) |
|---|---|---|---|---|---|---|---|---|
| 400 px | `fast` | 16 | 6202585 | 0.00 | 0.00 / 0.00 / 99.92 | 100.00 | 253 | 0.886 |
| 400 px | Lanczos | 16 | 6202585 | 100.00 | 100.00 / 100.00 / 100.00 | 100.00 | 255 | 0.000 |
| 800 px | `fast` | 16 | 6785611 | 0.00 | 0.00 / 0.00 / 99.98 | 100.00 | 253 | 0.886 |
| 800 px | Lanczos | 16 | 6785611 | 100.00 | 100.00 / 100.00 / 100.00 | 100.00 | 255 | 0.000 |

- **Result:** the share of exactly 255 (all three channels) in the `fast` output is 0.00% at both sizes against 100.00% for Lanczos, so more than 1 point below Lanczos: yes at both sizes (100 points). Per channel the picture is not a grey 254: R and G are never 255 (0.00%), while B stays 255 in 99.92% (400 px) and 99.98% (800 px) of the counted pixels. The output is about (254, 254, 255): the mean luma deficit of 0.886 equals the R and G weights of Rec. 601 (0.299 + 0.587) times one level; no channel is below 253 and every counted pixel is within 3 levels of 255 (share >= 252: 100.00%).
- **Reading:** the model lowers R and G of a flat area by one level and leaves B alone, a one-level drop of R and G (a faint blue tint, see BL108), not a neutral grey. A one-off check (not part of the script; `upscale` at `fast`, CPU, a uniform 400 x 300 image at factor 2.5, every byte counted per channel): input 255 gives R = 254 in 749153 of 750000 pixels (255 in 4), G = 254 in 748803 (255 in 300) and B = 255 in 749862 (254 in 125); input 240 gives R = 239 in 747506, G = 239 in 747357 and B = 240 in 747759. So this is a property of the model for flat input, not an effect of JPEG or of the mask. Whether a viewer can see a (254, 254, 255) backdrop on a page whose background is exactly (255, 255, 255) was not judged. A white-snap step (pixels >= 252 in all channels whose 5 x 5 neighbourhood is also >= 252 become 255) would remove it; it was not built in `src/`; measured in the bench script only in [White-snap (BL104)](#white-snap-bl104-2026-12-01). This is a note for the owner (row 13), not a change.
- **Limits:** `fast` only, JPEG q85 only, sub20 only (16 images with a white border region; the backdrop is made exactly 255 by the script, real uploads may carry 250 to 254 whites), 400 and 800 px, no visual judgement.

### White-snap (BL104, 2026-12-01)

Question: BL74 found that `fast` turns a flat 255 backdrop into about (254, 254, 255). Would a white-snap step restore 255 and pass the quality gate? `node bench/white-snap.js` (CPU, about 17 s) and `node bench/white-snap.js --size 800` on the 20 images of `bench/out/sub20`, with the inputs of BL74 (same flood-filled border region set to exactly 255, same 16 images used and 4 skipped, same eroded region, so the pixel counts equal BL74's). The step is applied to the `fast` output in the script only, not in `src/`: a pixel becomes (255, 255, 255) when all three channels of it and of every pixel of its 5 x 5 neighbourhood are >= 252 (pixels outside the image count as not >= 252). Quality is PSNR, SSIM and GMSD of `bench/metrics.js` against the 1000 px reference over the whole image, mean over the 16 used images; limits are those of the quality gate (`docs/OVERNIGHT_RUN.md` section 2: PSNR may drop at most 0.02 dB, SSIM at most 0.001, GMSD may rise at most 0.001).

| input | output | pixels | share exactly 255 (%) | share 255 in R / G / B (%) | mean luma deficit |
|---|---|---|---|---|---|
| 400 px | `fast` | 6202585 | 0.00 | 0.00 / 0.00 / 99.92 | 0.886 |
| 400 px | `fast` + step | 6202585 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |
| 800 px | `fast` | 6785611 | 0.00 | 0.00 / 0.00 / 99.98 | 0.886 |
| 800 px | `fast` + step | 6785611 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |

| input | output | PSNR (dB) | SSIM | GMSD |
|---|---|---|---|---|
| 400 px | `fast` | 32.6202 | 0.91646 | 0.09967 |
| 400 px | `fast` + step | 32.6978 | 0.91624 | 0.09961 |
| 400 px | difference (limit) | 0.0777 (>= -0.02) | -0.00022 (>= -0.001) | -0.00006 (<= 0.001) |
| 800 px | `fast` | 36.9662 | 0.96148 | 0.04733 |
| 800 px | `fast` + step | 37.1584 | 0.96134 | 0.04733 |
| 800 px | difference (limit) | 0.1922 (>= -0.02) | -0.00015 (>= -0.001) | 0.00000 (<= 0.001) |

- **Result:** the step makes the backdrop exactly 255: yes (0.00% to 100.00% at both sizes). It passes the quality gate's limits at 400 px (PSNR +0.0777 dB, SSIM -0.00022, GMSD -0.00006) and at 800 px (PSNR +0.1922 dB, SSIM -0.00015, GMSD 0.00000): yes at both sizes. It changed 7070529 pixels at 400 px and 7163957 at 800 px; 867944 (12.28%) and 378346 (5.28%) of them lie outside the eroded backdrop region (the step needs no mask, so it also acts on near-white areas the flood fill did not reach and on white parts of the product, and within 4 input pixels of the product edge).
- **Reading:** on this set the step costs no measured quality and removes the one-level drop of R and G (the faint blue tint of BL108) on a pure white page. The small SSIM drop (0.00015 to 0.00022) is inside the limit, about a fifth of it. PSNR rises because the reference here is the original photo, whose backdrop is near-white but not forced to 255 outside the script's input, so part of the gain is a property of how the test input is made, not proof that real pages look better. This is a note for the owner (row 13), not a change: shipping the step changes default output and needs the owner's decision.
- **Limits:** `fast` only, sub20 only (16 images with a white border region, so not the gate's full 20 images), JPEG q85 only, backdrop forced to exactly 255 by the script, 400 and 800 px, one candidate step (>= 252, 5 x 5), no visual judgement, quality measured over the whole image, not separately on the backdrop and the product.

### Black backdrops (BL105, 2026-12-01)

Question: black-background packshots (jewellery, electronics, watches) are the second common kind of upload; does `fast` keep a flat 0 backdrop at 0, or lift it? `node bench/white.js --backdrop black` (CPU) and `node bench/white.js --backdrop black --size 800` on the 20 images of `bench/out/sub20`. The script mirrors BL74: each 1000 px reference is cubic-downscaled to 400 or 800 px and JPEG q85 round-tripped; the backdrop is the near-black region connected to the image border (4-connected flood fill over pixels with R, G and B all <= 10, on the decoded input), set to exactly 0, as on a packshot with a pure black page; images whose region covers under 20% of the frame are skipped; statistics are taken on `255 - value` so that the BL74 columns read as share exactly 0, share <= 3, highest channel value and mean luma excess. The default `--backdrop white` output is byte-identical to before (checked with `cmp` on a `--limit 6` run).

| input | method | images used | pixels | share exactly 0 (%) | share 0 in R / G / B (%) | share <= 3 (%) | highest channel value | mean luma excess |
|---|---|---|---|---|---|---|---|---|
| 400 px | `fast` | 0 | 0 | n/a | n/a | n/a | n/a | n/a |
| 400 px | Lanczos | 0 | 0 | n/a | n/a | n/a | n/a | n/a |
| 800 px | `fast` | 0 | 0 | n/a | n/a | n/a | n/a | n/a |
| 800 px | Lanczos | 0 | 0 | n/a | n/a | n/a | n/a | n/a |

- **Result:** not measurable on this set: 0 of 20 images have a near-black border region covering 20% of the frame, at both sizes (the largest black region of any sub20 image is 1.5% of a frame; of any image of the 60-image set 6.3%; with the threshold raised to 20 or 40 instead of 10 the largest regions are 3.7% / 4.4% in sub20 and 6.7% / 11.7% in the 60-image set, still none at 20%). The same holds for the 60-image set at 400 px (0 of 60, one-off check with the same flood fill, not part of the script). So whether the share exactly 0 in the `fast` output is more than 1 point below Lanczos's is unanswered here (the script prints "no" on an empty table; that is not a result). The only black evidence is the synthetic flat colour table of this file (BK4: black moves 1 to 2 bytes through the shipped pipeline; plain Lanczos keeps it exactly).
- **Reading:** the sets contain white and light backdrops only, so the second common kind of packshot is not covered by any benchmark. Measuring it needs black-backdrop photos, which means adding images to the test set by a rule written down first (an owner choice, as for T1a); the script is ready for them: `bash bench/fetch_testset.sh` then `node bench/white.js --backdrop black --dir <folder>`. The mechanics are tested on generated images (`test/bench-run-white-black.test.js`).
- **Limits:** no real black-backdrop image, so no figure for `fast`; threshold <= 10 on the decoded JPEG, region of at least 20% of the frame; JPEG q85 only; 400 and 800 px.

### White backdrops through `high` (BL106, 2026-12-01)

Question: BL74 measured only `fast`. `high` (Remacri, no Lanczos mix) is what `auto` runs on a GPU, so on a GPU machine the white-backdrop behaviour is that of `high`. `node bench/white.js --limit 8` and `PUSHUP_DEVICE=cpu node bench/white.js --limit 8 --quality high` (CPU, 81 s for `high`) on the first 8 images of `bench/out/sub20`, same inputs as BL74 (400 px, JPEG q85, flood-filled border region set to 255, eroded by 4 px); 6 of the 8 have a white region of at least 20% (2 skipped), the same 6 in both runs: abo_002a7de9, abo_005e60bd, abo_007c193f, abo_00a7cd4c, abo_1d8c3146, abo_1df379d8 (the script prints the list with `--quality high`).

| input | method | images used | pixels | share exactly 255 (%) | share 255 in R / G / B (%) | share >= 252 (%) | lowest channel value | mean luma deficit |
|---|---|---|---|---|---|---|---|---|
| 400 px | `fast` | 6 | 1465319 | 0.00 | 0.01 / 0.00 / 99.82 | 100.00 | 253 | 0.887 |
| 400 px | `high` | 6 | 1465319 | 100.00 | 100.00 / 100.00 / 100.00 | 100.00 | 255 | 0.000 |
| 400 px | Lanczos | 6 | 1465319 | 100.00 | 100.00 / 100.00 / 100.00 | 100.00 | 255 | 0.000 |

- **Result:** the share exactly 255 in the `high` output is 100.00%, above `fast`'s 0.00% on the same images (100 points); no channel moves (R, G and B are all 255 in 100.00% of the counted pixels), `high` equals Lanczos on this measure, and the lowest channel value is 255.
- **Reading:** the one-level drop of R and G (faint blue tint) of BL74 and the white-snap step of BL104 concern `fast` (the LSDIR compact model with a 20% Lanczos mix) and not `high`: on a GPU machine (`auto`) a pure white backdrop stays pure white on these 6 images. This is a note for the owner (row 13), not a change.
- **Limits:** 6 images only (the first 8 files of sub20, 2 without a white border region), 400 px only, JPEG q85, backdrop forced to exactly 255 by the script, CPU run of `high` (a GPU provider may give different bytes), no visual judgement, flat white only (not the product edges).

### White-snap on the 60-image set (BL107, 2026-12-02)

Question: BL104 measured the white-snap step on 16 usable sub20 images at 400 and 800 px only, and its SSIM margin at 400 px was small. Does the step still pass the quality gate on the 60-image set, and at 600 px? `node bench/white-snap.js --dir bench/out/set --size S` for S = 400, 600 and 800 (CPU; 46 s, 70 s and 112 s) and `node bench/white-snap.js --size 600` on sub20. Same script, inputs and step as BL104 (flood-filled border region set to exactly 255, regions under 20% of the frame skipped, eroded region, 1000 px reference); the 60-image set gives 51 used images and 9 skipped, sub20 gives 16 used and 4 skipped. Limits are those of the quality gate (PSNR may drop at most 0.02 dB, SSIM at most 0.001, GMSD may rise at most 0.001).

| images | input | output | pixels | share exactly 255 (%) | share 255 in R / G / B (%) | mean luma deficit |
|---|---|---|---|---|---|---|
| 60 (51 used) | 400 px | `fast` | 21444828 | 0.00 | 0.00 / 0.00 / 99.93 | 0.886 |
| 60 (51 used) | 400 px | `fast` + step | 21444828 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |
| 60 (51 used) | 600 px | `fast` | 22643278 | 0.00 | 0.00 / 0.00 / 99.97 | 0.886 |
| 60 (51 used) | 600 px | `fast` + step | 22643278 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |
| 60 (51 used) | 800 px | `fast` | 23366755 | 0.00 | 0.00 / 0.00 / 99.97 | 0.886 |
| 60 (51 used) | 800 px | `fast` + step | 23366755 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |
| sub20 (16 used) | 600 px | `fast` | 6565448 | 0.00 | 0.00 / 0.00 / 99.96 | 0.886 |
| sub20 (16 used) | 600 px | `fast` + step | 6565448 | 100.00 | 100.00 / 100.00 / 100.00 | 0.000 |

| images | input | output | PSNR (dB) | SSIM | GMSD |
|---|---|---|---|---|---|
| 60 (51 used) | 400 px | `fast` | 31.4293 | 0.90860 | 0.10936 |
| 60 (51 used) | 400 px | `fast` + step | 31.5069 | 0.90839 | 0.10930 |
| 60 (51 used) | 400 px | difference (limit) | 0.0776 (>= -0.02) | -0.00020 (>= -0.001) | -0.00006 (<= 0.001) |
| 60 (51 used) | 600 px | `fast` | 33.6665 | 0.93952 | 0.07522 |
| 60 (51 used) | 600 px | `fast` + step | 33.8153 | 0.93935 | 0.07517 |
| 60 (51 used) | 600 px | difference (limit) | 0.1488 (>= -0.02) | -0.00017 (>= -0.001) | -0.00005 (<= 0.001) |
| 60 (51 used) | 800 px | `fast` | 36.6539 | 0.96446 | 0.04602 |
| 60 (51 used) | 800 px | `fast` + step | 36.9049 | 0.96431 | 0.04600 |
| 60 (51 used) | 800 px | difference (limit) | 0.2511 (>= -0.02) | -0.00014 (>= -0.001) | -0.00002 (<= 0.001) |
| sub20 (16 used) | 600 px | `fast` | 34.9554 | 0.94110 | 0.07117 |
| sub20 (16 used) | 600 px | `fast` + step | 35.0966 | 0.94092 | 0.07112 |
| sub20 (16 used) | 600 px | difference (limit) | 0.1411 (>= -0.02) | -0.00018 (>= -0.001) | -0.00006 (<= 0.001) |

- **Result:** the step makes the backdrop exactly 255 on the 60-image set at every size (0.00% to 100.00%: yes), and it passes the quality gate at 400 px (PSNR +0.0776 dB, SSIM -0.00020, GMSD -0.00006: yes), at 600 px (PSNR +0.1488 dB, SSIM -0.00017, GMSD -0.00005: yes) and at 800 px (PSNR +0.2511 dB, SSIM -0.00014, GMSD -0.00002: yes). On sub20 at 600 px it also passes (PSNR +0.1411 dB, SSIM -0.00018, GMSD -0.00006: yes). Pixels the step changed outside the eroded backdrop region: 12.34% of all changed pixels at 400 px, 8.17% at 600 px, 5.65% at 800 px on the 60 images (7.91% at 600 px on sub20).
- **Reading:** the sub20 result of BL104 holds on three times as many images: at 400 px the differences are within 0.0003 in SSIM and 0.0002 dB in PSNR of the BL104 figures (at 800 px the PSNR gain is larger, +0.2511 dB against +0.1922 dB), and the SSIM cost stays about a fifth of its limit. As in BL104, part of the PSNR gain comes from how the test inputs are built (the backdrop is forced to 255 in the input). This is a note for the owner (row 13), not a change.
- **Limits:** `fast` only, JPEG q85 only, backdrop forced to exactly 255 by the script, one candidate step (>= 252, 5 x 5), quality measured over the whole image, no visual judgement; the 51 used images come from one test set, not from real uploads.

### How visible is the white shift (BL108, 2026-12-02)

Question: BL74 left it "not judged" whether a viewer can see `fast`'s (254, 254, 255) on a page whose background is exactly (255, 255, 255). `node bench/white-delta.js` (no model, no images) converts sRGB colours to CIELAB (6500 K daylight white point; the formulas are in the script's header) and prints the colour difference to (255, 255, 255): dE76 (Euclidean distance in Lab) and dE2000 (CIEDE2000, Sharma, Wu and Dalal 2005; the implementation reproduces nine of their test pairs to 0.0001, pinned in `test/white-delta.test.js`). A difference of about 1 is the usual just-noticeable difference for patches side by side.

| colour (R, G, B) | meaning | L | a | b | dE76 | dE2000 |
|---|---|---|---|---|---|---|
| 254, 254, 255 | BL74's typical `fast` output | 99.68 | 0.18 | -0.48 | 0.600 | 0.568 |
| 254, 255, 255 | R one level down | 99.93 | -0.33 | -0.12 | 0.356 | 0.503 |
| 255, 254, 255 | G one level down | 99.75 | 0.50 | -0.36 | 0.667 | 0.834 |
| 255, 255, 254 | B one level down | 99.98 | -0.17 | 0.48 | 0.508 | 0.537 |
| 253, 253, 255 | two levels down in R and G | 99.36 | 0.35 | -0.95 | 1.201 | 1.125 |
| 250, 250, 255 | a larger lift, for scale | 98.40 | 0.89 | -2.39 | 3.008 | 2.735 |

- **Result:** dE2000 of (254, 254, 255) against white is 0.568, below 1: yes. The other one-level shifts are 0.503 to 0.834, also below 1; two levels in R and G (253, 253, 255) gives 1.125, and (250, 250, 255) gives 2.735.
- **Reading:** this is a computed colour difference for flat patches, not a viewing test: it says the shift is about half of the usual just-noticeable difference, not that nobody can see it (a large flat area next to the exactly white page or a button, on a bright display, is the most demanding case). The table also corrects a direction: lowering R and G and keeping B gives b = -0.48 and a = +0.18, a very slight blue (cool) tint, not yellow as BL74 and row 13 wrote; the size of the difference does not depend on the name. This is a note for the owner (row 13), not a change.
- **Limits:** flat patches, sRGB assumed (no display profile), the standard observer, dE2000 with kL = kC = kH = 1; one `fast` colour taken from BL74 (the measured mean was 254, 254, 255 in over 99% of the pixels); no viewing test.

### What the white-snap step changes outside the backdrop (BL109, 2026-12-02)

Question: BL104 found that 12.28% (400 px) and 5.28% (800 px) of the pixels the white-snap step changes lie outside the eroded backdrop region. Does the step move those pixels toward or away from the 1000 px reference? `node bench/white-snap.js --changed` and `node bench/white-snap.js --size 800 --changed` (CPU) on the 16 usable images of `bench/out/sub20` (same inputs, region, step and image counts as BL104; the counts of changed pixels equal BL104's). Error of a pixel = mean of the absolute differences to the reference over its three channels; "real white" = a reference pixel with all three channels >= 252.

| input | changed pixels outside the eroded region | mean abs error before | mean abs error after | share with a larger error (%) | share with a real-white reference (%) |
|---|---|---|---|---|---|
| 400 px | 867944 | 1.109 | 0.398 | 8.07 | 95.21 |
| 800 px | 378346 | 1.047 | 0.449 | 11.28 | 95.18 |

- **Result:** the step moves those pixels closer to the reference on average: yes at both sizes (mean absolute error 1.109 to 0.398 at 400 px, 1.047 to 0.449 at 800 px). 8.07% (400 px) and 11.28% (800 px) of them got a larger error, and 95.21% and 95.18% of them have a real-white reference, so the pixels changed outside the eroded backdrop are mostly white or near-white areas of the reference (where they are, rim of the backdrop or white parts of the product, was not measured); a changed pixel with a non-white reference is about 4.8% of them at both sizes (4.79% and 4.82%).
- **Reading:** on this set the changed pixels get closer to the reference on average, and where the step changes a pixel the reference is almost always white. The mean is dominated by those white-reference pixels: the error of the roughly 5% with a non-white reference (the ones that could be product pixels) was not reported separately, so this does not show that the step leaves product pixels unharmed. The pixels that got worse (about one in ten) are not located here: whether they sit on edges or on bright product parts was not measured. This is a note for the owner (row 13), not a change.
- **Limits:** `fast` only, sub20 (16 images), JPEG q85, backdrop forced to exactly 255 by the script, 400 and 800 px, one candidate step; error is the mean absolute difference over the three channels (not a perceptual measure); no viewing test.

### Where the white-snap step makes pixels worse (BL111, 2026-12-02)

Question: BL109 found that 8.07% (400 px) and 11.28% (800 px) of the pixels the white-snap step changes outside the eroded backdrop region get a larger error against the 1000 px reference, and did not say where they sit. `node bench/white-snap.js --worse` and `node bench/white-snap.js --size 800 --worse` (CPU) on the 16 usable images of `bench/out/sub20` (same inputs, region, step and counts as BL104 and BL109; the counts of changed pixels outside the region, 867944 and 378346, equal BL109's). Each such pixel gets its distance to the eroded region in Chebyshev steps on the 1000 px output grid (breadth-first from the region, capped at 9, so "over 8 px" holds distances 9 and beyond); "worse" means its error (mean absolute difference over the three channels) after the step is larger than before, "better" smaller; pixels whose error did not change are in neither column.

400 px input:

| distance to the eroded region | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |
|---|---|---|---|---|---|---|
| 1-2 px | 12890 | 18.39 | 0.668 | 193821 | 24.37 | 0.726 |
| 3-8 px | 37117 | 52.97 | 0.885 | 516780 | 64.98 | 0.864 |
| over 8 px | 20070 | 28.64 | 0.580 | 84659 | 10.65 | 0.975 |

800 px input:

| distance to the eroded region | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |
|---|---|---|---|---|---|---|
| 1-2 px | 16365 | 38.34 | 0.697 | 191656 | 57.72 | 0.751 |
| 3-8 px | 8467 | 19.84 | 0.777 | 73625 | 22.17 | 0.761 |
| over 8 px | 17852 | 41.82 | 0.425 | 66778 | 20.11 | 0.776 |

- **Result:** the worse pixels are concentrated within 2 px of the backdrop region more than the better ones: no at both sizes (18.39% of the worse against 24.37% of the better at 400 px, 38.34% against 57.72% at 800 px). The worse pixels are instead farther out than the better ones: 28.64% of them lie over 8 px from the region at 400 px (better: 10.65%) and 41.82% at 800 px (better: 20.11%). So the step does not mainly cost detail in a rim around the backdrop in this set; the extra worse pixels are away from it.
- **Reading:** this says where, not what. The pixels over 8 px away may be white or near-white parts of the product, or whites the flood fill did not reach (the step needs no mask); which of the two was not separated. The mean increase per worse pixel (0.425 to 0.885) is of the same order as the mean decrease per better pixel (0.726 to 0.975 at 400 px, 0.751 to 0.776 at 800 px), but lower in the over-8 px bucket (0.580 against 0.975 at 400 px, 0.425 against 0.776 at 800 px); means do not show whether single large errors exist. Shipping the step changes default output and needs the owner's decision (row 13).
- **Limits:** `fast` only, sub20 (16 images), JPEG q85, backdrop forced to exactly 255 by the script, 400 and 800 px, one candidate step, distance on the output grid (not the input grid), three buckets; no viewing test.

### White-snap threshold and window (BL112, 2026-12-03)

Question: row 13 names one white-snap candidate (all channels >= 252 over a 5 x 5 window). Is a stricter or looser rule safer? `node bench/white-snap.js --size 400 --threshold T --window W` (CPU, `fast`) for T in 248, 252, 254 and W in 3, 5, 7, on the 16 usable images of `bench/out/sub20` (4 skipped; same inputs, region and metrics as BL104). The script does not share the model output across variants, so this is nine runs (about 13 s each after start-up, 2 minutes in all). The 252 / 5 x 5 run is the BL104 variant: its output is byte-identical to the script before the flags (`cmp` of the two outputs), and its figures equal BL104's (PSNR +0.0777 dB, SSIM -0.00022, GMSD -0.00006, 12.28% of the changed pixels outside the region). Plain `fast` for reference: PSNR 32.6202 dB, SSIM 0.91646, GMSD 0.09967, 0.00% of the backdrop exactly 255.

| threshold | window | share exactly 255 in the eroded backdrop after the step (%) | PSNR difference (dB, limit >= -0.02) | SSIM difference (limit >= -0.001) | GMSD difference (limit <= 0.001) | passes the gate | changed pixels outside the backdrop region (% of all changed) |
|---|---|---|---|---|---|---|---|
| 248 | 3 x 3 | 100.00 | 0.0825 | -0.00025 | 0.00039 | yes | 15.56 |
| 248 | 5 x 5 | 100.00 | 0.0801 | -0.00027 | -0.00006 | yes | 14.06 |
| 248 | 7 x 7 | 100.00 | 0.0777 | -0.00029 | -0.00005 | yes | 12.57 |
| 252 | 3 x 3 | 100.00 | 0.0794 | -0.00025 | -0.00003 | yes | 13.81 |
| 252 | 5 x 5 | 100.00 | 0.0777 | -0.00022 | -0.00006 | yes | 12.28 |
| 252 | 7 x 7 | 100.00 | 0.0757 | -0.00021 | -0.00005 | yes | 10.76 |
| 254 | 3 x 3 | 99.83 | 0.0719 | -0.00012 | -0.00003 | yes | 8.34 |
| 254 | 5 x 5 | 99.61 | 0.0712 | -0.00010 | -0.00003 | yes | 7.00 |
| 254 | 7 x 7 | 99.22 | 0.0705 | -0.00010 | -0.00003 | yes | 5.82 |

- **Result:** all nine variants pass the quality gate at 400 px (PSNR +0.0705 to +0.0825 dB, SSIM -0.00010 to -0.00029, GMSD -0.00006 to +0.00039). Six of them make the backdrop exactly 255 (100.00%): threshold 248 and threshold 252 at every window. The three with threshold 254 leave 0.17% (3 x 3), 0.39% (5 x 5) and 0.78% (7 x 7) of the backdrop off 255 (99.83%, 99.61%, 99.22%), so they do not remove the tint completely. Looser rules change more pixels outside the backdrop: 15.56% of all changed pixels at 248 / 3 x 3, 12.28% at the BL104 variant, 5.82% at 254 / 7 x 7; a larger window changes fewer of them at every threshold.
- **Reading:** the sensitivity is small on these metrics: the PSNR gain varies by 0.012 dB across the nine and no SSIM or GMSD difference comes near its limit (the largest, GMSD +0.00039 at 248 / 3 x 3, is the only one where GMSD rises, 0.00061 inside the limit). The trade is between completeness of the backdrop (threshold 254 misses some) and reach into the product (threshold 248 with a small window touches the most). 252 with a 7 x 7 window keeps the backdrop exactly 255 and changes fewer pixels outside it than the BL104 variant (10.76% against 12.28%), at the cost of 0.002 dB of PSNR. Which rule, if any, to ship is the owner's decision (row 13).
- **Limits:** `fast` only, sub20 (16 images), JPEG q85, 400 px, backdrop forced to exactly 255 by the script, nine variants out of a continuous space; the share outside the region counts changed pixels, not whether they got better or worse (BL109 and BL111 did that for the BL104 variant only); no viewing test.

### Kinds of worse pixels (BL113, 2026-12-03)

Question: BL111 found that the pixels the white-snap step makes worse sit mostly over 8 px from the backdrop region and did not separate product whites from whites the flood fill missed. `node bench/white-snap.js --worse --worse-kind` and `node bench/white-snap.js --size 800 --worse --worse-kind` (CPU, `fast`) on the 16 usable images of `bench/out/sub20` (same inputs, region, step and counts as BL111: the worse and better counts over 8 px, 20070 / 84659 at 400 px and 17852 / 66778 at 800 px, equal BL111's). For each changed pixel over 8 px from the eroded region the kind comes from its 1000 px reference pixel: **missed backdrop** = at least 252 in all channels and in the same 4-connected component of such pixels as the frame border (`borderRegion` on the reference); **product white** = at least 252 in all channels, in another component; **not a white reference** = below 252 in some channel. Error and worse/better are as in BL111.

400 px input:

| kind of reference pixel (over 8 px from the eroded region) | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |
|---|---|---|---|---|---|---|
| missed backdrop | 458 | 2.28 | 0.897 | 30270 | 35.76 | 1.196 |
| product white | 14787 | 73.68 | 0.444 | 54365 | 64.22 | 0.852 |
| not a white reference | 4825 | 24.04 | 0.968 | 24 | 0.03 | 0.556 |

800 px input:

| kind of reference pixel (over 8 px from the eroded region) | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |
|---|---|---|---|---|---|---|
| missed backdrop | 187 | 1.05 | 0.601 | 2991 | 4.48 | 1.063 |
| product white | 17220 | 96.46 | 0.415 | 63774 | 95.50 | 0.762 |
| not a white reference | 445 | 2.49 | 0.745 | 13 | 0.02 | 0.590 |

- **Result:** most of the worse pixels over 8 px are product whites: 73.68% at 400 px and 96.46% at 800 px; missed backdrop holds 2.28% and 1.05%, and a reference below 252 holds 24.04% and 2.49%. The better pixels there are product whites too (64.22% and 95.50%), and at 400 px also missed backdrop (35.76%). Per kind, the mean error decrease of the product whites that get better (0.852 at 400 px, 0.762 at 800 px) is about twice the mean increase of those that get worse (0.444, 0.415), and 3.7 times as many get better as worse at both sizes (54365 against 14787; 63774 against 17220).
- **Reading:** the far "worse" pixels are not mainly backdrop the flood fill missed: they are white parts of the product, where the step both helps (more pixels, larger gain) and hurts. The product whites gain more than they lose (the per-kind figures above); whether a stricter window would protect them without giving up those gains was not measured here. The 24.04% at 400 px with a reference below 252 are pixels where `fast` output was at least 252 but the reference is darker; their mean increase is the largest (0.968), and almost none of them get better (24 pixels).
- **Limits:** `fast` only, sub20 (16 images), JPEG q85, 400 and 800 px, one candidate step (252, 5 x 5); a white product that touches the frame edge counts as missed backdrop (the border component), so the product-white share is a lower bound; "white" is judged on the 1000 px reference, which has its own noise; no viewing test.

### White-snap threshold and window at 800 px (BL114, 2026-12-03)

Question: BL112 measured nine variants of the white-snap step at 400 px only; the margins differ by size (BL104, BL107), so a variant that passes at 400 px is not shown to pass at 800 px. `node bench/white-snap.js --size 800 --threshold T --window W` (CPU, `fast`) for T in 248, 252, 254 and W in 3, 5, 7, on the 16 usable images of `bench/out/sub20` (4 skipped; same inputs, region and metrics as BL104 and BL112). Nine runs (the script does not share the model output across variants), about 40 s each. The 252 / 5 x 5 run is the BL104 variant and reproduces its 800 px figures (PSNR +0.1922 dB, SSIM -0.00015, GMSD 0.00000, 5.28% of the changed pixels outside the region). Plain `fast` for reference: PSNR 36.9662 dB, SSIM 0.96148, GMSD 0.04733.

| threshold | window | share exactly 255 in the eroded backdrop after the step (%) | PSNR difference (dB, limit >= -0.02) | SSIM difference (limit >= -0.001) | GMSD difference (limit <= 0.001) | passes the gate | changed pixels outside the backdrop region (% of all changed) |
|---|---|---|---|---|---|---|---|
| 248 | 3 x 3 | 100.00 | 0.1951 | -0.00016 | 0.00041 | yes | 8.25 |
| 248 | 5 x 5 | 100.00 | 0.1940 | -0.00015 | 0.00003 | yes | 6.62 |
| 248 | 7 x 7 | 100.00 | 0.1901 | -0.00017 | 0.00000 | yes | 5.01 |
| 252 | 3 x 3 | 100.00 | 0.1949 | -0.00013 | -0.00006 | yes | 6.93 |
| 252 | 5 x 5 | 100.00 | 0.1922 | -0.00015 | 0.00000 | yes | 5.28 |
| 252 | 7 x 7 | 99.99 | 0.1887 | -0.00015 | -0.00003 | yes | 3.64 |
| 254 | 3 x 3 | 99.83 | 0.1894 | -0.00012 | -0.00003 | yes | 3.93 |
| 254 | 5 x 5 | 99.41 | 0.1874 | -0.00010 | -0.00002 | yes | 2.58 |
| 254 | 7 x 7 | 98.74 | 0.1856 | -0.00010 | -0.00002 | yes | 1.61 |

- **Result:** all nine variants pass the quality gate at 800 px (PSNR +0.1856 to +0.1951 dB, SSIM -0.00010 to -0.00017, GMSD -0.00006 to +0.00041), so the set of variants that pass is the same as at 400 px (all nine). Five make the backdrop exactly 255 (100.00%): threshold 248 at every window, and threshold 252 with windows 3 and 5. At 400 px six did: here 252 / 7 x 7 leaves 0.01% off 255 (99.99%). The three with threshold 254 leave 0.17% (3 x 3), 0.59% (5 x 5) and 1.26% (7 x 7) off 255 (99.83%, 99.41%, 98.74%); the last is under the 99% line the script uses for "makes the backdrop exactly 255". The changed pixels outside the backdrop region are fewer than at 400 px for every variant: 8.25% of all changed pixels at 248 / 3 x 3, 5.28% at the BL104 variant, 1.61% at 254 / 7 x 7.
- **Reading:** at 800 px the PSNR gain is about 0.19 dB for every variant (spread 0.010 dB), against 0.07 to 0.08 dB at 400 px, and the only GMSD rise near a limit is again 248 / 3 x 3 (+0.00041, 0.00059 inside the limit). A larger window and a higher threshold again change fewer pixels outside the backdrop; the higher thresholds (254, and 252 with window 7) also leave some of the backdrop off 255. If one rule has to serve both sizes, the variants that make the backdrop exactly 255 at both are threshold 248 (any window) and threshold 252 with window 3 or 5; among those, the share of changed pixels outside the backdrop at 800 px runs from 8.25% (248 / 3 x 3) to 5.01% (248 / 7 x 7), with 5.28% for 252 / 5 x 5 (the BL104 candidate); at 400 px the same five rows run from 15.56% to 12.28%, with 248 / 7 x 7 at 12.57% (BL112), so no one of them is lowest at both sizes. Which rule, if any, to ship is the owner's decision (row 13).
- **Limits:** `fast` only, sub20 (16 images), JPEG q85, 800 px, backdrop forced to exactly 255 by the script, nine variants out of a continuous space; the share outside the region counts changed pixels, not whether they got better or worse; no viewing test; 600 px and the 60-image set (BL115) not covered here.

### White-snap threshold and window on the 60-image set (BL115, 2026-12-03)

Question: BL112 measured nine variants of the white-snap step on the 16 usable sub20 images; the margins that separate them are small (for instance GMSD +0.00039 at 248 / 3 x 3 against a limit of 0.001). Do the same variants pass, and make the backdrop exactly 255, on the 60-image set? `node bench/white-snap.js --dir bench/out/set --size 400 --threshold T --window W` (CPU, `fast`) for T in 248, 252, 254 and W in 3, 5, 7: 60 images, 51 used, 9 skipped (white region under 20% of the frame; the same 51 as BL107). Nine runs (the script does not share the model output across variants), about 45 s each. The 252 / 5 x 5 run reproduces BL107's 400 px figures (PSNR +0.0776 dB, SSIM -0.00020, GMSD -0.00006). Plain `fast` for reference: PSNR 31.4293 dB, SSIM 0.90860, GMSD 0.10936.

| threshold | window | share exactly 255 in the eroded backdrop after the step (%) | PSNR difference (dB, limit >= -0.02) | SSIM difference (limit >= -0.001) | GMSD difference (limit <= 0.001) | passes the gate | changed pixels outside the backdrop region (% of all changed) |
|---|---|---|---|---|---|---|---|
| 248 | 3 x 3 | 100.00 | 0.0848 | -0.00025 | 0.00033 | yes | 15.48 |
| 248 | 5 x 5 | 100.00 | 0.0818 | -0.00024 | -0.00005 | yes | 14.08 |
| 248 | 7 x 7 | 100.00 | 0.0789 | -0.00026 | -0.00004 | yes | 12.67 |
| 252 | 3 x 3 | 100.00 | 0.0795 | -0.00023 | -0.00003 | yes | 13.82 |
| 252 | 5 x 5 | 100.00 | 0.0776 | -0.00020 | -0.00006 | yes | 12.34 |
| 252 | 7 x 7 | 100.00 | 0.0756 | -0.00020 | -0.00005 | yes | 10.87 |
| 254 | 3 x 3 | 99.82 | 0.0721 | -0.00011 | -0.00003 | yes | 8.52 |
| 254 | 5 x 5 | 99.59 | 0.0715 | -0.00010 | -0.00003 | yes | 7.21 |
| 254 | 7 x 7 | 99.21 | 0.0709 | -0.00009 | -0.00003 | yes | 6.04 |

- **Result:** all nine variants pass the quality gate on the 60-image set (PSNR +0.0709 to +0.0848 dB, SSIM -0.00009 to -0.00026, GMSD -0.00006 to +0.00033), the same as on sub20 (BL112). The same six make the backdrop exactly 255 (100.00%): threshold 248 and threshold 252 at every window. The three with threshold 254 leave 0.18% (3 x 3), 0.41% (5 x 5) and 0.79% (7 x 7) off 255 (99.82%, 99.59%, 99.21%), against 0.17%, 0.39% and 0.78% on sub20. The changed pixels outside the backdrop region run from 15.48% of all changed pixels at 248 / 3 x 3 to 6.04% at 254 / 7 x 7, with 12.34% for the BL104 variant (sub20: 15.56%, 5.82%, 12.28%). No variant differs from sub20 in whether it passes or makes the backdrop exactly 255.
- **Reading:** on 51 images the picture of BL112 holds: the PSNR gain varies by 0.014 dB across the nine, the largest GMSD rise is again 248 / 3 x 3 (+0.00033, 0.00067 inside the limit), and a larger window or a higher threshold changes fewer pixels outside the backdrop and, for threshold 254, leaves more of the backdrop off 255. Every figure of the table is within 0.25 percentage point of its sub20 counterpart in the two share columns and within 0.0023 dB in PSNR gain. Which rule, if any, to ship is the owner's decision (row 13).
- **Limits:** `fast` only, 400 px only (800 px: BL114, sub20 only), JPEG q85, backdrop forced to exactly 255 by the script, nine variants out of a continuous space; the share outside the region counts changed pixels, not whether they got better or worse; no viewing test.

### Sizes between 400 and 800 (BL75, 2026-11-27)

Question: the benchmark tables and the quality gate use input sizes 400 and 800 px (output 1000 px, factors 2.5 and 1.25); callers send anything from 400 to 800 px. Does the shipped `fast` pipeline (whole image, 20 % Lanczos mix) still beat plain Lanczos in between? Command: `PUSHUP_QUALITY=fast PUSHUP_DEVICE=cpu node bench/bench.js bench/out/sub20 --sizes 500,600,700 --methods lanczos,sr-full` (20 images, input = the 1000 px reference downscaled and JPEG q85 as in every `bench.js` run; about 2 minutes on 4 vCPU). `sr-full` is the shipped `fast` pipeline of `bench/method.js` (default mix 0.2).

| input | method | PSNR | SSIM | GMSD | ms |
|---|---|---|---|---|---|
| 500 px | lanczos | 29.77 | 0.8939 | 0.1112 | 30 |
| 500 px | sr-full | 33.13 | 0.9124 | 0.0911 | 981 |
| 600 px | lanczos | 30.53 | 0.9115 | 0.0951 | 33 |
| 600 px | sr-full | 34.05 | 0.9298 | 0.0750 | 1354 |
| 700 px | lanczos | 30.53 | 0.9171 | 0.0906 | 30 |
| 700 px | sr-full | 35.12 | 0.9436 | 0.0608 | 1784 |

- **Result:** `fast` beats Lanczos on PSNR, SSIM and GMSD at each of the three sizes: yes. The differences (`sr-full` minus lanczos) are PSNR +3.36, +3.52, +4.59 dB, SSIM +0.0185, +0.0183, +0.0265 and GMSD -0.0201, -0.0201, -0.0298 (lower GMSD is better) at 500, 600 and 700 px. This is a comparison with Lanczos, not the main-versus-change gate of `docs/OVERNIGHT_RUN.md` section 2.
- **Reading:** the margin over Lanczos does not shrink towards the middle of the range; no size needs an owner-decision row (no size-dependent mix is proposed). The `ms` column is the mean time of the method call on this machine, indicative only.
- **Limits:** `fast` only, JPEG q85 only, sub20 only (20 images), one run, three sizes, no visual judgement; 400 and 800 px are in the other tables of the project.

### Flat saturated colours through `high` at 400x300 (F-2026-12-07-0100, 2026-12-08)

Question: BL150 found `high` moves a flat black by up to 4 and a flat red R by up to 20 on a 400x4 image. Is that the thin shape or the model? Scratch script (not in git): a uniform 400x300 image per colour, `upscale()` at factor 1.0 and 1.5, worst per-channel absolute deviation over all output pixels (R/G/B, then the largest). `high` run with `PUSHUP_QUALITY=high PUSHUP_DEVICE=cpu`; `fast` re-run the same way (`PUSHUP_QUALITY=fast`). Machine: 4-core Intel Xeon @ 2.10 GHz, Node 22.23.5, CPU only, 2026-12-08.

| colour | factor | `high` 400x300 (R/G/B, max) | `high` 400x4 (max) | `fast` 400x300, measured now (max) | `fast` in `test/extremes.test.js` (max) |
|---|---|---|---|---|---|
| white | 1 | 2/2/1, 2 | 2 | 2/3/1, 3 | 3 |
| white | 1.5 | 5/4/4, 5 | 5 | 3/3/2, 3 | 3 |
| black | 1 | 4/3/4, 4 | 4 | 1/1/1, 1 | 1 |
| black | 1.5 | 4/3/3, 4 | 4 | 0/0/2, 2 | 2 |
| red | 1 | 20/15/12, 20 | 20 | 7/2/0, 7 | 7 |
| red | 1.5 | 28/22/15, 28 | 28 | 10/2/0, 10 | 10 |
| green | 1 | 27/24/28, 28 | 28 | 22/16/26, 26 | 26 |
| green | 1.5 | 37/36/40, 40 | 40 | 22/19/29, 29 | 29 |
| blue | 1 | 18/12/20, 20 | 19 | 8/2/19, 19 | 19 |
| blue | 1.5 | 22/17/31, 31 | 32 | 9/3/24, 24 | 24 |

- **Result:** the 400x4 values of BL150 are the same as at 400x300 (the largest value differs by at most 1 in every row, for example red 20 and 20, blue 19 and 20). The deviation comes from the model, not from the thin shape. The `fast` values measured now equal the ones recorded in `test/extremes.test.js`.
- **Finding for the owner (no new default):** on flat black at factor 1.0, `high` is worse than `fast` by 3 bytes (4 against 1), which is more than 2 bytes. White is within 2 bytes at both factors (largest gap 2, at factor 1.5: 5 against 3) and black at 1.5 is 2 bytes. On flat red, green and blue `high` moves the colour by more than `fast` in most rows (red by 20 and 28 against 7 and 10; green by 28 and 40 against 26 and 29).
- **Limits:** one uniform image per colour, CPU run of `high` (a GPU provider may give other values), one machine; a flat image is not a photo (BL106 measured white backdrops of real images through `high`). No `src/` or default change.

### Summary: flat coloured backdrops (BL66, 2026-11-26)

One table of every condition measured on flat coloured backdrops (BL58 to BL70). Images, blocks and sd cells are copied from the table of the section named in the last column (the q85 rows of BL60 and BL62 carry the same figures as BL58 and BL61; the 600 px rows come from the BL70 table; the `high` rows come from BL64 and BL65; BL64's images cell is the "7 images with a block" of its text). The ratio and excess columns are computed from the rounded sd cells (ratio to two decimals, excess = model sd minus Lanczos sd to two decimals), so a ratio may differ by up to 0.02 from the one printed in its own section.

| set, input | model | images with a block | blocks | model sd R-G | model sd B-G | Lanczos sd R-G | Lanczos sd B-G | ratio R-G | ratio B-G | excess R-G | excess B-G | source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sub20, 400 px q60 | `fast` | 8 | 110 | 0.92 | 0.92 | 0.36 | 0.34 | 2.56x | 2.71x | 0.56 | 0.58 | BL60 |
| sub20, 400 px q85 | `fast` | 7 | 59 | 0.85 | 0.83 | 0.38 | 0.38 | 2.24x | 2.18x | 0.47 | 0.45 | BL60 |
| sub20, 400 px q95 | `fast` | 6 | 38 | 0.91 | 0.95 | 0.76 | 0.83 | 1.20x | 1.14x | 0.15 | 0.12 | BL60 |
| sub20, 600 px q85 | `fast` | 12 | 216 | 0.91 | 0.85 | 0.54 | 0.45 | 1.69x | 1.89x | 0.37 | 0.40 | BL70 |
| sub20, 800 px q85 | `fast` | 13 | 537 | 0.91 | 0.89 | 0.60 | 0.61 | 1.52x | 1.46x | 0.31 | 0.28 | BL60 |
| 60 images, 400 px q60 | `fast` | 16 | 255 | 0.97 | 1.05 | 0.43 | 0.47 | 2.26x | 2.23x | 0.54 | 0.58 | BL62 |
| 60 images, 400 px q85 | `fast` | 15 | 176 | 0.94 | 1.11 | 0.49 | 0.70 | 1.92x | 1.59x | 0.45 | 0.41 | BL62 |
| 60 images, 400 px q95 | `fast` | 13 | 124 | 1.02 | 1.15 | 0.73 | 0.93 | 1.40x | 1.24x | 0.29 | 0.22 | BL62 |
| 60 images, 600 px q85 | `fast` | 22 | 570 | 0.94 | 1.00 | 0.54 | 0.61 | 1.74x | 1.64x | 0.40 | 0.39 | BL70 |
| 60 images, 800 px q85 | `fast` | 29 | 1280 | 0.93 | 0.98 | 0.58 | 0.68 | 1.60x | 1.44x | 0.35 | 0.30 | BL62 |
| sub20, 400 px q85 | `high` | 7 | 59 | 0.71 | 0.61 | 0.38 | 0.38 | 1.87x | 1.61x | 0.33 | 0.23 | BL64 |
| 60 images, 400 px q85 | `high` | 15 | 176 | 0.74 | 0.85 | 0.49 | 0.70 | 1.51x | 1.21x | 0.25 | 0.15 | BL65 |

- **Excess over Lanczos (`fast` rows):** from 0.12 to 0.58 levels of standard deviation (R-G and B-G together), positive in every row.
- **Ratio of at least 2.00:** 3 of 10 `fast` rows have both ratios at least 2.00 (the `high` rows are not counted).
- **Reading:** the factor of two is not stable across sets, input sizes and JPEG qualities, but the model adds chroma noise in every measured condition; `high` adds less than `fast` (BL64, BL65). Visibility was not judged.

## Findings summary: neutral and white backdrops (moved from `OWNER_DECISIONS.md` row 13, OD7)

The owner answered this question on 2026-11-28 (D20): no fix ships, the README documents the limit (OD7). The paragraph below is the evidence summary that sat in row 13; `test/owner-decisions-numbers.test.js` checks every figure in it against the tables above.

**Findings summary:** Whether noisy neutral-grey areas may keep a colour cast of up to 8 levels. `fast` turns grey noise (128 ± 8) into colour noise: mean channel spread 1.6–1.7, but isolated pixels reach 6–8 levels (7 away from the border at factor 1.5); flat greys stay within 1–3 levels. On real photos (12 of 20 images, 317 near-neutral flat blocks) the effect is also present: 16.3% of `fast` output pixels in such regions have a channel spread of 3 or more, against 0.2% for plain Lanczos (99th percentile 4 against 2); at 600 and 800 px input it is also present (17.9% and 17.8% against 0.1% and 0.2%). The model alone gives 17.2%, so the shipped 20% Lanczos mix removes less than 1 point of it (a 40% mix gives 11.7%, a 60% mix 3.9%; its cost in PSNR, SSIM and GMSD is in the last sentence of this row; texture itself is not judged). `high` (Remacri, run on CPU) shows the same effect, larger: 50.4% of pixels with spread of 3 or more at 400 px input (99th percentile 7), so the choice covers both modes. A 40% mix would fail the quality gate at both 400 px and 800 px (PSNR -0.17 and -1.23 dB against the shipped 20%, GMSD +0.0020 and +0.0076; [COLOR.md](COLOR.md) "Cost of a larger Lanczos mix"). Tried offline (`bench/grey-step.js`, not in the package): setting pixels with a channel spread of 4 or less to their channel mean passes the quality gate at 400 px (PSNR -0.012 dB, SSIM -0.00015, GMSD -0.00006) but fails it at 800 px (PSNR -0.035 dB against a limit of 0.02; SSIM and GMSD within their limits), so T=4 does not pass at both sizes; it brings the share of pixels with spread of 3 or more in neutral backdrops from 16.3% to 0.2% (Lanczos 0.2%); T=3 gives 3.7%, T=2 leaves that share unchanged; [COLOR.md](COLOR.md) "Grey-preserving step, offline". On `high` output at 400 px the same step passes the gate for T=2 to 6 (T=6: PSNR -0.019 dB) but none brings the share of spread of 3 or more within 1 point of Lanczos's (T=4 35.2%, T=6 3.1%, from 50.4%); [COLOR.md](COLOR.md) "Grey-preserving step on `high`". The T=4 step changes 54.5% of all `fast` output pixels at 400 px and does not move them closer to the ground truth on average (mean absolute error 1.493 before, 1.745 after); 3.5% of the changed pixels had a real tint (spread above 4) in the ground truth; [COLOR.md](COLOR.md) "What the grey-preserving step changes". On the 60-image set (the 20 plus 40 more) T=4 passes the gate at 400 px (PSNR -0.007 dB) and fails it at 800 px (PSNR -0.031 dB), the same pass/fail as on the 20 images; there it changes 61.7% of all pixels, 2.9% of the changed pixels had a real tint, and at 400 px it leaves 2.1% of spread of 3 or more in neutral backdrops, not within 1 point of Lanczos (on the 20 images it did); [COLOR.md](COLOR.md) "Grey-preserving step on the 60-image set". The effect is present at every input JPEG quality tried: at q60 and q95 the `fast` share of spread of 3 or more in neutral backdrops is 8.4% and 12.6% (q85: 16.3%), a difference of 4.2 points, so not more than 5 points; [COLOR.md](COLOR.md) "Neutral backdrops by JPEG quality". A step limited to flat neutral regions (5x5 window of the output, luma range 12) does not help: T=4 passes the gate at 400 px (PSNR -0.013 dB) and fails it at 800 px (PSNR -0.042 dB), and leaves 2.7% and 2.5% of spread of 3 or more, not within 1 point of Lanczos at either size; [COLOR.md](COLOR.md) "Region-limited grey-preserving step". On the 60-image set (15 images with a flat coloured block, 176 blocks) the `fast` chroma noise is 0.94 and 1.11 levels against 0.49 and 0.70 for Lanczos, 1.9x and 1.6x, so not at least twice as much (no): the answer of the 20 images does not hold at that threshold, but the excess over Lanczos is about the same (0.45 and 0.41 levels against 0.47 and 0.45), so the noise on coloured backdrops stands; [COLOR.md](COLOR.md) "Flat coloured backdrops on the 60-image set". By size and JPEG quality (sub20) the `fast` chroma noise on flat coloured backdrops is 0.92 and 0.92 levels at 400 px q60, 0.91 and 0.95 at q95 and 0.91 and 0.89 at 800 px (q85: 0.85 and 0.83), at least twice Lanczos in all four rows (no): the ratios are 2.54x and 2.70x at q60, 1.20x and 1.15x at q95, 1.51x and 1.45x at 800 px, so only the q60 and q85 rows reach twice; [COLOR.md](COLOR.md) "Flat coloured backdrops by size and JPEG quality". On the 60 images the `fast` chroma ratios to Lanczos (R-G and B-G) are 2.24x and 2.24x at 400 px q60, 1.91x and 1.58x at q85, 1.40x and 1.24x at q95 and 1.59x and 1.45x at 800 px, so at least twice only at q60 (yes for that row, no for the other three), and the order of the rows by ratio agrees with sub20's (yes); [COLOR.md](COLOR.md) "Flat coloured backdrops by size and JPEG quality on the 60-image set". In `high` mode on CPU (sub20, 400 px, q85) the chroma noise on flat coloured backdrops is 0.71 and 0.61 levels against 0.85 and 0.83 for `fast`, lower than `fast` in both (yes), and not at least twice Lanczos's 0.38 and 0.38 (no; 1.9x and 1.6x); [COLOR.md](COLOR.md) "Flat coloured backdrops in `high` mode". On the 60 images (15 with a block, 176 blocks) `high` chroma noise is 0.74 and 0.85 levels against 0.94 and 1.11 for `fast`, lower than `fast` in both (yes), and not at least twice Lanczos's 0.49 and 0.70 (no; 1.5x and 1.2x), both answers as on sub20. The noise is not limited to grey: on flat coloured backdrops (7 of 20 images, 59 blocks) `fast` chroma noise (standard deviation of R-G and B-G) is 0.85 and 0.83 levels against 0.38 and 0.38 for Lanczos, at least twice as much (yes), so a grey-only reading of this row is not complete and a grey-preserving step would not touch these backdrops; [COLOR.md](COLOR.md) "Flat coloured backdrops". Options: **(a)** leave it; **(b)** ship a grey-preserving post-step (tried offline above: the T=4 step), which would change default output and so needs the quality gate at 400 and 800 px, which the T=4 step fails at 800 px (a variant would need a new measurement; the region-limited variant measured below does not pass at 800 px either) and your go | [COLOR.md](COLOR.md) "Neutral greys (BL43)" (table, method) and "Neutral backdrops on real photos (BL46)"; `bench/neutral.js`, `bench/neutral-real.js` At 600 px input (BL70) the `fast` chroma ratios to Lanczos (R-G and B-G) are 1.67x and 1.88x on sub20 and 1.74x and 1.64x on the 60 images, between the 400 px and 800 px ratios in 3 of the 4 figures (not the 60-image B-G one); [COLOR.md](COLOR.md) "Flat coloured backdrops at 600 px (BL70)". All coloured-backdrop conditions in one table: [COLOR.md](COLOR.md) "Summary: flat coloured backdrops (BL66)". On greyscale photos (BL72; sub20 turned grey, R = G = B in the input) the share of `fast` output pixels with spread >= 3 is 8.60% at 400 px and 6.11% at 800 px against 0.00% for Lanczos, and the largest spread is 62 and 61 levels; [COLOR.md](COLOR.md) "Greyscale photos (BL72)". Since such an input is exactly neutral, a step that makes the output neutral only then (option (b) limited to exactly neutral inputs) would remove it without the whole-image step's cost on genuine tints; that variant is not measured against the quality gate. On white backdrops (BL74; the border-connected near-white region of sub20 images set to exactly 255 in the input) the share of `fast` output pixels that are exactly 255 is 0.00% at 400 px and at 800 px against 100.00% for Lanczos: `fast` turns a flat 255 into about (254, 254, 255) (R and G are never 255, B is 255 in 99.92% and 99.98% of the pixels; mean luma deficit 0.886 levels), a one-level shift (a faint blue tint, see BL108 below) whose visibility was not judged; a white-snap step (pixels >= 252 in all channels with a 5 x 5 neighbourhood >= 252 become 255) would remove it: measured in the bench script only (BL104, not shipped), it makes the backdrop exactly 255 (0.00% to 100.00%) and passes the quality gate limits at 400 px (PSNR +0.0777 dB) and 800 px (PSNR +0.1922 dB); on 6 images `high` keeps a flat 255 backdrop exactly (100.00% exactly 255 against 0.00% for `fast`; BL106, 400 px), so the shift belongs to `fast`; on the 60-image set (51 images used; BL107) the white-snap step passes the same gate at 400 px (PSNR +0.0776 dB, SSIM -0.00020, GMSD -0.00006) and at 800 px (PSNR +0.2511 dB, SSIM -0.00014, GMSD -0.00002); the colour difference between that (254, 254, 255) and white is dE2000 0.568 (BL108, computed for flat patches, below the usual just-noticeable 1, not a viewing test); the pixels the step changes outside the backdrop region move closer to the reference on average: mean absolute error 1.109 before and 0.398 after at 400 px (BL109; 95.21% of them have a white reference); of the pixels the step makes worse outside the backdrop, 18.39% lie within 2 px of the backdrop region at 400 px against 24.37% of the pixels it makes better (BL111, `bench/white-snap.js --worse`; the worse ones sit farther out, not in a rim around the backdrop); of the worse pixels over 8 px from the backdrop, 73.68% have a product-white reference at 400 px and 96.46% at 800 px, against 2.28% and 1.05% for backdrop the flood fill missed (BL113, `--worse-kind`); nine variants of the step (threshold 248, 252 or 254; window 3, 5 or 7; BL112, `--threshold` and `--window`) all pass the gate at 400 px; the six with threshold 248 or 252 make the backdrop exactly 255, and the changed pixels outside the backdrop region are 15.56% of all changed for 248 / 3 x 3, 12.28% for the 252 / 5 x 5 candidate and 5.82% for 254 / 7 x 7 (the 254 variants leave 0.17% to 0.78% of the backdrop off 255); at 800 px (BL114) all nine variants pass the gate too, and five make the backdrop exactly 255 (threshold 248 at any window, threshold 252 with window 3 or 5); the changed pixels outside the backdrop region are 8.25% of all changed for 248 / 3 x 3, 5.28% for 252 / 5 x 5 and 1.61% for 254 / 7 x 7; on the 60-image set (51 images used; BL115) all nine variants pass the gate at 400 px and the same six make the backdrop exactly 255 (threshold 248 or 252 at any window; the changed pixels outside the backdrop region are 15.48% of all changed for 248 / 3 x 3, 12.34% for 252 / 5 x 5 and 6.04% for 254 / 7 x 7); black backdrops could not be measured: 0 of 20 images has a near-black border region (BL105, `bench/white.js --backdrop black`), so a black-backdrop test set would need an owner choice; [COLOR.md](COLOR.md) "White-snap (BL104)", "White backdrops (BL74)". | **Answered 2026-11-28 (D20):** (a) leave it, document it in the README; task OD7. Say **(a)** "leave it" (this row is then removed) or **(b)** "ship the grey-preserving step" (a run then writes the task; it starts from the 800 px gate failure)
