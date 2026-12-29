'use strict';
// BL116: docs/OWNER_BRIEF.md is a short version of docs/OWNER_DECISIONS.md. Keep it short, keep it in step with the table.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const brief = fs.readFileSync(path.join(root, 'docs', 'OWNER_BRIEF.md'), 'utf8');
const table = fs.readFileSync(path.join(root, 'docs', 'OWNER_DECISIONS.md'), 'utf8');
const tasks = fs.readFileSync(path.join(root, 'TASKS.md'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'docs', 'TASKS_DONE.md'), 'utf8');

const tableRows = table.split('\n').map((l) => /^\|\s*(\d+)\s*\|/.exec(l)).filter(Boolean).map((m) => Number(m[1]));
// A row counts as answered when its line says so (none does on main today).
const answered = new Set(table.split('\n').filter((l) => /^\|\s*\d+\s*\|/.test(l) && /\bAnswered\b/.test(l)).map((l) => Number(/^\|\s*(\d+)/.exec(l)[1])));
const briefRows = [...brief.matchAll(/\(\[row (\d+)\]\(OWNER_DECISIONS\.md\)\)/g)].map((m) => Number(m[1]));

test('the brief stays within 80 lines and 8000 bytes', () => {
  assert.ok(brief.split('\n').length <= 80, 'more than 80 lines');
  assert.ok(Buffer.byteLength(brief) <= 8000, 'more than 8000 bytes');
});

test('every unanswered row of the table is in the brief, and the brief names no other row', () => {
  const want = tableRows.filter((n) => !answered.has(n)).sort((a, b) => a - b);
  assert.deepStrictEqual([...new Set(briefRows)].sort((a, b) => a - b), want);
  assert.strictEqual(briefRows.length, new Set(briefRows).size, 'a row is listed twice');
});

test('every task ID the brief names is a task heading', () => {
  const headings = new Set([...tasks.matchAll(/^### \[[^\]]+\] (\S+)/gm)].map((m) => m[1]));
  const ids = new Set(brief.match(/\b(?:T\d+[a-z]?|GP\d+|BL\d+|OD\d+b?)\b/g) || []);
  assert.ok(ids.size > 0);
  for (const id of ids) assert.ok(headings.has(id), `${id} is not a task heading`);
});

test('the table points to the brief', () => {
  assert.match(table, /\[OWNER_BRIEF\.md\]\(OWNER_BRIEF\.md\)/);
});
