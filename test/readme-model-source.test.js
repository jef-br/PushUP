'use strict';
// BL99: the README section "Where the model files come from" names tools, a build command and a source-weights hash.
// This test finds the section by its heading (not a line number) and checks, against the repository:
//   - every `tools/<name>.py` it names exists, and every tools/*.py file is named there or is on ALLOW below (with a reason);
//   - the build command's script exists and its output path is the `modelPath` file of MODES.fast (`_MODES` export of src/index.js);
//   - the SHA-256 prefix the README gives for the .pth is a prefix of the hash models/LICENSES.md gives for that model (the
//     LICENSES.md cell holds a shortened hash, "a330cac38d95…": the README prefix and that cell must agree on their common
//     length, and the README prefix must be at least 12 hex characters);
//   - the OpenModelDB and GitHub links the README gives for that model are the ones models/LICENSES.md gives for it.
// The Python tools are not run.
// Failures name the README section and the file or document that disagrees.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const NAME = 'README "Where the model files come from" section';
const HEADING = 'Where the model files come from';

// tools/*.py files the section need not name (each is a one-off helper for a candidate model that is not shipped).
const ALLOW = {
  'blend_denoise.py': 'writes the realesr-general denoise-strength variants tried in D1; the shipped model is not built with it',
  'make_dynamic.py': 'makes the input size of an existing ONNX symbolic; a post-step, not a model source',
};

function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`no heading "${heading}"`);
  const level = /^#+/.exec(lines[start])[0].length;
  let end = start + 1;
  while (end < lines.length && !(/^#{1,6} /.test(lines[end]) && /^#+/.exec(lines[end])[0].length <= level)) end++;
  return lines.slice(start + 1, end).join('\n');
}

// `repo` = { toolsFiles: [names], exists(relPath) -> bool, modelFile: basename of MODES.fast.modelPath, licenses: text }
function problemsFor(readmeText, repo) {
  let sec;
  try { sec = section(readmeText, HEADING); } catch (e) { return [`${NAME}: ${e.message}`]; }
  const problems = [];
  const text = sec.replace(/\s+/g, ' ');
  const named = [...new Set([...text.matchAll(/`tools\/([\w.-]+\.py)`/g)].map((m) => m[1]))];
  for (const n of named) if (!repo.exists(`tools/${n}`)) problems.push(`${NAME} names tools/${n}, which does not exist`);
  for (const f of repo.toolsFiles) if (!named.includes(f) && !(f in ALLOW)) problems.push(`tools/${f} is not named in the ${NAME.replace('README ', '')} of the README and is not on the test's ALLOW list`);
  for (const a of Object.keys(ALLOW)) if (!repo.toolsFiles.includes(a)) problems.push(`the test's ALLOW list names tools/${a}, which no longer exists`);
  for (const a of Object.keys(ALLOW)) if (named.includes(a)) problems.push(`tools/${a} is on the test's ALLOW list but the ${NAME} names it now: remove it from ALLOW`);

  const cmd = /python (tools\/[\w.-]+\.py) (\S+\.pth) (models\/[\w.-]+\.onnx)/.exec(sec);
  if (!cmd) problems.push(`${NAME}: no command "python tools/<script>.py <name>.pth models/<name>.onnx"`);
  else {
    if (!repo.exists(cmd[1])) problems.push(`${NAME}: the build command runs ${cmd[1]}, which does not exist`);
    if (path.basename(cmd[3]) !== repo.modelFile) problems.push(`${NAME}: the build command writes ${cmd[3]} but MODES.fast.modelPath is ${repo.modelFile}`);
    if (!repo.exists(cmd[3])) problems.push(`${NAME}: the build command's output ${cmd[3]} does not exist in the repository`);
    // The licences row for that model.
    const row = repo.licenses.split(/\r?\n/).find((l) => l.startsWith('|') && l.includes(`\`${path.basename(cmd[3])}\``));
    if (!row) problems.push(`models/LICENSES.md has no row for \`${path.basename(cmd[3])}\``);
    else {
      const pth = path.basename(cmd[2]);
      const h = /has SHA-256 `([0-9a-f]+)(?:\.\.\.|…)`/.exec(text);
      const cell = new RegExp(`\`${pth.replace(/\./g, '\\.')}\`, \`([0-9a-f]+)(?:…|\\.\\.\\.)?\``).exec(row);
      if (!h) problems.push(`${NAME}: no "has SHA-256 \`<hex>...\`" sentence for ${pth}`);
      else if (h[1].length < 12) problems.push(`${NAME}: the SHA-256 prefix ${h[1]} is shorter than 12 hex characters`);
      if (!cell) problems.push(`models/LICENSES.md row for ${path.basename(cmd[3])} has no source-weights hash for ${pth}`);
      if (h && cell) {
        const n = Math.min(h[1].length, cell[1].length);
        if (h[1].slice(0, n) !== cell[1].slice(0, n)) problems.push(`${NAME} gives SHA-256 prefix ${h[1]} for ${pth} but models/LICENSES.md gives ${cell[1]}`);
      }
      for (const [what, re] of [['OpenModelDB link', /https:\/\/openmodeldb\.info\/models\/[\w.-]+/], ['GitHub source link', /https:\/\/github\.com\/[\w.-]+\/[\w.-]+/]]) {
        const r = re.exec(sec), l = re.exec(row);
        if (!r) problems.push(`${NAME}: no ${what}`);
        else if (!l) problems.push(`models/LICENSES.md row for ${path.basename(cmd[3])} has no ${what} to compare with`);
        else if (r[0] !== l[0]) problems.push(`${NAME} gives ${what} ${r[0]} but models/LICENSES.md gives ${l[0]}`);
      }
    }
  }
  return problems;
}

const { _MODES } = require('..');
const real = {
  toolsFiles: fs.readdirSync(path.join(root, 'tools')).filter((f) => f.endsWith('.py')).sort(),
  exists: (p) => fs.existsSync(path.join(root, p)),
  modelFile: path.basename(_MODES.fast.modelPath),
  licenses: read('models', 'LICENSES.md'),
};

test('the README "Where the model files come from" section agrees with tools/, MODES.fast and models/LICENSES.md', () => {
  assert.deepStrictEqual(problemsFor(read('README.md'), real), []);
});

test('the check reports a missing tool, an unnamed tool, a wrong output path, a wrong hash prefix and a wrong link, naming the README section and the source', () => {
  const md = [
    '## X', '### Where the model files come from', '',
    '- `tools/a.py`: one.', '- `tools/b.py`: two.', '',
    '```bash', 'python tools/a.py M.pth models/M.onnx', '```', '',
    'Hashes: [OpenModelDB](https://openmodeldb.info/models/4x-M). The', '`M.pth` used here has SHA-256 `abcdef123456...` and comes', 'from [P/models](https://github.com/P/models).', '', '## Next', '`tools/zzz.py` is not in this section.',
  ].join('\n');
  const lic = '| `M.onnx` | [M](https://openmodeldb.info/models/4x-M) | a | l | `M.pth`, `abcdef123456…` ([P/models](https://github.com/P/models)) | h |';
  const repo = { toolsFiles: ['a.py', 'b.py', 'blend_denoise.py', 'make_dynamic.py'], exists: () => true, modelFile: 'M.onnx', licenses: lic };
  assert.deepStrictEqual(problemsFor(md, repo), []);
  assert.deepStrictEqual(problemsFor(md, { ...repo, exists: (p) => p !== 'tools/b.py' }), ['README "Where the model files come from" section names tools/b.py, which does not exist']);
  assert.match(problemsFor(md, { ...repo, toolsFiles: [...repo.toolsFiles, 'c.py'] })[0], /^tools\/c\.py is not named in the "Where the model files come from" section of the README and is not on the test's ALLOW list$|^tools\/c\.py is not named in the section/);
  assert.match(problemsFor(md, { ...repo, modelFile: 'Other.onnx' }).join('\n'), /README "Where the model files come from" section: the build command writes models\/M\.onnx but MODES\.fast\.modelPath is Other\.onnx/);
  assert.match(problemsFor(md.replace('abcdef123456', 'abcdef999999'), repo)[0], /README "Where the model files come from" section gives SHA-256 prefix abcdef999999 for M\.pth but models\/LICENSES\.md gives abcdef123456/);
  assert.match(problemsFor(md.replace('abcdef123456...', 'abcdef...'), repo)[0], /shorter than 12 hex characters/);
  assert.match(problemsFor(md, { ...repo, licenses: lic.replace('4x-M', '4x-Other') }).join('\n'), /gives OpenModelDB link https:\/\/openmodeldb\.info\/models\/4x-M but models\/LICENSES\.md gives https:\/\/openmodeldb\.info\/models\/4x-Other/);
  assert.match(problemsFor(md.replace('### Where the model files come from', '### Elsewhere'), repo)[0], /^README "Where the model files come from" section: no heading/);
  assert.match(problemsFor(md.replace('python tools/a.py M.pth models/M.onnx', 'python tools/a.py M.pth out.onnx'), repo)[0], /no command "python tools\/<script>\.py/);
});
