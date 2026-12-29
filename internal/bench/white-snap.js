'use strict';
// Does a white-snap step restore a pure white backdrop without hurting quality? (BL104; docs/COLOR.md "White-snap (BL104)")
// Usage: node bench/white-snap.js [--dir bench/out/sub20] [--limit 20] [--size 400|600|800] [--changed] [--worse] [--worse-kind] [--threshold 252] [--window 5]
//   Inputs are built exactly as in bench/white.js (1000 px reference, cubic down to --size, JPEG q85, flood-filled border region set to 255;
//   images whose region covers under 20% of the frame are skipped). Output: the shipped `fast` pipeline (CPU) at 1000 px.
//   The candidate step (measured here only, not in src/): a pixel becomes (255, 255, 255) when all three channels of it and of every pixel in
//   its 5 x 5 neighbourhood are >= 252 (pixels outside the image count as not >= 252). Reported: the share exactly 255 in the eroded backdrop
//   region before and after the step; PSNR / SSIM / GMSD against the 1000 px reference over the whole image for `fast` and `fast` + step,
//   with the quality gate's limits (docs/OVERNIGHT_RUN.md section 2); and where the step changed pixels (inside or outside the eroded region).
//   --threshold <n> / --window <n> (BL112): the step's channel limit (integer 200-254, default 252) and neighbourhood side (odd, 3-9, default 5); the
//   defaults give the output above unchanged, any other value adds one line naming the variant.
//   --worse (BL111): for those same pixels, split by distance to the eroded region (1-2, 3-8, over 8 px, Chebyshev steps on the output grid): how many got a larger
//   error (worse) and how many a smaller one (better), and the mean change of error per bucket.
//   --worse-kind (BL113, only with --worse): the worse and better pixels over 8 px from the region, split by their reference: missed backdrop (reference >= 252,
//   connected to the frame border; a white product touching the frame edge counts here too), product white (>= 252, not connected) or not white.
//   --changed (BL109): also, for the pixels the step changes OUTSIDE the eroded region, their mean absolute error against the reference before and
//   after the step, the share whose error got larger, and the share whose reference is a real white (>= 252 in all channels).
const settings = require('./settings');
const fs = require('node:fs');
const path = require('node:path');
const { checkFlags } = require('./flags');
const { borderRegion, erode, newAcc, addMasked, summary } = require('./white');

const MIN_COVER = 0.2, ERODE = 4, SNAP_MIN = 252, SNAP_WINDOW = 5;
const GATE = { psnr: 0.02, ssim: 0.001, gmsd: 0.001 }; // PSNR may drop, SSIM may drop, GMSD may rise, by at most this much

// The white-snap step on a packed RGB buffer (w x h), in place; returns the number of pixels it changed. threshold / window (BL112) default to
// SNAP_MIN = 252 and SNAP_WINDOW = 5 (the radius is (window - 1) / 2).
function snap(buf, w, h, threshold = SNAP_MIN, window = SNAP_WINDOW) {
  const ok = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ok[i] = buf[i * 3] >= threshold && buf[i * 3 + 1] >= threshold && buf[i * 3 + 2] >= threshold ? 1 : 0;
  const keep = erode(ok, w, h, (window - 1) / 2);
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

// Chebyshev distance (breadth-first, capped at 9; 255 = farther or unreached) of every pixel of the cw x ch grid from the nearest pixel inside the mask.
function distanceGrid(cw, ch, ow, oh, mask, iw, ih) {
  const dist = new Uint8Array(cw * ch).fill(255);
  let frontier = [];
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (insideMask(mask, iw, ih, ow, oh, x, y)) { dist[y * cw + x] = 0; frontier.push(y * cw + x); }
  for (let d = 1; d <= 9 && frontier.length; d++) {
    const next = [];
    for (const i of frontier) {
      const x = i % cw, y = (i - x) / cw;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const j = ny * cw + nx;
        if (dist[j] === 255) { dist[j] = d; next.push(j); }
      }
    }
    frontier = next;
  }
  return dist;
}

// BL111: distance buckets of the pixels the step changed outside the eroded region. Same inputs as outsideStats. Distance = Chebyshev steps on the
// cw x ch output grid from the nearest pixel inside the region (breadth-first, capped at 9). Buckets: 0 = 1-2 px, 1 = 3-8 px, 2 = over 8 px.
// Returns { worse, better, worseSum, betterSum } per bucket: counts, and summed |error change| (worse: after - before, better: before - after).
function bucketStats(before, after, ref, cw, ch, ow, oh, mask, iw, ih) {
  const dist = distanceGrid(cw, ch, ow, oh, mask, iw, ih);
  const r = { worse: [0, 0, 0], better: [0, 0, 0], worseSum: [0, 0, 0], betterSum: [0, 0, 0] };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const k = (y * cw + x) * 3;
    if (before[k] === after[k] && before[k + 1] === after[k + 1] && before[k + 2] === after[k + 2]) continue;
    const d = dist[y * cw + x];
    if (d === 0) continue;
    const b = d <= 2 ? 0 : d <= 8 ? 1 : 2; // 255 (farther than 9) is in the last bucket
    const eb = (Math.abs(before[k] - ref[k]) + Math.abs(before[k + 1] - ref[k + 1]) + Math.abs(before[k + 2] - ref[k + 2])) / 3;
    const ea = (Math.abs(after[k] - ref[k]) + Math.abs(after[k + 1] - ref[k + 1]) + Math.abs(after[k + 2] - ref[k + 2])) / 3;
    if (ea > eb) { r.worse[b]++; r.worseSum[b] += ea - eb; } else if (ea < eb) { r.better[b]++; r.betterSum[b] += eb - ea; }
  }
  return r;
}

// BL113: the pixels over 8 px from the region that the step changed, split by what their reference pixel is. Same inputs as bucketStats. Kinds:
// 0 = missed backdrop (reference >= 252 in all channels and in the same 4-connected component of such pixels as the frame border, borderRegion on the
// reference; a product that touches the frame edge in white counts as backdrop too), 1 = product white (>= 252, another component), 2 = not a white
// reference. Returns { worse, better, worseSum, betterSum } per kind, as bucketStats does per bucket.
function kindStats(before, after, ref, cw, ch, ow, oh, mask, iw, ih) {
  const dist = distanceGrid(cw, ch, ow, oh, mask, iw, ih);
  const edge = borderRegion(ref, cw, ch, SNAP_MIN);
  const r = { worse: [0, 0, 0], better: [0, 0, 0], worseSum: [0, 0, 0], betterSum: [0, 0, 0] };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = y * cw + x, k = i * 3;
    if (before[k] === after[k] && before[k + 1] === after[k + 1] && before[k + 2] === after[k + 2]) continue;
    if (dist[i] < 9) continue; // inside the region (0) or within 8 px
    const white = ref[k] >= SNAP_MIN && ref[k + 1] >= SNAP_MIN && ref[k + 2] >= SNAP_MIN;
    const kind = !white ? 2 : edge[i] ? 0 : 1;
    const eb = (Math.abs(before[k] - ref[k]) + Math.abs(before[k + 1] - ref[k + 1]) + Math.abs(before[k + 2] - ref[k + 2])) / 3;
    const ea = (Math.abs(after[k] - ref[k]) + Math.abs(after[k + 1] - ref[k + 1]) + Math.abs(after[k + 2] - ref[k + 2])) / 3;
    if (ea > eb) { r.worse[kind]++; r.worseSum[kind] += ea - eb; } else if (ea < eb) { r.better[kind]++; r.betterSum[kind] += eb - ea; }
  }
  return r;
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
  const fail = (msg) => { console.error(msg); process.exit(1); };
  const flagError = checkFlags(argv, { values: ['--dir', '--limit', '--size', '--threshold', '--window'], switches: ['--changed', '--worse', '--worse-kind'] });
  if (flagError) fail(flagError);
  if (argv.includes('--worse-kind') && !argv.includes('--worse')) fail('--worse-kind needs --worse');
  { const i = process.argv.indexOf('--dir'); if (i > 0 && i === process.argv.length - 1) { console.error('--dir needs a value'); process.exit(1); } }
  const dir = path.resolve(String(opt('--dir', path.join(__dirname, 'out', 'sub20'))));
  const limitArg = String(opt('--limit', '1000000000')), sizeArg = String(opt('--size', '400'));
  if (!/^\d+$/.test(limitArg) || Number(limitArg) < 1) fail('--limit must be a positive integer');
  if (!['400', '600', '800'].includes(sizeArg)) fail('--size must be 400, 600 or 800');
  const size = Number(sizeArg);
  const thrArg = String(opt('--threshold', String(SNAP_MIN))), winArg = String(opt('--window', String(SNAP_WINDOW)));
  if (!/^\d+$/.test(thrArg) || Number(thrArg) < 200 || Number(thrArg) > 254) fail('--threshold must be an integer from 200 to 254');
  if (!/^\d+$/.test(winArg) || Number(winArg) < 3 || Number(winArg) > 9 || Number(winArg) % 2 === 0) fail('--window must be an odd integer from 3 to 9');
  const threshold = Number(thrArg), window = Number(winArg);
  let stat = null;
  try { stat = fs.statSync(dir); } catch { /* reported below */ }
  if (!stat) fail(`${dir} does not exist; run bash bench/fetch_testset.sh`);
  if (!stat.isDirectory()) fail(`${dir} is not a directory`);
  const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().slice(0, Number(limitArg));
  if (files.length === 0) fail(`no images in ${dir}`);

  settings.set('quality', 'fast');
  settings.set('device', 'cpu');
  const { upscale } = require('../../src/index.js');
  const { loadGt, inputAt, crop } = require('./groundtruth');
  const { psnr, ssim, gmsd } = require('./metrics');

  const wantChanged = argv.includes('--changed'), wantWorse = argv.includes('--worse'), wantKind = argv.includes('--worse-kind');
  const kd = { worse: [0, 0, 0], better: [0, 0, 0], worseSum: [0, 0, 0], betterSum: [0, 0, 0] };
  const bk = { worse: [0, 0, 0], better: [0, 0, 0], worseSum: [0, 0, 0], betterSum: [0, 0, 0] };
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
    snap(snapped, ow, oh, threshold, window);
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
    if (wantKind) {
      const o = kindStats(crop(fastOut, ow, cw, ch), crop(snapped, ow, cw, ch), ref, cw, ch, ow, oh, mask, inp.w, inp.h);
      for (const key of Object.keys(kd)) for (let i = 0; i < 3; i++) kd[key][i] += o[key][i];
    }
    if (wantWorse) {
      const o = bucketStats(crop(fastOut, ow, cw, ch), crop(snapped, ow, cw, ch), ref, cw, ch, ow, oh, mask, inp.w, inp.h);
      for (const key of Object.keys(bk)) for (let i = 0; i < 3; i++) bk[key][i] += o[key][i];
    }
    for (const [name, buf] of [['fast', fastOut], ['snap', snapped]]) {
      const o = crop(buf, ow, cw, ch);
      sums[name][0] += psnr(o, ref, cw, ch); sums[name][1] += ssim(o, ref, cw, ch); sums[name][2] += gmsd(o, ref, cw, ch);
    }
    used++;
    process.stderr.write('.');
  }
  process.stderr.write('\n');
  if (threshold !== SNAP_MIN || window !== SNAP_WINDOW) console.log(`variant: threshold ${threshold}, window ${window} x ${window}`);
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
  if (wantWorse) {
    const labels = ['1-2 px', '3-8 px', 'over 8 px'];
    const tw = bk.worse.reduce((x, y) => x + y, 0), tb = bk.better.reduce((x, y) => x + y, 0);
    console.log('| distance to the eroded region | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |');
    console.log('|---|---|---|---|---|---|---|');
    for (let i = 0; i < 3; i++) {
      console.log(`| ${labels[i]} | ${bk.worse[i]} | ${((100 * bk.worse[i]) / Math.max(1, tw)).toFixed(2)} | ${(bk.worseSum[i] / Math.max(1, bk.worse[i])).toFixed(3)} | ${bk.better[i]} | ${((100 * bk.better[i]) / Math.max(1, tb)).toFixed(2)} | ${(bk.betterSum[i] / Math.max(1, bk.better[i])).toFixed(3)} |`);
    }
    const sw = (100 * bk.worse[0]) / Math.max(1, tw), sb2 = (100 * bk.better[0]) / Math.max(1, tb);
    console.log(`worse pixels are concentrated within 2 px of the backdrop region more than better ones: ${sw > sb2 ? 'yes' : 'no'} (${sw.toFixed(2)}% against ${sb2.toFixed(2)}% at ${size} px)`);
  }
  if (wantKind) {
    const labels = ['missed backdrop', 'product white', 'not a white reference'];
    const tw = kd.worse.reduce((x, y) => x + y, 0), tb = kd.better.reduce((x, y) => x + y, 0);
    console.log('| kind of reference pixel (over 8 px from the eroded region) | worse pixels | share of worse (%) | mean error increase | better pixels | share of better (%) | mean error decrease |');
    console.log('|---|---|---|---|---|---|---|');
    for (let i = 0; i < 3; i++) {
      console.log(`| ${labels[i]} | ${kd.worse[i]} | ${((100 * kd.worse[i]) / Math.max(1, tw)).toFixed(2)} | ${(kd.worseSum[i] / Math.max(1, kd.worse[i])).toFixed(3)} | ${kd.better[i]} | ${((100 * kd.better[i]) / Math.max(1, tb)).toFixed(2)} | ${(kd.betterSum[i] / Math.max(1, kd.better[i])).toFixed(3)} |`);
    }
    let top = 0;
    for (let i = 1; i < 3; i++) if (kd.worse[i] > kd.worse[top]) top = i;
    console.log(`most worse pixels over 8 px are: ${labels[top]} (${((100 * kd.worse[top]) / Math.max(1, tw)).toFixed(2)}% of ${tw} at ${size} px)`);
  }
}

if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
module.exports = { snap, changedSplit, outsideStats, bucketStats, kindStats, GATE };
