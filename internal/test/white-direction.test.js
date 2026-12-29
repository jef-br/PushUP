'use strict';
// BL110: the white shift of `fast` is a one-level drop of R and G, a faint blue tint (BL108),
// not a shift "toward yellow". The BL108 section keeps the correction and is exempt.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const FILES = ['docs/COLOR.md', 'docs/OWNER_DECISIONS.md', '../README.md'];
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// Removes the BL108 section: from its heading to the next ## or ### heading.
function withoutBl108(text) {
  const m = /^#{2,3} How visible is the white shift[^\n]*\n/m.exec(text);
  if (!m) return text;
  const rest = text.slice(m.index + m[0].length);
  const next = /^#{2,3} /m.exec(rest);
  return text.slice(0, m.index) + (next ? rest.slice(next.index) : '');
}

const NEAR = /\(254, 254, 255\)|white shift|one-level shift|yellow shift/gi;

function problems(text) {
  const out = [];
  const t = withoutBl108(text);
  for (const m of t.matchAll(NEAR)) {
    const win = t.slice(Math.max(0, m.index - 200), m.index + m[0].length + 200);
    if (/yellow/i.test(win)) out.push(m[0]);
  }
  if (/toward yellow|towards yellow/i.test(t)) out.push('toward yellow');
  return out;
}

test('no "yellow" near the white shift outside the BL108 section', () => {
  for (const f of FILES) assert.deepStrictEqual(problems(read(f)), [], f);
});

test('the BL108 section keeps its correction', () => {
  const text = read('docs/COLOR.md');
  const m = /^#{2,3} How visible is the white shift[^\n]*\n/m.exec(text);
  assert.ok(m, 'BL108 section missing');
  const rest = text.slice(m.index);
  const next = /^#{2,3} /m.exec(rest.slice(m[0].length));
  const sec = next ? rest.slice(0, m[0].length + next.index) : rest;
  assert.match(sec, /blue/);
  assert.match(sec, /not yellow as BL74 and row 13 wrote/);
});

test('the checker catches a wrong sentence', () => {
  assert.ok(problems('a one-level shift toward yellow').length > 0);
  assert.ok(problems('the (254, 254, 255) white looks yellow').length > 0);
  assert.deepStrictEqual(problems('a one-level drop of R and G, a faint blue tint'), []);
});
