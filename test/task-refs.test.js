'use strict';
// BL92: finished task blocks live in docs/TASKS_DONE.md, open ones in TASKS.md. A doc sentence that names a task and says its block is "in `TASKS.md`"
// (or "in `docs/TASKS_DONE.md`") goes stale when the block moves. This test finds such sentences and checks the block is in the file named.
//
// Pattern (loose on purpose): a SENTENCE is a run of text ending at ". " / "! " / "? " (table rows are split into cells first); a sentence matches when it
// contains a task ID and the words in `TASKS.md` (or in `docs/TASKS_DONE.md`). A task ID is a token like T1a, BL77, M4, DOC16, R14 or BACKLOG-2026-11-29-0340. A token
// counts only if it is the ID of a block heading ("### [x] ID — ...") in one of the two files, or it follows the word "task"/"tasks".
// The block must be in the file the sentence names. Scanned: README.md, PROGRESS.md and docs/*.md except docs/TASKS_DONE.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const headingIds = (text) => new Set([...text.matchAll(/^### \[[^\]]+\] (\S+)/gm)].map((m) => m[1]));
const ID = /\b(?:BACKLOG-[\d-]+\d|[A-Z]{1,6}\d+[a-z]?)\b/g;

function sentences(text) {
  // Units: a table row (split into cells), a list item (with its continuation lines) or a paragraph.
  const units = [];
  let cur = [];
  const flush = () => { if (cur.length) units.push(cur.join(' ')); cur = []; };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { flush(); continue; }
    if (/^\s*\|/.test(line)) { flush(); units.push(...line.split('|')); continue; }
    if (/^\s*([-*]|\d+\.)\s/.test(line) || /^#{1,6} /.test(line)) flush();
    cur.push(line.trim());
  }
  flush();
  const out = [];
  for (const u of units) for (const s of u.split(/(?<=[.!?])\s+(?=[A-Z(`*])/)) if (s.trim()) out.push(s.trim());
  return out;
}

// problems for one file's text; `ids` = { tasks: Set, done: Set }
function problemsFor(file, text, ids) {
  const problems = [];
  for (const s of sentences(text)) {
    const files = [];
    if (s.includes('in `TASKS.md`')) files.push('TASKS.md');
    if (s.includes('in `docs/TASKS_DONE.md`')) files.push('docs/TASKS_DONE.md');
    if (!files.length) continue;
    for (const m of s.matchAll(ID)) {
      const id = m[0];
      const known = ids.tasks.has(id) || ids.done.has(id);
      if (!known && !/\btasks?\s+$/.test(s.slice(0, m.index))) continue;
      const actual = ids.tasks.has(id) ? 'TASKS.md' : ids.done.has(id) ? 'docs/TASKS_DONE.md' : null;
      if (files.includes(actual)) continue;
      problems.push(`${file}: "${s.length > 140 ? s.slice(0, 140) + '…' : s}" says the block of ${id} is in ${files.join(' / ')}, but it is ${actual ? `in ${actual}` : 'in neither TASKS.md nor docs/TASKS_DONE.md'}`);
    }
  }
  return problems;
}

const ids = { tasks: headingIds(read('TASKS.md')), done: headingIds(read('docs/TASKS_DONE.md')) };
const docs = ['README.md', 'PROGRESS.md', ...fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md') && f !== 'TASKS_DONE.md').map((f) => `docs/${f}`)];

test('both task files have blocks and no ID is in both', () => {
  assert.ok(ids.tasks.size >= 3 && ids.done.size >= 50);
  assert.deepStrictEqual([...ids.tasks].filter((i) => ids.done.has(i)), []);
});

test('every doc sentence that puts a task block "in `TASKS.md`" or "in `docs/TASKS_DONE.md`" names the file the block is in', () => {
  const problems = docs.flatMap((f) => problemsFor(f, read(f), ids));
  assert.deepStrictEqual(problems, []);
});

test('the check finds the sentences the owner-decisions rows rely on', () => {
  const od = read('docs/OWNER_DECISIONS.md');
  assert.strictEqual(sentences(od).filter((s) => /\bT1a\b.*in `TASKS\.md`/.test(s)).length >= 1, true);
  assert.ok(ids.tasks.has('T1a') && ids.tasks.has('T3c'));
});

test('a task whose block is in the other file, and one that is nowhere, are reported', () => {
  const t = { tasks: new Set(['T1a']), done: new Set(['BL77']) };
  assert.deepStrictEqual(problemsFor('x.md', 'T1a is blocked: see its block in `TASKS.md`. Other text.', t), []);
  assert.deepStrictEqual(problemsFor('x.md', 'Done in BL77 (its block is in `docs/TASKS_DONE.md`).', t), []);
  const stale = problemsFor('docs/X.md', 'Intro. Task BL77 (done; its block in `TASKS.md` has the run details). More.', t);
  assert.strictEqual(stale.length, 1);
  assert.match(stale[0], /docs\/X\.md: "Task BL77 \(done; its block in `TASKS\.md` has the run details\)\." says the block of BL77 is in TASKS\.md, but it is in docs\/TASKS_DONE\.md/);
  assert.match(problemsFor('docs/X.md', 'See task T1a in `docs/TASKS_DONE.md`.', t)[0], /T1a is in docs\/TASKS_DONE\.md, but it is in TASKS\.md|block of T1a is in docs\/TASKS_DONE\.md, but it is in TASKS\.md/);
  assert.match(problemsFor('docs/X.md', 'See task ZZ9 in `TASKS.md`.', t)[0], /block of ZZ9 is in TASKS\.md, but it is in neither/);
  // not a task: an unknown token without the word "task" is ignored (a decision number, a PR)
  assert.deepStrictEqual(problemsFor('docs/X.md', 'D13 is noted in `TASKS.md`.', t), []);
  // table rows are read cell by cell (the ID and the phrase must be in the same cell)
  assert.strictEqual(problemsFor('docs/X.md', '| 15 | BL77 | block in `TASKS.md` |', t).length, 0);
  assert.strictEqual(problemsFor('docs/X.md', '| 15 | BL77 block in `TASKS.md` | other |', t).length, 1);
});
