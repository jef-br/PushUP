'use strict';
// BL95: the README "Development" section lists commands (`node bench/<name>.js`, `bash scripts/<name>.sh`, `npm run <script>`) and says where results are
// (`docs/<NAME>.md`). test/readme-links.test.js checks links, not command lines, so a renamed or removed script left a command that fails. This test checks:
//  - every `node|bash|python|python3 <path>` command with a path under bench/ or scripts/ in the section exists as a file;
//  - every `npm run <name>` names a script of package.json;
//  - every docs/<NAME>.md the section names exists;
//  - every bench/*.js that is a command-line script (see isCli: a leading comment block with "Usage:", or a --help option in its source)
//    is listed in the section, or is on ALLOW below with the reason. A new script nobody documented fails here.
// The scripts are not run.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const SECTION = 'Development';

// bench scripts that are command-line scripts but are deliberately not in the "Development" section
const ALLOW = {
  'bench/bench.js': 'the benchmark runner is documented under "Benchmark"; the section lists it as `npm run bench`',
  'bench/gate.js': 'the quality gate is documented under "Benchmark" (`node bench/gate.js before.json after.json`)',
};

function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex((l) => new RegExp(`^## ${heading}\\s*$`).test(l));
  if (h < 0) throw new Error(`README has no "## ${heading}" section`);
  let end = lines.findIndex((l, i) => i > h && /^## /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(h + 1, end).join('\n');
}

// A bench script is a command-line script when its leading comment lines (before the first code line) contain "Usage:", or its source has a "--help" option.
function isCli(source) {
  const lead = [];
  for (const l of source.split(/\r?\n/)) { if (/^\s*(\/\/|#!|'use strict')/.test(l) || !l.trim()) lead.push(l); else break; }
  return /Usage:/.test(lead.join('\n')) || /--help/.test(source);
}

// ctx = { readme, exists(rel), npmScripts: Set, benchFiles: { 'bench/x.js': source } }
function problemsFor(readmeText, ctx) {
  const p = [];
  let sec;
  try { sec = section(readmeText, SECTION); } catch (e) { return [e.message]; }
  const fenced = [...sec.matchAll(/```[a-z]*\r?\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');
  if (!fenced.trim()) return [`README "${SECTION}" section has no fenced command block`];
  const listed = new Set();
  for (const m of fenced.matchAll(/\b(?:node|bash|python3?)\s+((?:bench|scripts)\/[\w./-]+)/g)) {
    listed.add(m[1]);
    if (!ctx.exists(m[1])) p.push(`README "${SECTION}" section lists \`${m[0]}\` but ${m[1]} does not exist`);
  }
  for (const m of fenced.matchAll(/\bnpm run ([\w:-]+)/g)) if (!ctx.npmScripts.has(m[1])) p.push(`README "${SECTION}" section lists \`npm run ${m[1]}\` but package.json has no script "${m[1]}"`);
  // `../docs/CONTRACT_TESTS.md` is the one doc at the repo root; `docs/X.md` is under internal/.
  for (const m of sec.matchAll(/(\.\.\/)?\bdocs\/([A-Z0-9_]+\.md)/g)) if (!ctx.exists(`${m[1] || ''}docs/${m[2]}`)) p.push(`README "${SECTION}" section names ${m[1] || ''}docs/${m[2]}, which does not exist`);
  // "same as node bench/bench.js ..." in a comment counts as a mention, so bench.js is also reachable through `npm run bench`
  for (const [file, src] of Object.entries(ctx.benchFiles)) {
    if (!isCli(src) || listed.has(file)) continue;
    if (ALLOW[file]) continue;
    p.push(`${file} is a command-line script (it has a usage header or --help) but README "${SECTION}" section does not list \`node ${file}\`: list it, or add it to ALLOW in test/readme-dev-commands.test.js with the reason`);
  }
  for (const f of Object.keys(ALLOW)) if (!ctx.benchFiles[f]) p.push(`ALLOW in test/readme-dev-commands.test.js names ${f}, which does not exist: remove the entry`);
  return p;
}

const realCtx = () => {
  const benchFiles = {};
  for (const f of fs.readdirSync(path.join(root, 'bench'))) if (f.endsWith('.js')) benchFiles[`bench/${f}`] = read('bench', f);
  return { exists: (rel) => fs.existsSync(path.join(root, rel)), npmScripts: new Set(Object.keys(JSON.parse(read('package.json')).scripts || {})), benchFiles };
};

test('every command and doc the README "Development" section names exists, and every bench script is listed or allowed', () => {
  assert.deepStrictEqual(problemsFor(read('README.md'), realCtx()), []);
});

test('the real section lists a useful number of commands', () => {
  const sec = section(read('README.md'), SECTION);
  assert.ok((sec.match(/\bnode bench\/[\w-]+\.js/g) || []).length >= 20);
});

const md = '## Development\n\n```bash\nnpm test\nnpm run bench -- x   # same as node bench/bench.js\nnode bench/a.js   # results: docs/A.md\nbash scripts/s.sh\n```\n\n- more in [docs/B.md](docs/B.md)\n\n## Next\n';
const ctx = (over = {}) => ({
  exists: () => true, npmScripts: new Set(['test', 'bench']),
  benchFiles: { 'bench/a.js': "'use strict';\n// Usage: node bench/a.js\n", 'bench/bench.js': "'use strict';\n// Usage: x\n", 'bench/gate.js': "'use strict';\n// Usage: x\n", 'bench/lib.js': "'use strict';\n// Library, no command line.\nmodule.exports = 1;\n" }, ...over,
});

test('the check reports a missing script, a missing doc, an unknown npm script, an unlisted script and a stale allow-list entry', () => {
  assert.deepStrictEqual(problemsFor(md, ctx()), []);
  assert.match(problemsFor(md, ctx({ exists: (r) => r !== 'bench/a.js' }))[0], /README "Development" section lists `node bench\/a\.js` but bench\/a\.js does not exist/);
  assert.match(problemsFor(md, ctx({ exists: (r) => r !== 'docs/B.md' }))[0], /README "Development" section names docs\/B\.md, which does not exist/);
  assert.match(problemsFor(md.replace('npm run bench', 'npm run bnech'), ctx())[0], /`npm run bnech` but package\.json has no script "bnech"/);
  const extra = ctx(); extra.benchFiles['bench/new.js'] = "'use strict';\n// Usage: node bench/new.js\n";
  assert.match(problemsFor(md, extra)[0], /bench\/new\.js is a command-line script .* README "Development" section does not list `node bench\/new\.js`/);
  const help = ctx(); help.benchFiles['bench/h.js'] = "'use strict';\nif (process.argv.includes('--help')) {}\n";
  assert.match(problemsFor(md, help)[0], /bench\/h\.js is a command-line script/);
  const gone = ctx(); delete gone.benchFiles['bench/gate.js'];
  assert.match(problemsFor(md, gone)[0], /ALLOW .* names bench\/gate\.js, which does not exist/);
  assert.match(problemsFor(md.replace('## Development', '## Dev'), ctx())[0], /no "## Development" section/);
  assert.match(problemsFor('## Development\n\ntext\n', ctx())[0], /no fenced command block/);
});
