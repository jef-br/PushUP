'use strict';
// How visible is the one-level yellow shift of `fast` on a white backdrop? (BL108; docs/COLOR.md "How visible is the white shift (BL108)")
// Usage: node bench/white-delta.js            (no flags; no model, no images; prints a markdown table)
//   Colour difference between sRGB (255, 255, 255) and a few near-white colours, as flat patches. A computed difference, not a viewing test.
//   sRGB -> CIELAB (D65, 2 degree observer): c = v / 255; linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055)^2.4;
//     XYZ = M * linear with M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
//     white (Xn, Yn, Zn) = (0.95047, 1, 1.08883); f(t) = t > (6/29)^3 ? cbrt(t) : t / (3 * (6/29)^2) + 4/29;
//     L = 116 f(Y/Yn) - 16, a = 500 (f(X/Xn) - f(Y/Yn)), b = 200 (f(Y/Yn) - f(Z/Zn)).
//   dE76 = Euclidean distance in Lab. dE2000 = Sharma, Wu and Dalal (2005), "The CIEDE2000 colour-difference formula: implementation notes,
//     supplementary test data, and mathematical observations" (kL = kC = kH = 1).
const { checkFlags } = require('./flags');

const M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const WHITE = [0.95047, 1, 1.08883];
const DELTA = (6 / 29) ** 3;

function srgbToLab([r, g, b]) {
  const lin = [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const xyz = M.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]);
  const f = xyz.map((v, i) => { const t = v / WHITE[i]; return t > DELTA ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29; });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}

const deltaE76 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
function hueDeg(b, a) { if (b === 0 && a === 0) return 0; const h = deg(Math.atan2(b, a)); return h < 0 ? h + 360 : h; }

function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = hueDeg(b1, a1p), h2p = hueDeg(b2, a2p);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lpm = (L1 + L2) / 2, Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpm = (h1p + h2p) / 2;
    else hpm = (h1p + h2p < 360 ? h1p + h2p + 360 : h1p + h2p - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos(rad(hpm - 30)) + 0.24 * Math.cos(rad(2 * hpm)) + 0.32 * Math.cos(rad(3 * hpm + 6)) - 0.2 * Math.cos(rad(4 * hpm - 63));
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

const COLOURS = [
  [[254, 254, 255], "BL74's typical `fast` output"],
  [[254, 255, 255], 'R one level down'],
  [[255, 254, 255], 'G one level down'],
  [[255, 255, 254], 'B one level down'],
  [[253, 253, 255], 'two levels down in R and G'],
  [[250, 250, 255], 'a larger lift, for scale'],
];

function table() {
  const white = srgbToLab([255, 255, 255]);
  const rows = COLOURS.map(([c, note]) => {
    const lab = srgbToLab(c);
    return { rgb: c, note, lab, de76: deltaE76(white, lab), de2000: deltaE2000(white, lab) };
  });
  return rows;
}

function main(argv) {
  const flagError = checkFlags(argv, { values: [], switches: [] });
  if (flagError) { console.error(flagError); process.exit(1); }
  console.log('| colour (R, G, B) | meaning | L | a | b | dE76 | dE2000 |');
  console.log('|---|---|---|---|---|---|---|');
  for (const r of table()) {
    console.log(`| ${r.rgb.join(', ')} | ${r.note} | ${r.lab.map((v) => v.toFixed(2)).join(' | ')} | ${r.de76.toFixed(3)} | ${r.de2000.toFixed(3)} |`);
  }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { srgbToLab, deltaE76, deltaE2000, table, COLOURS };
