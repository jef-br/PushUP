'use strict';
// BL77 / D19: CI runs the tests on Windows too, never on macOS (not supported), and the README says so. Text only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const workflows = path.join(root, '..', '.github', 'workflows');
const ci = fs.readFileSync(path.join(workflows, 'ci.yml'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8'); // internal/README.md: the Development section lives there

// The text of one top-level job (from "  <name>:" to the next job or the end).
function job(text, name) {
  const m = new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  \\S|(?![\\s\\S]))`, 'm').exec(text);
  return m ? m[1] : null;
}

test('ci.yml has a test-os job for windows-latest that runs npm test', () => {
  const j = job(ci, 'test-os');
  assert.ok(j, 'no job "test-os" in .github/workflows/ci.yml');
  assert.match(j, /os:\s*windows-latest/);
  assert.deepStrictEqual(j.match(/\bos:\s*\S+/g), ['os: windows-latest'], 'Windows is the only OS in test-os (D19)');
  assert.doesNotMatch(j, /device:\s*cpu/, 'no cpu pin: it existed only for the macOS entry');
  assert.match(j, /run: npm test/);
  assert.match(j, /fail-fast: false/);
});

test('no workflow runs on macOS (owner: macOS is not supported, docs/DECISIONS.md D19)', () => {
  for (const f of fs.readdirSync(workflows)) {
    const text = fs.readFileSync(path.join(workflows, f), 'utf8');
    assert.doesNotMatch(text, /^[^#\n]*macos/im, `${f} names a macOS runner`);
  }
  assert.match(fs.readFileSync(path.join(root, 'docs', 'DECISIONS.md'), 'utf8'), /^## D19 /m);
});

test('the README says CI also runs the tests on Windows and that macOS is not supported', () => {
  assert.match(readme, /CI also runs them on Windows/);
  assert.match(readme, /macOS is not supported/);
});

test('job() finds a job and reports a missing one', () => {
  const yml = 'jobs:\n  a:\n    x: 1\n  b:\n    y: 2\n';
  assert.strictEqual(job(yml, 'a'), '    x: 1\n');
  assert.strictEqual(job(yml, 'b'), '    y: 2\n');
  assert.strictEqual(job(yml, 'c'), null);
});
