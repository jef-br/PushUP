'use strict';
// Does a white-snap step restore a pure white backdrop without hurting quality? (BL104; docs/COLOR.md "White-snap (BL104)")
// Usage: node bench/white-snap.js [--dir bench/out/sub20] [--limit 20] [--size 400|600|800] [--changed]
//   Inputs are built exactly as in bench/white.js (1000 px reference, cubic down to --size, JPEG q85, flood-filled border region set to 255;
//   images whose region covers under 20% of the frame are skipped). Output: the shipped `fast` pipeline (CPU) at 1000 px.
//   The candidate step (measured here only, not in src/): a pixel becomes (255, 255, 255) when all three channels of it and of every pixel in
//   its 5 x 5 neighbourhood are >= 252 (pixels outside the image count as not >= 252). Reported: the share exactly 255 in the eroded backdrop
//   region before and after the step; PSNR / SSIM / GMSD against the 1000 px reference over the whole image for `fast` and `fast` + step,
//   with the quality gate's limits (docs/OVERNIGHT_RUN.md section 2); and where the step changed pixels (inside or outside the eroded region).
//   --changed (BL109): also, for the pixels the step changes OUTSIDE the eroded region, their mean absolute error against the reference before and
//   after the step, the share whose error got larger, and the share whose reference is a real white (>= 252 in all channels).
const fs = require('node:fs');
const path = require('node:path');
const { checkFlags } = require('./flags');
const { borderRegion, erode, newAcc, addMasked, summary } = require('./white');

const MIN_COVER = 0.2, ERODE = 4, SNAP_MIN = 252, SNAP_RADIUS = 2;
const GATE = { psnr: 0.02, ssim: 0.001, gmsd: 0.001 }; // PSNR may drop, SSIM may drop, GMSD may rise, by at most this much

// The white-snap step on a packed RGB buffer (w x h), in place; returns the number of pixels it changed.
function snap(buf, w, h) {
  const ok = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ok[i] = buf[i * 3] >= SNAP_MIN && buf[i * 3 + 1] >= SNAP_MIN && buf[i * 3 + 2] >= SNAP_MIN ? 1 : 0;
  const keep = erode(ok, w, h, SNAP_RADIUS);
  let changed = 0;
  for (let i = 0; i < w * h; i++) {
    if (!keep[i]) continue;
    const k = i * 3;
    if (buf[k] !== 255 || buf[k + 1] !== 255 || buf[k + 2] !== 255) { buf[k] = buf[k + 1] = buf[k + 2] = 255; changed++; }
  }
  return changed;
}

// Pixels (as a mask over the output grid) whose source pixel of the input lies in `mask` (iw x ih), as in bench/white.js addMasked.
function insideMask(mask, iw, ih, ow, oh, x, y) {
  const sy = Math.min(ih - 1, Math.floor(((y + 0.5) * ih) / oh));
  const sx = Math.min(iw - 1, Math.floor(((x + 0.5) * iw) / ow));
  return mask[sy * iw + sx] === 1;
}

// Count the pixels that differ between two buffers, split by inside / outside the eroded region.
function changedSplit(before, after, ow, oh, mask, iw, ih) {
  let inside = 0, outside = 0;
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const k = (y * ow + x) * 3;
    if (before[k] === after[k] && before[k + 1] === after[k + 1] && before[k + 2] === after[k + 2]) continue;
    if (insideMask(mask, iw, ih, ow, oh, x, y)) inside++; else outside++;
  }
  return { inside, outside };
}

// BL109: the pixels the step changed outside the eroded backdrop region, judged against the reference. before / after / ref are packed RGB of
// cw x ch (the shared area; the output grid is ow x oh); mask is the eroded region of the iw x ih input. Error of a pixel = mean of |output - ref|
// over its three channels. Returns the count, the summed errors before and after, how many got a larger error, and how many have a reference >= 252
// in all channels (a real white).
function outsideStats(before, after, ref, cw, ch, ow, oh, mask, iw, ih) {
  const r = { count: 0, errBefore: 0, errAfter: 0, worse: 0, realWhite: 0 };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const k = (y * cw + x) * 3;
    if (before[k] === after[k] && before[k + 1] === after[k + 1] && before[k + 2] === after[k + 2]) continue;
    if (insideMask(mask, iw, ih, ow, oh, x, y)) continue;
    const eb = (Math.abs(before[k] - ref[k]) + Math.abs(before[k + 1] - ref[k + 1]) + Math.abs(before[k + 2] - ref[k + 2])) / 3;
    const ea = (Math.abs(after[k] - ref[k]) + Math.abs(after[k + 1] - ref[k + 1]) + Math.abs(after[k + 2] - ref[k + 2])) / 3;
    r.count++; r.errBefore += eb; r.errAfter += ea;
    if (ea > eb) r.worse++;
    if (ref[k] >= SNAP_MIN && ref[k + 1] >= SNAP_MIN && ref[k + 2] >= SNAP_MIN) r.realWhite++;
  }
  return r;
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
  const fail = (msg) => { console.error(msg); process.exit(1); };
  const flagError = checkFlags(argv, { values: ['--dir', '--limit', '--size'], switches: ['--changed'] });
  if (flagError) fail(flagError);
  { const i = process.argv.indexOf('--dir'); if (i > 0 && i === process.argv.length - 1) { console.error('--dir needs a value'); process.exit(1); } }
  const dir = path.resolve(String(opt('--dir', path.join(__dirname, 'out', 'sub20'))));
  const limitArg = String(opt('--limit', '1000000000')), sizeArg = String(opt('--size', '400'));
  if (!/^\d+$/.test(limitArg) || Number(limitArg) < 1) fail('--limit must be a positive integer');
  if (!['400', '600', '800'].includes(sizeArg)) fail('--size must be 400, 600 or 800');
  const size = Number(sizeArg);
  let stat = null;
  try { stat = fs.statSync(dir); } catch { /* reported below */ }
  if (!stat) fail(`${dir} does not exist; run bash bench/fetch_testset.sh`);
  if (!stat.isDirectory()) fail(`${dir} is not a directory`);
  const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().slice(0, Number(limitArg));
  if (files.length === 0) fail(`no images in ${dir}`);

  process.env.PUSHUP_QUALITY = 'fast';
  process.env.PUSHUP_DEVICE = 'cpu';
  const { upscale } = require('../src/index.js');
  const { loadGt, inputAt, crop } = require('./groundtruth');
  const { psnr, ssim, gmsd } = require('./metrics');

  const wantChanged = argv.includes('--changed');
  const out = { count: 0, errBefore: 0, errAfter: 0, worse: 0, realWhite: 0 };
  const acc = { before: newAcc(), after: newAcc() };
  const sums = { fast: [0, 0, 0], snap: [0, 0, 0] };
  let used = 0, skipped = 0, changedTotal = 0, changedInside = 0, changedOutside = 0;
  for (const f of files) {
    const gt = await loadGt(path.join(dir, f));
    const inp = await inputAt(gt, size, 85);
    const region = borderRegion(inp.data, inp.w, inp.h);
    let cover = 0;
    for (let i = 0; i < region.length; i++) cover += region[i];
    if (cover < MIN_COVER * inp.w * inp.h) { skipped++; process.stderr.write('s'); continue; }
    for (let i = 0; i < region.length; i++) if (region[i]) inp.data.fill(255, i * 3, i * 3 + 3);
    const mask = erode(region, inp.w, inp.h, ERODE);
    const IL = Math.max(inp.w, inp.h), ow = Math.round((inp.w * 1000) / IL), oh = Math.round((inp.h * 1000) / IL);
    const [fastOut] = await upscale(inp.data, inp.w * 3, 1000 / IL);
    const snapped = Buffer.from(fastOut);
    snap(snapped, ow, oh);
    addMasked(acc.before, fastOut, ow, oh, mask, inp.w, inp.h);
    addMasked(acc.after, snapped, ow, oh, mask, inp.w, inp.h);
    const split = changedSplit(fastOut, snapped, ow, oh, mask, inp.w, inp.h);
    changedInside += split.inside; changedOutside += split.outside; changedTotal += split.inside + split.outside;
    // quality over the whole image against the 1000 px reference (cropped to the shared area if the sizes differ by a pixel)
    const cw = Math.min(ow, gt.w), ch = Math.min(oh, gt.h);
    const ref = crop(gt.data, gt.w, cw, ch);
    if (wantChanged) {
      const o = outsideStats(crop(fastOut, ow, cw, ch), crop(snapped, ow, cw, ch), ref, cw, ch, ow, oh, mask, inp.w, inp.h);
      for (const key of Object.keys(out)) out[key] += o[key];
    }
    for (const [name, buf] of [['fast', fastOut], ['snap', snapped]]) {
      const o = crop(buf, ow, cw, ch);
      sums[name][0] += psnr(o, ref, cw, ch); sums[name][1] += ssim(o, ref, cw, ch); sums[name][2] += gmsd(o, ref, cw, ch);
    }
    used++;
    process.stderr.write('.');
  }
  process.stderr.write('\n');
  console.log(`images: ${files.length}; used: ${used}; skipped (white region under 20% of the frame): ${skipped}; input ${size} px, output 1000 px`);
  console.log('| output | pixels | share exactly 255 (%) | share 255 in R / G / B (%) | mean luma deficit |');
  console.log('|---|---|---|---|---|');
  const sb = summary(acc.before), sa = summary(acc.after);
  for (const [label, s] of [['`fast`', sb], ['`fast` + step', sa]]) {
    console.log(`| ${label} | ${s.pixels} | ${s.share255.toFixed(2)} | ${s.ch255.map((c) => c.toFixed(2)).join(' / ')} | ${s.deficit.toFixed(3)} |`);
  }
  const m = (name) => sums[name].map((v) => v / Math.max(1, used));
  const a = m('fast'), b = m('snap');
  const dP = b[0] - a[0], dS = b[1] - a[1], dG = b[2] - a[2];
  const pass = dP >= -GATE.psnr && dS >= -GATE.ssim && dG <= GATE.gmsd;
  console.log('| output | PSNR (dB) | SSIM | GMSD |');
  console.log('|---|---|---|---|');
  console.log(`| \`fast\` | ${a[0].toFixed(4)} | ${a[1].toFixed(5)} | ${a[2].toFixed(5)} |`);
  console.log(`| \`fast\` + step | ${b[0].toFixed(4)} | ${b[1].toFixed(5)} | ${b[2].toFixed(5)} |`);
  console.log(`| difference (limit) | ${dP.toFixed(4)} (>= -${GATE.psnr}) | ${dS.toFixed(5)} (>= -${GATE.ssim}) | ${dG.toFixed(5)} (<= ${GATE.gmsd}) |`);
  console.log(`step makes the backdrop exactly 255 (share above 99%): ${sa.share255 > 99 ? 'yes' : 'no'} (${sb.share255.toFixed(2)}% -> ${sa.share255.toFixed(2)}%); passes the quality gate at ${size} px: ${pass ? 'yes' : 'no'}`);
  const share = changedTotal ? (100 * changedOutside) / changedTotal : 0;
  console.log(`pixels changed by the step: ${changedTotal}; inside the eroded backdrop region ${changedInside}; outside it ${changedOutside} (${share.toFixed(2)}% of all changed)`);
  if (wantChanged) {
    const n = Math.max(1, out.count);
    console.log('| changed pixels outside the eroded region | count | mean abs error before | mean abs error after | share with a larger error (%) | share with a real-white reference (%) |');
    console.log('|---|---|---|---|---|---|');
    console.log(`| ${size} px | ${out.count} | ${(out.errBefore / n).toFixed(3)} | ${(out.errAfter / n).toFixed(3)} | ${((100 * out.worse) / n).toFixed(2)} | ${((100 * out.realWhite) / n).toFixed(2)} |`);
    console.log(`the step moves those pixels closer to the reference on average: ${out.errAfter < out.errBefore ? 'yes' : 'no'} (${(out.errBefore / n).toFixed(3)} -> ${(out.errAfter / n).toFixed(3)})`);
  }
}

if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
module.exports = { snap, changedSplit, outsideStats, GATE };
