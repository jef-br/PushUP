'use strict';
// BL94: the README "Known limits" bullet "Fine texture" summarises docs/SAAS.md (PushUP is "behind on perceived texture" against Claid.ai's sample) and
// docs/TEXTURE.md (no tested model closes the gap; a candidate for the GPU `high` mode, UltraSharpV2-Lite, waits for an owner decision = task T8).
// This test is meant to FAIL ON PURPOSE when T8 is decided, or when docs/TEXTURE.md or docs/SAAS.md change those statements, so the README gets reviewed
// (as test/readme-limits.test.js does for T1a). Every failure names the README bullet and the source.
// Words looked for: SAAS.md must contain the phrase the bullet quotes ("behind on perceived texture"); TEXTURE.md "Recommendation" must name UltraSharpV2-Lite
// or UltraSharpV2_Lite (the docs use both spellings) and TEXTURE.md must mention a diffusion model.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const norm = (s) => s.replace(/\s+/g, ' ');

const NAME = 'Fine texture';

function bullet(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`- **${name}:**`) || l.startsWith(`- **${name}**`));
  if (start < 0) throw new Error(`README has no "- **${name}" bullet`);
  let end = start + 1;
  while (end < lines.length && !/^- \*\*/.test(lines[end]) && !/^#{1,6} /.test(lines[end])) end++;
  return norm(lines.slice(start, end).join('\n'));
}

function taskBlock(text, id) {
  const m = new RegExp(`^### \\[([^\\]]+)\\] ${id}\\b`, 'm').exec(text);
  return m ? { status: m[1] } : null;
}

// Text under a "## <heading>" up to the next "## ".
function h2(text, heading) {
  const m = new RegExp(`^## ${heading}\\s*$`, 'm').exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^## /m);
  return norm(next < 0 ? rest : rest.slice(0, next));
}

// src = { readme, tasks, done, saas, texture, exists(relPath) }
function problemsFor(src) {
  const p = [];
  let b;
  try { b = bullet(src.readme, NAME); } catch (e) { return [e.message]; }
  for (const link of ['docs/SAAS.md', 'docs/TEXTURE.md']) {
    if (!b.includes(`](${link})`)) p.push(`README "${NAME}" bullet no longer links ${link}`);
    else if (!src.exists(link)) p.push(`README "${NAME}" bullet links ${link}, which does not exist`);
  }
  // the owner decision T8
  const waiting = /waiting for an owner decision/.test(b);
  const t8 = taskBlock(src.tasks, 'T8');
  if (!t8) p.push(`README "${NAME}" bullet: TASKS.md has no T8 block (it is in ${taskBlock(src.done, 'T8') ? 'docs/TASKS_DONE.md' : 'nowhere'}): update the README wording`);
  else if (waiting && t8.status !== 'blocked') p.push(`README "${NAME}" bullet says a candidate is waiting for an owner decision, but TASKS.md T8 block is [${t8.status}], not [blocked]: update the README wording`);
  else if (!waiting && t8.status === 'blocked') p.push(`README "${NAME}" bullet no longer says it is waiting for an owner decision, but TASKS.md T8 block is [blocked]`);
  // the candidate named in docs/TEXTURE.md "Recommendation"
  const rec = h2(src.texture, 'Recommendation');
  if (rec === null) p.push(`docs/TEXTURE.md has no "## Recommendation" section (README "${NAME}" bullet refers to its candidate for the \`high\` mode)`);
  else if (!/UltraSharpV2[-_]Lite/.test(rec)) p.push(`README "${NAME}" bullet refers to a candidate for the \`high\` mode, but docs/TEXTURE.md "Recommendation" no longer names UltraSharpV2-Lite`);
  if (!/diffusion/i.test(src.texture)) p.push(`README "${NAME}" bullet says one diffusion model was tried, but docs/TEXTURE.md does not mention a diffusion model`);
  // the phrase quoted from docs/SAAS.md
  const q = /"?(behind on perceived texture)"?/.exec(b);
  if (!q) p.push(`README "${NAME}" bullet: no "behind on perceived texture" found`);
  else if (!norm(src.saas).includes(q[1])) p.push(`README "${NAME}" bullet says "${q[1]}" but docs/SAAS.md does not contain those words`);
  else {
    const claid = /^## Claid\.ai.*$/m.exec(src.saas);
    const section = claid ? norm(src.saas.slice(claid.index).split(/^## (?!Claid)/m)[0]) : '';
    if (!section.includes(q[1])) p.push(`README "${NAME}" bullet says "${q[1]}" but that phrase is not in the Claid.ai section of docs/SAAS.md`);
  }
  return p;
}

const real = () => ({
  readme: read('README.md'), tasks: read('TASKS.md'), done: read('docs', 'TASKS_DONE.md'), saas: read('docs', 'SAAS.md'), texture: read('docs', 'TEXTURE.md'),
  exists: (f) => fs.existsSync(path.join(root, f)),
});

test('README "Fine texture" agrees with docs/TEXTURE.md, docs/SAAS.md and the T8 block of TASKS.md', () => {
  assert.deepStrictEqual(problemsFor(real()), []);
});

const base = () => ({
  readme: '- **Fine texture** (weave): PushUP is clean but behind on perceived texture ([docs/SAAS.md](docs/SAAS.md)). A diffusion model did not help; a candidate for the GPU `high` mode is waiting for an owner decision ([docs/TEXTURE.md](docs/TEXTURE.md)).\n- **Next:** x',
  tasks: '### [blocked] T8 — Consider\n- x\n', done: '',
  saas: '## Claid.ai — sample\n\nPushUP is behind on perceived texture.\n\n## Other vendors\n\nNone.\n',
  texture: '## Results\n\ndiffusion model.\n\n## Recommendation\n\n2. UltraSharpV2_Lite is the best candidate.\n',
  exists: () => true,
});

test('the check reports each failure naming the README bullet and the source', () => {
  assert.deepStrictEqual(problemsFor(base()), []);
  const o = (over) => problemsFor({ ...base(), ...over });
  assert.match(o({ tasks: '### [x] T8 — Consider\n' })[0], /README "Fine texture" bullet says a candidate is waiting for an owner decision, but TASKS\.md T8 block is \[x\]/);
  assert.match(o({ tasks: '### [~] T8 — Consider\n' })[0], /T8 block is \[~\]/);
  assert.match(o({ tasks: '', done: '### [x] T8 — Consider\n' })[0], /TASKS\.md has no T8 block \(it is in docs\/TASKS_DONE\.md\)/);
  assert.match(o({ readme: base().readme.replace('is waiting for an owner decision', 'was dropped') })[0], /no longer says it is waiting for an owner decision, but TASKS\.md T8 block is \[blocked\]/);
  assert.match(o({ texture: base().texture.replace('UltraSharpV2_Lite', 'Siax') })[0], /docs\/TEXTURE\.md "Recommendation" no longer names UltraSharpV2-Lite/);
  assert.match(o({ texture: base().texture.replace('## Recommendation', '## Verdict') }).join('\n'), /docs\/TEXTURE\.md has no "## Recommendation" section/);
  assert.match(o({ texture: base().texture.replace('diffusion', 'other') })[0], /docs\/TEXTURE\.md does not mention a diffusion model/);
  assert.match(o({ saas: base().saas.replace('behind on perceived texture', 'on par') })[0], /docs\/SAAS\.md does not contain those words/);
  assert.match(o({ saas: '## Claid.ai — sample\n\nfine.\n\n## Other vendors\n\nbehind on perceived texture\n' })[0], /not in the Claid\.ai section of docs\/SAAS\.md/);
  assert.match(o({ exists: (f) => f !== 'docs/TEXTURE.md' })[0], /links docs\/TEXTURE\.md, which does not exist/);
  assert.match(o({ readme: base().readme.replace('(docs/SAAS.md)', '(docs/X.md)') })[0], /no longer links docs\/SAAS\.md/);
  assert.match(o({ readme: '- **Other:** x' })[0], /no "- \*\*Fine texture" bullet/);
});
