'use strict';
// BL100: the README "Usage" worked examples ("Examples: 800 px at 1.5 gives 1000 px (1200, capped); 400 px at 2.5 gives
// 1000 px; 400 px at 1.5 gives 600 px. With 1.0 the size stays the same, ...") are computed from the real size rule.
// `src/index.js` exports no size helper, so each example is run through the real `upscale` on a flat-colour image that is
// <input> px wide and 4 rows high (the input bounds apply to the largest side only) and the longest side of the output is compared.
// Pattern for an example: "<input> px at <factor> gives <output> px" (the sentence is found by "Examples:" under "## Usage",
// whitespace normalised). Also checked: "(<n>, capped)" equals round(input * factor) of the example before it, and the
// sentence "With 1.0 the size stays the same" holds for a 400 px input. Calls are the distinct (input, factor) pairs of the
// sentence plus one at 1.0 (four calls today); CPU, `fast`.
const cfg = require('./helpers/config');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

cfg.set('device', 'cpu');
cfg.set('quality', 'fast');
const { upscale } = require('../src');

const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const NAME = 'README "Usage" examples';

function sentence(text) {
  const m = /\n## Usage\n([\s\S]*?)\n## /.exec(text);
  if (!m) throw new Error('no section "## Usage"');
  const flat = m[1].replace(/\s+/g, ' ');
  const i = flat.indexOf('Examples:');
  if (i < 0) throw new Error('no sentence starting "Examples:"');
  return flat.slice(i);
}

// `size(input, factor)` -> Promise of the output's longest side.
async function problemsFor(text, size) {
  let s;
  try { s = sentence(text); } catch (e) { return [`${NAME}: ${e.message}`]; }
  const problems = [];
  const triples = [...s.matchAll(/(\d+) px at ([\d.]+) gives (\d+) px(?: \((\d+), capped\))?/g)].map((m) => ({ input: Number(m[1]), factor: Number(m[2]), output: Number(m[3]), capped: m[4] === undefined ? null : Number(m[4]) }));
  if (triples.length < 3) problems.push(`${NAME}: found ${triples.length} "<input> px at <factor> gives <output> px" examples, expected at least 3`);
  if (!triples.some((t) => t.capped !== null)) problems.push(`${NAME}: no "(<n>, capped)" figure after an example`);
  for (const t of triples) {
    const got = await size(t.input, t.factor);
    if (got !== t.output) problems.push(`${NAME}: "${t.input} px at ${t.factor} gives ${t.output} px" but upscale returns ${got} px`);
    if (t.capped !== null && t.capped !== Math.round(t.input * t.factor)) problems.push(`${NAME}: "(${t.capped}, capped)" for ${t.input} px at ${t.factor} but round(${t.input} * ${t.factor}) is ${Math.round(t.input * t.factor)}`);
  }
  if (!/With 1\.0 the size stays the same/.test(s)) problems.push(`${NAME}: no sentence "With 1.0 the size stays the same"`);
  else {
    const got = await size(400, 1.0);
    if (got !== 400) problems.push(`${NAME}: "With 1.0 the size stays the same" but a 400 px input comes back ${got} px`);
  }
  return problems;
}

const cache = new Map();
async function realSize(input, factor) {
  const key = `${input}@${factor}`;
  if (!cache.has(key)) {
    const w = input, h = 4;
    const arr = new Uint8Array(w * h * 3).fill(128);
    const [out, stride] = await upscale(arr, w * 3, factor);
    const ow = Math.floor(stride / 3), oh = out.length / stride;
    cache.set(key, Math.max(ow, oh));
  }
  return cache.get(key);
}

test('every worked example of the README "Usage" section is what upscale really returns', async () => {
  assert.deepStrictEqual(await problemsFor(readme, realSize), []);
});

test('the check reports a changed output size, a wrong "capped" figure, a missing sentence and a missing section, naming the README section', async () => {
  const md = '\n## Usage\n\nExamples: 800 px at 1.5 gives 1000 px (1200, capped); 400 px at 2.5 gives\n1000 px; 400 px at 1.5 gives 600 px. With 1.0 the size stays the same, but more.\n\n## Next\n';
  const rule = async (input, factor) => Math.min(Math.round(input * factor), 1000);
  assert.deepStrictEqual(await problemsFor(md, rule), []);
  assert.deepStrictEqual(await problemsFor(md.replace('gives 600 px', 'gives 650 px'), rule), ['README "Usage" examples: "400 px at 1.5 gives 650 px" but upscale returns 600 px']);
  assert.deepStrictEqual(await problemsFor(md.replace('(1200, capped)', '(1300, capped)'), rule), ['README "Usage" examples: "(1300, capped)" for 800 px at 1.5 but round(800 * 1.5) is 1200']);
  assert.match((await problemsFor(md, async () => 500))[0], /^README "Usage" examples: "800 px at 1\.5 gives 1000 px" but upscale returns 500 px/);
  assert.deepStrictEqual(await problemsFor(md.replace('(1200, capped)', '1200 capped'), rule), ['README "Usage" examples: no "(<n>, capped)" figure after an example']);
  assert.deepStrictEqual(await problemsFor(md.replace('With 1.0 the size stays the same', 'Nothing'), rule), ['README "Usage" examples: no sentence "With 1.0 the size stays the same"']);
  assert.deepStrictEqual(await problemsFor(md.replace('Examples:', 'Cases:'), rule), ['README "Usage" examples: no sentence starting "Examples:"']);
  assert.deepStrictEqual(await problemsFor('no usage here', rule), ['README "Usage" examples: no section "## Usage"']);
  assert.match((await problemsFor(md, async (i, f) => (f === 1.0 ? 401 : Math.min(Math.round(i * f), 1000))))[0], /"With 1\.0 the size stays the same" but a 400 px input comes back 401 px/);
});
