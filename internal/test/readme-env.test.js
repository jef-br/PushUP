'use strict';
// BK6: every PUSHUP_* / P4_* / P5_* environment variable that the code, scripts or CI read is
// listed in a README table (and the tables list nothing nobody reads). Two tables since the repo split:
// the client README (repo root) lists under "Quality modes and GPU" only what src/ reads; internal/README.md
// lists the rest under "Environment variables (internal)".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const PREFIX = '(?:PUSHUP|P4|P5)_[A-Z0-9_]+';

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'out' || e.name.startsWith('.git')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// `dirs`: the folders to scan (src/ and .github/ are at the repo root, the rest under internal/).
const ALL_DIRS = ['../src', 'bench', 'scripts', 'tools', '../.github/workflows'];
function readNames(dirNames = ALL_DIRS) {
  const names = new Set();
  const dirs = dirNames.map((d) => path.join(root, d));
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of walk(dir)) {
      const text = fs.readFileSync(file, 'utf8');
      const patterns = [];
      if (/\.(?:js|cjs|mjs)$/.test(file)) {
        patterns.push(new RegExp(`process\\.env\\.(${PREFIX})`, 'g'));
        patterns.push(new RegExp(`process\\.env\\[['"](${PREFIX})['"]\\]`, 'g'));
        patterns.push(new RegExp(`readSetting\\(\\s*['"](${PREFIX})['"]`, 'g'));
      }
      if (/\.(?:sh|ya?ml)$/.test(file)) {
        patterns.push(new RegExp(`\\$\\{?(${PREFIX})`, 'g'));
        patterns.push(new RegExp(`^\\s*(${PREFIX}):`, 'gm'));
      }
      for (const re of patterns) for (const m of text.matchAll(re)) names.add(m[1]);
    }
  }
  return names;
}

// Names in the first-column cells of the table under `heading` in the file `rel` (relative to internal/).
function readmeNames(rel, heading) {
  const readme = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const start = readme.indexOf(`\n## ${heading}`);
  assert.ok(start >= 0, `${rel} has no "## ${heading}" section`);
  const rest = readme.slice(start + 1);
  const end = rest.slice(3).search(/\n## /);
  const section = end < 0 ? rest : rest.slice(0, end + 3);
  const names = new Set();
  for (const line of section.split('\n')) {
    if (!/^\|/.test(line)) continue;
    const first = line.split('|')[1] || '';
    for (const m of first.matchAll(new RegExp(`\`(${PREFIX})\``, 'g'))) names.add(m[1]);
  }
  return names;
}
const CLIENT = ['../README.md', 'Quality modes and GPU'];
const INTERNAL = ['README.md', 'Environment variables (internal)'];

test('the two README variable tables together match the variables the code reads', () => {
  const read = readNames();
  const doc = new Set([...readmeNames(...CLIENT), ...readmeNames(...INTERNAL)]);
  assert.ok(read.has('PUSHUP_CONFIG'), `scan found ${[...read]}`);
  assert.ok(!read.has('PUSHUP_QUALITY') && !read.has('PUSHUP_DEVICE'), 'OD6: the old variables are gone');
  const missing = [...read].filter((n) => !doc.has(n));
  const extra = [...doc].filter((n) => !read.has(n));
  assert.deepStrictEqual(missing, [], `read in the code but missing from both README tables: ${missing}`);
  assert.deepStrictEqual(extra, [], `listed in a README table but read nowhere: ${extra}`);
});

test('the client README table lists exactly the variables src/ reads; the internal table the rest', () => {
  const bySrc = readNames(['../src']);
  const client = readmeNames(...CLIENT), internal = readmeNames(...INTERNAL);
  assert.deepStrictEqual([...client].sort(), [...bySrc].sort(), 'the client README must name only what the package itself reads');
  assert.deepStrictEqual([...client].filter((n) => internal.has(n)), [], 'a variable is in both tables');
});

test('the scan sees the variables read in each place (guards the patterns)', () => {
  const read = readNames();
  for (const n of ['PUSHUP_CONFIG', 'PUSHUP_SMOKE_NPM_ARGS', 'P4_THREADS', 'P4_SIZE', 'P5_CHILD_INDEX', 'P5_FAIL_CHILD']) {
    assert.ok(read.has(n), `${n} not found by the scan`);
  }
});
