'use strict';
// BL101: test/pack-run.test.js unpacks the tarball under os.tmpdir() (a plain ASCII path). A Windows user folder such as
// C:\Users\Jéf Bracke\app\node_modules\pushup has a space and an accented letter, and src/index.js finds the models
// through __dirname. This test packs the repo, unpacks the tarball into a folder called "push up é 日本", and runs
// upscale in a child process whose working directory is a different, empty folder. The output must have the shapes the
// size rule gives and the same bytes as the repo's own upscale (the model decides the output, not the path), and the
// child must write nothing to stdout/stderr beyond its result line. pack-run.test.js has no exported helper, so its
// pack and unpack steps are repeated here. Dependencies come from the repo's node_modules through NODE_PATH, as in
// pack-run.test.js; that folder keeps its own path, so this tests the package folder (models, src), not the binding's.
const cfg = require('../../test/helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const hasTar = spawnSync('tar', ['--version'], { stdio: 'ignore' }).status === 0;
const ODD_NAME = 'push up é 日本';
const W = 400, H = 300, FACTORS = [1.0, 1.5];

function gradient() {
  const stride = W * 3, arr = new Uint8Array(stride * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * stride + x * 3;
    arr[i] = x % 256; arr[i + 1] = y % 256; arr[i + 2] = (x + y) % 256;
  }
  return { arr, stride };
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// Expected shape by the size rule of CLAUDE.md: longest side = min(round(400 * factor), 1000).
function shapeFor(factor) {
  const target = Math.min(Math.round(Math.max(W, H) * factor), 1000);
  return [Math.round((W * target) / Math.max(W, H)), Math.round((H * target) / Math.max(W, H))];
}

// Pure check, used by the real test and the helper cases: results = [{factor, len, s, sha}], expected = same shape.
function problems(results, expected) {
  const out = [];
  for (const e of expected) {
    const r = results.find((x) => x.factor === e.factor);
    if (!r) { out.push(`factor ${e.factor}: no result`); continue; }
    const [ow, oh] = shapeFor(e.factor);
    if (r.s !== ow * 3) out.push(`factor ${e.factor}: stride_out ${r.s}, expected ${ow * 3}`);
    if (r.len !== ow * 3 * oh) out.push(`factor ${e.factor}: length ${r.len}, expected ${ow * 3 * oh}`);
    if (r.sha !== e.sha) out.push(`factor ${e.factor}: bytes differ from the repo's own upscale`);
  }
  return out;
}

test('the packed package in a folder with spaces and non-ASCII letters, run from another cwd, gives the repo\'s bytes',
  { skip: hasTar ? false : 'tar is not available' }, async () => {
    cfg.set('device', 'cpu');
    cfg.set('quality', 'fast');
    const { upscale } = require('../../src');
    const { arr, stride } = gradient();
    const expected = [];
    for (const factor of FACTORS) {
      const [out, s] = await upscale(arr, stride, factor);
      expected.push({ factor, len: out.length, s, sha: sha(out) });
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-path-'));
    try {
      const out = execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', tmp], {
        cwd: path.join(root, '..'), encoding: 'utf8', shell: process.platform === 'win32', // the package is the repo root
      });
      const tgz = path.join(tmp, JSON.parse(out)[0].filename);
      // tar gets only ASCII paths: on Windows it reads its arguments in the ANSI code page and garbles "é 日本"
      // (seen on CI). The package folder is then renamed into the odd folder by Node (cpSync left no package.json there on Windows CI), which handles Unicode paths.
      const plainDir = path.join(tmp, 'plain');
      fs.mkdirSync(plainDir);
      execFileSync('tar', ['-xzf', tgz, '-C', plainDir]);
      const oddDir = path.join(tmp, ODD_NAME);
      fs.mkdirSync(oddDir);
      fs.renameSync(path.join(plainDir, 'package'), path.join(oddDir, 'package'));
      const pkgDir = path.join(oddDir, 'package');
      const main = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).main;
      const entry = path.join(pkgDir, main);
      assert.ok(fs.existsSync(entry), `main ${main} is not in the tarball`);
      assert.ok(entry.includes(' ') && entry.includes('é') && entry.includes('日本'), 'the entry path is odd on purpose');

      const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-cwd-'));
      try {
        const code = `
          const crypto = require('node:crypto');
          const { upscale } = require(${JSON.stringify(entry)});
          const w = ${W}, h = ${H}, stride = w * 3, arr = new Uint8Array(stride * h);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = y * stride + x * 3;
            arr[i] = x % 256; arr[i + 1] = y % 256; arr[i + 2] = (x + y) % 256;
          }
          (async () => {
            const res = [];
            for (const factor of ${JSON.stringify(FACTORS)}) {
              const [out, s] = await upscale(arr, stride, factor);
              res.push({ factor, len: out.length, s, sha: crypto.createHash('sha256').update(out).digest('hex') });
            }
            console.log(JSON.stringify(res));
          })();
        `;
        const r = spawnSync(process.execPath, ['-e', code], {
          cwd: elsewhere,
          encoding: 'utf8',
          timeout: 120000,
          env: cfg.childEnv({ device: 'cpu', quality: 'fast' }, { NODE_PATH: path.join(root, 'node_modules') }),
        });
        assert.strictEqual(r.status, 0, `child failed: ${r.stderr}`);
        assert.strictEqual(r.stderr, '', `child wrote to stderr: ${r.stderr}`);
        const lines = r.stdout.trim().split('\n');
        assert.strictEqual(lines.length, 1, `child wrote more than its result line: ${r.stdout}`);
        assert.deepStrictEqual(problems(JSON.parse(lines[0]), expected), []);
      } finally {
        fs.rmSync(elsewhere, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

test('problems() reports a wrong stride, a wrong length, different bytes and a missing factor, and accepts a good result', () => {
  const good = [{ factor: 1, len: 400 * 3 * 300, s: 1200, sha: 'a' }, { factor: 1.5, len: 600 * 3 * 450, s: 1800, sha: 'b' }];
  assert.deepStrictEqual(problems(good, good), []);
  assert.match(problems([{ ...good[0], s: 1203 }, good[1]], good).join('\n'), /factor 1: stride_out 1203/);
  assert.match(problems([good[0], { ...good[1], len: 5 }], good).join('\n'), /factor 1\.5: length 5/);
  assert.match(problems([good[0], { ...good[1], sha: 'x' }], good).join('\n'), /factor 1\.5: bytes differ/);
  assert.match(problems([good[0]], good).join('\n'), /factor 1\.5: no result/);
});
