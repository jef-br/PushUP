'use strict';
// BL93: README "How it works" steps 1 and 3 state facts that live in `MODES` (src/index.js), the files in models/ and models/LICENSES.md:
// the two model names and the `fast` model size, "whole image in one pass" (tile Infinity), the `high` tile size and overlap, the licence of the `high`
// model, the 20 % Lanczos mix of `fast` and the 0 of `high`. This test reads the real values (`_MODES` is exported; `DEFAULT_TILE_PAD` is not, so it is
// read from the source text by pattern) and reports a README figure that no longer matches, naming the README step and the source.
// The memory figures in step 1 are covered by test/readme-memory.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const { _MODES } = require('..');
const readme = read('README.md');
const srcText = read('src', 'index.js');
const licenses = read('models', 'LICENSES.md');

const norm = (s) => s.replace(/\s+/g, ' ');

// Text of one numbered step under "## How it works" (up to the next step or the next heading).
function step(text, n) {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex((l) => /^## How it works\s*$/.test(l));
  if (h < 0) throw new Error('README has no "## How it works" heading');
  let end = lines.findIndex((l, i) => i > h && /^#{1,6} /.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(h + 1, end);
  const start = body.findIndex((l) => l.startsWith(`${n}. `));
  if (start < 0) throw new Error(`README "How it works" has no step ${n}`);
  let stop = start + 1;
  while (stop < body.length && !/^\d+\. /.test(body[stop])) stop++;
  return norm(body.slice(start, stop).join('\n'));
}

// facts = { modes, sizeOf(modelPath), tilePad, licenses }
function problemsFor(readmeText, facts) {
  const p = [];
  const need = (stepNo, label, re, text) => { const m = re.exec(text); if (!m) p.push(`README "How it works" step ${stepNo}: ${label} not found (pattern ${re})`); return m; };
  let s1, s3;
  try { s1 = step(readmeText, 1); s3 = step(readmeText, 3); } catch (e) { return [e.message]; }
  const { modes } = facts;
  // model names are the file names of the modes
  for (const [mode, name] of [['fast', '4xLSDIRCompactC3'], ['high', 'Remacri']]) {
    if (!s1.includes(name)) p.push(`README "How it works" step 1 does not name ${name}`);
    if (!path.basename(modes[mode].modelPath).includes(name)) p.push(`README "How it works" step 1 names ${name} for \`${mode}\`, but MODES.${mode}.modelPath in src/index.js is ${path.basename(modes[mode].modelPath)}`);
  }
  let m = need(1, 'the fast model size "(N MB ONNX)"', /\((\d+(?:\.\d+)?) MB ONNX\)/, s1);
  if (m) {
    const bytes = facts.sizeOf(modes.fast.modelPath);
    const mb = (bytes / 1e6).toFixed(1);
    if (mb !== m[1]) p.push(`README "How it works" step 1 says ${m[1]} MB for the \`fast\` model but ${path.basename(modes.fast.modelPath)} is ${bytes} bytes (${mb} MB)`);
  }
  if (!/whole image in one pass/.test(s1)) p.push('README "How it works" step 1: "whole image in one pass" not found (the `fast` claim is checked against MODES.fast.tile)');
  else if (modes.fast.tile !== Infinity) p.push(`README "How it works" step 1 says \`fast\` does the whole image in one pass, but MODES.fast.tile in src/index.js is ${modes.fast.tile}`);
  m = need(1, '"N px tiles with M px of overlap"', /(\d+) px tiles with (\d+) px of overlap/, s1);
  if (m) {
    if (Number(m[1]) !== modes.high.tile) p.push(`README "How it works" step 1 says ${m[1]} px tiles but MODES.high.tile in src/index.js is ${modes.high.tile}`);
    if (Number(m[2]) !== facts.tilePad) p.push(`README "How it works" step 1 says ${m[2]} px of overlap but DEFAULT_TILE_PAD in src/index.js is ${facts.tilePad}`);
  }
  m = need(1, 'the licence "CC BY-NC-SA 4.0"', /License:\s*(CC BY(?:-[A-Z]+)* [\d.]+)/, s1);
  if (m) {
    const row = facts.licenses.split(/\r?\n/).find((l) => l.startsWith('|') && l.includes(path.basename(modes.high.modelPath)));
    if (!row) p.push(`models/LICENSES.md has no row for ${path.basename(modes.high.modelPath)}`);
    else if (!row.includes(m[1])) p.push(`README "How it works" step 1 says the \`high\` model is ${m[1]} but its row in models/LICENSES.md says: ${row.split('|')[4].trim()}`);
  }
  m = need(3, '"N% of a plain Lanczos upscale"', /(\d+)% of a plain Lanczos/, s3);
  if (m && Number(m[1]) !== Math.round(modes.fast.lanczosMix * 100)) p.push(`README "How it works" step 3 says ${m[1]}% but MODES.fast.lanczosMix in src/index.js is ${modes.fast.lanczosMix}`);
  m = need(3, '"`MODES.high.lanczosMix` is N"', /`MODES\.high\.lanczosMix` is (\d+(?:\.\d+)?)/, s3);
  if (m && Number(m[1]) !== modes.high.lanczosMix) p.push(`README "How it works" step 3 says MODES.high.lanczosMix is ${m[1]} but src/index.js has ${modes.high.lanczosMix}`);
  if (!s3.includes('`MODES.fast.lanczosMix`')) p.push('README "How it works" step 3 does not name `MODES.fast.lanczosMix`');
  for (const m2 of s3.matchAll(/MODES\.(\w+)\.(\w+)/g)) if (!(m2[1] in modes) || !(m2[2] in modes[m2[1]])) p.push(`README "How it works" step 3 names MODES.${m2[1]}.${m2[2]}, which src/index.js does not have`);
  return p;
}

const realFacts = () => {
  const m = /const DEFAULT_TILE_PAD = (\d+);/.exec(srcText);
  assert.ok(m, 'src/index.js: no "const DEFAULT_TILE_PAD = N;" (update this test if it moved)');
  return { modes: _MODES, sizeOf: (f) => fs.statSync(f).size, tilePad: Number(m[1]), licenses };
};

test('README "How it works" steps 1 and 3 agree with MODES, models/ and models/LICENSES.md', () => {
  assert.deepStrictEqual(problemsFor(readme, realFacts()), []);
});

test('the real model files exist', () => {
  for (const k of ['fast', 'high']) assert.ok(fs.existsSync(_MODES[k].modelPath), `${_MODES[k].modelPath} is missing`);
});

const md = `## How it works

1. The model upscales the image 4x. In \`fast\` mode,
   [4xLSDIRCompactC3](https://x) (2.5 MB ONNX) does the whole image in one pass.
   In \`high\` mode, Remacri runs in 192 px tiles with 16 px of overlap. License:
   CC BY-NC-SA 4.0, non-commercial only.
2. Resize.
3. In \`fast\` mode, 20% of a plain Lanczos upscale is mixed in
   (\`MODES.fast.lanczosMix\` in \`src/index.js\`); \`high\` mode mixes nothing
   (\`MODES.high.lanczosMix\` is 0).

### Model choice
`;
const facts = (over = {}) => ({
  modes: { fast: { modelPath: '/m/4xLSDIRCompactC3.onnx', tile: Infinity, lanczosMix: 0.2 }, high: { modelPath: '/m/4x_foolhardy_Remacri.onnx', tile: 192, lanczosMix: 0 } },
  sizeOf: () => 2489972, tilePad: 16, licenses: '| `4x_foolhardy_Remacri.onnx` | x | y | [CC BY-NC-SA 4.0](u) |\n', ...over,
});

test('the check reports each changed figure naming the README step and the source', () => {
  assert.deepStrictEqual(problemsFor(md, facts()), []);
  const f = facts();
  assert.match(problemsFor(md, facts({ sizeOf: () => 5100000 }))[0], /step 1 says 2\.5 MB for the `fast` model but 4xLSDIRCompactC3\.onnx is 5100000 bytes \(5\.1 MB\)/);
  assert.match(problemsFor(md, { ...f, modes: { ...f.modes, high: { ...f.modes.high, tile: 256 } } })[0], /says 192 px tiles but MODES\.high\.tile in src\/index\.js is 256/);
  assert.match(problemsFor(md, facts({ tilePad: 32 }))[0], /says 16 px of overlap but DEFAULT_TILE_PAD in src\/index\.js is 32/);
  assert.match(problemsFor(md, { ...f, modes: { ...f.modes, fast: { ...f.modes.fast, tile: 256 } } })[0], /whole image in one pass, but MODES\.fast\.tile in src\/index\.js is 256/);
  assert.match(problemsFor(md, { ...f, modes: { ...f.modes, fast: { ...f.modes.fast, lanczosMix: 0.3 } } })[0], /step 3 says 20% but MODES\.fast\.lanczosMix in src\/index\.js is 0\.3/);
  assert.match(problemsFor(md, { ...f, modes: { ...f.modes, high: { ...f.modes.high, lanczosMix: 0.1 } } })[0], /step 3 says MODES\.high\.lanczosMix is 0 but src\/index\.js has 0\.1/);
  assert.match(problemsFor(md, facts({ licenses: '| `4x_foolhardy_Remacri.onnx` | x | y | [CC BY 4.0](u) |\n' }))[0], /step 1 says the `high` model is CC BY-NC-SA 4\.0 but its row in models\/LICENSES\.md says: \[CC BY 4\.0\]/);
  assert.match(problemsFor(md, { ...f, modes: { ...f.modes, fast: { ...f.modes.fast, modelPath: '/m/Other.onnx' } } })[0], /names 4xLSDIRCompactC3 for `fast`, but MODES\.fast\.modelPath in src\/index\.js is Other\.onnx/);
  assert.match(problemsFor(md.replace('whole image in one pass', 'tiles'), f)[0], /"whole image in one pass" not found/);
  assert.match(problemsFor(md.replace('(`MODES.fast.lanczosMix` in', '(`MODES.fast.mix` in'), f).join('\n'), /names MODES\.fast\.mix, which src\/index\.js does not have/);
  assert.match(problemsFor(md.replace('(`MODES.fast.lanczosMix` in', '(`MODES.fast.mix` in'), f).join('\n'), /does not name `MODES\.fast\.lanczosMix`/);
  assert.match(problemsFor(md.replace('## How it works', '## Other'), f)[0], /no "## How it works" heading/);
  assert.match(problemsFor(md.replace('3. In', '4. In'), f)[0], /no step 3/);
});
